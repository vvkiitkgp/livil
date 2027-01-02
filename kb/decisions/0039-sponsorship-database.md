---
tier: 4
owner: chief-architect
consumers: [ALL]
last_verified: 2027-01-02
verify_every: 9999d
verified_by: manual
visibility: public
supersedes: []
related_adrs: [ADR-0004, ADR-0015, ADR-0038]
---

# ADR-0039 — Store sponsorships as per-date items with an append-only ledger

| | |
|---|---|
| **Status** | **Accepted** by the owner, 2027-01-02. Built in `20270103000000` to `20270103030000`; applied when the pull request merges |
| **Date** | 2027-01-02 |
| **Domain** | data, security |
| **Decided by** | Board debate: principal-data, principal-security, adversarial-critic; moderated by the chief-architect. Not routed: client, platform, playback, realtime (no player, push, Jam or native change here). The critic *partially refuted* the first consensus and, in a closing pass, found no blocker in the revision; its remaining fixes are included here |

---

## Context

A sponsor books an ad option on a song for chosen dates. Livil reviews the ad, the artist answers, and each accepted date is settled after it ends. Both sides
use the web app; listeners use the mobile app. What makes this hard:

- **There is no API tier** (ADR-0004). Rules about ownership, steps, slots and money must hold in the database.
- **The mobile app in the stores cannot change at the same time.** Sign-up, deleting a song and deleting an account must behave as they do today, and
  sponsorship code must never make a deletion fail.
- **Songs and accounts disappear; bookings and their records must outlive them.** Account deletion is one transaction.
- **Two people can act on the same date at once**: two accepts, a cancel and an accept, a deletion and a send.
- **Scheduled work can run late**, and the test project runs no scheduled jobs (ADR-0038).

## Decision

**1. Identity: convert a normal account after sign-up.** `handle_new_user()` is not touched. A sponsor signs up as anyone does and confirms the email.
`sponsor_register()` then, in one transaction, takes a per-user lock, locks the profile row, checks eligibility in a later statement, removes the placeholder
profile and inserts the sponsor account.

- It refuses ops accounts, accounts that finished listener onboarding, and accounts with content or social activity of their own. Something received from
  another person does not block registration.
- A profile and a sponsor account cannot coexist. A trigger on `profiles` takes the same lock and enforces the other side.
- `feature_testers.user_id` must point at `auth.users` first, so that a sponsor can be a tester.

**2. No foreign keys to users, profiles, tracks or posts.** Sponsorship tables store those ids as plain values, plus snapshots of what a record must still show
later. A catalog test asserts this. Foreign keys between sponsorship tables are normal.

**3. One lock order: T, P, R, W.**

| | Lock | Taken by |
|---|---|---|
| **T** | advisory lock per track | send (shared), accept and stop-monetization (exclusive) |
| **P** | the song's upload post, `FOR KEY SHARE` | send, accept |
| **R** | the request, `FOR UPDATE` | accept, cancel, review, decline, tick |
| **W** | the sponsor's wallet account, `FOR NO KEY UPDATE` | send, the only debit |

A function may skip a lock but never take one out of order. Accept reads the track id unlocked, locks, then re-checks everything. Timestamps and date checks use
`clock_timestamp()` after the locks are held. Deletions take only their own row locks, and meet send and accept at P.

**4. Slots are taken on accept.** There is one item per ad option per date. A pending item holds no slot, so an artist can compare several requests. By default
one sponsor is accepted per track, option and date; an artist's plan may allow more, read at the moment of accepting. The default case refuses if any accepted
or completed item exists. A new accept takes the lowest free `slot_no`, and a
partial unique index on `(track, option, date, slot_no)` is the backstop. Prices are copied onto the item at send; an absent price
means "not offered" and zero is a real price.

**5. Item states.** `pending` may become `accepted`, `declined`, `cancelled`, `expired`, `ad_rejected` or `song_removed`. `accepted` may become `completed`, `song_removed` or `stopped`.

The request stores only its review phase; its outcome is derived from its items. Clients have no write privileges, and a trigger refuses any other transition.
`stopped` is an ops action on accepted dates that are not over, with an actor and a reason. Both sides are told, and the slot reopens. Ops can also withdraw a
reviewed ad the artist has not answered yet (`ad_rejected`). An append-only item log records every change (from, to, time, actor, cause),
including for zero-price items.

**6. Ledger: one row per movement, from one account to another.**

- Each row has a from-account, a to-account and a positive integer amount, so every movement balances by construction. Updates, deletes and truncation are refused. Balances are computed from entries, never stored.
- Each item has at most one hold and at most one ending (release or credit), by unique index. One internal function inserts entries. It reads the amount from
  the item, and a trigger re-checks the accounts, owner, amount and that the hold came first.
- A mismatch query compares entries, item states, dates, removals and the item log. It must return no rows, in tests and in a nightly check.
- Entries record obligations between parties; the schema is neutral about the payment provider. **Paid bookings are refused by a server setting until payments
  ship.** Functions for money entering or leaving, and correction rows, are not built now; they are additive later.

**7. A removed song is settled by timestamp, not by when a job ran.** Small triggers on deleting the upload post, deleting the track and taking it down insert
into an append-only removals table. They are wrapped so that they cannot fail the deletion. A removal is recorded only when no upload post remains. Stopping
monetization writes the same row. No money moves inside a deletion.

An item is credited only if no removal falls between the request's creation and the end of the ad day. Ad days are Asia/Kolkata calendar dates. Restoring or
republishing a song never revives a booking, and an accept is refused if a removal exists since the request was made.

**8. The tick.** One scheduled function expires unanswered dates, settles accepted dates shortly after the day ends, closes requests, and handles removed songs
and deleted accounts. It is idempotent, runs singly, skips locked requests and isolates each one in a subtransaction. Ops can call it by hand.

- A late tick gives the same answer as a punctual one, and every function checks dates itself.
- It sweeps for songs that are no longer live but have no removal row, and records one with cause `swept`, timed before the song was checked. Dates not yet
  over are released. Any unsettled past date of a request older than a swept removal is flagged `needs_review`, never credited automatically. The tick skips
  flagged items; an ops function credits or releases each one with a logged reason.
- **Deleted sponsor:** pending items are released, contact details are scrubbed, accepted dates still run. **Deleted artist:** dates not over are released;
  dates already earned stay recorded as owed.

**9. Turning the feature off.** With the flag off, registering, pricing, browsing songs, sending and accepting are refused. Cancelling, declining, expiry, booking
reads and the tick
keep working, so nothing already booked is stranded.

**10. Functions stay in `public`, with an asserted allowlist.** Every function is `SECURITY DEFINER` with a pinned search path and its own identity and
ownership check. Execution is revoked by default. Each migration ends with a block that fails unless the client-callable functions match an exact list and
clients hold no privileges on sponsorship tables. Deny tests run on the migration's own grants, before CI adds any. "Not yours" and "not found" return the same
error. An artist sees a request only after Livil's review, and never the sponsor's contact or wallet details. A sponsor never learns who else booked.

**11. Ad files are private and frozen.** They live in a private, insert-only bucket, one folder per account, with type and size limits. Sending checks that each
file exists in the caller's own folder and then freezes the files, text and link. Readers are the sponsor, ops and, after review, the artist.

**12. Two deliveries.**

- **J1**, in two or three migrations: everything above, dashboard notifications (separate from `activity_notifications`, which shipped apps render), and the
  reads the dashboards start from: priced songs, availability and quote, request lists and details, artist calendar, ops review queue, wallet entries.
- **J2**, before any ad appears in the app: serving ads, listener access to ad files, ad events and results.

J1 is accepted only with two-connection race tests on production's Postgres major version: accept against accept, cancel and account deletion; send against
send; tick against cancel; register against profile creation. A randomised mix, and a check that removing a guard makes a test fail, complete it.

## Alternatives considered

| Alternative | Why rejected |
|---|---|
| Branch on sign-up metadata in `handle_new_user()` | Changes a path every new user goes through, does not cover Google sign-in, and still needs the same two-way exclusion afterwards |
| Keep a hidden profile for sponsors | Every present and future query that shows people would have to remember to exclude it |
| Classic two-line ledger | Needs a deferred check that the lines sum to zero. Every movement here has exactly two sides, so one row cannot be unbalanced |
| Cached balance column | A second truth that can drift from the entries. Add one only if summing is measured to be slow |
| Refund inside the delete | A fault in sponsorship code could block deleting a song or an account, and puts wallet locks in that transaction |
| Internal functions in a private schema | The repository's existing schema checks cover `public`, so internals would leave their coverage. See Dissent |
| Take the slot at request time | An unanswered request would block a date, and the artist could not choose between sponsors |
| Foreign keys to users and songs | `SET NULL` loses the identity, `CASCADE` loses the record, and a restricting key blocks account deletion |

## Consequences

**Easier:** tracing any booking, showing why a date was or was not credited, adding payments later, recovering from a late job. **Costs:**

- No referential integrity at the edges. Orphan ids are normal, and snapshots can go stale.
- Registering as a sponsor deletes the placeholder profile, and anything others attached to it. A person who already uses Livil needs another email address.
- The lock order is a convention that every new function must follow; only the race tests defend it.
- A refund waits for the next tick. A removal the triggers miss needs the sweep and sometimes a person.
- The ledger ships before paid bookings, exercised only by tests, and no ad can be shown until J2.

**Decided later, before paid bookings are enabled:** who bears the cost of a stopped paid ad (until then the money returns to the sponsor), and how an amount owed to a deleted account is handled. If money
must be held per booking, a payment step is added before review and refunds become asynchronous; items, slots, removals and the log are unaffected.

## Dissent

- **Private schema (principal-security).** Argued that internal functions belong in a schema the API does not expose, so a wrong grant alone could not make one
  callable. Not adopted, because existing checks would stop covering them. The asserted allowlist is the substitute.
- **Identity (principal-data).** First argued for the metadata branch as a convenience. Adopted: conversion after sign-up.
- **Lock order.** Security proposed request first, data proposed track first. In cross-examination each conceded to the other; the data order was taken because
  deletion meets send and accept at the post.
- **Song gone with no removal row.** Data wanted an automatic backdated refund, security wanted review. Adopted: automatic for dates not over, review for past
  dates that need judgement.
- **Stopping an ad.** Security wanted settlement frozen, data wanted only zero-price items stopped. The freeze was cut after the critic showed it is unreachable
  while paid bookings are refused. It returns as a question when they are enabled.
- **Artist blocking a sponsor.** Security wanted it in the first delivery. Deferred until sponsor sign-up is open.

## Revisit when

- Paid bookings are about to be enabled, or the payment design holds money per booking instead of as a balance.
- Summing a balance is measured to be slow, or the mismatch query returns a row in production.
- A deadlock is logged, or a new lock is needed outside T, P, R, W.
- The schema checks learn to cover other schemas: reconsider the private schema.
- One account must be both artist and sponsor, or ops review of missing removals becomes routine.

---

> **ADRs are append-only.** To change this decision, write a new ADR and mark this one `Superseded by ADR-NNNN`.
