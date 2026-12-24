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
| How it changes | The owner runs `npm run lt1:apply` | The owner applies the file from the approved PR |
| Reached by the Supabase connector | **No** | **Yes. That is the only project it reaches** |

**"Apply this to LT1" never means a connector tool.** Agents cannot reach LT1. Give the owner the command.

## LT1 commands (the owner's machine)

| Command | Does |
|---|---|
| `npm run lt1:apply` | Runs the migration files LT1 lacks. The everyday one |
| `npm run lt1:reset` | Rebuilds it, keeping people and songs. Needed when a migration it already ran was edited |
| `npm run lt1:status` | Says what LT1 lacks. Changes nothing |
| `npm run lt1:password` | Changes the password of the test logins |

Test people and songs: `/studio/lt1`. Its database half is `scripts/lt1-page.sql`, refreshed by `apply`. **Never move it into a migration**: it must not exist in production.

## Order for a backend change

1. Write the migration. It must also satisfy the production compatibility rules in `CLAUDE.md`.
2. CI replays it. The owner runs `lt1:apply` and tests the feature on LT1.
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

A new user-visible feature ships off in production and is turned on after its app release is live. **The flag system is
decided but not built yet.** Until it is, say in the plan that a feature cannot be hidden, and ask before merging one that
must not be seen yet. No flag for bug fixes, copy or styling. A flag never protects a migration: that is live for every
installed app at once.
