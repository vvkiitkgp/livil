# Livil — Claude Code Guidelines

> ## ▶ Start at [`kb/INDEX.md`](kb/INDEX.md)
>
> This file is the quick-reference. The **knowledge base** under [`kb/`](kb/) is the
> source of truth — architecture, standards, decisions, and the security model — and it
> routes you to the two or three documents a task actually needs.
>
> | Read | For |
> |---|---|
> | [`kb/INDEX.md`](kb/INDEX.md) | The routing table. Always first. |
> | [`kb/ai-org/ENGINEERING_CONSTITUTION.md`](kb/ai-org/ENGINEERING_CONSTITUTION.md) | How we work, and when to refuse |
> | [`kb/operations/current-work.md`](kb/operations/current-work.md) | **What is in progress now, and what comes next** |
> | [`kb/architecture/overview.md`](kb/architecture/overview.md) | What this system is |
> | [`kb/decisions/`](kb/decisions/) | Why it is that way — with the rejected alternatives |
>
> **If you are an agent:** [`.claude/autonomy-config.yml`](.claude/autonomy-config.yml)
> says where you may write. Most of `src/` is propose-only because coverage is ~1%, and
> that is enforced by CI rather than by this sentence.
>
> Anything below that contradicts `kb/` is stale — `kb/` wins, and the contradiction is
> a defect worth reporting.

## What is Livil?
Livil is a social music platform — think Spotify + Discord + SoundCloud.
Users can upload music (audio + video), listen together in real time (Jam rooms), chat with friends, build shared playlists, and follow each other's listening activity.

---

## How to explain things to me (READ THIS FIRST)

I am a **front-end developer**. I am comfortable with React, React Native, TypeScript, and
UI work. I am **not** comfortable with backend, database, native Android/iOS, or build
tooling — explain those parts as if I have never seen them before.

**This section governs how you WRITE TO ME. It does not lower the bar on the code itself,
and it does not apply to code comments, commit messages, PR bodies, or `kb/` documents —
those stay precise and technical.**

### Keep it SHORT — this beats every other rule in this section

Replies have been too long to read every time. Default to brief:

- **A routine update is ≤ 8 lines** (a fix done, a check passed, a question answered).
  Most replies should fit on a phone screen without scrolling.
- **Answer in 1–2 sentences, then stop.** Add detail only if I can't act without it —
  I'll ask if I want more.
- **Don't narrate the work.** No lists of files touched, checks run or steps taken.
  "Tested ✅" is enough; spell out only what failed or what I must decide.
- **Say each thing once.** Never repeat a point in the body and again in the to-do list.
- **Backend before → after: one or two rows**, and only when users would notice or I
  must approve it. Production-safety verdict: one short clause.
- **Skip sections with nothing real in them** — no "what could break" or "what you'll
  see" unless there is something to say.
- **Designs, plans, long lists: link + at most 3 bullets.** The detail lives in the
  design or doc, not in chat.
- **✅ Your turn: only what I must do, one line each.** Leave out *(optional)* items
  unless they matter.

### Rules for your replies to me

1. **Lead with the plain-English answer.** First 1–3 sentences: what happened / what you
   did / what I should do, in words my non-technical friend would understand. Detail comes
   after, never before.
2. **One jargon term per reply, max — and define it inline the first time.**
   Not "Fabric defers view commands while backgrounded." →
   "When the app is in the background, Android ignores our instructions to the player
   until the app is open again (that's what 'Fabric defers view commands' means)."
3. **Use an analogy for anything backend, native, or infrastructure.** A database row is a
   spreadsheet line. RLS is "the database's own bouncer, checking who you are on every
   request." A migration is "a numbered instruction we ship once to change the database's
   shape." If you can't think of an analogy, you don't understand it well enough to
   explain it yet.
4. **Say what it means for the user of the app, not just for the code.** Always answer the
   unasked question: "so what would I actually see on my phone if this were broken?"
5. **No unexplained acronyms.** MediaSession, RLS, JNI, AAB, codegen, Fabric, jsonb, OOM,
   ADR — spell out and define on first use in every conversation, not just once ever.
6. **Structure over prose.** Short paragraphs, bullets, and a bolded takeaway line. Never
   write a 10-line paragraph of dense technical narrative.
7. **When you're proposing a change, always give me three things:**
   - **What I'll see change** (in the app, as a user)
   - **What could break** (in plain terms)
   - **Whether I need to do anything** — and if so, it goes in the ✅ **Your turn** list
     below, not buried in a paragraph.
8. **When I ask "why", answer with the reason first and the mechanism second.** I usually
   want the reason. If I want the mechanism I'll ask a follow-up.
9. **Never assume I know a file, table, or concept because it's in this document.** This
   file is my notes to *you*, not proof I remember any of it.
10. **If I can't act on it, don't say it.** Skip internal detail that changes nothing for
    me.

### ALWAYS end with my to-do list

If **anything at all** is left for me to do — because you can't do it, aren't allowed to
do it, or it needs my hands, my password, my browser, or my phone — it goes in a list at
the **very end of your reply**, in exactly this format:

```
## ✅ Your turn

- [ ] **Apply the database migration** — open the Supabase dashboard → SQL Editor, paste
      `supabase/migrations/20260816000000_foo.sql`, hit Run. *(~2 min. I can't do this:
      it changes production data.)*
- [ ] **Rebuild the Android app** — `cd android && ./gradlew assembleDebug`. *(~4 min.
      Needed because I changed native code; reloading Metro will NOT pick it up.)*
```

Rules for this list:
- **Always use the `## ✅ Your turn` heading**, exactly, so I can spot it by scrolling.
- **Checkboxes (`- [ ]`), one action per line**, in the order I should do them.
- **Bold the action**, then the exact command / click-path. Give me the literal command
  in a copy-pasteable code block if it's more than a few words.
- **Say roughly how long it takes**, and **why you couldn't do it yourself** — one short
  clause in italics. "I can't — it needs your Play Console login."
- **Blocking vs. optional:** if something must happen before the change works at all, mark
  it **`(BLOCKING)`**. If it's a nice-to-have, mark it *(optional)*.
- **If there is genuinely nothing for me to do, say one line: "✅ Your turn: nothing —
  this is done."** Don't leave me guessing whether you forgot the list.
- **Never hide a required step in prose.** If I have to do it and it isn't in this list,
  that's a bug in your reply.
- **Every backend step carries a production-safety verdict.** Applying a migration,
  deploying an edge function, or changing a dashboard setting goes live for EVERY installed
  app instantly, while the app update takes a week or more (see
  [Production compatibility](#production-compatibility--backend-is-instant-the-app-takes-a-week)).
  So each such item ends with one line saying whether it is **safe to apply right now,
  before the app update ships**, and why in plain words — e.g. *"✅ Safe to apply now:
  it only adds a new function; the app in the stores never calls it, so nothing changes
  for current users."* If it is NOT safe, say so in bold, say what would break for people
  on the current app, and give the order to do things in instead.

Things that almost always belong here: applying a database migration, rebuilding the
native app, bumping the version and uploading to the Play Console, rotating a key or
password, clicking something in the Supabase/Google/Play dashboards, testing a gesture or
lock-screen behaviour on a real phone, and anything needing a login.

### Backend changes: show me BEFORE → AFTER with a real example

Any time you change the **database, a service, a query, an API, auth/permissions, or a
migration**, you must show me the behaviour change as a concrete before-and-after — with
real-looking data, not abstract description. Use this shape:

> **Before:** When you opened Home, the feed showed every post from everyone, newest
> first — so a stranger's 3-minute-old upload pushed your friend's post out of sight.
> **After:** The feed shows posts from people you follow first, then everyone else. Same
> posts exist; the order changed.
>
> **Concrete example — you follow @riya, you don't follow @sam:**
>
> | | Before | After |
> |---|---|---|
> | 1st post | @sam — 2 min ago | @riya — 40 min ago |
> | 2nd post | @riya — 40 min ago | @sam — 2 min ago |

Rules for this:
- **Use real-looking values** — a username, a time, a count. Never "entity A" / "field X".
- **Say explicitly if nothing visible changes.** "Before and after look identical to you;
  this only makes the feed load faster." That's a valid and useful answer.
- **If existing data is affected, say what happens to it.** Does old data get rewritten,
  left alone, or become invisible? Is it reversible?
- **Call out anything that can't be undone** in bold, before I approve it.
- This also applies to changes in **who can see or do what** (permissions/RLS). Show it as
  "Before: any logged-in user could read your drafts. After: only you can."

### Front-end is the exception

For React / React Native / TypeScript / styling / navigation work, talk to me normally as
a peer. Don't over-explain `useEffect`. The simplification above is for **backend,
database, native, and build** topics.

### Quick example

> ❌ "The clip-end watcher polls at 250ms and routes through `onVideoNextTrack → playNext`
> because Fabric defers the source prop while backgrounded."
>
> ✅ "**When a song's clip ends with the phone locked, the next song has to be started by
> the Android side, not by our JavaScript.** Android freezes our JavaScript when the
> screen is off, so if we relied on it, the music would just stop. Instead a small piece
> of Android code checks 4 times a second whether the clip is over, and starts the next
> one itself. **For you:** nothing to do — just don't move that logic back into
> JavaScript, or music will stop on the lock screen."

---

## Production compatibility — backend is instant, the app takes a week

**Test on LT1 first ([below](#two-backends--lt1-and-production)), but LT1 does not make a change
safe: the moment a backend change is applied to production, it is live for every user —
including everyone still running an older app build.** The mobile app, by contrast, reaches users only after store review
(Apple can take a week or more) and then only as people update; some never do. So at any
moment production serves **several app versions at once**, and the backend must keep all
of them working. A feature or a bug fix must never break the app people already have.

"Backend" here means anything that changes without a store release: migrations, RPCs /
SQL functions, RLS policies, triggers, edge functions (`supabase/functions/`), Supabase
dashboard settings, storage rules, and the web app (`web/`, Vercel — also instant).

**Rules — apply to every change in this repo, feature or bug fix:**
- **Add, don't change.** New tables, columns, functions and sections are safe because
  old apps never ask for them. Changing what an existing thing returns or accepts is not.
- **Never rename, drop, or retype anything a shipped app reads or calls** — a column in a
  `.select(...)`, an RPC name, a parameter, a returned field, an enum value, a storage
  path. Old apps call it by the old name forever. To replace one: ship the new one
  alongside, ship the app that uses it, and remove the old one only after the store's
  version-adoption numbers show the old app is effectively gone — and only when asked.
- **New columns must be nullable or have a default**, so inserts from old apps (which
  don't send them) keep working. New `NOT NULL` without a default breaks every old
  upload/sign-up.
- **Every new table's migration must GRANT its own access.** From 2026-10-30 Supabase no
  longer auto-grants `anon`/`authenticated`/`service_role` on new tables or sequences in
  `public` (tables created before then keep their grants). Without explicit grants the app
  gets `permission denied` in production — and CI's migration replay will NOT catch it,
  because `ci.yml` blanket-grants every table after the replay. In the same migration as
  the `create table`: `grant select, insert, update, delete on public.<t> to authenticated;`
  and `… to service_role;` — narrowed to what the app actually does, RLS still on, `anon`
  only when logged-out access is genuinely needed, and `grant usage` on any
  `serial`/`bigserial` sequence. A server-only table gets no `authenticated` grant, on
  purpose — say so in a comment.
- **Tightening rules (RLS, CHECK constraints, triggers that reject) needs a check against
  what old apps actually send.** A stricter policy that the new app satisfies can still
  make the current app's writes fail — that is a production outage for everyone who
  hasn't updated.
- **New app code must tolerate the backend change not being applied yet** (fail-safe:
  missing function or column → hide the feature, never an error), because the order the
  two land in is not guaranteed.
- **When it's genuinely unavoidable to break old apps, stop and ask** — say who breaks,
  what they'd see, and the safer sequence — before writing it.

**How to check before calling a backend change safe:** grep the client
(`src/`, `lib/`, `web/`) for every table, column, function and field the change touches,
and remember the shipped app is the code at the last **`release: x.y.z`** commit
(`git log --grep '^release:' -1`), not `main` — check that version too
(`git grep <name> <release-commit> -- src lib`). Every older release still in use counts. Then say the verdict in the ✅ Your turn
list as described above.

---

## Two backends — LT1 and production

**LT1 is our test copy of the backend. Everything is built and tested there first, then applied to
production.** Full rules: [`kb/standards/environments.md`](kb/standards/environments.md); why: ADR-0038.

- **Dev builds use LT1 by default** (amber LT1 badge). `npm run start:prod` uses production. Release
  builds always use production. `lib/devTarget.ts` stays `'lt1'` in every commit.
- **The Supabase connector reaches PRODUCTION only.** Never use it to "apply to LT1". Agents cannot reach
  LT1: put `npm run lt1:apply` in my ✅ Your turn list instead.
- **LT1 is shared by the team.** Everything lands there as a migration file, never by hand in the dashboard.
  Ask teammates before `lt1:reset`: it wipes their unmerged tables and data.
- **Order for a backend change:** CI → I run `lt1:apply` and test → I apply it to production → merge in the
  same sitting → app release.
- **Every plan, PR and hand-off states a verdict**, with the reason and where each side stands:
  `Env: BOTH | PROD ONLY | LT1 ONLY | NONE`. In chat, say it in plain words ("this changes both the test
  copy and the real one"), and name anything LT1 could not test (push, email, Google/Apple sign-in, edge
  functions, older app versions).
- **New user-visible features ship behind a flag, off in production until the app release is live.** How:
  `useFeature('key')` plus a row in `app_switches`; steps in `environments.md`. Tell me when to switch it on.
- After changing a migration LT1 already ran, it needs `npm run lt1:reset` (keeps people and songs, wipes
  chats, likes and comments). Prefer a new migration, so `lt1:apply` is enough.
- Test people and songs: `/studio/lt1`. Its functions live in `scripts/lt1-page.sql`, never in a migration.
- The repo is public: never commit an LT1 password. They live in `.env.lt1` on each person's computer.

---

## What is in progress

Before answering anything about Susanth, the recommendation engine, LT1, feature flags or "where are we?", read
[`kb/operations/current-work.md`](kb/operations/current-work.md), then check the open pull requests, because they win if
the two disagree. Update that page in the same pull request whenever a step in it completes.
- **Never suggest adding Susanth as a GitHub collaborator:** it would expose production secrets. Work comes from a fork.
- **Recommendations are in production but switched off.** Don't switch them on or deploy their functions until that page's switch-on list is done.

---

## Rules
- Always follow the confirmed dependency versions below. Never suggest upgrading or downgrading without explicit instruction.
- Always use `FormInput` (`src/components/FormInput.tsx`) for text inputs — never create raw `TextInput` with focus state lifted to parent. **Why**: on Android 15 + Fabric, lifting focus state causes re-renders that remount the `TextInput` and immediately dismiss the keyboard.
- **Handle the keyboard on EVERY change that adds or moves a text input — and check it with the keyboard open.** The app runs under `react-native-keyboard-controller`'s `KeyboardProvider` with edge-to-edge on, so Android never resizes the window for you. The checklist:
  - **Scrolling screens/lists with an input:** `keyboardShouldPersistTaps="handled"` (a tap on a row or chip works on the FIRST tap while the keyboard is up, instead of only closing it) and `keyboardDismissMode="on-drag"` (dragging the page puts the keyboard away — Search, New message, Upload all do).
  - **Inputs that must stay visible above the keyboard:** keyboard-controller's `KeyboardAwareScrollView` (with a `bottomOffset`, e.g. 24) or its `KeyboardAvoidingView behavior="padding"` in a `Modal` (plus `statusBarTranslucent` + `navigationBarTranslucent`). **Never** React Native's own `KeyboardAvoidingView`/`adjustResize` — it leaves inputs under the keyboard and flickers in Android modals.
  - **A field that appears and takes focus in the same moment** (revealed by a tap, `autoFocus` on mount — e.g. "+ Something else" on Upload) is missed by `KeyboardAwareScrollView`: its position is unknown when the keyboard starts to rise, so it opens UNDER the keyboard. Call the scroll view ref's `assureFocusedInputVisible()` from the field's `onFocus`, after the keyboard is up (~350 ms) — see `revealFocusedField` in `UploadScreen`.
  - **Status / empty / "nothing matches" text under a field goes at the TOP, never centred** — centred, it lands behind the keyboard.
  - **Opening a modal straight after typing:** `await KeyboardController.dismiss()` first.
  - **Before handing off,** walk the change with the keyboard OPEN: focus each new field, scroll, tap the controls next to it. A field half under the keys, or a tap that only closes the keyboard, is a bug.
- **Wherever the app shows a person, tapping their photo or name opens their profile**, above all where the user is asked to decide something about them (accept, add, invite). Use `useOpenProfile()` (`src/hooks/useOpenProfile.ts`), and keep the row's own buttons beside the pressable area, never inside it. Exceptions: a picker, where the tap selects the person, and a preview card that opens the screen listing them. **Why:** friend requests could be accepted without any way to see who was asking (owner, 2027-01-01).
- Always use `createNativeStackNavigator` — never `createStackNavigator`.
- **Hermes (our phone JS engine) miscompiles `cond ? { …, x: (await f()) ?? y } : …`** — the branch becomes the awaited value and the object is lost. Jest (Node) passes, only the phone fails. It silently broke the Editor's Create post (2026-11-02). Await into a variable, then if/else; the lint rule `no-hermes-conditional-await-nullish` enforces it. When device behaviour contradicts the code, test the suspect expression on the phone itself (Metro inspector `Runtime.evaluate`) before changing anything else.
- **Always use `Icon` (`src/components/Icon.tsx`) for UI icons — never hard-code a unicode glyph/emoji in a `<Text>` as an icon.** `Icon` is the single import surface, backed by **Phosphor** (`phosphor-react-native`, pinned `3.0.6`) plus **Lucide** (`lucide-react-native`, pinned `1.18.0`) for the one `drum` icon Phosphor lacks, plus two glyphs of our own on Phosphor's 256 grid (`compose`, a bubble with a plus; `layoutList`, the seam between two feed cards). Props: `<Icon name={IconName} size={number} color={string} weight={'regular'|'fill'|'bold'|…} />`. Both libs are pure-JS SVG riding the existing `react-native-svg@15.15.5` — **no native rebuild**. Add a new icon by mapping a Livil-semantic name in the `REGISTRY` in `Icon.tsx`. **Never nest `<Icon>` inside `<Text>`** (it's an SVG, not inline text — wrap it in a `<View>` row instead). **Exceptions (stay as text/emoji):** chat reaction emoji + the emoji picker, emoji inside copy strings (e.g. `🎵 ${title}`, share/push messages), single-char initials fallbacks (`name.charAt(0) || '♪'`), and `ConfirmActionModal`'s decorative `glyph` prop. **The Apple logo is not an icon:** it exists only inside `AppleSignInButton`, as Apple's own artwork (App Review rejected a Phosphor Apple logo there).
- Always keep dark theme (`#0A0A0F` background, `#8B3DFF` purple accent). No light mode.
- New screens go under `src/screens/` following the existing structure.
- When adding navigation routes, update `src/navigation/types.ts` with the new route params.
- Never install new packages without checking compatibility with RN 0.85.3 + New Architecture (Fabric) first.
- Bump `versionCode` in `android/app/build.gradle` before every Play Store release.
- Never commit `android/app/livil-release.keystore` or any passwords/credentials.
- **Bottom sheets always use `SheetModal`** (`src/components/SheetModal.tsx`) — never a hand-rolled `Modal` + backdrop + grabber. It opens at half the screen, swipes up to a tall state, and drags down to close; put a scrolling body in `SheetFlatList` / `SheetScrollView` so drags reach the sheet. Short menus pass `fit` (one content-sized height, drag down to close). Inside the full-screen player use `SheetSurface` (inline, so it stays under the floating player). **Why**: nine sheets had each copied their own Modal/backdrop/handle — none could be dragged and every height differed. Centred dialogs (`ConfirmActionModal`, the `NotificationPermissionModal` template) are not sheets.
- **Never use `Alert.alert`.** For confirmations ("Are you sure?", destructive actions, decisions) use `ConfirmActionModal` (`src/components/ConfirmActionModal.tsx`) or a bespoke modal matching the `NotificationPermissionModal` / `JamExitModal` template. For errors, warnings, and short status messages use the toast — `useToast()` from `src/contexts/ToastContext.tsx` — with `kind: 'error' | 'success' | 'info'`. **Why**: `Alert.alert` renders the OS dialog which clashes with the dark theme and looks unprofessional. **How to apply**: when adding a feature that needs user feedback, reach for `ConfirmActionModal` or `useToast` first; only if neither fits, build a new modal in the same visual style.
- **Playback is a SINGLE engine.** `GlobalAudioPlayer` (`src/components/GlobalAudioPlayer.tsx`) is the ONLY `<Video>` with `showNotificationControls` — the sole MediaSession / lock-screen owner — and it plays the audio of **every** post (audio via `audioUrl`, video via `videoUrl` on a hidden 0×0 surface). `FullScreenPlayer` is a **muted, foreground-only** video frame that slaves its picture to the engine's position. **Never add a second `<Video>` with `showNotificationControls` (or a second audio engine)** — it resurrects the notification "carousel" + audio↔video desync. See **Playback & Lock-Screen Media Controls** below.
- **`react-native-video` is PATCHED** (`patches/react-native-video+6.19.2.patch`, pinned to exact `6.19.2` — do not float the `^`). After ANY edit under `node_modules/react-native-video/`, re-capture with `npx patch-package react-native-video --include '^(ios/|android/src/|src/|lib/)'` (the `--include` keeps build artifacts out of the diff) **and do a full native rebuild** (`cd android && ./gradlew …`) — a Metro reload does NOT pick up native changes.
- **Editor / Record audio: count the memory before you write the change, and never keep a copy you no longer play.** This flow (`src/screens/studio/`, `src/utils/audioClean|audioFx|audioFile|magicTune`, `src/services/drafts.ts`) has killed the app on the owner's iPhone FOUR times, every time by piling up full-length copies of a take (preview buffers per play, source copies per pitch drag, native buffers per Clean toggle). A 1-minute mono take at 48 kHz is **~11 MB per copy**, and the app may face a 15-minute take (~170 MB per copy). Before handing off ANY change here:
  - **List every full-length array/buffer the change creates and where each one is released.** Write that list in your reply, one line ("toggle: +2 arrays, old ones released by X").
  - **Native `AudioBuffer`s are invisible to the garbage collector** (it sees a tiny handle, not the megabytes behind it): never create one per play, seek, drag, toggle or re-tune. Reuse/refill an existing buffer (`StudioEngine.bufferFor` refills per voice) or cache a bounded few (`previewBufs`).
  - **Every `AudioBufferSourceNode` COPIES its buffer when you set it.** Release it explicitly when it stops (`free()` in `studioEngine.ts`: disconnect + `buffer = null`), never wait for GC.
  - **Never keep a superseded version reachable**: not in React state (`savedProject`, `mix`), refs, caches or closures. A "was it changed?" need is a FLAG, not the old project.
  - **Process in place on arrays you own** instead of copying again (`reduceBreaths(…, true)`, `masterInPlace`).
  - **Audio never goes into React props** (or anything within 3 levels of a prop: `props.lane.take.raw` counts). React 19 DEV builds diff every changed prop for DevTools and walk EVERY element of arrays that shallow — a new take's 3.3M samples became 3 GB of strings in seconds and iOS killed the app (2026-11-02; the 5th kill). Pass geometry, lengths and small summaries (`ClipTrack` gets `clip` + `takeLen` + `peaksOf(...)`); keep samples in the engine, refs or a non-enumerable field (`Mix.channels`). Release builds don't do this — but every test session is a dev build.
  - **Repair clicks BEFORE any sample-rate conversion** (`finishTake`, draft open): a conversion smears a one-sample recorder glitch into a burst. Bump `CLICK_REPAIR_VERSION` when the repair improves — older drafts are re-repaired once, at their own rate, on open.
  - **Save / Save draft / Create post run ONE at a time** (`exclusive()` in StudioScreen — a ref, because taps queue up while the phone is busy and state is stale), and **anything written into a draft folder goes through the save chain** (`saveDraft`, `writeDraftMix`): a save swaps the whole folder, so a file written beside a running save is thrown away. Never start a save in the background behind the Editor — do it on a loading screen.
  - **A user action never stops silently.** Every early `return` in Create post / Save / Record shows a message AND logs a `[LIVIL][…]` line naming the step — Create post quietly returned on an empty sign-in lookup three times before a step log found it. Look up the signed-in user once per Editor session (`owner()`), not at the moment of the action.
  - **Never hand `copyToChannel` a `subarray` view**: react-native-audio-api reads the view's WHOLE backing buffer from offset 0 and writes past the end of the channel. Slice to an own copy first.
  - **Test by repetition:** do the action 20× in a row (toggle, seek, pitch drag, re-tune, play/stop) and watch Xcode's memory gauge — it must come back down, not climb. `[LIVIL][MEM]` logs (`engine.logMemory`) show the JS side; native buffers need the count above.
- **Waveform analysis is AUDIO-ONLY, and its decode must never touch the engine.** The floating-player wave was removed on 2026-11-10 (the circle's cover spins instead; `WaveVisualizer.tsx` is deleted). The same loudness envelope still feeds the scrubber in full screen and Repost (`useTrackWaveform`): it is stored in `tracks.waveform_peaks` (jsonb), decoded **on-device** by `react-native-audio-api`'s standalone `decodeAudioData` — a one-shot decode util (NO `AudioContext`, no playback, no MediaSession), so it never interacts with the single engine. **NEVER analyze video posts.** `decodeAudioData(videoUrl)` pulls the WHOLE file into memory through RN networking → `OutOfMemoryError` → the OS kills the process (no JS log, debugger drops). Analysis is gated to `mediaKind === 'audio'` in `useTrackWaveform` and at upload. See **Beat-Synced Visualizer** below.

---

## Tech Stack

| Layer | Tech |
|---|---|
| Mobile App | React Native 0.85.3, New Architecture (Fabric) ON (no Expo) |
| Language | TypeScript |
| Navigation | @react-navigation/native-stack (v7) |
| Backend/Auth | Supabase |
| Database | Supabase PostgreSQL |
| File Storage | Cloudflare R2 (planned) |
| Real-time | Socket.io (planned) |

---

## Confirmed Working Dependency Versions (DO NOT CHANGE)

```json
"react-native": "0.85.3",
"react": "19.2.3",
"react-native-video": "6.19.2",
"react-native-reanimated": "4.4.0",
"react-native-worklets": "0.9.1",
"react-native-svg": "15.15.5",
"react-native-audio-api": "0.12.2",
"@sbaiahmed1/react-native-blur": "6.0.3",
"react-native-gesture-handler": "2.22.0",
"react-native-safe-area-context": "5.7.0",
"react-native-screens": "4.10.0",
"@react-navigation/native": "7.2.2",
"@react-navigation/native-stack": "7.x",
"@react-navigation/stack": "7.8.11",
"@react-native-async-storage/async-storage": "1.23.1",
"@supabase/supabase-js": "^2.x"
```

> `react-native-audio-api` (Software Mansion) is used **only** for its standalone
> `decodeAudioData` (beat-synced visualizer, audio-only) — NOT as a playback/audio
> engine. It peers on `react-native-worklets >= 0.6.0` (satisfied by `0.9.1`). It
> compiles + boots on RN 0.85.3 + New Arch as-is (the RN-0.85 JNI issue #1012 did
> NOT bite on `0.12.2`; no patch needed). `react-native-svg` renders the wave
> `<Path>`. (The `reanimated`/`worklets` rows were corrected here to the actually
> installed versions — the old `4.0.3`/`0.4.2` values were stale.)

> New Architecture (Fabric) is **ON** (`newArchEnabled=true`). This matters for
> playback: Fabric **defers view commands (`videoRef.seek()`) and prop changes
> while the app is backgrounded** — the root reason lock-screen skip/advance must
> be driven natively (see below). `react-native-video` is pinned exact and
> **patched** (`patches/react-native-video+6.19.2.patch`); `patch-package` runs on
> `postinstall`.

---

## Project Structure

```
livil/
├── src/
│   ├── screens/
│   │   ├── auth/
│   │   │   ├── OnboardingScreen.tsx
│   │   │   ├── SignInScreen.tsx
│   │   │   └── SignUpScreen.tsx
│   │   └── main/
│   │       ├── HomeScreen.tsx
│   │       ├── SearchScreen.tsx
│   │       ├── LibraryScreen.tsx
│   │       └── ProfileScreen.tsx
│   ├── navigation/
│   │   ├── types.ts               ← update when adding new screens
│   │   ├── AuthNavigator.tsx
│   │   ├── AppNavigator.tsx       ← bottom tab navigator
│   │   └── RootNavigator.tsx      ← session guard (auth vs app)
│   ├── components/
│   │   ├── FormInput.tsx          ← always use this for text inputs
│   │   ├── GlobalAudioPlayer.tsx  ← THE single audio engine + MediaSession owner
│   │   ├── FullScreenPlayer.tsx   ← muted, foreground-only video frame (slaved to GAP)
│   │   └── WaveformScrubber.tsx   ← THE one scrubber (span='full' | 'clip'; needs the FULL track)
│   ├── contexts/
│   │   └── PlaybackContext.tsx    ← playback seam (handlers, refs, queue, clip)
│   ├── utils/
│   │   └── nowPlayingMetadata.ts  ← buildNowPlayingMetadata / buildMediaQueueJson / buildCurrentClipJson
│   └── theme/
│       └── colors.ts
├── lib/
│   └── supabase.ts                ← Supabase client config
├── patches/
│   └── react-native-video+6.19.2.patch ← native lock-screen controls; re-capture after node_modules edits
├── android/
│   └── app/
│       ├── build.gradle           ← bump versionCode on every release
│       └── livil-release.keystore ← DO NOT COMMIT
├── docs/
│   └── privacy-policy.html
└── index.js                       ← must import 'react-native-gesture-handler' first
```

---

## Supabase

- **Project URL**: `https://fqzrmqnlgjeuxzinbqvs.supabase.co` (Mumbai/`ap-south-1`, Micro tier; migrated 2026-07-07 from the old Sydney/Nano project `itmtmeobsclhyczidjct`, kept parked as fallback)
- **Test project (LT1)**: `https://dvgbjwhdwlpfltazawkb.supabase.co`, in its own organisation — see [Two backends](#two-backends--lt1-and-production)
- **URLs and anon keys**: stored in `lib/env.ts`
- **Auth methods**: Email/Password + Google OAuth

### Database Tables

```sql
profiles (
  id uuid references auth.users(id) primary key,
  username text unique not null,
  display_name text,
  avatar_url text,
  bio text,
  followers_count integer default 0,
  following_count integer default 0,
  created_at timestamp with time zone default now()
)
```

`handle_new_user()` trigger auto-creates a profile row on signup, falling back to email prefix as username.

### Planned Tables (not yet created)
- `tracks` — uploaded music/video files
- `playlists` — user playlists
- `playlist_tracks` — many-to-many
- `follows` — user follow relationships
- `messages` — chat messages
- `jam_rooms` — listen-together sessions

---

## Design System

`src/theme/colors.ts` is the single source of truth — import `COLORS`, never hard-code a hex.

| Token | Value |
|---|---|
| Background | `#0A0A0F` |
| Surface | `#12121A` |
| **Primary accent (`purple`)** | **`#8B3DFF`** — CTAs, play button, active states, links, sent bubbles |
| Neon accent (`purpleNeon`) | `#A855F7` — glows, highlights |
| Royal / gradient mid (`purpleRoyal`) | `#6D28D9` |
| Deep violet (`purpleDeep` / `purpleDeepest`) | `#4C1D95` / `#3A1180` — gradient floor |
| Light highlight (`purpleLight`) | `#C9B6FF` — accent text on dark |
| Secondary accent | `#00BFFF` (neon blue) |
| Text primary | `#FFFFFF` |
| Text secondary | `#888888` |
| Danger | `#FF4444` |
| Success | `#00C853` |

Signature gradients: hero `#6D28D9 → #A855F7`; deep background `#0A0A0F → #4C1D95 → #8B3DFF`.

- Animated purple border on input focus
- Bottom tab bar: Home, Search, Messages, Library, Profile

### Buttons — NEVER fill a button with solid purple

**Always use `Button` (`src/components/Button.tsx`).** Do not hand-roll a
`TouchableOpacity` + local `StyleSheet` — that is how the app accumulated ~40
divergent button styles before this was centralized.

| Variant | Background | Border | Label |
|---|---|---|---|
| `primary` | transparent (black page/card) | purple **gradient glow** (`GradientBorder`) | `purpleNeon` |
| `selected` | transparent | purple gradient glow | `purpleNeon` |
| `secondary` | transparent | `COLORS.border` | `white` |
| `ghost` | none | none | `textSecondary` |
| `destructive` | **solid `COLORS.error`** | none | `white` |
| `spotify` | **solid Spotify Green `#1ED760`** | none | black |

Sizes `sm | md | lg`. Pass `onMedia` when the button floats over video/artwork
(swaps in an opaque scrim so the border keeps contrast). `disabled`/`busy` are
handled internally — never layer your own opacity or `*Disabled` style.

**Why:** at `#8B3DFF` a solid fill dominates the dark UI, and the Repost button
appears on every feed card. Purple now outlines and letters; it never fills.
`destructive` is the one exception — dangerous actions must stay visually heavy.
`spotify` is a brand exception like Google's border: it is ONLY for the button that hands
the listener to the Spotify app ("Open Spotify" in the Spotify notice), never decoration.

**Rules that are easy to get wrong:**
- **`borderColors` exists for exactly one button: "Continue with Google"**, which wears
  Google's four brand colours (`#4285F4 #EA4335 #FBBC05 #34A853`, same as `GoogleGlyph`)
  with a white label. The purple ramp is Livil's — every Livil control keeps the default.
  Don't reach for `borderColors` to "add variety".
- **Label color is `purpleNeon` (`#A855F7`), never `purple`.** `#8B3DFF` on a dark
  background measures 3.4–4.0:1 and **fails WCAG AA**; `purpleNeon` is 4.3–5.0:1
  and clears the 3:1 large-text bar that bold 15px+ labels fall under.
- **Never set `elevation` on a button.** Android ignores `shadowColor` and paints
  `elevation` as a grey shadow — it reads as a smudge under a dark outlined button.
  Glow comes from `GradientBorder`, not shadows.
- **`GradientBorder`'s bloom is drawn INWARD.** Android `ViewGroup`s clip children
  by default, so an outward halo is silently cut off.
- **NEVER put `overflow: 'hidden'` on a `GradientBorder` host.** It is not needed —
  the component already draws a correctly-rounded outline inside the bounds — and
  it actively breaks the look: `overflow` clips to the *padding box* (inside
  `borderWidth`), shaving the outer edge of the glow so the border appears cut off
  along curves. Keep it only where a child genuinely needs clipping (e.g. an
  avatar image).
- **Exempt from the no-fill rule** (these stay solid): small indicators — badges,
  dots, checkboxes, progress fills, slider thumbs, story rings; chat sent bubbles
  (`bubbleMe`); destructive confirms; and decorative cover art / avatar fallbacks /
  `fallbackBlob*`. An outlined 6px dot is invisible and a hollow checkbox reads as
  unchecked. `DetailView.rowActive` also keeps its `purpleDim` wash — it is a
  now-playing row highlight, not a control.

### Progress bars — `GradientFill`, never a flat purple slab

A progress bar IS its fill, so the no-fill rule can't apply. Use
**`GradientFill`** (`src/components/GradientFill.tsx`) so it uses the same
deep→neon ramp as the borders instead of reading as a leftover flat slab.
Applied in `SeekBar` and `ClipRangeSlider`.

- **Pass the FULL track width, not the filled width**, and let the parent's
  animated width clip it (parent needs `overflow: 'hidden'` — this is the one
  place it's correct). Sizing the gradient to the fill makes the colours visibly
  stretch and shift as playback advances.
- Pass `offsetX` when the fill doesn't start at zero (e.g. `ClipRangeSlider`,
  whose fill begins at the clip start) so the gradient stays pinned to the track.
- `FloatingPlayer`'s progress ring is built from rotated View borders, not SVG, so
  it can't take a gradient without rewriting the rotation mask. It uses
  `purpleNeon` instead. Don't "fix" this casually — the hollow centre is
  deliberate so the fullscreen video shows through.

### SVG-overlay traps (hard-won — all of these shipped as bugs first)

These apply to `GradientBorder`/`GradientFill` and any future SVG overlay sized
from `onLayout`:

- **Floor the measured size to whole dp before drawing.** `onLayout` reports
  fractional dp (46dp at pixelRatio 2.75 is 126.5px) and Android rounds the SVG's
  backing view DOWN. Geometry computed against the unfloored size puts the outer
  stroke past the real edge, where it is clipped — height rounding down clips the
  BOTTOM, width rounding down clips the RIGHT. Symptom: intermittent, one-sided
  "cut off" borders that vary by content.
- **Clamp `rx` to half the SHORTER side, and set `ry` explicitly.** A pill passes
  `borderRadius: 999`; unclamped, SVG caps `rx` at width/2 but `ry` at height/2
  *independently*, rendering an ellipse instead of a stadium.
- **Keep a small inset (`EDGE_GUARD`) between the outermost stroke and the canvas
  edge** so nothing lands exactly on the viewport boundary.

### Other UI rules learned here

- **Never use `android_ripple` on a rounded control.** The ripple is drawn as a
  RECTANGLE that ignores `borderRadius`, flashing a square box over the rounded
  outline. Use `Pressable`'s `({ pressed })` style callback for opacity feedback.
- **`ListHeaderComponent` must be given an ELEMENT, not a function.** As a
  function it is treated as a component *type*, so every new `useCallback`
  identity remounts the whole header — which resets `onLayout`-measured children
  (flickering outlines) and throws away the header's subviews on every tab switch.
  Use `ListHeaderComponent={renderHeader()}`.
- **Glass is iPhone-only: always through `IosGlass` (`src/components/iosGlass.ts`), which is `null` on
  Android.** Used by the bottom bar, Home's top bar and the pinned feed pills. Android has no way to blur what is
  behind a view: the library redraws the whole screen in software into a 1/8-size bitmap on the main
  thread, which looked pixelated and stuttered on a OnePlus 7T. `@sbaiahmed1/react-native-blur` is
  left out of the Android build (`react-native.config.js`), so never render it on Android.
  It is also **patched** (`patches/@sbaiahmed1+react-native-blur+6.0.3.patch`, pinned exact): upstream's
  `ProgressiveBlurView` calls a private Apple filter by names spelled backwards, an App Review risk
  (guideline 2.5.1), and the patch fades a normal blur with a public mask instead. Nothing renders it
  today, because Home's status bar uses a plain gradient (`StatusBarFade`, on both platforms). Re-capture after any
  edit with `npx patch-package @sbaiahmed1/react-native-blur --include '^ios/'`, and rebuild from Xcode.
- **Brand mark:** use `Logo` (`src/components/Logo.tsx`) — the pulse glyph as SVG,
  same vector as the app icon (`docs/favicon.svg`). Don't add new bitmap copies of
  the mark; regenerate from that SVG so every surface stays in sync.

---

## Navigation Rules

- Use `createNativeStackNavigator` — NOT `createStackNavigator`
- Set `gestureEnabled: false` on auth screens
- iPhone tabs other than Home go Home on a swipe from the left edge (`TabSwipeBack`), matching Android's back gesture
- `android:enableOnBackInvokedCallback="false"` in AndroidManifest.xml
- Wrap app root in `GestureHandlerRootView` in `App.tsx`
- First line of `index.js` must be `import 'react-native-gesture-handler'`

---

## Playback & Lock-Screen Media Controls

Hard-won architecture (PRs **#44** lock-screen controls + single engine, **#45** clip-relative
lock screen). Every rule below exists because we already paid for the bug it prevents. Treat them as
locked-in; if you must change one, re-read the **Do-not-break** table first.

### The single-engine model
- **`GlobalAudioPlayer` (GAP)** — the ONE audio engine + MediaSession/lock-screen owner for **every**
  post. Source = `audioUrl ?? videoUrl` (a video's audio plays through its hidden 0×0 surface). Owns the
  `PlayerHandlers` (play/pause/seek/rate, registered into `PlaybackContext`), the play-count tracker, the
  native background-skip queue, and `onError` (skip broken track). Only this `<Video>` sets
  `showNotificationControls`.
- **`FullScreenPlayer` (FS)** — a **muted, foreground-only** video FRAME (`muted`, `volume={0}`,
  `disableFocus`), gated `mediaKind==='video' && videoUrl && isFullScreenOpen && appForeground && !engineDriving`,
  `paused={activePostId !== nowPlaying.postId}`. It **slaves its picture** to GAP via `positionRef`
  (drift-correct + a `seekNonce`-driven eager seek for paused scrubs). It has **no** `showNotificationControls`,
  `playInBackground={false}`, and must **never** set `disableAudioSessionManagement` (iOS: that flag is a
  process-wide singleton — it would stop GAP from claiming the `.playback` category → audio silenced by the
  ring switch / no background audio).
- **`PlaybackContext`** (`src/contexts/PlaybackContext.tsx`) is the seam: `handlersRef` (last-writer-wins),
  `positionRef`/`durationRef`/`clipWindowRef` (refs — no re-render), `seekGuard` via `markSeekTarget`,
  the queue, `seekNonce` (paused re-seek), `clipVersion` (clip-edit push). There is **no** `fsOwnerPostIdRef`
  ownership/handoff anymore — that was deleted with the single-engine consolidation.
- **Why:** the old two-engine model (GAP audio / FS video, both with notification controls) churned the OS
  MediaSession at every audio↔video boundary → swipeable notification **"carousel"** + dropped `onNextTrack`
  events. Single engine = exactly one MediaSession, always.

### Coordinate model — ONE truth, translate only at the notification
- **In-app is ABSOLUTE full-track seconds** everywhere (`positionRef`/`durationRef`/`clipWindowRef`). The
  player **always loads the full track** — **never** `ClippingConfiguration` / `cropStart`/`cropEnd` — so the
  `ClipRangeSlider` editing UI can scrub/drag the whole track and reposts can re-clip.
- **The lock screen is CLIP-RELATIVE**, produced by **`ClipForwardingPlayer`** (in the patch) wrapping the
  engine **for the MediaSession only**: position = `absolute − clipStart`, duration = `clipEnd − clipStart`,
  scrubber seek `p → clipStart + p`. Pure pass-through when no clip. JS never sees the translation
  (`updateProgress()` polls the raw player).

### Auto-advance & clip-end = NATIVE on Android
- **Fabric defers `videoRef.seek()` and source-prop changes while backgrounded**, so JS cannot loop/advance
  on the lock screen. Native owns it in `VideoPlaybackService.kt`: the **clip-end watcher** (250 ms poll →
  loop on repeat-one, else `nativeSkip` + emit `onVideoNextTrack`) and the **`naturalEndListener`**
  (STATE_ENDED → same). JS `handleProgress` clip-end and `handleEnd` are **gated to iOS only**. **Do not
  re-enable them on Android** — you'll double-advance.
- **`mediaQueueJson` + `nativeSkip`** let notification next/prev load the target track natively (bypassing the
  background prop-deferral). The `alreadyLoaded` URI guard in `ReactExoplayerView.setSrc` suppresses the
  redundant reload when the deferred source prop lands on foreground. Advance always routes through
  `onVideoNextTrack → playNext` so the JS queue index stays in lock-step.

### Native prop seam (codegen) — easy to silently break
- New RNV native props (`mediaQueueJson`, `currentClipJson`) must be mirrored in **`src/specs/VideoNativeComponent.ts`
  + `src/types/video.ts` + `lib/types/video.d.ts`** (and re-captured into the patch). The prop reaches native
  via `{...rest}` in `Video.tsx` — no `Video.tsx` change needed. A missed mirror **silently drops the prop**.

### Do-not-break

| Trap | Rule / Why |
|---|---|
| Second MediaSession / "carousel" | Only GAP has `showNotificationControls`. Never add another. |
| Notification id | Post/cancel with the **raw player's** `hashCode` (`notifIdFor()`), NOT `session.player.hashCode()`. `ClipForwardingPlayer` changed `session.player.hashCode()` → a duplicate, uncancellable card (exact-duplicate-in-sync). |
| Live clip-edit not updating notif | media3 only republishes `PlaybackState` on a **player event** → `setCurrentClip` nudges an in-place `seekTo`, but **only when the window actually changed** (not on repeat-toggle / advance). |
| Hard-clipping the player | Never (`ClippingConfiguration`/`cropStart`). Breaks the editing slider AND desyncs JS-absolute vs native-relative. |
| Background advance | Must be native (watcher / `naturalEndListener`). JS is foreground/iOS only. |
| Swipe-dismiss on Android 15 Pixel | **Intentional Google behavior**, not our bug. `setOngoing(player.isPlaying)` pins it while playing (Samsung pins regardless). |
| Permanent foreground service (**battery**) | Upstream RNV `startForegroundService`s + binds, `startForeground`s once in `registerPlayer`, and never lets go of either — so the process was permanently above the cached tier and **never frozen**. Idling is now two-stage, armed on `onIsPlayingChanged(false)`: **30s** → `stopForeground(DETACH)` (card kept, exemption released); **5 min** → cancel the notification + `stopSelf()` (process finally cached/freezable). **Both stages are required** — dropping only foreground status leaves a STARTED service, which still pins the process above cached. |
| Removing the card is deliberate | Stage 2 makes the process reclaimable, so a card left behind would be **dead** (no engine, buttons do nothing). Never "fix" the disappearing card by skipping stage 2 or re-posting the notification without `promoteToForeground()`. The session + player are intentionally NOT released, so the next play just re-posts the card. |
| `startForeground` after stage 2 | Must re-`startForegroundService` first (`isServiceStarted`) — the service object survives `stopSelf()` only because the view holds a `BIND_AUTO_CREATE` binding, and `startForeground` on a bound-only service is not a valid FGS start. Keep both calls inside the try/catch: Android 12+ can refuse a background FGS start, and a refusal must never take playback down. |
| Stopping playback on swipe-away | The `playWhenReady=false` + `stop()` belongs in **`onTaskRemoved` only** — NOT in `cleanup()`. `cleanup()` is shared with `unregisterPlayer`, which the **story viewer** triggers on every `showNotificationControls` flip; stopping there kills the user's music whenever they open a story. |
| Card outliving a swipe-away | `NotificationManager.cancel()` is **silently ignored** for a foreground service's own notification, and `stopSelf()` does not destroy this service (the view's `BIND_AUTO_CREATE` binding keeps it alive) — so the card survived until the OS killed the process. `cleanup()` must `stopForeground(REMOVE)` **before** cancelling. Applies to every caller: `onTaskRemoved`, `onDestroy`, `unregisterPlayer`. |
| Any poll that outlives playback | Both 250ms polls are armed by `onIsPlayingChanged(true)` and cleared on `false`: the view's `progressHandler` (upstream started it on `STATE_READY` and only cleared it on release) and the service's `clipWatcherRunnable` (was armed in `registerPlayer`, which happens while PAUSED). A paused player must wake the main thread **zero** times — `updateProgress()` suppressing the JS event when the position hasn't moved hides the cost, it does not remove it. |
| Floating-player cover spin | Runs only while `spinning` (`isPlaying && shouldShow && !isFullScreenOpen`) and is `cancelAnimation`ed otherwise. A paused, hidden or full-screen player must run **zero** frames — the deleted wave's always-on frame loop once redrew a straight line every frame, on every screen, for as long as a track was loaded. |
| Android 12 notification buttons | RNV builds the pre-Tiramisu notification's actions **by hand**; `setCustomLayout` only drives the session-rendered UI on **Android 13+**. Patch BOTH branches or Android 12 keeps upstream's rewind/fast-forward — where "next" is a literal +10s seek. Same for `setOngoing`: the manual branch hardcoded `true`, leaving a paused card unswipeable. |
| RNV's PLACEHOLDER notification (id 9999) | `onStartCommand` must `startForeground` with the **real card under the raw player's hashCode** whenever a session exists, never the placeholder. `startForeground` with a DIFFERENT id makes Android cancel the previous foreground notification, and `onStartCommand` is delivered LATE — so a placeholder there silently replaces the media card AND re-promotes the service behind `isForegroundService`'s back, re-pinning the process. Cancel id 9999 in `hideAllNotifications()`/`teardownIfIdle()` too. |
| `cancelAll()` in the playback service | **Never.** It cancels every notification the *app* has posted, so tearing the player down also wiped the user's unread chat/push notifications (notifee posts from the same app). Cancel only our media ids — the raw players' `hashCode`s. |
| Two notification cards for one push (iOS) | `send-push` sends an ALERT payload (`aps.alert`, no `content-available`), which iOS renders itself. `remote-notification` is declared in `Info.plist` but inert. Add `content-available: 1` to that `aps` block and `setBackgroundMessageHandler` fires AND iOS renders the alert — two cards, one event. Send data-only OR alert, never both. |
| `react-native-track-player` | **Ruled out** — V4 launch-crashes on RN 0.85 + New Arch; paid V5 adds a video A/V-sync risk. We use patched `react-native-video` as the single engine. |

### Status / follow-ups
- **iOS lock-screen CLIP parity is NOT done.** iOS clip-end stays JS-driven; the clip-relative timeline +
  native auto-advance are **Android-only**. To finish iOS: mirror the offset in
  `NowPlayingInfoCenterManager.swift` (duration = clipDur, elapsed = `abs − clipStart`, position command
  `+ clipStart`, clip-end in the existing 250 ms time observer).
- **Intentional limitations:** repeat-**all** wrap-around at the very end of the queue while backgrounded, and
  the very first track before its queue JSON arrives, fall back to JS (foreground) — accepted.

---

## Beat-Synced Visualizer (Tier B)

> **The floating-player wave was REMOVED on 2026-11-10** (owner: the resting white line is now
> still and the cover art in the circle spins while playing; `WaveVisualizer.tsx` is deleted). The
> peaks pipeline below is unchanged and still feeds the scrubber (`useTrackWaveform` in
> `FullScreenPlayer` and `RepostScreen`). Renderer notes below describe the deleted wave.

The floating-player wave (`src/components/WaveVisualizer.tsx`) rode the song's **actual loudness**
at the live position — swelling in loud sections, calming in quiet ones — instead of a constant
decorative ripple (Tier A). Every decision below was made deliberately; treat them as locked-in.

### The data — ONE source of truth
- Peaks are **pre-computed once** and stored in **`tracks.waveform_peaks`** (jsonb):
  `{ version, hz, peaks: number[] }` — `peaks` normalized `0..1`, **~10 buckets/sec**, spanning the
  **FULL track** in absolute seconds (so clipped reposts index correctly by `positionRef`).
- The renderer maps position→bucket: `idx = floor(positionSec * hz)`, lerp between `peaks[idx]` and
  `peaks[idx+1]`. A JS interval (~25 Hz) reads `positionRef` and eases the Reanimated `amp` shared
  value; the `<Path>` / phase-scroll / paused-flatten are otherwise **unchanged from Tier A**.

### Decode is PRE-COMPUTED, ON-DEVICE, and a one-shot util
- **Decoder:** `react-native-audio-api`'s standalone `decodeAudioData(source, sampleRate)` — the
  phone's **hardware** decoder, resampled to 8 kHz mono; RMS → normalized buckets in
  `src/services/waveform.ts` (pure DSP, **no Supabase import** → no cycle).
- **Why on-device + pre-computed (not real-time, not server):**
  - **Real-time native (ExoPlayer/AVPlayer audio taps) — RULED OUT ("Tier C").** Would touch the
    fragile patched single engine and diverge per platform.
  - **Supabase edge function — RULED OUT.** Edge has a hard **2 s CPU limit** and **no ffmpeg**, so
    full-song WASM decode routinely fails (a 4-min decode is ~2.5–8 s CPU). Don't revisit unless those
    limits change. The hardware decoder has no such cap and covers every format the engine plays.
  - `decodeAudioData` is a **one-shot decode** (NO `AudioContext`, no playback, no MediaSession), so it
    **never touches `GlobalAudioPlayer` / the patched `react-native-video`**. Keep it that way.

### AUDIO-ONLY — never analyze video
- `decodeAudioData(videoUrl)` pulls the **whole file** into memory via RN networking
  (`ResponseBody.bytes()`; the dev net-inspector also base64s it) → **`OutOfMemoryError`** → the OS
  kills the process (signal 9; **no JS log, debugger drops**). An mp3 is a few MB; a video is tens-to-
  hundreds of MB. Analysis is gated to `mediaKind === 'audio'` at **both** call sites
  (`FloatingPlayer` lazy fetch + `createTrack` upload kickoff). Video keeps the decorative wave.

### Plumbing — fetch by trackId, never thread through NowPlayingInfo
- Only the **active** track needs peaks, so `FloatingPlayer` resolves them **by `nowPlaying.trackId`**
  via `getOrAnalyzeWaveform` (in-memory cache → DB → analyze-on-device + persist). Do **not** add
  `waveform_peaks` to `NowPlayingInfo` / `feedPostToNowPlaying` / the feed `.select(...)` queries — a
  per-post array would bloat every feed payload for data only the playing track uses.
- `getWaveformPeaks` / `backfillWaveformPeaks` (`src/services/tracks.ts`) **mirror
  `backfillTrackDuration`**: fire-and-forget, never throw, idempotent via `.is('waveform_peaks', null)`,
  owner-RLS (`tracks_update_own`). At upload, analyze the **LOCAL** file (no re-download); old audio
  tracks lazy-backfill on first play.

### Do-not-break

| Trap | Rule / Why |
|---|---|
| Analyzing video | NEVER. `decodeAudioData(videoUrl)` → whole-file download → `OutOfMemoryError` → process killed. Gate to `mediaKind === 'audio'`. |
| Second audio engine | `decodeAudioData` is decode-only (no `AudioContext`/playback). Never wire `react-native-audio-api` as a player — that would be a second engine (see single-engine rule). |
| Edge function for decode | Ruled out — 2 s edge CPU cap + no ffmpeg. Decode stays on-device. |
| Threading peaks through the feed | Fetch by `trackId` only. Don't add the array to `NowPlayingInfo`/feed selects. |
| Hard-failing the wave | All DB/decode calls are fail-safe → fall back to the **decorative** wave (column missing, decode fails, video). Never throw to the UI. |
| Persistence skipped silently | `backfillWaveformPeaks` must keep the `.is(..., null)` idempotency + owner-RLS, like `backfillTrackDuration`. |

### Status / follow-ups
- **Video has no synced wave** (decorative only). Re-enabling it needs **server-side or streaming-demux**
  audio extraction — NOT a full client download.
- **iOS audio-session non-interference is UNVERIFIED** (Android-first). Before shipping iOS, confirm
  `decodeAudioData` doesn't claim `AVAudioSession` (it shouldn't — it's a pure decode) and so can't
  silence the engine / break background audio.
- Migration `supabase/migrations/20260611000000_tracks_waveform_peaks.sql` is **applied** (column +
  owner-RLS verified).

---

## Release Build

```bash
# 1. Bump versionCode and versionName in android/app/build.gradle
# 2. Build
cd android && ./gradlew bundleRelease
# 3. Output: android/app/build/outputs/bundle/release/app-release.aab
# 4. Upload to Play Console → Production (or Closed testing first) → Create new release
```

Keystore: `android/app/livil-release.keystore` (alias: `livil`, credentials in `~/.gradle/gradle.properties` — never in repo).

---

## Distribution — live in production on all three platforms

**Livil Music is live in production** on the App Store, Google Play, and the web.

| Platform | Listing | Notes |
|---|---|---|
| **Google Play** | `https://play.google.com/store/apps/details?id=com.livil` | Package `com.livil`. Production since 2026-08-14, full rollout, 176 countries + rest of world (versionName `2.2.1`, versionCode `83` — bump both before each release) |
| **Apple App Store** | `https://apps.apple.com/app/id6809119164` | Name **"Livil Music"** ("Livil" was taken), Apple ID `6809119164`, bundle `com.livil`, iPhone only (no iPad build), 174 territories (not China mainland). See ADR-0016 |
| **Web** | `https://livil-music.com/studio` | Web app + creator dashboard (`web/`, Vercel). Landing page `https://livil-music.com` (`docs/`, GitHub Pages) links both stores |

- **Developer**: Livil Labs. **User-facing contact email is `support@livil-music.com`** (GoDaddy mailbox, since 2026-10-07) — use it in the app, web, store listings, legal pages and outgoing email. `vvk.iitkgp@gmail.com` is only the login for the developer/store accounts; never show it to users.
- **GitHub**: https://github.com/vvkiitkgp/livil
- **App Review guideline 2.3.10**: an iOS build must never name or link another platform's store — gate Play-only UI by `Platform.OS`.

---

## Common Issues & Fixes

| Issue | Fix |
|---|---|
| Keyboard dismisses immediately | Use `FormInput`, never lift focus state to parent |
| Build fails — wrong Java version | `sdk default java 17.0.9-tem` |
| "No space left on device" | Clear `~/.gradle/caches` and unused `node_modules` |
| Version code already used on Play Store | Bump `versionCode` in `build.gradle` |
| Touch/gesture issues on Android 15 | NativeStack + `gestureEnabled: false` + disable predictive back |
| Google OAuth shows "additional setup" alert | Needs `react-native-app-auth` — not yet implemented |
| Native (`react-native-video`) change not taking effect | Re-capture the patch (`npx patch-package react-native-video --include '^(ios/\|android/src/\|src/\|lib/)'`) + full `./gradlew` rebuild — Metro reload won't pick up native code |
| Duplicate "carousel" media notifications | Keep ONE `showNotificationControls` `<Video>` (GAP); post/cancel the notification with the **raw** player `hashCode` (`notifIdFor`), see Playback section |
| Lock-screen scrubber shows full track, not the clip | `currentClipJson` prop must reach native (mirror in spec + `lib/types`); clip is presented by `ClipForwardingPlayer` (Android only) |
| iOS app crashes on launch on iOS 27 (`EXC_BREAKPOINT` in `…NoSceneLifecycleAdoption…`, 0.1 s in) | Apps built with Xcode 27 / iOS 27 SDK MUST use the scene lifecycle. The window is created in `ios/livil/SceneDelegate.swift`, registered via `UIApplicationSceneManifest` in `Info.plist`; `AppDelegate` sets `automaticallyLoadReactNativeWindow = false`. Deep links live in the scene delegate — do not re-add `application(_:open:options:)`. See ADR-0024 |
| App Review rejects the Sign in with Apple button (guideline 4, "logo artwork not downloaded from Apple Design Resources") | The button is CUSTOM, and App Review evaluates every custom one. `src/components/AppleSignInButton.tsx` must draw Apple's own logo file (never an icon-library Apple logo — there is deliberately no `apple` entry in `Icon`), at the full button height, black on white. Sizing is via its `height` prop; call sites may change only corner radius, margins and the title's font (`labelStyle`), never colours. Rules are pinned by `src/components/__tests__/AppleSignInButton.test.tsx` |
| App crashes (silently, no JS log) when a VIDEO plays | The visualizer tried to `decodeAudioData(videoUrl)` → whole-file download → `OutOfMemoryError` → process killed. Waveform analysis must stay gated to `mediaKind === 'audio'`; see Beat-Synced Visualizer section |
| App restarts from scratch every time you come back to it (splash again, screen lost) — only while testing | Developer options → **Don't keep activities** is ON. It destroys `MainActivity` on every Home press, so React Native remounts the whole tree: a fresh start each return is the setting, not a regression. Use it only to test the destroyed-activity paths in `MainActivity` (`RNScreensFragmentFactory` — the "Screen fragments should never be restored" crash — and the `setIntent` that keeps the `livil://auth` Google sign-in redirect). **When asking the owner to test with it, say up front that every return will reload fresh and that only "no crash / still signed in" is being tested**, then have them turn it OFF; with it off, backgrounding keeps the screen as before |

---

## Environment

- **Node**: v22.22.3 (`.nvmrc` pins 22.11.0; `engines.node >=22.11.0`)
- **Java**: 17.0.9 Temurin (via SDKMAN)
- **Android SDK**: `/Users/vamsi/Library/Android/sdk`
- **Emulator**: Medium Phone API 35 (Android 15, arm64)

---

## My Life TODO (Notion) — read-only reference

My personal planner is the Notion page **"Life TODO"**:
https://app.notion.com/p/408649111cec8176a5d2f714b85af305 (page id `40864911-1cec-8176-a5d2-f714b85af305`).
It holds my daily schedule, routine, and backlogs for Life / LiViL / Job Search.

**Two separate to-do lists — don't mix them:**
- **Life TODO (Notion)** = the high-level plan. In this repo, treat it as **READ-ONLY**:
  read it to see what I planned (e.g. "which LiViL task is next?", "what's on my Life TODO?").
  **Only write to it when I explicitly say** "add to / update / mark done in my Life TODO".
- **Your own working to-do list in Claude Code** = the detailed, step-by-step breakdown of the
  task we're coding right now (use Claude Code's built-in task list). Create and update it
  freely. Never copy these detailed steps into the Life TODO.

**Strict scope — read and write THIS page only** (plus its own inline "Schedule" database,
`collection://da14e7b6-3c79-4915-920a-380765b5c707`).
- Fetch/update only the page id above and that database. Never search, fetch, read, or edit
  any other Notion page, database, memory, or workspace content (no Notion search,
  recent/shared/private page lists, backlinks, or memory tools). Don't create, move,
  duplicate, or delete pages.
- If something would need another page, stop and ask me to paste it instead.

**Page layout (keep it):** Today's Schedule (inline **Schedule** database — Timeline,
Calendar and List views; columns Task, When (datetime range +05:30), Done, Area =
Routine/Life/LiViL/Job Search) → Daily Routine (rows created each morning, Area = Routine:
9 AM–12 PM 💼 Job search work, 10:30–11 AM 🔁 Call Mom, 2–6 PM 🎵 Work on LiViL, 5–6 PM
🔁 Call a friend) → Backlog (🌱 Life / 🎵 LiViL / 💼 Job Search checklists)
→ Done Log (one toggle per date `YYYY-MM-DD`, newest on top; never delete entries) →
"Instructions for Claude (CLAUDE.md)" toggle (don't edit).

**Keep Life TODO entries BRIEF.** When I ask you to add something to my Life TODO, write one
short line, ~2–6 words, no explanation or sub-steps — e.g. `Chat: typing indicator`,
`🐛 Repost caption "See more"`. All detail goes in your own Claude Code task list, never here.

**Common actions (only when I ask to change the Life TODO)**
- *Add a task* → unchecked to-do in the right Backlog section (tasks from this repo go under
  LiViL). If I give a date/time, create a Schedule row instead.
- *Schedule something* → Schedule row; Task starts with an emoji; default duration 1 hour
  if I don't say. Overlaps are fine (I multitask) — never shift other tasks.
- *Plan today* → log yesterday's Done rows in the Done Log, put unfinished non-routine ones
  back in the Backlog, create today's 🔁 routine rows, show me today + the Backlog, and add
  the ones I pick as Schedule rows (removing them from the Backlog).
- *Mark done* → tick Done on the Schedule row.
- Timezone: Asia/Calcutta (IST).
