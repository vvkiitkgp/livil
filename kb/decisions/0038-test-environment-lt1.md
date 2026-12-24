---
tier: 4
owner: chief-architect
consumers: [ALL]
last_verified: 2026-12-24
verify_every: 9999d
verified_by: manual
visibility: public
supersedes: []
related_adrs: [ADR-0004, ADR-0015]
---

# ADR-0038 — Develop in a disposable Supabase project (`lt1`) and release features behind flags

| | |
|---|---|
| **Status** | **Proposed**, awaiting human ratification. The hosted trial passed on 2026-12-24 (all 182 migrations). The script, the dev switch, the LT1 page, the agent rules, the connector prompt and the flags exist |
| **Date** | 2026-12-24 |
| **Domain** | platform |
| **Decided by** | Board debate: principal-data, principal-security, principal-platform, principal-client, plus the adversarial-critic. Not routed: realtime (push and jam matter only as configuration here), playback (untouched). The chief-architect ran triage but could not dispatch agents, so the main session ran the rounds and wrote this synthesis. **Decisions 3, 5, 8 and 11 were changed or added after the debate**, on the owner's direction that everything is developed in `lt1` and every feature ships behind a flag; the Board has not reviewed them |

---

## Context

Every backend change goes straight to production. An outside contributor also needs somewhere to build a
recommendation engine without production access. The owner is one front-end developer, so recurring work is the main cost.

Measured on 2026-12-24:

- 223 merges since 2026-08-14: 127 client only, 51 backend and client, 12 backend only, 33 docs or CI. **28% touch the
  backend.** It is bursty: 41 of those 63 were in October, and the last was on 2026-11-21.
- 18 of 56 merges containing a migration also changed `web/` or `shared/`, and web deploys on merge.
- All 182 migrations replay cleanly on a bare Postgres 16 with CI's shims. **A plain replay leaves `authenticated` unable
  to read 62 of 68 tables**, because old migrations relied on automatic grants. Setting default privileges before the
  replay, and revoking them before the first migration after 2026-10-30, fixes that locally.
- Four timestamps are shared by two migration files each, and production's migration history holds 82 rows. The Supabase
  CLI's history (`db push`, branching) therefore cannot be trusted here.
- Two migrations write the production URL into rows (`push_config`, `chat_media_config`), which scheduled jobs then call.
- The sign-up trigger on `auth.users` is in no migration. Both seed files are unusable.

## Decision

1. **`lt1` is one Free-plan project under a separate Supabase login.** It is disposable and holds no production data, no
   shared secret, and no FCM, Resend or GitHub token.
2. **One script, `scripts/lt1.sh` (`reset`, `apply`, `status`).** It accepts only the `lt1` ref, refuses the production ref,
   and requires a marker row pasted by hand once. It replays with `psql`, tracked by filename. Scheduled jobs are
   stopped and environment rows repointed *as each file lands*, not at the end.
3. **`lt1` is the owner's everyday backend.** `apply` adds whatever files it is missing; `reset` rebuilds it when it is
   messy or a migration was edited. Both are run by hand: there is no apply on push, no daily run and no required check.
4. **Additive changes: CI → `lt1` → production → merge in the same sitting → parity green → app release.** Production goes
   before the merge because web deploys on merge. What is applied is the file in the approved PR, after security review.
   Removals and tightened rules wait for old app versions, using `supabase/held-migrations.txt`.
5. **Dev builds use `lt1` by default; `npm run start:prod` opts in to production.** The choice exists only when `__DEV__`
   is true, with a visible pill and a separate login and inbox cache per backend. A misconfigured `lt1` crashes and never
   falls back. Release bundles always use production.
6. **Every change states a verdict:** `Env: BOTH | PROD ONLY | LT1 ONLY | NONE`, a reason, and the state of each side.
   Whatever `lt1` could not exercise is named, e.g. "deployed, delivery NOT tested".
7. **A committed `.claude/settings.json` makes production writes through the Supabase connector ask every time.** Without
   it, an agent told to "apply this to lt1" holds one tool, and that tool points at production.
8. **`lt1` is shared by the whole team, on the owner's direction.** Contributors join its Supabase organisation as Developers.
   That organisation holds no production project. They run the same script, and `reset` lists other people's files before it
   wipes them. Contributors outside the owner's account still work from a fork: a branch pushed into this repository could
   change a workflow and read the production secrets.
9. **CI gains pgvector and Postgres 17 before the recommendation PR**, whose migration would otherwise fail the replay.
10. **Step one is a trial on the hosted project**: replay, sign-up trigger, storage policies, API key format, reset. If it
    fails, this decision reopens.
11. **Every new user-visible feature ships behind a flag that is off in production**, and is turned on after the app
    release that contains it is live. See below.
12. **Test people and songs are managed on a web page, `/studio/lt1`**, by two logins (the owner's and the
    collaborator's). Its functions and storage policy are created by `scripts/lt1-page.sql`, never by a migration, so they
    cannot exist in production. `reset` keeps people and songs, and rebuilds everything else.

`lt1` complements the production compatibility rules in `CLAUDE.md`. It replaces none of them.

### Feature flags

Extends `app_switches` (ADR-0027), which already holds two live switches. Its existing functions stay unchanged, because
shipped apps call them.

- Each flag gains an **audience** (`off`, `testers`, `everyone`; stored as `enabled` plus `testers_only`) and a **minimum app build** per platform. One new function
  returns the flags that are on for the caller, so a new flag needs a row and not a new function.
- One flag covers the app, the web and the backend. **Hiding a button is not enforcement**: any new write path checks the
  flag on the server too, as `posts_spotify_switch_guard` does.
- The app and web keep the last known answer. With none, or if the function is missing, a flag reads as **off**.
- New flags are on in `lt1` and `off` in production. The row is part of the feature's migration, always as `off`;
  the `lt1` script turns it on there.
- Turning on: app release live → `testers` → check on the store build → `everyone`. Turning off needs no release.
- **A flag does not protect a migration, an access rule or a changed existing function.** Those are live for every
  installed app the moment they are applied, so the compatibility rules still apply in full. Native code cannot be
  switched off either, only the entry point to it.
- No flag for bug fixes, copy or styling. A risky rewrite of an existing screen does get one.
- Two weeks after `everyone`, the flag's code is removed. **Its row stays on**, because installed apps still ask for it.
- App Review guideline 2.3.1 forbids hidden or dormant features, so a flagged feature is named in the review notes with a
  way for the reviewer to reach it.

### Verdict by change type

| Change | Verdict | Note |
|---|---|---|
| Migration, access rule, storage rule, extension | BOTH | `lt1` first |
| Edge function | BOTH | Its migration first. Say what missing secrets left untested |
| Feature flag | BOTH | On in `lt1`; off in production until the release is live |
| Scheduled job, configuration row | BOTH | Values may differ; never copy a production URL |
| Secret, dashboard setting | BOTH | Entered twice. Omit the secret on `lt1` until it is needed |
| Third-party service | BOTH | A separate key with a spending cap |
| Fix to real users' data | PROD ONLY | Rehearse a destructive one on made-up rows |
| GitHub workflow | PROD ONLY | |
| Held migration | BOTH | `lt1` now, production when released |
| Urgent fix | BOTH | Production may go first |
| Rollback | BOTH | A new forward migration |
| Web, mobile JS, native | NONE | Say so if it depends on a backend change |
| Test data, experiments | LT1 ONLY | |

## Alternatives considered

| Alternative | Why rejected |
|---|---|
| Supabase branching | Follows the broken migration history, and sits in the production organisation |
| Local Supabase stack | No pause, no cost and easy resets, but needs Docker, awkward phone networking, and cannot be shared with the contributor. The strongest fallback if the hosted trial fails |
| A separate test project per contributor | Protects each person from the others' resets, but nobody sees anyone else's work, which is what `lt1` is for (decision 8) |
| Dev builds default to production | The debate's choice: 57% of merges are client only and want a real feed. The owner chose `lt1` for all development |
| A hosted flag service | Another vendor, SDK and set of keys for a job one existing table can do |
| GitHub workflow that applies to `lt1` on push and daily | Routine red runs teach people to ignore red. One command does the same when needed |
| Vercel previews on `lt1` | Break whenever `lt1` is paused or carries experiments. `web/.env.local` covers it |
| A copy of production | Real people's data, and 2.6 GB of media against a 1 GB plan |
| A separate installable test app | Second app ID, Firebase entry and sign-in setup, for no present need |

## Consequences

- For changes without backend work the extra hands-on time is the flag alone. For backend work, principals estimated 3–10
  minutes more. That is unmeasured.
- Client work now sees sample data, not the real feed, so the seed has to be good enough to design against.
- Each flag is a second path through the code until it is removed. Forgotten flags are the main long-term cost.
- Likely to be caught: broken triggers and access rules, missing table grants, broken flows.
- **Not caught:** a production change that was forgotten, faults that depend on production's history (the account deletion
  bug, #368), scale, older app versions unless tested deliberately, native behaviour, push and email delivery.
- Two backends can be confused. The pill, script guards and connector prompt reduce that. Pasting SQL into the wrong
  dashboard tab remains possible.
- A paused project needs a manual restore. Production parity is briefly red if its check runs between apply and merge.
- `lib/database.types.ts` must never be generated from `lt1`.

## Dissent

- **adversarial-critic:** `lt1` will not become a habit, and should belong to the contributor while their work is active.
  Adopted in part: the contributor shares it. The owner's daily default answers the habit objection, unless
  the owner lives in `start:prod`.
- **adversarial-critic:** deny production writes through the connector outright. Adopted as "ask every time", because the
  owner relies on agents for backend work. Denying is safer.
- **principal-security:** apply to production only from merged `main`. Not adopted, because web would deploy against a
  schema that does not exist yet.
- **principal-platform:** a GitHub workflow in v1, so cloud agents can apply to `lt1`. Deferred.

## Revisit when

- The hosted trial fails.
- The owner finds themselves mostly on `start:prod`: the default is then theatre, and production should be the default again.
- More than ten flags are live at once: stop and clean up.
- Cloud agents need to apply to `lt1`: add the workflow, and first move production secrets into a GitHub Environment
  limited to `main`.
- `lt1` goes unused for two months: delete it.
