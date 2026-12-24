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

# ADR-0038 — Run a second, disposable Supabase project (`lt1`) and state an environment verdict on every change

| | |
|---|---|
| **Status** | **Proposed**, awaiting human ratification. Nothing is built |
| **Date** | 2026-12-24 |
| **Domain** | platform |
| **Decided by** | Board debate: principal-data, principal-security, principal-platform, principal-client, plus the adversarial-critic. Not routed: realtime (push and jam matter only as configuration here), playback (untouched). The chief-architect ran triage but could not dispatch agents, so the main session ran the rounds and wrote this synthesis |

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
3. **`lt1` is rebuilt when it is needed, not kept in sync.** There is no apply on push, no daily run and no required check.
4. **Additive changes: CI → `lt1` → production → merge in the same sitting → parity green → app release.** Production goes
   before the merge because web deploys on merge. What is applied is the file in the approved PR, after security review.
   Removals and tightened rules wait for old app versions, using `supabase/held-migrations.txt`.
5. **Dev builds keep using production. `npm run start:lt1` opts in**, only when `__DEV__` is true, with a visible pill and
   a separate login and inbox cache. A misconfigured `lt1` crashes and never falls back. Release bundles always use production.
6. **Every change states a verdict:** `Env: BOTH | PROD ONLY | LT1 ONLY | NONE`, a reason, and the state of each side.
   Whatever `lt1` could not exercise is named, e.g. "deployed, delivery NOT tested".
7. **A committed `.claude/settings.json` makes production writes through the Supabase connector ask every time.** Without
   it, an agent told to "apply this to lt1" holds one tool, and that tool points at production.
8. **The contributor works from a fork.** Their branch is never pushed into this repository, where a workflow could read
   repository secrets.
9. **CI gains pgvector and Postgres 17 before the recommendation PR**, whose migration would otherwise fail the replay.
10. **Step one is a trial on the hosted project**: replay, sign-up trigger, storage policies, API key format, reset. If it
    fails, this decision reopens.

`lt1` complements the production compatibility rules in `CLAUDE.md`. It replaces none of them.

### Verdict by change type

| Change | Verdict | Note |
|---|---|---|
| Migration, access rule, storage rule, extension | BOTH | A purely additive one with green CI may skip `lt1`, with a stated reason |
| Edge function | BOTH | Its migration first. Say what missing secrets left untested |
| Scheduled job, configuration row | BOTH | Values may differ; never copy a production URL |
| Secret, dashboard setting | BOTH | Entered twice. Omit the secret on `lt1` until it is needed |
| Third-party service | BOTH | A separate key with a spending cap |
| Fix to real users' data | PROD ONLY | Rehearse a destructive one on made-up rows |
| GitHub workflow | PROD ONLY | |
| Held migration | BOTH | `lt1` now, production when released |
| Urgent fix | BOTH | Production may go first |
| Rollback | BOTH | A new forward migration |
| Web, mobile JS, native | NONE | Say so if it depends on a backend change |
| Test data, contributor experiments | LT1 ONLY | |

## Alternatives considered

| Alternative | Why rejected |
|---|---|
| Supabase branching | Follows the broken migration history, and sits in the production organisation |
| Local Supabase stack | No pause, no cost and easy resets, but needs Docker, awkward phone networking, and cannot be shared with the contributor. The strongest fallback if the hosted trial fails |
| Two test projects, one per person | Twice the upkeep. Do it when the first real collision happens |
| Dev builds default to `lt1` | 57% of merges are client only and want a real feed, so it would be bypassed daily |
| GitHub workflow that applies to `lt1` on push and daily | Serves a project that is idle most weeks, and routine red runs teach people to ignore red |
| Vercel previews on `lt1` | Break whenever `lt1` is paused or carries experiments. `web/.env.local` covers it |
| A copy of production | Real people's data, and 2.6 GB of media against a 1 GB plan |
| A separate installable test app | Second app ID, Firebase entry and sign-in setup, for no present need |

## Consequences

- Extra hands-on time is zero for the 72% of merges without backend work. For the rest, principals estimated 3–10 minutes
  each. That is unmeasured.
- Likely to be caught: broken triggers and access rules, missing table grants, broken flows.
- **Not caught:** a production change that was forgotten, faults that depend on production's history (the account deletion
  bug, #368), scale, older app versions unless tested deliberately, native behaviour, push and email delivery.
- Two backends can be confused. The pill, script guards and connector prompt reduce that. Pasting SQL into the wrong
  dashboard tab remains possible.
- A paused project needs a manual restore. Production parity is briefly red if its check runs between apply and merge.
- `lib/database.types.ts` must never be generated from `lt1`.

## Dissent

- **adversarial-critic:** `lt1` will not become a habit, and should belong to the contributor while their work is active.
  Adopted in part: reset on use, additive changes may skip it, and resets are announced to the contributor.
- **adversarial-critic:** deny production writes through the connector outright. Adopted as "ask every time", because the
  owner relies on agents for backend work. Denying is safer.
- **principal-security:** apply to production only from merged `main`. Not adopted, because web would deploy against a
  schema that does not exist yet.
- **principal-platform:** a GitHub workflow in v1, so cloud agents can apply to `lt1`. Deferred.

## Revisit when

- The hosted trial fails.
- The owner and contributor block each other once: add a second project.
- Cloud agents need to apply to `lt1`: add the workflow, and first move production secrets into a GitHub Environment
  limited to `main`.
- `lt1` goes unused for two months after the recommendation work ends: delete it.
