---
tier: 3
owner: principal-security
consumers: [P-SE, SR, BE, CR]
last_verified: 2026-07-21
verify_every: 90d
verified_by: manual
visibility: public
supersedes: []
related_adrs: []
---

# Authentication & Session Architecture

How identity is established and carried. **Authorization** — what an identity may do — is a
separate concern enforced in the database; see [../security/model.md](../security/model.md).

> **Scope note.** This document describes the architecture and its invariants. Known
> weaknesses in this area are tracked in the private threat model, not here, because this
> repository is public. Absence of a concern from this page does not mean none exists.

---

## There is no AuthContext

Session state lives as local state in `RootNavigator`. There is no context exposing the
current user.

The consequence is concrete: **dozens of call sites independently call `supabase.auth.getUser()`**
to re-derive the current user id — screens, cards, sheets, the floating player. That is a
network round trip unless cached, repeated across the app.

A context exposing `{ session, userId }` would remove all of them. This is recorded debt, not
a design choice — it accumulated.

---

## The session gate is six-state, not two

`RootNavigator` does not simply branch on signed-in. It resolves six states in order:

| State | Condition | Renders |
|---|---|---|
| **Splash** | still loading, or signed in but any onboarding status unknown | Splash overlay |
| **Password recovery** | arrived via a recovery link | Reset-password screen |
| **Needs terms** | signed in, current `TERMS_VERSION` not accepted (new user, or a re-accept) | Terms screen |
| **Needs username** | signed in, username not yet claimed | Choose-username screen |
| **Needs guide** | signed in, `profiles.guide_seen_at` is null | Photo step (AddPhotoScreen, once; skippable), then the first-run guide (6 cards, one of them a required pick-three-songs step) |
| **App** | otherwise | Full provider stack and the navigator |

The ordering matters. A user arriving on a recovery link while signed in must reach the reset
screen, not the app; agreeing to the terms comes before choosing an identity; and the guide is
the last thing before Home, so it explains an app the user is about to enter, not one they are
still being admitted to.

The guide gate is once per **account**, not per device: finishing stamps `guide_seen_at`
(owner-only under `profiles_update_own`). The first run cannot be skipped (2026-10-18): it has
no Skip, and its pick step reposts three songs the new user chooses (`PickThree.tsx`,
`pickSongs.ts`) before Next comes back. The stamp is also written the moment those reposts
land, so an app closed on the last card never asks for — and reposts — three more songs. The migration that added the column
stamped every pre-existing account; on 2026-09-30, by product decision, those stamps were
cleared again in production so every existing account gets the tour once on its next open. Settings has a
"Replay the guide" row (`FirstRunGuide` route) for anyone who wants it back. The stamp is
written *after* the gate is dropped — a slow network must never hold a new user on the last
card; the worst case of a failed write is one more tour on another device.

The photo step ("Add your face", 2026-10-19) rides the guide gate: it shows first, for the
same accounts, and is remembered per device (`livil.photoStepDone.v1.<userId>`) — an account
whose photo is already an uploaded one (`isUploadedAvatar`) skips it on any device, so closing
the app between the photo and the guide reopens on the guide. It always starts empty: a Google
photo copied by `handle_new_user` is not offered, the person is asked.

Email sign-up confirmation links go to livil-music.com/confirm (`docs/confirm.html`), not to
Supabase's `/auth/v1/verify`: the "Confirm signup" template (`supabase/templates/confirm-signup.html`,
pasted into the dashboard) links there with `{{ .TokenHash }}`; the page verifies it and opens
`livil://auth#access_token=…` — the fragment shape every shipped app already handles.

A sponsor signs up on the website, so the same template gives them a code instead (`sponsor_sign_up` in
the login's metadata) and `web/src/sponsor/EmailCheck.tsx` checks it on the email field. That signs them
in, so the login starts with a random password, and `sponsor_needs_password` stays set until they choose one.

The guide is kept from going stale by CI, not by memory: `src/components/guide/coverage.json`
maps each card to the files it depicts, and `scripts/check-guide-drift.mjs` (job
`guide-drift`) fails a change that touches one of those files unless the guide changed too or
the PR body carries `Guide: reviewed`. A unit test pins the manifest's keys to the card list, so
a card cannot be added without coverage.

### The onboarding gates currently fail open

If the username-status lookup throws — offline, transient server error — the gate resolves to
"does not need username" and the user enters the app un-onboarded. The guide gate fails the
same way on purpose (`getGuideSeen` → treated as seen): a returning user must never be shown
the tour again because their network blipped, and the tour is replayable from Settings.

This is **low severity because the real enforcement is server-side**: username claiming is a
database function, and a trigger makes the username immutable once set. The client gate is a
routing convenience, not the control. But it does produce users in a half-onboarded state, and
the failure direction is the wrong one.

---

## Session lifecycle

```
getSession()
  → supabase.realtime.setAuth(token)      ← REQUIRED, see below
  → register push device
  → resolve onboarding status
  → clear splash

onAuthStateChange
  → setAuth(token) again, every event
  → SIGNED_IN   : guarded so token refresh does not re-run onboarding
  → SIGNED_OUT  : clear message cache, unregister push device, reset gates
```

Client configuration: sessions persist to AsyncStorage, tokens auto-refresh, and URL session
detection is off (correct for React Native).

**Two non-obvious requirements:**

1. **`realtime.setAuth` must be called on every auth event.** Without a fresh JWT, realtime
   subscriptions gated by row-level security are dropped **silently**. See
   [realtime.md](realtime.md).
2. **Sign-out must clear the message cache.** The cache is not keyed by user, so skipping this
   leaks one user's inbox to the next user on the same device.

---

## Sign-in paths

| Path | Notes |
|---|---|
| **Email + password** | Also accepts a username, resolved to an email server-side first |
| **Google** | Browser-based OAuth via the system browser, returning through the app's URL scheme |
| **Apple — iPhone** | Native sheet → identity token with audience `com.livil` (the bundle id) → `signInWithIdToken`. iOS only (`src/services/appleAuth.ts`) |
| **Apple — web** | Sign in with Apple JS popup → identity token with audience `com.livil.web` (a Services ID) → `signInWithIdToken` (`web/src/auth/appleId.ts`, `signIn.ts`) |
| **Password reset** | Emailed recovery link → recovery gate → set new password |

### Sign in with Apple: one account across iPhone and web

Both Apple paths verify a token against Apple's public keys; neither uses Apple's OAuth
redirect, so **there is no `.p8` client secret to configure or rotate**. The web uses the JS
popup rather than `signInWithOAuth` for exactly that reason — Apple caps that secret at six
months, and an unrotated one silently ends web Apple sign-in. The popup is also the only
web flow in which Apple shares the person's name. Its costs: it cannot run on localhost
(Apple accepts only registered https return URLs, so the first real test is production),
and it loads Apple's script, which is confined to the signed-out screen — any sign-in on a
page that loaded it (password, another tab, or Apple itself once the one-time name is saved)
reloads the page, so the script is never resident in the dashboard.

Invariants, all outside the repository:

- **Supabase → Auth → Providers → Apple → Client IDs lists both `com.livil` and
  `com.livil.web`.** Supabase rejects a token whose audience is not listed. Removing
  `com.livil`, or switching the provider off, locks out every iPhone Apple account; removing
  `com.livil.web` breaks only the web button.
- **The `com.livil.web` Services ID is grouped under the `com.livil` App ID**, with domain
  `livil-music.com` and return URL `https://livil-music.com/studio/` (what
  `studioUrl('/')` produces; it must match exactly). Apple's `sub` — the id Supabase keys an
  Apple identity on — is team-scoped, so the same Apple ID is the same `auth.users` row, the
  same profile and the same relay address on both clients.
- **Nonce:** Apple receives the SHA-256 of a random nonce and copies it into the token;
  Supabase receives the raw value and hashes it before comparing. Same on both clients.

"Hide My Email" accounts have no Livil password and a `@privaterelay.appleid.com` address,
so the Apple button is their only way in on the web. Their name arrives once, on the first
authorization for Livil on either client; both clients seed it into a profile that has not
yet claimed a username, and neither lets the relay id become a display name. Livil's mail
reaches a relay address only if the sender is registered with Apple's Private Email Relay
Service (Apple Developer → Sign in with Apple for Email Communication).

Two deliberate anti-enumeration behaviours, worth preserving:

- Username sign-in reuses the **wrong-password** wording when the username does not exist, so
  the response does not reveal which usernames are registered.
- Sign-up handles the provider's deliberately ambiguous response for an already-registered
  address rather than reporting "this email exists."

### A known inconsistency

The Supabase client is configured for **implicit** flow, while the deep-link handler contains a
**PKCE** code-exchange branch. Under implicit flow no code verifier is stored, so that branch
cannot succeed — the fragment-token branch is what actually runs.

Either the code path is dead, or Google sign-in does not work the way the code suggests.
**This has not been resolved and should be**, since PKCE is also the more appropriate choice
for a mobile client. Recorded in the debt register.

---

## Deep links

There is **no `linking` config** on the navigator. Deep links are handled manually: the app
listens for its custom scheme and inspects the URL for an auth code, tokens, or a recovery
marker.

The scheme is registered as browsable in the Android manifest, which means **any web page can
open it**. Everything arriving through that channel is untrusted input from outside the app
and must be treated as data, never as authority (Constitution P19).

**Rules for anyone touching this code:**

- Never log the full deep-link URL. It can carry credentials into the device log.
- Never adopt a session from link-supplied material without validating it.
- Widening what the handler accepts is a security change, not a convenience change, and needs
  security review.

Push-notification navigation is a **separate** path — it goes through a navigation-ready queue
because the navigator may not exist yet when a cold-start tap arrives.

---

## Identity model

- **Username is claimed once and is then permanent**, enforced by a database trigger rather
  than by the client. Users arriving via OAuth without a username are gated until they claim one.
- Private profile fields (date of birth, phone) live in a **separate table** from the public
  profile, so ordinary profile reads cannot expose them.
- **A device token is bound to a `(user, device)` pair** and unregistered on sign-out.

## Related

- [../security/model.md](../security/model.md) — authorization, the perimeter
- [realtime.md](realtime.md) — why the JWT must reach the realtime client
- [backend.md](backend.md) — the service layer
- 🔒 Known weaknesses: private threat model
