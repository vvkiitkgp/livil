---
tier: 3
owner: principal-platform
consumers: [ALL]
last_verified: 2026-12-24
verify_every: 90d
verified_by: manual
visibility: public
supersedes: []
related_adrs: [ADR-0038]
---

# Environments — LT1 and production

Two Supabase projects. Why: [ADR-0038](../decisions/0038-test-environment-lt1.md).

| | LT1 | Production |
|---|---|---|
| Project ref | `dvgbjwhdwlpfltazawkb` | `fqzrmqnlgjeuxzinbqvs` |
| Data | Test accounts, disposable | Real people |
| App | Dev builds, by default | Every release build; `npm run start:prod` |
| Web | `npm --prefix web run dev` | `npm --prefix web run dev:prod`, and every deploy |
| How it changes | Anyone on the team runs `npm run lt1:apply` | The owner applies the file from the approved PR |
| Reached by the Supabase connector | **No** | **Yes. That is the only project it reaches** |

**"Apply this to LT1" never means a connector tool.** Agents cannot reach LT1. Give the owner the command.

## LT1 commands (on a team member's own computer)

Once per person: `npm run lt1:setup`. It asks for the LT1 database password and saves it in `.env.lt1`, which git ignores.

| Command | Does |
|---|---|
| `npm run lt1:apply` | Runs the migration files LT1 lacks. The everyday one |
| `npm run lt1:reset` | Rebuilds it, keeping people and songs. Needed when a migration it already ran was edited |
| `npm run lt1:status` | Says what LT1 lacks. Changes nothing |
| `npm run lt1:password` | Changes the password of the test logins |

Test people and songs: `/studio/lt1`. Its database half is `scripts/lt1-page.sql`, refreshed by `apply`. **Never move it into a migration**: it must not exist in production.

## Sharing LT1

LT1 belongs to the whole team, so everyone sees everyone's unfinished backend work.

- **Add, don't change.** A new table or function disturbs nobody. A changed or removed one can break a teammate's app.
- **Every change is a migration file, run with `lt1:apply`.** Nothing by hand in the dashboard: `reset` would lose it.
- **Fix a file LT1 already ran by adding a new one.** Editing it forces a reset on everyone.
- **Ask before `lt1:reset`,** and run it from an up-to-date `main`. It wipes teammates' unmerged tables and data, and lists
  their files first. They run `lt1:apply` afterwards to get them back, without the data.
- **Name test data after yourself or the feature,** and delete only your own.

## Order for a backend change

1. Write the migration. It must also satisfy the production compatibility rules in `CLAUDE.md`.
2. CI replays it. Its author runs `lt1:apply` and tests the feature on LT1. The owner tests it there too.
3. Security review and approval of the PR.
4. The owner applies that exact file to production, then merges in the same sitting. Production goes first because web deploys on merge.
5. The parity check goes green, then the app release.

Removals and tightened rules wait for old app versions: list them in `supabase/held-migrations.txt`.
An urgent fix may go to production first. LT1 then gets it with the next `lt1:apply`.

## The verdict

Every plan, PR body and hand-off carries one line per change type, with the reason and where each side stands:

```
Env: BOTH — new table. LT1: applied and tested. Production: waiting for the owner.
```

| Verdict | For |
|---|---|
| `BOTH` | Migrations, access rules, storage, edge functions, flags, scheduled jobs, secrets |
| `PROD ONLY` | Fixes to real people's data, GitHub workflows |
| `LT1 ONLY` | Test data, experiments, `scripts/lt1*` |
| `NONE` | Web, app and native code, docs. Say so if it depends on a backend change |

## What LT1 cannot show

Push delivery, email and scheduled jobs are off. Google and Apple sign-in are not set up. Edge functions are not
deployed by the script. It has no scale and none of production's history, and it says nothing about older app versions.
Name whatever was not tested: "deployed, delivery NOT tested".

## Feature flags

A new user-visible feature ships off in production and is turned on after its app release is live. No flag for bug fixes,
copy or styling. **A flag never protects a migration**: that is live for every installed app at once.

**Building one**
1. The feature's migration adds its row, off: `insert into public.app_switches (key) values ('my_feature') on conflict (key) do nothing;`
2. Add the key to `shared/constants/features.ts`. A test fails if either half is missing.
3. App and web: `const on = useFeature('my_feature');`, from `src/services/featureFlags.ts` or `web/src/data/featureFlags.ts`.
   It reads as off until the server says on, then keeps the last answer offline.
4. Anything the feature writes checks `public.feature_on('my_feature')` on the server too. Hiding a button is not enforcement.

`lt1:apply` turns each new flag on in LT1, once. Dev builds ignore the minimum build.

**Turning it on in production** (the owner, SQL editor), once the release that contains it is live in both stores:

```sql
select public.set_feature_flag('my_feature', 'testers', p_min_ios => 84, p_min_android => 84);
select public.set_feature_flag('my_feature', 'everyone');  -- after checking the store build
select public.set_feature_flag('my_feature', 'off');       -- any time. Open apps hear within about 5 minutes of coming back to the front
```

Set the minimum builds to the first release that contains the feature. They stay as set until changed. Add a tester with
`insert into public.feature_testers select id from public.profiles where username = '…';`

Two weeks after `everyone`, remove the key and its checks from the code. **Leave the row on**: installed apps still ask.
Name a flagged feature in the App Review notes, with a way to reach it (guideline 2.3.1).
