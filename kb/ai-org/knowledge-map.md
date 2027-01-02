---
tier: 1
owner: chief-architect
consumers: [DS, CA]
last_verified: 2027-01-02
verify_every: 9999d
verified_by: generated
visibility: public
supersedes: []
related_adrs: []
---

# Knowledge Map

> **GENERATED FILE — DO NOT EDIT.**
> Produced by `npm run kb:generate`. Edits are overwritten on the next run.
> To change this document, change the generator or the source it reads.

93 document(s) under `kb/`.

## Health

| Metric | Count |
|---|---:|
| Documents | 93 |
| Drift-proof (tier 1 + 4) | 58 |
| Hand-maintained (tier 3 + 5) | 28 |
| Past freshness SLA | 22 |
| Private-content stubs | 6 |

Tiers 1 and 4 cannot drift by construction — the first is regenerated, the second is never
edited. Historical documentation drift in this project occurred entirely in hand-maintained
content, so the hand-maintained count is the number worth keeping small.

## Past freshness SLA

| Document | Owner | Last verified | SLA |
|---|---|---|---|
| `INDEX.md` | chief-architect | 2026-07-20 | 90d |
| `ai-org/autonomy-policy.md` | chief-architect | 2026-07-21 | 90d |
| `ai-org/review-log.md` | chief-architect | 2026-07-21 | 90d |
| `architecture/auth.md` | principal-security | 2026-07-21 | 90d |
| `architecture/backend.md` | principal-data | 2026-07-21 | 90d |
| `architecture/client.md` | principal-client | 2026-07-21 | 90d |
| `architecture/overview.md` | chief-architect | 2026-07-20 | 90d |
| `architecture/playback.md` | principal-playback | 2026-07-21 | 90d |
| `architecture/realtime.md` | principal-realtime | 2026-07-21 | 90d |
| `debt/proposals/0005-restore-the-messages-write-boundary.md` | chief-architect | 2026-07-29 | 30d |
| `debt/register.md` | chief-architect | 2026-07-21 | 30d |
| `operations/deployment.md` | principal-platform | 2026-09-30 | 90d |
| `operations/infrastructure.md` | principal-platform | 2026-07-21 | 90d |
| `operations/play-production-checklist.md` | principal-platform | 2026-08-14 | 90d |
| `operations/scaling-assumptions.md` | principal-data | 2026-07-21 | 90d |
| `security/model.md` | principal-security | 2026-07-21 | 90d |
| `standards/coding.md` | principal-client | 2026-07-21 | 90d |
| `standards/data-access.md` | principal-data | 2026-07-21 | 90d |
| `standards/design-system.md` | principal-client | 2026-07-21 | 90d |
| `standards/performance-budgets.md` | principal-client | 2026-07-21 | 90d |
| `standards/testing.md` | chief-architect | 2026-07-21 | 90d |
| `standards/work-tracking.md` | chief-architect | 2026-07-21 | 90d |

## Tier 1 — Generated

| Document | Owner | Consumers | Verified | SLA |
|---|---|---|---|---|
| `ai-org/knowledge-map.md` | chief-architect | DS, CA | 2027-01-02 | 9999d |
| `architecture/data-model.md` | principal-data | P-DA, BE, QA, DC | 2027-01-02 | 9999d |
| `architecture/inventory.md` | principal-client | ALL | 2027-01-01 | 9999d |
| `architecture/rpc-reference.md` 🔒 | principal-data | P-DA, P-SE, SR, BE | 2027-01-02 | 9999d |
| `security/rls-policies.md` 🔒 | principal-security | P-SE, SR, P-DA, QA | 2026-11-07 | 9999d |

## Tier 2 — Enforced

| Document | Owner | Consumers | Verified | SLA |
|---|---|---|---|---|
| `debt/register.md` 🔒 ⚠️ | chief-architect | DC, CA, TR, ALL | 2026-07-21 | 30d |
| `standards/coding.md` ⚠️ | principal-client | ALL, CR, RF, FE, BE | 2026-07-21 | 90d |
| `standards/data-access.md` ⚠️ | principal-data | BE, P-DA, CR, QA | 2026-07-21 | 90d |
| `standards/design-system.md` ⚠️ | principal-client | FE, RF, CR, P-CL | 2026-07-21 | 90d |
| `standards/performance-budgets.md` ⚠️ | principal-client | P-CL, P-PF, FE, QA | 2026-07-21 | 90d |
| `standards/testing.md` ⚠️ | chief-architect | QA, ALL, CR | 2026-07-21 | 90d |
| `standards/work-tracking.md` ⚠️ | chief-architect | TR, CA, ALL | 2026-07-21 | 90d |

## Tier 3 — Curated

| Document | Owner | Consumers | Verified | SLA |
|---|---|---|---|---|
| `ai-org/autonomy-policy.md` ⚠️ | chief-architect | ALL | 2026-07-21 | 90d |
| `ai-org/board-charter.md` | chief-architect | ALL | 2026-07-21 | 180d |
| `ai-org/debate-protocol.md` | chief-architect | ALL | 2026-07-21 | 180d |
| `ai-org/knowledge-base-spec.md` | chief-architect | ALL | 2026-07-20 | 180d |
| `ai-org/review-log.md` ⚠️ | chief-architect | CA, CR, SR, DS | 2026-07-21 | 90d |
| `architecture/auth.md` ⚠️ | principal-security | P-SE, SR, BE, CR | 2026-07-21 | 90d |
| `architecture/backend.md` ⚠️ | principal-data | P-DA, BE, CR, QA | 2026-07-21 | 90d |
| `architecture/client.md` ⚠️ | principal-client | P-CL, FE, RF, CR | 2026-07-21 | 90d |
| `architecture/media-pipeline.md` | principal-playback | P-PB, P-DA, BE, P-SE | 2026-11-02 | 90d |
| `architecture/overview.md` ⚠️ | chief-architect | ALL | 2026-07-20 | 90d |
| `architecture/playback.md` ⚠️ | principal-playback | P-PB, P-PF, CR, QA, FE | 2026-07-21 | 90d |
| `architecture/post-sharing.md` | chief-architect | P-CL, P-SE, P-DA, P-PF, FE, BE | 2026-10-19 | 90d |
| `architecture/realtime.md` ⚠️ | principal-realtime | P-RT, BE, P-DA, QA | 2026-07-21 | 90d |
| `glossary.md` | chief-architect | ALL | 2026-07-20 | 180d |
| `INDEX.md` ⚠️ | chief-architect | ALL | 2026-07-20 | 90d |
| `operations/current-work.md` | chief-architect | ALL | 2027-01-01 | 14d |
| `operations/deployment.md` ⚠️ | principal-platform | DO, P-PF | 2026-09-30 | 90d |
| `operations/infrastructure.md` ⚠️ | principal-platform | P-PF, DO, P-DA | 2026-07-21 | 90d |
| `operations/play-production-checklist.md` ⚠️ | principal-platform | DO, P-PF | 2026-08-14 | 90d |
| `operations/runbooks/disable-autonomy.md` | chief-architect | ALL, human | 2026-07-21 | 180d |
| `operations/runbooks/incident-response.md` | principal-platform | DO, P-PF, P-SE, human | 2026-07-21 | 180d |
| `operations/runbooks/keystore-recovery.md` | principal-platform | DO, P-PF, human | 2026-07-22 | 180d |
| `operations/scaling-assumptions.md` ⚠️ | principal-data | P-DA, P-PF, CA, DC | 2026-07-21 | 90d |
| `operations/third-party.md` | principal-platform | P-PF, CA, DO | 2026-07-21 | 365d |
| `security/model.md` ⚠️ | principal-security | P-SE, SR, P-DA, BE, ALL | 2026-07-21 | 90d |
| `security/threat-model.md` 🔒 | principal-security | P-SE, SR, CA | 2026-07-21 | 180d |
| `standards/environments.md` | principal-platform | ALL | 2026-12-24 | 90d |

## Tier 4 — Append-only

| Document | Owner | Consumers | Verified | SLA |
|---|---|---|---|---|
| `debt/proposals/0001-hedge-the-patch.md` | principal-playback | CA, TR, ALL | 2026-07-21 | 9999d |
| `debt/proposals/0002-version-storage-config.md` | principal-data | CA, TR, ALL | 2026-07-21 | 9999d |
| `debt/proposals/0003-in-app-account-deletion.md` | principal-client | CA, TR, ALL | 2026-07-22 | 9999d |
| `debt/proposals/0004-harden-stories-backend.md` | principal-data | CA, TR, ALL | 2026-07-24 | 9999d |
| `debt/proposals/0004-harden-stories-draft.md` | chief-architect | CA, TR, ALL | 2026-07-24 | 9999d |
| `debt/proposals/0005-restore-the-messages-write-boundary.md` 🔒 ⚠️ | chief-architect | CA, TR, ALL | 2026-07-29 | 30d |
| `debt/proposals/0006-null-author-rendering.md` | principal-client | CA, TR, ALL | 2026-07-29 | 9999d |
| `debt/proposals/0007-settings-screen.md` | principal-client | CA, TR, ALL | 2026-07-30 | 9999d |
| `debt/proposals/0008-delete-account-flow.md` | principal-client | CA, TR, ALL | 2026-07-30 | 9999d |
| `debt/proposals/0009-cover-cropping-on-mobile.md` | chief-architect | CA, TR, ALL | 2026-08-04 | 9999d |
| `debt/proposals/0010-home-feed-ranking.md` | principal-data | CA, TR, ALL | 2026-08-16 | 9999d |
| `debt/proposals/0011-disappearing-media-in-chat.md` | principal-client | CA, TR, ALL | 2026-11-02 | 9999d |
| `debt/proposals/TEMPLATE.md` | chief-architect | CA, TR, ALL | 2026-07-21 | 9999d |
| `decisions/0001-single-audio-engine.md` | principal-playback | ALL | 2026-07-21 | 9999d |
| `decisions/0002-patched-video-library.md` | principal-playback | ALL | 2026-07-21 | 9999d |
| `decisions/0003-on-device-waveform-decode.md` | principal-playback | ALL | 2026-07-21 | 9999d |
| `decisions/0004-supabase-direct-no-api-tier.md` | principal-data | ALL | 2026-07-21 | 9999d |
| `decisions/0005-ios-platform-status.md` | principal-platform | ALL | 2026-07-21 | 9999d |
| `decisions/0006-maintain-patched-video-until-trigger.md` | principal-playback | ALL | 2026-07-21 | 9999d |
| `decisions/0007-storage-policies-unversioned.md` | principal-security | ALL | 2026-07-21 | 9999d |
| `decisions/0008-notification-recipients-derived-server-side.md` | principal-realtime | ALL | 2026-07-22 | 9999d |
| `decisions/0009-stories-backend-audit-and-hardening.md` | principal-data | ALL | 2026-07-24 | 9999d |
| `decisions/0009-stories-harden-draft-declarative-rls.md` | chief-architect | ALL | 2026-07-24 | 9999d |
| `decisions/0011-patch-hedge-ratification-and-scope-correction.md` | principal-playback | ALL | 2026-07-24 | 9999d |
| `decisions/0012-storage-config-ratification-and-modifications.md` | principal-security | ALL | 2026-07-24 | 9999d |
| `decisions/0013-story-clip-session.md` | chief-architect | ALL | 2026-07-25 | 9999d |
| `decisions/0014-reject-widening-msg-update-for-orphaned-messages.md` | chief-architect | ALL | 2026-07-29 | 9999d |
| `decisions/0015-web-creator-dashboard.md` | chief-architect | ALL | 2026-08-05 | 9999d |
| `decisions/0016-ship-ios.md` | chief-architect | ALL | 2026-09-08 | 9999d |
| `decisions/0017-rights-enforcement-before-rights-detection.md` | chief-architect | ALL | 2026-09-22 | 9999d |
| `decisions/0018-rights-enforcement-under-campaign-volume.md` | chief-architect | ALL | 2026-09-22 | 9999d |
| `decisions/0019-rights-declaration-for-a-cover-friendly-platform.md` | chief-architect | ALL | 2026-09-22 | 9999d |
| `decisions/0020-rights-flow-review-and-the-freeze-that-does-not-freeze.md` | chief-architect | ALL | 2026-09-23 | 9999d |
| `decisions/0021-retire-the-waitlist-backend.md` | chief-architect | ALL | 2026-09-24 | 9999d |
| `decisions/0022-jam-suggestions-store-authorization-delivery.md` | chief-architect | ALL | 2026-09-29 | 9999d |
| `decisions/0023-listener-tap-routing-in-a-jam.md` | chief-architect | ALL | 2026-09-29 | 9999d |
| `decisions/0024-ios-scene-lifecycle.md` | chief-architect | ALL | 2026-09-30 | 9999d |
| `decisions/0025-hide-and-purge-unconfirmed-accounts.md` | chief-architect | ALL | 2026-10-07 | 9999d |
| `decisions/0027-spotify-reposts.md` | chief-architect | ALL | 2026-10-09 | 9999d |
| `decisions/0028-repost-audience-profile-switch.md` | chief-architect | ALL | 2026-10-09 | 9999d |
| `decisions/0029-scheduled-pushes-from-the-database.md` | chief-architect | ALL | 2026-10-14 | 9999d |
| `decisions/0030-new-on-livil-is-for-you-filtered-to-uploads.md` | chief-architect | ALL | 2026-10-14 | 9999d |
| `decisions/0031-gifs-in-comments.md` | chief-architect | ALL | 2026-10-16 | 9999d |
| `decisions/0032-music-score.md` | chief-architect | ALL | 2026-10-18 | 9999d |
| `decisions/0033-transcode-uploads-server-side.md` | chief-architect | ALL | 2026-10-26 | 9999d |
| `decisions/0034-studio-exclusive-audio-ownership.md` | chief-architect | ALL | 2026-10-30 | 9999d |
| `decisions/0035-studio-pitch-correction-route.md` | chief-architect | ALL | 2026-10-30 | 9999d |
| `decisions/0036-studio-publishing-path.md` | chief-architect | ALL | 2026-10-30 | 9999d |
| `decisions/0037-studio-master-at-render-with-true-peak-limiter.md` | chief-architect | ALL | 2026-11-01 | 9999d |
| `decisions/0038-test-environment-lt1.md` | chief-architect | ALL | 2026-12-24 | 9999d |
| `decisions/0039-sponsorship-database.md` | chief-architect | ALL | 2027-01-02 | 9999d |
| `decisions/TEMPLATE.md` | chief-architect | ALL | 2026-07-21 | 9999d |
| `incidents/README.md` 🔒 | chief-architect | ALL | 2026-07-21 | 9999d |

## Tier 5 — Narrative

| Document | Owner | Consumers | Verified | SLA |
|---|---|---|---|---|
| `ai-org/ENGINEERING_CONSTITUTION.md` | human | ALL | 2026-07-20 | 365d |

## Ownership

| Owner | Documents |
|---|---:|
| chief-architect | 48 |
| human | 1 |
| principal-client | 10 |
| principal-data | 10 |
| principal-platform | 8 |
| principal-playback | 8 |
| principal-realtime | 2 |
| principal-security | 6 |

Every document has exactly one accountable owner — a surface nobody owns will decay
(Constitution P48).
