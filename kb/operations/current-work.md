---
tier: 3
owner: chief-architect
consumers: [ALL]
last_verified: 2027-01-01
verify_every: 14d
verified_by: manual
visibility: public
supersedes: []
related_adrs: [ADR-0004, ADR-0038, ADR-0039]
---

# Current work

What is in progress, who is doing it, and what must happen next. Read it when the owner mentions Susanth,
recommendations, LT1, feature flags, or "where are we?".

**This page goes stale. Check the live state before relying on it:** open pull requests, `origin/main`, and the
contributor's branch. If they disagree with this page, they win: fix the page in your next pull request. Update it
whenever a step below completes, and delete an item once it is finished.

## 1. Audio recommendations — database in production, switched off

Finds songs that sound alike. Each published song gets an embedding (a list of 522 numbers, model `clap-probe-v1`),
and similar songs are the ones with the closest numbers.

**Who:** Susanth builds the engine. Livil decides when to ask for recommendations and how to show them. The owner alone
applies migrations, deploys functions to production and merges.

**Where the code is:** on `main` (pull request 374). Backend only: migrations, the edge functions `recommendations` and
`process-track`, and tests. **No app or web screen calls it yet.** The next round is due on branch `reco/switch-on` of
Susanth's fork, `KrishnaSusanth/livil`.

**How it works**

1. A new `posts` row with `kind = 'upload'` fires a trigger, which calls `process-track`. A scheduled job catches misses.
2. `process-track` obeys `EMBEDDING_MODE`: `off` (default), `offline` or `azure`. In `azure` it sends a short-lived
   audio link to a CLAP container and stores the result in `track_embeddings`.
3. `recommendations` needs a signed-in user. It asks the database for the closest songs, then re-reads those tracks and
   posts **as that user**, so blocked, hidden and taken-down songs never appear.
4. Deleting or taking down a song removes its embedding.

| Side | State on 2027-01-01 |
|---|---|
| LT1 | Applied and deployed by Susanth. `LIVIL_RECOMMENDATIONS_ENABLED=1` set by the owner. 12 songs embedded, all from one album; Susanth reports uploading the varied songs, not embedded yet |
| Production | All four `rec` migrations applied by the owner and checked. `rec_settings.enabled = false`, no embeddings, no ingest key. Edge functions **not deployed** |

Security, data and code reviewers went through it on 2026-12-29 (`d3cec58`), and the fixes were re-checked at `e5221f6`.
Susanth has the full list.

*Before switch-on in production*

- Retry temporary failures, finish the work in the background, and log every failure.
- Stop the catch-up job repeating the same songs in `off` and `offline`.
- Keep a stuck lock from failing an upload.
- Cap runs per uploader, and check the real file size.
- Record that `process-track` deploys with `--no-verify-jwt`.
- The Azure container moves to an account Livil owns, keeps no audio, and is named in the privacy policy. **No real
  user's song goes to it before then.**
- Listen to matches from 30–50 varied songs.
- Build the app screen, behind a feature flag.

*Later:* faster eligibility checks before thousands of songs, browser access, and video posts (audio only for now).

**Next:** Susanth finishes the switch-on list above, with SQL in new migrations only, and runs the listening check.
Review the pushed commit before the owner applies or deploys anything. **Do not switch it on or deploy the functions to
production until that list is done.**

## 2. Working with an outside contributor

- **Never add Susanth as a repository collaborator.** On a personal repository that is full write access, and workflows
  here can read production secrets. Work comes from the fork.
- Only collaborators can open pull requests here, so the owner opens them from the fork's branch. Later pushes update them.
- Susanth is a Developer in the Supabase organisation that holds LT1, and has no production access. Secrets on LT1 are
  set by the owner.
- On LT1, the `reco` schema is Susanth's to change freely. `public` changes only through migration files.
- Review the pushed commit, not the message describing it. The first hand-over described code that was not on the branch.

## 3. Feature flags — live, first feature built

The system is in production and on `main` (pull request 372). Its first feature is `people_row`: a sideways "People you
may know" row in Home (For you, after the 4th post) and Search. Its migration, `20270101000000_people_row_flag.sql`, only
adds the switched-off row. Tested on LT1. **Next:** apply to production, and switch on once its app release is live.
The second flag is `web_notifications`: the bell and its page in the web studio, for likes, comments and reposts on the
creator's own songs and for new fans. Its migration, `20270102000000_web_notifications_flag.sql`, only adds the
switched-off row. Tested on LT1. **Next:** apply to production, merge (pull request 378), then switch on.
It is web only, so it waits for no app release.

How: [environments.md](../standards/environments.md). Tell App Review about any feature that ships switched off.

## 4. Landscape video in the full-screen player

Shows a landscape video at full width, above the song name, and saves each video's size at upload (app and web).
`20270104000000_tracks_video_size.sql` adds two empty-allowed columns. Older videos have no saved size, so the player reads
it when they load. Sponsor ads need the same two values once their files can be uploaded. Checked on an
iPhone, and applied to LT1 and production on 2027-01-02. **Next:** merge (pull request 381), and ship in the next app
release.

## 5. Sponsorships — database and dashboards built, switched off

Sponsors book ad options on songs, Livil checks the ad, the artist answers, and each date is settled after it ends. Why it is
built this way: [ADR-0039](../decisions/0039-sponsorship-database.md).

- **Built:** accounts, prices, requests, slots, the money record, the scheduled job, dashboard reads, ad files. Four migrations,
  `20270103000000` to `20270103030000`. On the web: the artist's pages (`web/src/artist/`, `/studio/earn`), the sponsor's pages
  (`web/src/sponsor/`, `/studio/sponsor`), Livil's check of each ad (`web/src/adReview/`, the Sponsor ads tab of `/studio/ops`) and
  what they share (`web/src/sponsorship/`).
- **Closed three ways:** the flag `sponsorships` is off, `sponsorship_settings.paid_bookings_enabled` is false, and `min_people` is
  empty, so no artist can earn. The owner sets that number in the SQL editor.
- **Before launch, sponsor sign-up opens by hand:** the server tells only signed-in people which flags are on, so the live site
  hides the sign-up page with `SPONSOR_SIGN_UP_OPEN` in `web/src/sponsor/open.ts`. Change it to `true` and deploy.
- **Plays shown to sponsors include the artist's own plays** (`posts.views_count`). When those stop counting, change the line under
  the songs table in `web/src/sponsor/SongPages.tsx`.
- **The ad before a song is 1 to 10 seconds, not always 10** (owner, 2027-01-03). The app must use the file's own length:
  `preroll_ms` is only what the sponsor's browser reported. A longer file is trimmed in the booking form, in the browser
  (`web/src/sponsor/trim.ts`, library `mediabunny`, pinned).
- **Checking ads needs an ops account.** LT1 has none after a reset: add one to `public.ops_users` in its SQL editor.
- **Not built:** a list of ads already checked, a page for dates Livil must decide (`sponsorship_ops_resolve_item`), showing ads in the app, letting listeners load ad files, counting results, adding or withdrawing money.
- **When an artist was verified:** award dates are closed to clients. `sponsor_artist_verified_on` (`20270105000000`) opens the day of
  the Verified badge only, to sponsors with premium. On LT1 and in production since 2027-01-02.
- **A song's last 30 days:** `sponsor_song_plays` (`20270105010000`) gives plays and different listeners per day, without the artist's
  own plays, so it can be lower than the song's total. On LT1 and in production since 2027-01-02.
- **Calling it:** the web app uses only the functions the last migration lists. `sponsor_me()` is null for anyone who is not a
  sponsor, and a sponsor has **no profile**, so check it before anything that expects one. Errors are short codes
  (`slot_taken`, `not_found`), never text to show.
- **On LT1 the job does not run by itself.** Run `select public.sponsorship_tick();` in its SQL editor to settle dates.
- Tests: `supabase/tests/sponsorships/`. A new function must keep the lock order in ADR-0039, and add itself to the list.
- Applied to LT1 and production on 2027-01-02 (pull request 380). **Next:** showing ads in the app.
