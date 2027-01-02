---
tier: 1
owner: principal-data
consumers: [P-DA, BE, QA, DC]
last_verified: 2027-01-02
verify_every: 9999d
verified_by: generated
visibility: public
supersedes: []
related_adrs: []
---

# Data Model

> **GENERATED FILE — DO NOT EDIT.**
> Produced by `npm run kb:generate`. Edits are overwritten on the next run.
> To change this document, change the generator or the source it reads.

Reconstructed from 195 migration(s) in `supabase/migrations/`.

## ⚠️ This schema is incomplete

**0 table(s) are referenced by migrations but never created in this
repository.** They predate the migration directory and were created directly in the hosted
project. Their columns, constraints, and policies exist only in production.

The consequence is that **this database cannot be rebuilt from this repository**, and the
authorization model on those tables cannot be reviewed from source. Constitution P51 says
production state that exists nowhere in the repository is state we cannot reason about,
review, or restore. Closing this requires a baseline schema dump.

## Tables defined in this repository

83 table(s).

### `account_exit_feedback`

RLS enabled · defined in `20261012000000_account_exit_feedback.sql`

| Column | Definition |
|---|---|
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `user_id` | `uuid UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL` |
| `reason` | `text CHECK (reason IN ( 'no_music', 'no_friends', 'bugs', 'hard_to_use', 'privacy', 'break', 'other' ))` |
| `note` | `text CHECK (note IS NULL OR char_length(note) BETWEEN 1 AND 1000)` |
| `platform` | `text CHECK (platform IN ('ios', 'android', 'web'))` |
| `account_age_days` | `integer CHECK (account_age_days >= 0)` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |

**Table constraints**

- `CONSTRAINT account_exit_feedback_not_empty CHECK (reason IS NOT NULL OR note IS NOT NULL)`

**Indexes**

- `account_exit_feedback_created_at_desc_idx` `(created_at DESC)`

### `activity_notifications`

RLS enabled · realtime · defined in `20260608000000_activity_notifications.sql`

| Column | Definition |
|---|---|
| `id` | `uuid primary key default gen_random_uuid()` |
| `recipient_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `type` | `text not null check (type in ( 'like','comment','repost','play_milestone', 'new_fan','friend_accepted','friend_rejected'))` |
| `actor_id` | `uuid references public.profiles(id) on delete set null` |
| `post_id` | `uuid references public.posts(id) on delete cascade` |
| `agg_key` | `text` |
| `agg_count` | `int not null default 1` |
| `payload` | `jsonb not null default '{}'::jsonb` |
| `is_read` | `boolean not null default false` |
| `created_at` | `timestamptz not null default now()` |
| `updated_at` | `timestamptz not null default now()` |

**Indexes**

- **unique** `activity_notifications_agg_uq` `(recipient_id, agg_key) where agg_key is not null`
- `activity_notifications_recipient_idx` `(recipient_id, updated_at desc)`
- `activity_notifications_unread_idx` `(recipient_id) where is_read = false`
- `activity_notifications_mention_actor_idx` `(actor_id, created_at) where type = 'mention'`
- `activity_notifications_mention_key_idx` `(agg_key) where type = 'mention'`

### `album_tracks`

RLS enabled · defined in `20260616000000_albums_and_playlist_visibility.sql`

| Column | Definition |
|---|---|
| `album_id` | `uuid not null references public.albums(id) on delete cascade` |
| `track_id` | `uuid not null references public.tracks(id) on delete cascade` |
| `position` | `integer not null check (position >= 0)` |
| `added_at` | `timestamptz not null default now()` |

**Table constraints**

- `primary key (album_id, track_id)`

**Indexes**

- `album_tracks_track_idx` `(track_id)`
- **unique** `album_tracks_one_album_per_track` `(track_id)`
- **unique** `album_tracks_album_position` `(album_id, position)`

### `albums`

RLS enabled · defined in `20260616000000_albums_and_playlist_visibility.sql`

| Column | Definition |
|---|---|
| `id` | `uuid primary key default gen_random_uuid()` |
| `uploader_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `title` | `text not null check (char_length(trim(title)) between 1 and 120)` |
| `description` | `text` |
| `cover_art_url` | `text` |
| `release_date` | `date` |
| `created_at` | `timestamptz not null default now()` |

**Indexes**

- `albums_uploader_idx` `(uploader_id, created_at desc)`

### `app_switches`

RLS enabled · defined in `20261013000000_spotify_reposts.sql`

| Column | Definition |
|---|---|
| `key` | `text primary key check (key ~ '^[a-z][a-z0-9_]{1,62}$')` |
| `enabled` | `boolean not null default false` |
| `updated_at` | `timestamptz not null default now()` |

**Added by later migrations**

| Column | Definition | Migration |
|---|---|---|
| `testers_only` | `boolean not null default false` | `20261224000000_feature_flags.sql` |
| `min_ios_build` | `integer not null default 0` | `20261224000000_feature_flags.sql` |
| `min_android_build` | `integer not null default 0` | `20261224000000_feature_flags.sql` |

### `app_update_policy`

RLS enabled · defined in `20261018000000_app_update_policy.sql`

| Column | Definition |
|---|---|
| `platform` | `text primary key` |
| `latest_build` | `integer not null default 0` |
| `minimum_build` | `integer not null default 0` |
| `message` | `text` |
| `updated_at` | `timestamptz not null default now()` |

**Table constraints**

- `constraint app_update_policy_platform_check check (platform in ('ios', 'android'))`
- `constraint app_update_policy_builds_check
    check (minimum_build >= 0 and latest_build >= 0 and minimum_build <= latest_build)`
- `constraint app_update_policy_message_check
    check (message is null or char_length(message) between 1 and 280)`

**Triggers**

- `app_update_policy_touch` — before update (`20261018000000_app_update_policy.sql`)

### `badge_kinds`

RLS enabled · defined in `20260919000000_profile_badges_first_100.sql`

| Column | Definition |
|---|---|
| `badge` | `text primary key` |
| `slot_limit` | `integer` |
| `slots_reclaimable` | `boolean not null default false` |
| `created_at` | `timestamptz not null default now()` |

**Table constraints**

- `constraint badge_kinds_slot_limit_positive
    check (slot_limit is null or slot_limit >= 1)`
- `constraint badge_kinds_reclaim_needs_a_cap
    check (slot_limit is not null or slots_reclaimable = false)`

**Added by later migrations**

| Column | Definition | Migration |
|---|---|---|
| `reclaim_on_revoke` | `boolean not null default false` | `20260920000000_badge_slot_reclaim_split.sql` |
| `reclaim_on_delete` | `boolean not null default false` | `20260920000000_badge_slot_reclaim_split.sql` |

**Triggers**

- `trg_badge_kinds_guard_reclaim` — before update (`20260919000000_profile_badges_first_100.sql`)

### `blocked_users`

RLS enabled · defined in `20260808100000_blocked_users.sql`

| Column | Definition |
|---|---|
| `blocker_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `blocked_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `created_at` | `timestamptz not null default now()` |

**Table constraints**

- `primary key (blocker_id, blocked_id)`
- `constraint blocked_users_no_self check (blocker_id <> blocked_id)`

**Indexes**

- `blocked_users_blocked_idx` `(blocked_id)`

**Triggers**

- `trg_suggestion_dismissals_on_block` — after insert (`20261008000000_suggestions_follow_friendship.sql`)

### `chat_media_config`

RLS enabled · defined in `20261118000000_chat_media.sql`

| Column | Definition |
|---|---|
| `id` | `integer primary key default 1 check (id = 1)` |
| `function_url` | `text not null` |
| `anon_key` | `text not null` |

### `chat_media_saves`

RLS enabled · realtime · defined in `20261118000000_chat_media.sql`

| Column | Definition |
|---|---|
| `message_id` | `uuid not null references public.messages(id) on delete cascade` |
| `user_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `saved_at` | `timestamptz not null default now()` |

**Table constraints**

- `primary key (message_id, user_id)`

**Indexes**

- `chat_media_saves_message_idx` `(message_id)`

### `chat_vibe_kept`

RLS enabled · defined in `20261119030000_chat_vibe_keeps_points.sql`

| Column | Definition |
|---|---|
| `conversation_id` | `uuid primary key references public.conversations(id) on delete cascade` |
| `points` | `bigint not null default 0 check (points >= 0)` |

### `conversation_hides`

RLS enabled · defined in `20261119020000_chat_delete_rules.sql`

| Column | Definition |
|---|---|
| `user_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `conversation_id` | `uuid not null references public.conversations(id) on delete cascade` |
| `hidden_at` | `timestamptz not null default now()` |

**Table constraints**

- `primary key (user_id, conversation_id)`

**Indexes**

- `conversation_hides_conversation_idx` `(conversation_id)`

### `conversation_members`

RLS enabled · realtime · defined in `20260528000000_chat_jam.sql`

| Column | Definition |
|---|---|
| `conversation_id` | `uuid references conversations(id) on delete cascade` |
| `user_id` | `uuid references profiles(id) on delete cascade` |
| `role` | `text default 'member' check (role in ('admin', 'member'))` |
| `last_read_at` | `timestamptz default now()` |
| `joined_at` | `timestamptz default now()` |

**Table constraints**

- `primary key (conversation_id, user_id)`

**Added by later migrations**

| Column | Definition | Migration |
|---|---|---|
| `last_delivered_at` | `timestamptz` | `20261119000000_chat_delivered_receipts.sql` |
| `read_receipt_at` | `timestamptz` | `20261120000000_chat_seen_time_and_typing.sql` |

**Indexes**

- `(unnamed)` `(user_id)`

**Triggers**

- `trg_conversation_members_freeze_identity` — before update (`20260722000000_liv10_authorization_guards.sql`)
- `trg_conversation_members_delivered_forward` — before insert or update (`20261119000000_chat_delivered_receipts.sql`)
- `trg_conversation_members_read_receipt` — before insert or update (`20261120000000_chat_seen_time_and_typing.sql`)

### `conversations`

RLS enabled · defined in `20260528000000_chat_jam.sql`

| Column | Definition |
|---|---|
| `id` | `uuid primary key default gen_random_uuid()` |
| `kind` | `text not null check (kind in ('dm', 'group'))` |
| `name` | `text` |
| `avatar_url` | `text` |
| `created_by` | `uuid references profiles(id) on delete set null` |
| `last_message_at` | `timestamptz` |
| `last_message_preview` | `text` |
| `created_at` | `timestamptz default now()` |

**Triggers**

- `trg_conversations_freeze_derived` — before update (`20260722180000_fix_comment_like_counts_and_conversation_drift.sql`)

### `copyright_scan_attempts`

RLS enabled · defined in `20261028000000_copyright_scan_attempts.sql`

| Column | Definition |
|---|---|
| `id` | `bigint generated always as identity primary key` |
| `user_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `track_id` | `uuid not null` |
| `full_song` | `boolean not null default false` |
| `created_at` | `timestamptz not null default now()` |

**Indexes**

- `copyright_scan_attempts_user_created_idx` `(user_id, created_at desc)`

### `deleted_accounts`

RLS enabled · defined in `20260730000000_liv74_delete_messages_and_deletion_ledger.sql`

| Column | Definition |
|---|---|
| `id` | `bigint generated always as identity primary key` |
| `email_sha256` | `text` |
| `username` | `text` |
| `deleted_at` | `timestamptz not null default now()` |

**Indexes**

- `deleted_accounts_username_idx` `(username)`
- `deleted_accounts_email_idx` `(email_sha256)`

### `device_tokens`

RLS enabled · defined in `00000000000000_baseline_schema.sql`

| Column | Definition |
|---|---|
| `id` | `uuid not null primary key default gen_random_uuid()` |
| `user_id` | `uuid not null references auth.users(id) on delete cascade` |
| `token` | `text not null` |
| `platform` | `text not null default 'android'` |
| `device_id` | `text not null` |
| `created_at` | `timestamptz not null default now()` |
| `updated_at` | `timestamptz not null default now()` |

**Table constraints**

- `unique (user_id, device_id)`
- `constraint device_tokens_platform_check check (platform in ('android', 'ios'))`

**Indexes**

- `device_tokens_user_id_idx` `(user_id)`

### `feature_testers`

RLS enabled · defined in `20261224000000_feature_flags.sql`

| Column | Definition |
|---|---|
| `user_id` | `uuid primary key references public.profiles (id) on delete cascade` |
| `created_at` | `timestamptz not null default now()` |

### `follows`

RLS enabled · defined in `00000000000000_baseline_schema.sql`

| Column | Definition |
|---|---|
| `follower_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `following_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `kind` | `text not null default 'star'` |
| `created_at` | `timestamptz not null default now()` |

**Table constraints**

- `primary key (follower_id, following_id)`
- `constraint follows_check check (follower_id <> following_id)`
- `constraint follows_kind_check check (kind = 'star')`

**Indexes**

- `follows_following_id_idx` `(following_id, created_at desc)`
- `idx_follows_follower_kind` `(follower_id, kind, following_id)`

**Triggers**

- `trg_follows_profile_counts` — after insert or delete (`20260722120000_capture_counter_triggers.sql`)

### `friendships`

RLS enabled · realtime · defined in `00000000000000_baseline_schema.sql`

| Column | Definition |
|---|---|
| `user_a_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `user_b_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `status` | `text not null` |
| `requested_by` | `uuid not null references public.profiles(id) on delete cascade` |
| `created_at` | `timestamptz not null default now()` |
| `accepted_at` | `timestamptz` |

**Table constraints**

- `primary key (user_a_id, user_b_id)`
- `constraint friendships_check check (user_a_id < user_b_id)`
- `constraint friendships_check1 check (requested_by = user_a_id or requested_by = user_b_id)`
- `constraint friendships_status_check check (status in ('pending', 'accepted', 'blocked'))`

**Indexes**

- `friendships_status_idx` `(status)`
- `friendships_user_b_idx` `(user_b_id)`
- `idx_friendships_user_a_status` `(user_a_id, status)`
- `idx_friendships_user_b_status` `(user_b_id, status)`

**Triggers**

- `trg_friendships_create_dm_on_accept` — after update (`20260812000000_liv25_dm_on_friend_accept.sql`)
- `trg_suggestion_dismissals_clear_on_accept` — after update (`20261008000000_suggestions_follow_friendship.sql`)

### `jam_queue`

RLS enabled · defined in `20260528000000_chat_jam.sql`

| Column | Definition |
|---|---|
| `id` | `uuid primary key default gen_random_uuid()` |
| `jam_room_id` | `uuid references jam_rooms(id) on delete cascade` |
| `track_id` | `uuid references tracks(id)` |
| `suggested_by` | `uuid references profiles(id)` |
| `position` | `integer` |
| `upvotes` | `integer default 0` |
| `added_at` | `timestamptz default now()` |

**Indexes**

- `(unnamed)` `(jam_room_id, position)`

### `jam_room_members`

RLS enabled · defined in `20260528000000_chat_jam.sql`

| Column | Definition |
|---|---|
| `jam_room_id` | `uuid references jam_rooms(id) on delete cascade` |
| `user_id` | `uuid references profiles(id) on delete cascade` |
| `role` | `text default 'listener' check (role in ('host', 'listener'))` |
| `permissions` | `jsonb default '{"can_play_pause":false` |
| `joined_at` | `timestamptz default now()` |

**Table constraints**

- `primary key (jam_room_id, user_id)`

**Triggers**

- `trg_jam_room_members_insert_guard` — before insert (`20260930000000_jam_suggestions.sql`)

### `jam_rooms`

RLS enabled · defined in `20260528000000_chat_jam.sql`

| Column | Definition |
|---|---|
| `id` | `uuid primary key default gen_random_uuid()` |
| `conversation_id` | `uuid references conversations(id) on delete cascade` |
| `host_id` | `uuid references profiles(id)` |
| `status` | `text default 'active' check (status in ('active', 'ended'))` |
| `current_track_id` | `uuid references tracks(id)` |
| `playback_position_ms` | `bigint default 0` |
| `is_playing` | `boolean default false` |
| `host_clock_at` | `timestamptz` |
| `started_at` | `timestamptz default now()` |
| `ended_at` | `timestamptz` |

**Added by later migrations**

| Column | Definition | Migration |
|---|---|---|
| `last_played_at` | `timestamptz` | `20260930000000_jam_suggestions.sql` |

**Indexes**

- `(unnamed)` `(conversation_id) where status = 'active'`

**Triggers**

- `trg_jam_rooms_clear_suggestions` — after update of status (`20260930000000_jam_suggestions.sql`)
- `trg_jam_rooms_guard` — before update (`20260930000000_jam_suggestions.sql`)
- `trg_jam_rooms_server_time` — before insert or update of ended_at (`20261105000000_server_time_on_writes.sql`)

### `jam_suggestions`

RLS enabled · realtime · defined in `20260930000000_jam_suggestions.sql`

| Column | Definition |
|---|---|
| `id` | `uuid primary key default gen_random_uuid()` |
| `jam_room_id` | `uuid not null references public.jam_rooms (id) on delete cascade` |
| `post_id` | `uuid not null references public.posts (id) on delete cascade` |
| `suggested_by` | `uuid not null references public.profiles (id) on delete cascade` |
| `status` | `text not null default 'waiting' check (status in ('waiting', 'queued', 'played'))` |
| `created_at` | `timestamptz not null default now()` |
| `status_at` | `timestamptz` |

**Table constraints**

- `unique (jam_room_id, post_id, suggested_by)`

**Indexes**

- `jam_suggestions_room_created_idx` `(jam_room_id, created_at desc)`

**Triggers**

- `trg_jam_suggestions_guard` — before insert or update (`20260930000000_jam_suggestions.sql`)
- `trg_jam_suggestions_reject_spotify` — before insert or update of post_id (`20261013000000_spotify_reposts.sql`)

### `listen_sessions`

RLS enabled · realtime · defined in `20260515120000_home_feed_listen_sessions_recent_tracks.sql`

| Column | Definition |
|---|---|
| `user_id` | `uuid PRIMARY KEY REFERENCES public.profiles (id) ON DELETE CASCADE` |
| `track_title` | `text NOT NULL` |
| `artist_name` | `text NOT NULL` |
| `updated_at` | `timestamptz NOT NULL DEFAULT timezone('utc', now())` |

**Added by later migrations**

| Column | Definition | Migration |
|---|---|---|
| `playing` | `boolean not null default false` | `20260925000000_listening_now.sql` |
| `post_id` | `uuid references public.posts(id) on delete set null` | `20260925000000_listening_now.sql` |

**Triggers**

- `listen_sessions_stamp` — before insert or update (`20260925000000_listening_now.sql`)

### `message_reactions`

RLS enabled · realtime · defined in `20260528000000_chat_jam.sql`

| Column | Definition |
|---|---|
| `message_id` | `uuid references messages(id) on delete cascade` |
| `user_id` | `uuid references profiles(id) on delete cascade` |
| `emoji` | `text not null` |
| `created_at` | `timestamptz default now()` |

**Table constraints**

- `primary key (message_id, user_id, emoji)`

**Indexes**

- `(unnamed)` `(message_id)`

### `messages`

RLS enabled · realtime · defined in `20260528000000_chat_jam.sql`

| Column | Definition |
|---|---|
| `id` | `uuid primary key default gen_random_uuid()` |
| `conversation_id` | `uuid references conversations(id) on delete cascade not null` |
| `sender_id` | `uuid references profiles(id)` |
| `kind` | `text default 'text' check (kind in ('text', 'track_share', 'jam_invite', 'sticker', 'system'))` |
| `body` | `text` |
| `metadata` | `jsonb` |
| `reply_to_id` | `uuid references messages(id)` |
| `created_at` | `timestamptz default now()` |
| `deleted_at` | `timestamptz` |

**Indexes**

- `(unnamed)` `(conversation_id, created_at desc)`
- `messages_conversation_sender_created_idx` `(conversation_id, sender_id, created_at desc)`

**Triggers**

- `after_message_insert` — after insert (`20260528000000_chat_jam.sql`)
- `trg_messages_freeze_identity` — before update (`20260729000000_liv78_msg_update_with_check.sql`)
- `after_message_delete` — after delete (`20260730000000_liv74_delete_messages_and_deletion_ledger.sql`)
- `trg_messages_stamp_created_at` — before insert (`20261105000000_server_time_on_writes.sql`)
- `trg_conversation_preview_on_message_delete` — after update of deleted_at (`20261119010000_chat_delete.sql`)

### `moderation_actions`

RLS enabled · defined in `20260923010000_track_takedown.sql`

| Column | Definition |
|---|---|
| `id` | `uuid primary key default gen_random_uuid()` |
| `actor_id` | `uuid` |
| `action` | `text not null check (action in ('takedown', 'restore', 'purge_media'))` |
| `track_id` | `uuid` |
| `target_owner_id` | `uuid` |
| `reason` | `text check (reason is null or char_length(reason) <= 1000)` |
| `snapshot` | `jsonb` |
| `created_at` | `timestamptz not null default now()` |

**Indexes**

- `moderation_actions_track_idx` `(track_id, created_at desc)`
- `moderation_actions_owner_idx` `(target_owner_id, created_at desc)`

**Triggers**

- `trg_moderation_actions_append_only` — BEFORE UPDATE OR DELETE (`20260923010000_track_takedown.sql`)
- `trg_moderation_actions_pin` — BEFORE INSERT (`20260923010000_track_takedown.sql`)

### `music_scores`

RLS enabled · defined in `20261104000000_music_score.sql`

| Column | Definition |
|---|---|
| `user_id` | `uuid primary key references public.profiles(id) on delete cascade` |
| `score` | `integer not null default 0 check (score >= 0)` |
| `computed_at` | `timestamptz not null default now()` |

### `notification_preferences`

RLS enabled · defined in `20260803120000_notification_preferences.sql`

| Column | Definition |
|---|---|
| `user_id` | `uuid primary key references auth.users(id) on delete cascade` |
| `social` | `boolean not null default true` |
| `activity` | `boolean not null default true` |
| `messages` | `boolean not null default true` |
| `jam` | `boolean not null default true` |
| `updated_at` | `timestamptz not null default now()` |

**Added by later migrations**

| Column | Definition | Migration |
|---|---|---|
| `reminders` | `boolean not null default true` | `20261025000000_scheduled_pushes.sql` |
| `new_music` | `boolean not null default true` | `20261026000000_new_on_livil_feed.sql` |
| `new_music` | `boolean not null default true` | `20261027000000_new_music_pushes.sql` |
| `mentions` | `boolean not null default true` | `20261110000000_mentions.sql` |

### `ops_copyright_reviews`

RLS enabled · defined in `20261004010000_copyright_matches_reviewable.sql`

| Column | Definition |
|---|---|
| `scan_id` | `uuid primary key` |
| `reviewed_at` | `timestamptz not null default now()` |
| `reviewed_by` | `uuid` |

### `ops_users`

RLS enabled · defined in `20260805000000_waitlist_ops_dashboard.sql`

| Column | Definition |
|---|---|
| `user_id` | `uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE` |
| `note` | `text` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |

### `playlist_posts`

RLS enabled · defined in `00000000000000_baseline_schema.sql`

| Column | Definition |
|---|---|
| `playlist_id` | `uuid not null references public.playlists(id) on delete cascade` |
| `post_id` | `uuid not null references public.posts(id) on delete cascade` |
| `added_at` | `timestamptz not null default now()` |

**Table constraints**

- `primary key (playlist_id, post_id)`

**Triggers**

- `trg_playlist_posts_reject_spotify` — before insert or update of post_id (`20261013000000_spotify_reposts.sql`)

### `playlists`

RLS enabled · defined in `00000000000000_baseline_schema.sql`

| Column | Definition |
|---|---|
| `id` | `uuid not null primary key default gen_random_uuid()` |
| `user_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `name` | `text not null` |
| `created_at` | `timestamptz not null default now()` |
| `visibility` | `playlist_visibility not null default 'public'` |
| `cover_emoji` | `text` |
| `cover_color` | `text` |
| `cover_color_2` | `text` |

**Added by later migrations**

| Column | Definition | Migration |
|---|---|---|
| `visibility` | `public.playlist_visibility not null default 'public'` | `20260616000000_albums_and_playlist_visibility.sql` |
| `cover_emoji` | `text` | `20260616000002_playlist_emoji_cover.sql` |
| `cover_color` | `text` | `20260616000002_playlist_emoji_cover.sql` |
| `cover_color_2` | `text` | `20260616000003_playlist_cover_gradient.sql` |

**Indexes**

- `playlists_owner_vis_idx` `(user_id, visibility)`

### `post_comment_likes`

RLS enabled · defined in `20260607000004_post_comments_likes_reports.sql`

| Column | Definition |
|---|---|
| `comment_id` | `uuid not null references public.post_comments(id) on delete cascade` |
| `user_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `created_at` | `timestamptz not null default now()` |

**Table constraints**

- `primary key (comment_id, user_id)`

**Triggers**

- `trg_post_comment_likes_count` — after insert or delete (`20260607000004_post_comments_likes_reports.sql`)
- `trg_post_comment_likes_activity_removed` — after delete (`20261031000000_comment_notifications.sql`)

### `post_comment_reports`

RLS enabled · defined in `20260607000004_post_comments_likes_reports.sql`

| Column | Definition |
|---|---|
| `id` | `uuid primary key default gen_random_uuid()` |
| `comment_id` | `uuid not null references public.post_comments(id) on delete cascade` |
| `reporter_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `reason` | `text not null check (reason in ('spam','harassment','hate','misinformation','other'))` |
| `details` | `text` |
| `created_at` | `timestamptz not null default now()` |

**Added by later migrations**

| Column | Definition | Migration |
|---|---|---|
| `reviewed_at` | `timestamptz` | `20260808120000_ops_reports_queue.sql` |
| `reviewed_by` | `uuid references public.profiles(id) on delete set null` | `20260808120000_ops_reports_queue.sql` |
| `reported_user_id` | `uuid references public.profiles(id) on delete cascade` | `20261102000000_comment_reports_survive_delete.sql` |
| `comment_excerpt` | `text` | `20261102000000_comment_reports_survive_delete.sql` |
| `comment_post_id` | `uuid references public.posts(id) on delete set null` | `20261102000000_comment_reports_survive_delete.sql` |

**Indexes**

- `post_comment_reports_reporter_idx` `(reporter_id)`
- `post_comment_reports_open_idx` `(created_at desc) where reviewed_at is null`
- `post_comment_reports_reported_idx` `(reported_user_id)`

**Triggers**

- `trg_post_comment_reports_snapshot` — before insert (`20261102000000_comment_reports_survive_delete.sql`)

### `post_comments`

RLS enabled · realtime · defined in `00000000000000_baseline_schema.sql`

| Column | Definition |
|---|---|
| `id` | `uuid not null primary key default gen_random_uuid()` |
| `post_id` | `uuid not null references public.posts(id) on delete cascade` |
| `author_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `body` | `text not null` |
| `parent_comment_id` | `uuid references public.post_comments(id) on delete cascade` |
| `created_at` | `timestamptz not null default now()` |
| `like_count` | `integer not null default 0` |

**Table constraints**

- `constraint post_comments_body_check check (length(body) > 0)`

**Added by later migrations**

| Column | Definition | Migration |
|---|---|---|
| `like_count` | `int not null default 0` | `20260607000004_post_comments_likes_reports.sql` |
| `song_post_id` | `uuid references public.posts(id) on delete set null` | `20261029000000_comment_songs.sql` |
| `song_spotify_track_id` | `text` | `20261029000000_comment_songs.sql` |
| `song_label` | `text` | `20261029000000_comment_songs.sql` |
| `gif_provider` | `text` | `20261030000000_comment_gifs.sql` |
| `gif_id` | `text` | `20261030000000_comment_gifs.sql` |
| `gif_width` | `smallint` | `20261030000000_comment_gifs.sql` |
| `gif_height` | `smallint` | `20261030000000_comment_gifs.sql` |

**Indexes**

- `post_comments_post_id_idx` `(post_id, created_at)`
- `post_comments_top_sort_idx` `(post_id, parent_comment_id, like_count desc, created_at desc)`
- `post_comments_parent_idx` `(parent_comment_id)`
- `post_comments_song_post_id_idx` `(song_post_id) where song_post_id is not null`

**Triggers**

- `trg_post_comments_count` — after insert or delete (`20260722120000_capture_counter_triggers.sql`)
- `trg_post_comments_freeze_post_id` — before update (`20260722140000_freeze_counter_identity_columns.sql`)
- `trg_post_comments_freeze_parent` — before update of parent_comment_id (`20261031000000_comment_notifications.sql`)
- `trg_post_comments_activity_deleted` — after delete (`20261031000000_comment_notifications.sql`)
- `trg_post_comments_lock_content` — before update of id, created_at, body, song_label, song_spotify_track_id, song_post_id, gif_provider, gif_id, gif_width, gif_height (`20261103000000_comment_text_locked.sql`)
- `trg_post_comments_clamp_on_insert` — before insert (`20261103000000_comment_text_locked.sql`)
- `trg_post_comments_mentions_deleted` — after delete (`20261110000000_mentions.sql`)

### `post_impressions`

RLS enabled · defined in `20260816000000_post_impressions.sql`

| Column | Definition |
|---|---|
| `user_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `post_id` | `uuid not null references public.posts(id) on delete cascade` |
| `seen_count` | `int not null default 1` |
| `last_seen_at` | `timestamptz not null default now()` |

**Table constraints**

- `primary key (user_id, post_id)`

**Indexes**

- `post_impressions_last_seen_idx` `(last_seen_at)`

### `post_likes`

RLS enabled · defined in `00000000000000_baseline_schema.sql`

| Column | Definition |
|---|---|
| `post_id` | `uuid not null references public.posts(id) on delete cascade` |
| `user_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `created_at` | `timestamptz not null default now()` |

**Table constraints**

- `primary key (post_id, user_id)`

**Indexes**

- `post_likes_user_id_idx` `(user_id, created_at desc)`

**Triggers**

- `trg_post_likes_count` — after insert or delete (`20260722120000_capture_counter_triggers.sql`)
- `trg_post_likes_activity_removed` — after delete (`20260929010000_like_notifications_follow_real_likes.sql`)
- `trg_post_likes_stamp_created_at` — before insert (`20261105000000_server_time_on_writes.sql`)

### `post_removals`

RLS enabled · defined in `20260923050000_post_removals_and_notice.sql`

| Column | Definition |
|---|---|
| `id` | `uuid primary key default gen_random_uuid()` |
| `post_id` | `uuid not null` |
| `author_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `track_id` | `uuid not null` |
| `kind` | `text not null check (kind in ('upload', 'repost'))` |
| `track_title` | `text` |
| `caption` | `text` |
| `clip_start_sec` | `numeric(10,3)` |
| `clip_end_sec` | `numeric(10,3)` |
| `reason` | `text` |
| `removed_at` | `timestamptz not null default now()` |

**Indexes**

- `post_removals_author_idx` `(author_id, removed_at desc)`
- `post_removals_track_idx` `(track_id)`

### `post_reports`

RLS enabled · defined in `20260607000007_post_reports.sql`

| Column | Definition |
|---|---|
| `id` | `uuid primary key default gen_random_uuid()` |
| `post_id` | `uuid not null references public.posts(id) on delete cascade` |
| `reporter_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `reason` | `text not null check (reason in ('spam','harassment','hate','misinformation','other'))` |
| `details` | `text` |
| `created_at` | `timestamptz not null default now()` |

**Added by later migrations**

| Column | Definition | Migration |
|---|---|---|
| `reviewed_at` | `timestamptz` | `20260808120000_ops_reports_queue.sql` |
| `reviewed_by` | `uuid references public.profiles(id) on delete set null` | `20260808120000_ops_reports_queue.sql` |
| `caption_excerpt` | `text` | `20261109000000_ops_remove_repost.sql` |

**Indexes**

- `post_reports_reporter_idx` `(reporter_id)`
- `post_reports_post_idx` `(post_id)`
- `post_reports_open_idx` `(created_at desc) where reviewed_at is null`

**Triggers**

- `trg_post_reports_snapshot` — before insert (`20261109000000_ops_remove_repost.sql`)

### `post_views`

RLS enabled · defined in `00000000000000_baseline_schema.sql`

| Column | Definition |
|---|---|
| `id` | `uuid not null primary key default gen_random_uuid()` |
| `post_id` | `uuid not null references public.posts(id) on delete cascade` |
| `user_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `played_at` | `timestamptz not null default now()` |

**Added by later migrations**

| Column | Definition | Migration |
|---|---|---|
| `id` | `uuid not null default gen_random_uuid()` | `20260607000005_post_views_multi_play.sql` |

**Indexes**

- `post_views_post_id_idx` `(post_id)`
- `post_views_user_id_played_at_idx` `(user_id, played_at desc)`
- `post_views_post_id_played_at_idx` `(post_id, played_at desc)`
- `post_views_played_at_idx` `(played_at desc)`

**Triggers**

- `trg_post_views_count` — after insert (`20260722120000_capture_counter_triggers.sql`)
- `trg_post_views_recent_tracks` — after insert (`20260929000000_recently_played_is_recorded.sql`)
- `trg_post_views_reject_spotify` — before insert (`20261013000000_spotify_reposts.sql`)

### `posts`

RLS enabled · defined in `00000000000000_baseline_schema.sql`

| Column | Definition |
|---|---|
| `id` | `uuid not null primary key default gen_random_uuid()` |
| `author_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `kind` | `text not null` |
| `track_id` | `uuid not null references public.tracks(id) on delete cascade` |
| `original_post_id` | `uuid references public.posts(id) on delete set null` |
| `caption` | `text` |
| `views_count` | `integer not null default 0` |
| `likes_count` | `integer not null default 0` |
| `reposts_count` | `integer not null default 0` |
| `comments_count` | `integer not null default 0` |
| `created_at` | `timestamptz not null default now()` |
| `clip_start_sec` | `numeric(10,3)` |
| `clip_end_sec` | `numeric(10,3)` |

**Table constraints**

- `constraint posts_kind_check check (kind in ('upload', 'repost'))`
- `constraint posts_kind_shape_check check (
    (kind = 'upload' and original_post_id is null) or kind = 'repost'
  )`
- `constraint posts_clip_range_check check (
    (clip_start_sec is null and clip_end_sec is null)
    or (clip_start_sec is not null and clip_end_sec is not null
        and clip_start_sec >= 0 and clip_end_sec > clip_start_sec)
  )`

**Added by later migrations**

| Column | Definition | Migration |
|---|---|---|
| `clip_start_sec` | `numeric(10` | `20260530000001_repost_and_stories.sql` |
| `clip_end_sec` | `numeric(10` | `20260530000001_repost_and_stories.sql` |
| `hot_score` | `double precision NOT NULL DEFAULT 0` | `20260816030000_home_feed_candidates.sql` |
| `hot_score_updated_at` | `timestamptz` | `20260816030000_home_feed_candidates.sql` |
| `spotify_track_id` | `text` | `20261013000000_spotify_reposts.sql` |

**Indexes**

- `posts_author_id_created_at_idx` `(author_id, created_at desc)`
- `posts_author_id_kind_created_at_idx` `(author_id, kind, created_at desc)`
- `posts_original_post_id_idx` `(original_post_id)`
- `posts_track_id_idx` `(track_id)`
- `idx_posts_created_at_id_desc` `(created_at DESC, id DESC)`
- `idx_posts_author_created` `(author_id, created_at DESC)`
- `posts_hot_score_idx` `(hot_score DESC) WHERE hot_score > 0`

**Triggers**

- `trg_post_reposts_count` — after insert or delete (`20260722120000_capture_counter_triggers.sql`)
- `trg_posts_freeze_counter_identity` — before update (`20260722140000_freeze_counter_identity_columns.sql`)
- `trg_posts_clamp_counters_on_insert` — before insert (`20260722160000_counters_are_not_client_writable.sql`)
- `notify_track_credits` — after insert (`20260806130000_credit_accept_decline.sql`)
- `trg_posts_block_taken_down` — BEFORE INSERT (`20260923010000_track_takedown.sql`)
- `trg_posts_spotify_switch_guard` — before insert (`20261013000000_spotify_reposts.sql`)
- `trg_posts_stamp_created_at` — before insert (`20261105000000_server_time_on_writes.sql`)
- `trg_posts_keep_created_at` — before update of created_at (`20261105000000_server_time_on_writes.sql`)
- `trg_posts_transcode_dispatch` — after insert (`20261117000000_transcode_dispatch_on_upload.sql`)
- `trg_rec_unpublish` — after delete or update of kind,track_id,author_id (`20261227000000_recommendation_audio_pilot.sql`)
- `trg_posts_rec_dispatch` — after insert (`20261228000000_rec_production_readiness.sql`)

### `profile_badges`

RLS enabled · defined in `20260919000000_profile_badges_first_100.sql`

| Column | Definition |
|---|---|
| `id` | `uuid primary key default gen_random_uuid()` |
| `user_id` | `uuid references auth.users(id) on delete set null` |
| `badge` | `text not null references public.badge_kinds(badge)` |
| `ordinal` | `integer` |
| `awarded_at` | `timestamptz not null default now()` |
| `awarded_by` | `uuid references auth.users(id) on delete set null` |
| `revoked_at` | `timestamptz` |
| `revoked_by` | `uuid references auth.users(id) on delete set null` |

**Table constraints**

- `constraint profile_badges_ordinal_positive check (ordinal is null or ordinal >= 1)`

**Indexes**

- **unique** `profile_badges_badge_ordinal_key` `(badge, ordinal)`
- **unique** `profile_badges_live_holder_key` `(user_id, badge) where revoked_at is null and user_id is not null`
- `profile_badges_live_lookup_idx` `(badge, user_id) where revoked_at is null and user_id is not null`

**Triggers**

- `trg_profile_badges_no_orphan_revoke` — before update (`20260920000000_badge_slot_reclaim_split.sql`)
- `trg_profile_badges_no_orphan_delete` — before delete (`20260920000000_badge_slot_reclaim_split.sql`)
- `trg_profile_badges_no_truncate` — before truncate (`20260920000000_badge_slot_reclaim_split.sql`)

### `profiles`

RLS enabled · defined in `00000000000000_baseline_schema.sql`

| Column | Definition |
|---|---|
| `id` | `uuid not null primary key references auth.users(id) on delete cascade` |
| `username` | `text not null unique` |
| `display_name` | `text` |
| `avatar_url` | `text` |
| `bio` | `text` |
| `followers_count` | `integer default 0` |
| `following_count` | `integer default 0` |
| `created_at` | `timestamptz default now()` |
| `last_seen_at` | `timestamptz` |
| `show_activity` | `boolean default true` |
| `fans_seen_at` | `timestamptz` |
| `links` | `text[] not null default '{}'::text[]` |
| `username_set` | `boolean not null default false` |

**Added by later migrations**

| Column | Definition | Migration |
|---|---|---|
| `last_seen_at` | `timestamptz` | `20260528000000_chat_jam.sql` |
| `show_activity` | `boolean default true` | `20260528000000_chat_jam.sql` |
| `fans_seen_at` | `timestamptz` | `20260530000000_relationships.sql` |
| `links` | `text[] not null default '{}'` | `20260607000000_edit_profile_schema.sql` |
| `username_set` | `boolean NOT NULL DEFAULT false` | `20260628000000_profiles_username_set_and_oauth_onboarding.sql` |
| `comments_friends_only` | `boolean not null default false` | `20260803000000_profiles_comments_friends_only.sql` |
| `guide_seen_at` | `timestamptz` | `20260930030000_profiles_guide_seen_at.sql` |
| `email_confirmed` | `boolean not null default true` | `20261010000000_hide_unconfirmed_accounts.sql` |
| `reposts_public` | `boolean not null default false` | `20261019000000_reposts_audience.sql` |
| `reposts_public_set_at` | `timestamptz` | `20261019000000_reposts_audience.sql` |

**Indexes**

- **unique** `profiles_username_lower_key` `(lower(username))`

**Triggers**

- `trg_enforce_username_immutable` — BEFORE UPDATE (`20260628000000_profiles_username_set_and_oauth_onboarding.sql`)
- `trg_profiles_freeze_counters` — before update (`20260722160000_counters_are_not_client_writable.sql`)
- `trg_enforce_username_reservation` — before insert or update (`20260730000000_liv74_delete_messages_and_deletion_ledger.sql`)
- `trg_profiles_redirect_last_seen` — before insert or update of last_seen_at (`20260925010000_last_seen_is_ops_only.sql`)
- `trg_profiles_stamp_reposts_public` — before update of reposts_public (`20261019000000_reposts_audience.sql`)
- `trg_profiles_refuse_sponsor` — before insert (`20270103000000_sponsorship_accounts.sql`)

### `profiles_private`

RLS enabled · defined in `20260607000000_edit_profile_schema.sql`

| Column | Definition |
|---|---|
| `user_id` | `uuid primary key references auth.users(id) on delete cascade` |
| `date_of_birth` | `date` |
| `phone_number` | `text` |
| `updated_at` | `timestamptz not null default now()` |

### `push_config`

RLS enabled · defined in `20261025000000_scheduled_pushes.sql`

| Column | Definition |
|---|---|
| `id` | `integer primary key default 1 check (id = 1)` |
| `function_url` | `text not null` |
| `anon_key` | `text not null` |

### `push_deliveries`

RLS enabled · defined in `20261025000000_scheduled_pushes.sql`

| Column | Definition |
|---|---|
| `id` | `uuid primary key default gen_random_uuid()` |
| `send_id` | `uuid not null references public.push_sends(id) on delete cascade` |
| `recipient_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `title` | `text not null` |
| `body` | `text not null` |
| `avatar_url` | `text` |
| `status` | `text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed', 'expired'))` |
| `created_at` | `timestamptz not null default now()` |
| `sent_at` | `timestamptz` |
| `opened_at` | `timestamptz` |
| `came_back` | `boolean` |

**Table constraints**

- `unique (send_id, recipient_id)`

**Indexes**

- `push_deliveries_send_idx` `(send_id, status)`
- `push_deliveries_recipient_idx` `(recipient_id)`
- `push_deliveries_pending_idx` `(created_at) where status in ('queued', 'sending') or (status = 'sent' and came_back is null)`

### `push_like_alerts`

RLS enabled · defined in `20261024000000_push_like_alerts.sql`

| Column | Definition |
|---|---|
| `recipient_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `post_id` | `uuid not null references public.posts(id) on delete cascade` |
| `last_alert_at` | `timestamptz not null default now()` |

**Table constraints**

- `primary key (recipient_id, post_id)`

**Indexes**

- `push_like_alerts_post_idx` `(post_id)`

### `push_messages`

RLS enabled · defined in `20261025000000_scheduled_pushes.sql`

| Column | Definition |
|---|---|
| `id` | `uuid primary key default gen_random_uuid()` |
| `pool` | `text not null check (pool in ('mood_morning', 'mood_evening', 'digest'))` |
| `position` | `integer not null check (position between 1 and 999)` |
| `title` | `text not null check (char_length(title) between 1 and 80)` |
| `body` | `text not null check (char_length(body) between 1 and 200)` |
| `active` | `boolean not null default true` |
| `created_at` | `timestamptz not null default now()` |
| `updated_at` | `timestamptz not null default now()` |
| `updated_by` | `uuid references public.profiles(id) on delete set null` |

**Table constraints**

- `unique (pool, position)`
- `constraint push_messages_fill_ins check (
    case when pool = 'digest'
      then regexp_replace(title || body, '\{(names|songs|since)\}', '', 'g') !~ '[{}]'
      else (title || body) !~ '[{}]'
    end
  )`

**Triggers**

- `push_messages_stamp` — before insert or update (`20261025000000_scheduled_pushes.sql`)

### `push_sends`

RLS enabled · defined in `20261025000000_scheduled_pushes.sql`

| Column | Definition |
|---|---|
| `id` | `uuid primary key default gen_random_uuid()` |
| `slot` | `text not null check (slot in ('mood_morning', 'digest_morning', 'digest_evening', 'mood_evening', 'test'))` |
| `kind` | `text not null check (kind in ('mood_nudge', 'repost_digest'))` |
| `message_id` | `uuid references public.push_messages(id) on delete set null` |
| `recipients` | `integer not null default 0` |
| `created_at` | `timestamptz not null default now()` |

**Added by later migrations**

| Column | Definition | Migration |
|---|---|---|
| `post_id` | `uuid references public.posts(id) on delete set null` | `20261027000000_new_music_pushes.sql` |
| `author_id` | `uuid references public.profiles(id) on delete set null` | `20261027000000_new_music_pushes.sql` |

**Indexes**

- `push_sends_created_idx` `(created_at desc)`
- **unique** `push_sends_new_drop_once` `(post_id) where slot = 'new_drop' and post_id is not null`
- `push_sends_new_drop_author` `(author_id, created_at) where slot = 'new_drop'`

### `push_slots`

RLS enabled · defined in `20261025000000_scheduled_pushes.sql`

| Column | Definition |
|---|---|
| `slot` | `text primary key check (slot in ('mood_morning', 'digest_morning', 'digest_evening', 'mood_evening'))` |
| `pool` | `text not null check (pool in ('mood_morning', 'mood_evening', 'digest'))` |
| `send_at_ist` | `time not null` |
| `enabled` | `boolean not null default false` |
| `last_position` | `integer not null default 0` |
| `updated_at` | `timestamptz not null default now()` |
| `updated_by` | `uuid references public.profiles(id) on delete set null` |

**Triggers**

- `push_slots_stamp` — before update (`20261025000000_scheduled_pushes.sql`)

### `rec_dispatch_state`

RLS enabled · defined in `20261228000000_rec_production_readiness.sql`

| Column | Definition |
|---|---|
| `id` | `integer primary key default 1 check (id = 1)` |
| `window_started_at` | `timestamptz` |
| `window_count` | `integer not null default 0 check (window_count >= 0)` |
| `pending` | `boolean not null default false` |
| `pending_since` | `timestamptz` |
| `dispatches` | `bigint not null default 0` |

### `rec_settings`

RLS enabled · defined in `20261227000000_recommendation_audio_pilot.sql`

| Column | Definition |
|---|---|
| `singleton` | `boolean primary key default true check (singleton)` |
| `enabled` | `boolean not null default false` |
| `media_base` | `text check (media_base ~ '^https://[a-z0-9]+[.]supabase[.]co/storage/v1/object/public/tracks-media/$')` |
| `approved_track_ids` | `uuid[] not null default '{}'::uuid[]` |

**Table constraints**

- `check (not enabled or media_base is not null)`

**Added by later migrations**

| Column | Definition | Migration |
|---|---|---|
| `allow_all_tracks` | `boolean not null default false` | `20261228000000_rec_production_readiness.sql` |

### `search_result_taps`

RLS enabled · defined in `20260808000000_search_result_taps.sql`

| Column | Definition |
|---|---|
| `id` | `uuid not null primary key default gen_random_uuid()` |
| `kind` | `text not null` |
| `entity_id` | `uuid not null` |
| `user_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `created_at` | `timestamptz not null default now()` |

**Table constraints**

- `constraint search_result_taps_kind_check check (kind in ('track', 'album', 'profile'))`

**Indexes**

- `search_result_taps_kind_created_idx` `(kind, created_at desc, entity_id)`
- `search_result_taps_entity_user_idx` `(entity_id, user_id)`

### `sponsor_accounts`

RLS enabled · defined in `20270103000000_sponsorship_accounts.sql`

| Column | Definition |
|---|---|
| `id` | `uuid primary key default gen_random_uuid()` |
| `user_id` | `uuid not null unique` |
| `company_name` | `text not null check (char_length(btrim(company_name)) between 2 and 80)` |
| `logo_path` | `text check (char_length(logo_path) <= 300)` |
| `website` | `text check (char_length(website) <= 300)` |
| `contact_name` | `text check (char_length(contact_name) <= 80)` |
| `phone` | `text check (char_length(phone) <= 20)` |
| `gst_number` | `text check (char_length(gst_number) <= 20)` |
| `created_at` | `timestamptz not null default now()` |
| `scrubbed_at` | `timestamptz` |

### `sponsorship_item_log`

RLS enabled · defined in `20270103010000_sponsorship_bookings.sql`

| Column | Definition |
|---|---|
| `id` | `bigint generated always as identity primary key` |
| `item_id` | `uuid not null references public.sponsorship_items (id)` |
| `from_state` | `text` |
| `to_state` | `text not null` |
| `actor` | `uuid` |
| `cause` | `text not null` |
| `at` | `timestamptz not null default clock_timestamp()` |

**Indexes**

- `sponsorship_item_log_item_idx` `(item_id, id)`

### `sponsorship_items`

RLS enabled · defined in `20270103010000_sponsorship_bookings.sql`

| Column | Definition |
|---|---|
| `id` | `uuid primary key default gen_random_uuid()` |
| `request_id` | `uuid not null references public.sponsorship_requests (id)` |
| `track_id` | `uuid not null` |
| `option` | `text not null check (option in ('cover', 'pill', 'preroll', 'notification'))` |
| `ad_date` | `date not null` |
| `price_paise` | `bigint not null check (price_paise >= 0)` |
| `state` | `text not null default 'pending' check (state in ('pending', 'accepted', 'completed', 'declined', 'cancelled', 'expired', 'ad_rejected', 'song_removed', 'stopped'))` |
| `slot_no` | `integer check (slot_no >= 1)` |
| `needs_review` | `boolean not null default false` |
| `last_actor` | `uuid` |
| `last_cause` | `text not null` |

**Table constraints**

- `unique (request_id, option, ad_date)`
- `constraint sponsorship_items_slot check (state not in ('accepted', 'completed') or slot_no is not null)`

**Indexes**

- **unique** `sponsorship_items_slot_idx` `(track_id, option, ad_date, slot_no) where state in ('accepted', 'completed')`
- `sponsorship_items_open_idx` `(ad_date) where state in ('pending', 'accepted')`

### `sponsorship_money`

RLS enabled · defined in `20270103010000_sponsorship_bookings.sql`

| Column | Definition |
|---|---|
| `id` | `bigint generated always as identity primary key` |
| `from_wallet` | `uuid not null references public.sponsorship_wallets (id)` |
| `to_wallet` | `uuid not null references public.sponsorship_wallets (id)` |
| `amount_paise` | `bigint not null check (amount_paise > 0)` |
| `reason` | `text not null check (reason in ('top_up', 'hold', 'release', 'credit'))` |
| `item_id` | `uuid references public.sponsorship_items (id)` |
| `created_at` | `timestamptz not null default clock_timestamp()` |

**Table constraints**

- `constraint sponsorship_money_item check ((reason = 'top_up') = (item_id is null))`
- `constraint sponsorship_money_two_sides check (from_wallet <> to_wallet)`

**Indexes**

- **unique** `sponsorship_money_one_hold` `(item_id) where reason = 'hold'`
- **unique** `sponsorship_money_one_end` `(item_id) where reason in ('release', 'credit')`
- `sponsorship_money_from_idx` `(from_wallet, id)`
- `sponsorship_money_to_idx` `(to_wallet, id)`

### `sponsorship_notifications`

RLS enabled · defined in `20270103010000_sponsorship_bookings.sql`

| Column | Definition |
|---|---|
| `id` | `bigint generated always as identity primary key` |
| `user_id` | `uuid not null` |
| `kind` | `text not null check (kind in ( 'livil_rejected', 'artist_answered', 'artist_declined', 'dates_expired', 'song_removed', 'ad_stopped', 'new_request', 'request_cancelled', 'date_about_to_pass', 'date_completed', 'song_cannot_earn'))` |
| `request_id` | `uuid references public.sponsorship_requests (id)` |
| `data` | `jsonb not null default '{}'::jsonb` |
| `dedupe_key` | `text not null unique` |
| `created_at` | `timestamptz not null default clock_timestamp()` |
| `read_at` | `timestamptz` |

**Indexes**

- `sponsorship_notifications_user_idx` `(user_id, id desc)`

### `sponsorship_premiums`

RLS enabled · defined in `20270103000000_sponsorship_accounts.sql`

| Column | Definition |
|---|---|
| `id` | `uuid primary key default gen_random_uuid()` |
| `user_id` | `uuid not null` |
| `kind` | `text not null check (kind in ('sponsor', 'artist'))` |
| `starts_at` | `timestamptz not null default now()` |
| `ends_at` | `timestamptz not null` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz not null default now()` |

**Table constraints**

- `constraint sponsorship_premiums_order check (ends_at >= starts_at)`

**Indexes**

- `sponsorship_premiums_user_idx` `(user_id, kind, ends_at desc)`

### `sponsorship_prices`

RLS enabled · defined in `20270103000000_sponsorship_accounts.sql`

| Column | Definition |
|---|---|
| `track_id` | `uuid not null` |
| `option` | `text not null check (option in ('cover', 'pill', 'preroll', 'notification'))` |
| `price_paise` | `bigint check (price_paise >= 0 and price_paise % 100 = 0)` |
| `updated_at` | `timestamptz not null default now()` |

**Table constraints**

- `primary key (track_id, option)`

### `sponsorship_requests`

RLS enabled · defined in `20270103010000_sponsorship_bookings.sql`

| Column | Definition |
|---|---|
| `id` | `uuid primary key default gen_random_uuid()` |
| `sponsor_id` | `uuid not null references public.sponsor_accounts (id)` |
| `artist_id` | `uuid not null` |
| `track_id` | `uuid not null` |
| `client_key` | `uuid not null` |
| `sent` | `jsonb not null` |
| `song_title` | `text not null` |
| `song_cover_url` | `text` |
| `song_kind` | `text not null check (song_kind in ('audio', 'video'))` |
| `artist_name` | `text` |
| `company_name` | `text not null` |
| `company_logo` | `text` |
| `company_site` | `text` |
| `link_url` | `text` |
| `picture_path` | `text` |
| `preroll_path` | `text` |
| `preroll_ms` | `integer check (preroll_ms between 1000 and 10500)` |
| `message` | `text check (char_length(message) between 1 and 100)` |
| `phase` | `text not null default 'in_review' check (phase in ('in_review', 'with_artist', 'answered', 'rejected', 'cancelled', 'closed'))` |
| `created_at` | `timestamptz not null` |
| `approved_at` | `timestamptz` |
| `reviewed_at` | `timestamptz` |
| `reviewed_by` | `uuid` |
| `reject_reason` | `text check (char_length(reject_reason) <= 500)` |
| `answered_at` | `timestamptz` |

**Table constraints**

- `unique (sponsor_id, client_key)`

**Indexes**

- `sponsorship_requests_artist_idx` `(artist_id, created_at desc)`
- `sponsorship_requests_sponsor_idx` `(sponsor_id, created_at desc)`
- `sponsorship_requests_review_idx` `(created_at) where phase = 'in_review'`

### `sponsorship_settings`

RLS enabled · defined in `20270103000000_sponsorship_accounts.sql`

| Column | Definition |
|---|---|
| `singleton` | `boolean primary key default true check (singleton)` |
| `min_people` | `integer check (min_people >= 0)` |
| `paid_bookings_enabled` | `boolean not null default false` |
| `max_days_ahead` | `integer not null default 90 check (max_days_ahead between 1 and 365)` |
| `max_items_per_request` | `integer not null default 120 check (max_items_per_request between 1 and 500)` |
| `max_price_paise` | `bigint not null default 10000000 check (max_price_paise > 0)` |
| `max_unused_ad_files` | `integer not null default 20 check (max_unused_ad_files > 0)` |
| `top_up_fee_bps` | `integer check (top_up_fee_bps between 0 and 10000)` |
| `withdrawal_fee_bps` | `integer check (withdrawal_fee_bps between 0 and 10000)` |
| `tax_bps` | `integer check (tax_bps between 0 and 10000)` |
| `sponsor_premium_month_paise` | `bigint check (sponsor_premium_month_paise >= 0)` |
| `sponsor_premium_year_paise` | `bigint check (sponsor_premium_year_paise >= 0)` |
| `artist_premium_month_paise` | `bigint check (artist_premium_month_paise >= 0)` |
| `artist_premium_year_paise` | `bigint check (artist_premium_year_paise >= 0)` |

### `sponsorship_song_stops`

RLS enabled · defined in `20270103000000_sponsorship_accounts.sql`

| Column | Definition |
|---|---|
| `id` | `uuid primary key default gen_random_uuid()` |
| `track_id` | `uuid not null` |
| `reason` | `text not null check (char_length(btrim(reason)) between 1 and 500)` |
| `stopped_by` | `uuid` |
| `stopped_at` | `timestamptz not null default now()` |
| `lifted_by` | `uuid` |
| `lifted_at` | `timestamptz` |

**Indexes**

- **unique** `sponsorship_song_stops_live_idx` `(track_id) where lifted_at is null`

### `sponsorship_track_removals`

RLS enabled · defined in `20270103010000_sponsorship_bookings.sql`

| Column | Definition |
|---|---|
| `id` | `bigint generated always as identity primary key` |
| `track_id` | `uuid not null` |
| `removed_at` | `timestamptz not null` |
| `cause` | `text not null check (cause in ('post_deleted', 'track_deleted', 'taken_down', 'stopped', 'swept'))` |

**Indexes**

- `sponsorship_track_removals_idx` `(track_id, removed_at)`

### `sponsorship_wallets`

RLS enabled · defined in `20270103000000_sponsorship_accounts.sql`

| Column | Definition |
|---|---|
| `id` | `uuid primary key default gen_random_uuid()` |
| `kind` | `text not null check (kind in ('sponsor', 'artist', 'held', 'outside'))` |
| `owner_id` | `uuid` |

**Table constraints**

- `constraint sponsorship_wallets_owner check ((kind in ('sponsor', 'artist')) = (owner_id is not null))`
- `constraint sponsorship_wallets_one_each unique nulls not distinct (kind, owner_id)`

### `spotify_opens`

RLS enabled · defined in `20261014000000_play_stats.sql`

| Column | Definition |
|---|---|
| `id` | `uuid not null primary key default gen_random_uuid()` |
| `spotify_track_id` | `text not null` |
| `source` | `text not null` |
| `user_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `created_at` | `timestamptz not null default now()` |

**Table constraints**

- `constraint spotify_opens_track_id_format check (spotify_track_id ~ '^[A-Za-z0-9]{22}$')`
- `constraint spotify_opens_source_check check (source in ('feed', 'chat', 'search'))`

**Indexes**

- `spotify_opens_created_idx` `(created_at desc)`
- `spotify_opens_track_user_idx` `(spotify_track_id, user_id)`
- `spotify_opens_user_created_idx` `(user_id, created_at desc)`

**Triggers**

- `spotify_opens_server_time` — before insert (`20261016000000_spotify_opens_server_time.sql`)

### `stories`

RLS enabled · defined in `20260530000001_repost_and_stories.sql`

| Column | Definition |
|---|---|
| `id` | `uuid primary key default gen_random_uuid()` |
| `author_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `track_id` | `uuid not null references public.tracks(id) on delete cascade` |
| `original_post_id` | `uuid not null references public.posts(id) on delete cascade` |
| `comment` | `text` |
| `clip_start_sec` | `numeric(10, 3) not null` |
| `clip_end_sec` | `numeric(10, 3) not null` |
| `created_at` | `timestamptz not null default now()` |
| `expires_at` | `timestamptz not null default (now() + interval '24 hours')` |

**Table constraints**

- `constraint stories_clip_check check (
    clip_start_sec >= 0
    and clip_end_sec > clip_start_sec
    and (clip_end_sec - clip_start_sec) <= 10
  )`

**Indexes**

- `stories_active_idx` `(expires_at desc, author_id)`

**Triggers**

- `stories_pin_expiry_trg` — before insert or update (`20260724120000_prop0004_harden_stories.sql`)

### `story_reports`

RLS enabled · defined in `20260808110000_story_reports.sql`

| Column | Definition |
|---|---|
| `id` | `uuid primary key default gen_random_uuid()` |
| `story_id` | `uuid references public.stories(id) on delete set null` |
| `reported_user_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `reporter_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `reason` | `text not null check (reason in ('spam','harassment','hate','misinformation','other'))` |
| `details` | `text` |
| `created_at` | `timestamptz not null default now()` |

**Added by later migrations**

| Column | Definition | Migration |
|---|---|---|
| `reviewed_at` | `timestamptz` | `20260808120000_ops_reports_queue.sql` |
| `reviewed_by` | `uuid references public.profiles(id) on delete set null` | `20260808120000_ops_reports_queue.sql` |

**Indexes**

- `story_reports_reporter_idx` `(reporter_id)`
- `story_reports_reported_idx` `(reported_user_id)`
- `story_reports_open_idx` `(created_at desc) where reviewed_at is null`

### `story_views`

RLS enabled · defined in `20260530000001_repost_and_stories.sql`

| Column | Definition |
|---|---|
| `story_id` | `uuid not null references public.stories(id) on delete cascade` |
| `viewer_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `viewed_at` | `timestamptz not null default now()` |

**Table constraints**

- `primary key (story_id, viewer_id)`

### `suggestion_dismissals`

RLS enabled · defined in `20261007000000_suggestion_dismissals.sql`

| Column | Definition |
|---|---|
| `user_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `dismissed_user_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `created_at` | `timestamptz not null default now()` |

**Table constraints**

- `primary key (user_id, dismissed_user_id)`
- `constraint suggestion_dismissals_not_self check (user_id <> dismissed_user_id)`

### `team_messages`

RLS enabled · defined in `20260806000000_team_messages.sql`

| Column | Definition |
|---|---|
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `sender_id` | `uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE` |
| `body` | `text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 4000)` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |

**Indexes**

- `team_messages_created_at_desc_idx` `(created_at DESC)`

### `terms_acceptances`

RLS enabled · defined in `20260907000000_terms_acceptance_log.sql`

| Column | Definition |
|---|---|
| `id` | `uuid primary key default gen_random_uuid()` |
| `user_id` | `uuid not null references auth.users(id) on delete cascade` |
| `version` | `text not null references public.terms_versions(version)` |
| `accepted_at` | `timestamptz not null default now()` |
| `source` | `text not null check (source in ('signup', 'reaccept'))` |
| `app_version` | `text` |

**Added by later migrations**

| Column | Definition | Migration |
|---|---|---|
| `track_id` | `uuid` | `20260923030000_upload_terms_acceptance.sql` |

**Indexes**

- **unique** `terms_acceptances_one_per_version` `(user_id, version) where source in ('signup', 'reaccept')`
- `terms_acceptances_user_idx` `(user_id, version)`
- **unique** `terms_acceptances_one_per_upload` `(user_id, version, track_id) where source = 'upload'`

**Triggers**

- `trg_terms_acceptances_no_update` — BEFORE UPDATE (`20260907000000_terms_acceptance_log.sql`)
- `trg_terms_acceptances_pin` — BEFORE INSERT (`20260907000000_terms_acceptance_log.sql`)
- `trg_terms_acceptances_verify` — BEFORE INSERT (`20260923030000_upload_terms_acceptance.sql`)

### `terms_versions`

RLS enabled · defined in `20260907000000_terms_acceptance_log.sql`

| Column | Definition |
|---|---|
| `version` | `text primary key` |
| `effective_at` | `timestamptz not null` |
| `url` | `text not null` |
| `sha256` | `text not null check (sha256 ~ '^[0-9a-f]{64}$')` |
| `created_at` | `timestamptz not null default now()` |

**Triggers**

- `trg_terms_versions_immutable` — BEFORE UPDATE OR DELETE (`20260907000000_terms_acceptance_log.sql`)

### `track_collaborators`

RLS enabled · defined in `00000000000000_baseline_schema.sql`

| Column | Definition |
|---|---|
| `id` | `uuid not null primary key default gen_random_uuid()` |
| `track_id` | `uuid not null references public.tracks(id) on delete cascade` |
| `user_id` | `uuid references public.profiles(id) on delete set null` |
| `custom_name` | `text` |
| `role` | `text not null` |
| `status` | `text not null default 'pending'` |
| `created_at` | `timestamptz not null default now()` |

**Table constraints**

- `constraint collab_user_xor_custom check (
    (user_id is not null and custom_name is null)
    or (user_id is null and custom_name is not null)
  )`
- `constraint track_collaborators_role_check check (char_length(role) between 1 and 40)`
- `constraint track_collaborators_status_check check (status in ('pending', 'accepted', 'declined'))`

**Indexes**

- `track_collab_track_idx` `(track_id)`
- `track_collab_user_status_idx` `(user_id, status) where user_id is not null`

### `track_copyright_scans`

RLS enabled · defined in `20260922100000_track_copyright_scans.sql`

| Column | Definition |
|---|---|
| `id` | `uuid primary key default gen_random_uuid()` |
| `track_id` | `uuid not null references public.tracks(id) on delete cascade` |
| `provider` | `text not null` |
| `provider_scan_id` | `text` |
| `scanned_media_url` | `text not null` |
| `status` | `text not null check (status in ('complete', 'failed', 'skipped'))` |
| `match_found` | `boolean` |
| `confidence` | `numeric(5,4) check (confidence is null or (confidence >= 0 and confidence <= 1))` |
| `matched_title` | `text` |
| `matched_artist` | `text` |
| `matched_isrc` | `text` |
| `matched_metadata` | `jsonb` |
| `acknowledgement` | `text check (acknowledgement in ('owner', 'permission', 'cancelled'))` |
| `acknowledged_at` | `timestamptz` |
| `acknowledged_by` | `uuid references public.profiles(id) on delete cascade` |
| `created_at` | `timestamptz not null default now()` |
| `completed_at` | `timestamptz` |

**Table constraints**

- `constraint track_copyright_scans_ack_shape check (
    (acknowledgement is null and acknowledged_at is null and acknowledged_by is null)
    or (acknowledgement is not null and acknowledged_at is not null and acknowledged_by is not null)
  )`
- `constraint track_copyright_scans_match_requires_complete check (
    match_found is null or status = 'complete'
  )`
- `constraint track_copyright_scans_complete_has_verdict check (
    status <> 'complete' or match_found is not null
  )`

**Added by later migrations**

| Column | Definition | Migration |
|---|---|---|
| `claim_basis` | `text check (claim_basis is null or claim_basis in ('assigned'` | `20260923000000_copyright_claim_details.sql` |
| `claim_grantor` | `text check (claim_grantor is null or char_length(claim_grantor) between 1 and 200)` | `20260923000000_copyright_claim_details.sql` |
| `claim_scope` | `text[]` | `20260923000000_copyright_claim_details.sql` |
| `claim_territory` | `text check (claim_territory is null or char_length(claim_territory) <= 200)` | `20260923000000_copyright_claim_details.sql` |
| `claim_term` | `text check (claim_term is null or char_length(claim_term) <= 200)` | `20260923000000_copyright_claim_details.sql` |
| `claim_reference` | `text check (claim_reference is null or char_length(claim_reference) <= 120)` | `20260923000000_copyright_claim_details.sql` |
| `claim_note` | `text check (claim_note is null or char_length(claim_note) <= 2000)` | `20260923000000_copyright_claim_details.sql` |
| `accepted_responsibility` | `boolean` | `20260923020000_upload_consent.sql` |
| `granted_streaming_licence` | `boolean` | `20260923020000_upload_consent.sql` |
| `track_title` | `text` | `20260923070000_freeze_the_empty_slot_and_keep_the_record.sql` |
| `track_uploader_id` | `uuid` | `20260923070000_freeze_the_empty_slot_and_keep_the_record.sql` |

**Indexes**

- **unique** `track_copyright_scans_track_provider_uq` `(track_id, provider)`
- `track_copyright_scans_track_idx` `(track_id)`
- `track_copyright_scans_open_matches_idx` `(created_at desc) where match_found is true and acknowledgement is null`

**Triggers**

- `trg_track_copyright_scans_guard` — BEFORE UPDATE (`20260922100000_track_copyright_scans.sql`)
- `trg_track_copyright_scans_snapshot` — BEFORE INSERT (`20260923070000_freeze_the_empty_slot_and_keep_the_record.sql`)

### `track_embeddings`

RLS enabled · defined in `20261227000000_recommendation_audio_pilot.sql`

| Column | Definition |
|---|---|
| `track_id` | `uuid not null references public.tracks(id) on delete cascade` |
| `model_version` | `text not null check (model_version = 'clap-probe-v1')` |
| `status` | `text not null check (status in ('processing','succeeded','failed'))` |
| `embedding` | `extensions.vector(522)` |
| `error_code` | `text check (error_code in ('download_failed','unsupported_media','resource_limit','inference_failed','invalid_embedding'))` |
| `lease_token` | `uuid` |
| `lease_expires_at` | `timestamptz` |
| `attempts` | `integer not null check (attempts between 1 and 2)` |
| `updated_at` | `timestamptz not null default now()` |

**Table constraints**

- `primary key(track_id,model_version)`
- `check (
    (status='processing' and embedding is null and error_code is null and lease_token is not null and lease_expires_at is not null)
    or (status='succeeded' and embedding is not null and error_code is null and lease_token is null and lease_expires_at is null)
    or (status='failed' and embedding is null and error_code is not null and lease_token is null and lease_expires_at is null)
  )`
- `check (embedding is null or abs(1.0 + (embedding OPERATOR(extensions.<#>) embedding)) <= 0.001)`

### `tracks`

RLS enabled · defined in `00000000000000_baseline_schema.sql`

| Column | Definition |
|---|---|
| `id` | `uuid not null primary key default gen_random_uuid()` |
| `uploader_id` | `uuid not null references public.profiles(id) on delete cascade` |
| `title` | `text not null` |
| `description` | `text` |
| `audio_url` | `text` |
| `video_url` | `text` |
| `cover_art_url` | `text` |
| `duration_seconds` | `integer` |
| `created_at` | `timestamptz not null default now()` |
| `media_kind` | `text not null` |
| `thumbnail_url` | `text` |
| `waveform_peaks` | `jsonb` |

**Table constraints**

- `constraint tracks_title_check check (char_length(title) between 1 and 120)`
- `constraint tracks_description_check check (char_length(description) <= 2000)`
- `constraint tracks_media_kind_check check (media_kind in ('audio', 'video'))`
- `constraint tracks_media_shape_check check (
    (media_kind = 'audio' and audio_url is not null)
    or (media_kind = 'video' and video_url is not null and audio_url is null)
  )`

**Added by later migrations**

| Column | Definition | Migration |
|---|---|---|
| `waveform_peaks` | `jsonb` | `20260611000000_tracks_waveform_peaks.sql` |
| `file_size_bytes` | `bigint` | `20260804040000_tracks_file_size.sql` |
| `lyrics` | `text` | `20260805030000_track_lyrics.sql` |
| `lyrics_format` | `text` | `20260805030000_track_lyrics.sql` |
| `tags` | `text[]` | `20260807000000_track_tags.sql` |
| `taken_down_at` | `timestamptz` | `20260923010000_track_takedown.sql` |
| `taken_down_by` | `uuid` | `20260923010000_track_takedown.sql` |
| `taken_down_reason` | `text check (taken_down_reason is null or char_length(taken_down_reason) <= 1000)` | `20260923010000_track_takedown.sql` |
| `transcode_status` | `text` | `20261115000000_tracks_transcode_renditions.sql` |
| `transcoded_at` | `timestamptz` | `20261115000000_tracks_transcode_renditions.sql` |
| `transcode_error` | `text` | `20261115000000_tracks_transcode_renditions.sql` |
| `original_media_url` | `text` | `20261115000000_tracks_transcode_renditions.sql` |
| `made_with_livil` | `boolean not null default false` | `20261118000000_tracks_made_with_livil.sql` |
| `video_width` | `integer` | `20270104000000_tracks_video_size.sql` |
| `video_height` | `integer` | `20270104000000_tracks_video_size.sql` |

**Indexes**

- `tracks_uploader_created_idx` `(uploader_id, created_at desc)`
- `tracks_tags_gin` `using gin (tags)`
- `tracks_taken_down_idx` `(taken_down_at desc) where taken_down_at is not null`

**Triggers**

- `trg_tracks_freeze_media` — BEFORE UPDATE (`20260922100000_track_copyright_scans.sql`)
- `trg_tracks_freeze_takedown` — BEFORE UPDATE (`20260923010000_track_takedown.sql`)
- `trg_tracks_block_taken_down_delete` — BEFORE DELETE (`20260923010000_track_takedown.sql`)
- `trg_track_scans_drop_unanswered` — AFTER DELETE (`20260923090000_an_unanswered_scan_is_not_a_record.sql`)
- `trg_tracks_stamp_created_at` — before insert (`20261105000000_server_time_on_writes.sql`)
- `trg_tracks_keep_created_at` — before update of created_at (`20261105000000_server_time_on_writes.sql`)
- `trg_tracks_keep_transcode_ledger` — before insert or update (`20261115000000_tracks_transcode_renditions.sql`)
- `trg_rec_takedown` — after update of taken_down_at (`20261227000000_recommendation_audio_pilot.sql`)

### `transcode_dispatch_state`

RLS enabled · defined in `20261117000000_transcode_dispatch_on_upload.sql`

| Column | Definition |
|---|---|
| `id` | `integer primary key default 1 check (id = 1)` |
| `last_dispatched_at` | `timestamptz` |
| `pending` | `boolean not null default false` |
| `pending_since` | `timestamptz` |
| `dispatches` | `bigint not null default 0` |

### `user_last_seen`

RLS enabled · defined in `20260925010000_last_seen_is_ops_only.sql`

| Column | Definition |
|---|---|
| `user_id` | `uuid primary key references public.profiles(id) on delete cascade` |
| `last_seen_at` | `timestamptz not null` |

### `user_recent_tracks`

RLS enabled · defined in `20260515120000_home_feed_listen_sessions_recent_tracks.sql`

| Column | Definition |
|---|---|
| `user_id` | `uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE` |
| `track_id` | `uuid NOT NULL REFERENCES public.tracks (id) ON DELETE CASCADE` |
| `played_at` | `timestamptz NOT NULL DEFAULT timezone('utc', now())` |

**Table constraints**

- `PRIMARY KEY (user_id, track_id)`

**Added by later migrations**

| Column | Definition | Migration |
|---|---|---|
| `last_post_id` | `uuid references public.posts (id) on delete set null` | `20260929000000_recently_played_is_recorded.sql` |

**Indexes**

- `idx_user_recent_tracks_user_played` `(user_id, played_at DESC)`

### `welcome_emails`

RLS enabled · defined in `20260807000000_welcome_email_on_signup.sql`

| Column | Definition |
|---|---|
| `user_id` | `uuid primary key references auth.users(id) on delete cascade` |
| `claimed_at` | `timestamptz not null default now()` |
| `attempts` | `integer not null default 0` |
| `sent_at` | `timestamptz` |
| `suppressed_at` | `timestamptz` |
| `error` | `text` |

## Realtime publication

Tables published to `supabase_realtime`. Row changes stream to subscribers, gated by the
same row-level security policies that gate ordinary reads.

- `activity_notifications`
- `chat_media_saves`
- `conversation_members`
- `friendships`
- `jam_suggestions`
- `listen_sessions`
- `message_reactions`
- `messages`
- `post_comments`

## Triggers

| Trigger | Table | Timing | Migration |
|---|---|---|---|
| `app_update_policy_touch` | `app_update_policy` | before update | `20261018000000_app_update_policy.sql` |
| `trg_badge_kinds_guard_reclaim` | `badge_kinds` | before update | `20260919000000_profile_badges_first_100.sql` |
| `trg_suggestion_dismissals_on_block` | `blocked_users` | after insert | `20261008000000_suggestions_follow_friendship.sql` |
| `trg_conversation_members_freeze_identity` | `conversation_members` | before update | `20260722000000_liv10_authorization_guards.sql` |
| `trg_conversation_members_delivered_forward` | `conversation_members` | before insert or update | `20261119000000_chat_delivered_receipts.sql` |
| `trg_conversation_members_read_receipt` | `conversation_members` | before insert or update | `20261120000000_chat_seen_time_and_typing.sql` |
| `trg_conversations_freeze_derived` | `conversations` | before update | `20260722180000_fix_comment_like_counts_and_conversation_drift.sql` |
| `trg_follows_profile_counts` | `follows` | after insert or delete | `20260722120000_capture_counter_triggers.sql` |
| `trg_friendships_create_dm_on_accept` | `friendships` | after update | `20260812000000_liv25_dm_on_friend_accept.sql` |
| `trg_suggestion_dismissals_clear_on_accept` | `friendships` | after update | `20261008000000_suggestions_follow_friendship.sql` |
| `trg_jam_room_members_insert_guard` | `jam_room_members` | before insert | `20260930000000_jam_suggestions.sql` |
| `trg_jam_rooms_clear_suggestions` | `jam_rooms` | after update of status | `20260930000000_jam_suggestions.sql` |
| `trg_jam_rooms_guard` | `jam_rooms` | before update | `20260930000000_jam_suggestions.sql` |
| `trg_jam_rooms_server_time` | `jam_rooms` | before insert or update of ended_at | `20261105000000_server_time_on_writes.sql` |
| `trg_jam_suggestions_guard` | `jam_suggestions` | before insert or update | `20260930000000_jam_suggestions.sql` |
| `trg_jam_suggestions_reject_spotify` | `jam_suggestions` | before insert or update of post_id | `20261013000000_spotify_reposts.sql` |
| `listen_sessions_stamp` | `listen_sessions` | before insert or update | `20260925000000_listening_now.sql` |
| `after_message_insert` | `messages` | after insert | `20260528000000_chat_jam.sql` |
| `trg_messages_freeze_identity` | `messages` | before update | `20260729000000_liv78_msg_update_with_check.sql` |
| `after_message_delete` | `messages` | after delete | `20260730000000_liv74_delete_messages_and_deletion_ledger.sql` |
| `trg_messages_stamp_created_at` | `messages` | before insert | `20261105000000_server_time_on_writes.sql` |
| `trg_conversation_preview_on_message_delete` | `messages` | after update of deleted_at | `20261119010000_chat_delete.sql` |
| `trg_moderation_actions_append_only` | `moderation_actions` | BEFORE UPDATE OR DELETE | `20260923010000_track_takedown.sql` |
| `trg_moderation_actions_pin` | `moderation_actions` | BEFORE INSERT | `20260923010000_track_takedown.sql` |
| `trg_playlist_posts_reject_spotify` | `playlist_posts` | before insert or update of post_id | `20261013000000_spotify_reposts.sql` |
| `trg_post_comment_likes_count` | `post_comment_likes` | after insert or delete | `20260607000004_post_comments_likes_reports.sql` |
| `trg_post_comment_likes_activity_removed` | `post_comment_likes` | after delete | `20261031000000_comment_notifications.sql` |
| `trg_post_comment_reports_snapshot` | `post_comment_reports` | before insert | `20261102000000_comment_reports_survive_delete.sql` |
| `trg_post_comments_count` | `post_comments` | after insert or delete | `20260722120000_capture_counter_triggers.sql` |
| `trg_post_comments_freeze_post_id` | `post_comments` | before update | `20260722140000_freeze_counter_identity_columns.sql` |
| `trg_post_comments_freeze_parent` | `post_comments` | before update of parent_comment_id | `20261031000000_comment_notifications.sql` |
| `trg_post_comments_activity_deleted` | `post_comments` | after delete | `20261031000000_comment_notifications.sql` |
| `trg_post_comments_lock_content` | `post_comments` | before update of id, created_at, body, song_label, song_spotify_track_id, song_post_id, gif_provider, gif_id, gif_width, gif_height | `20261103000000_comment_text_locked.sql` |
| `trg_post_comments_clamp_on_insert` | `post_comments` | before insert | `20261103000000_comment_text_locked.sql` |
| `trg_post_comments_mentions_deleted` | `post_comments` | after delete | `20261110000000_mentions.sql` |
| `trg_post_likes_count` | `post_likes` | after insert or delete | `20260722120000_capture_counter_triggers.sql` |
| `trg_post_likes_activity_removed` | `post_likes` | after delete | `20260929010000_like_notifications_follow_real_likes.sql` |
| `trg_post_likes_stamp_created_at` | `post_likes` | before insert | `20261105000000_server_time_on_writes.sql` |
| `trg_post_reports_snapshot` | `post_reports` | before insert | `20261109000000_ops_remove_repost.sql` |
| `trg_post_views_count` | `post_views` | after insert | `20260722120000_capture_counter_triggers.sql` |
| `trg_post_views_recent_tracks` | `post_views` | after insert | `20260929000000_recently_played_is_recorded.sql` |
| `trg_post_views_reject_spotify` | `post_views` | before insert | `20261013000000_spotify_reposts.sql` |
| `trg_post_reposts_count` | `posts` | after insert or delete | `20260722120000_capture_counter_triggers.sql` |
| `trg_posts_freeze_counter_identity` | `posts` | before update | `20260722140000_freeze_counter_identity_columns.sql` |
| `trg_posts_clamp_counters_on_insert` | `posts` | before insert | `20260722160000_counters_are_not_client_writable.sql` |
| `notify_track_credits` | `posts` | after insert | `20260806130000_credit_accept_decline.sql` |
| `trg_posts_block_taken_down` | `posts` | BEFORE INSERT | `20260923010000_track_takedown.sql` |
| `trg_posts_spotify_switch_guard` | `posts` | before insert | `20261013000000_spotify_reposts.sql` |
| `trg_posts_stamp_created_at` | `posts` | before insert | `20261105000000_server_time_on_writes.sql` |
| `trg_posts_keep_created_at` | `posts` | before update of created_at | `20261105000000_server_time_on_writes.sql` |
| `trg_posts_transcode_dispatch` | `posts` | after insert | `20261117000000_transcode_dispatch_on_upload.sql` |
| `trg_rec_unpublish` | `posts` | after delete or update of kind,track_id,author_id | `20261227000000_recommendation_audio_pilot.sql` |
| `trg_posts_rec_dispatch` | `posts` | after insert | `20261228000000_rec_production_readiness.sql` |
| `trg_profile_badges_no_orphan_revoke` | `profile_badges` | before update | `20260920000000_badge_slot_reclaim_split.sql` |
| `trg_profile_badges_no_orphan_delete` | `profile_badges` | before delete | `20260920000000_badge_slot_reclaim_split.sql` |
| `trg_profile_badges_no_truncate` | `profile_badges` | before truncate | `20260920000000_badge_slot_reclaim_split.sql` |
| `trg_enforce_username_immutable` | `profiles` | BEFORE UPDATE | `20260628000000_profiles_username_set_and_oauth_onboarding.sql` |
| `trg_profiles_freeze_counters` | `profiles` | before update | `20260722160000_counters_are_not_client_writable.sql` |
| `trg_enforce_username_reservation` | `profiles` | before insert or update | `20260730000000_liv74_delete_messages_and_deletion_ledger.sql` |
| `trg_profiles_redirect_last_seen` | `profiles` | before insert or update of last_seen_at | `20260925010000_last_seen_is_ops_only.sql` |
| `trg_profiles_stamp_reposts_public` | `profiles` | before update of reposts_public | `20261019000000_reposts_audience.sql` |
| `trg_profiles_refuse_sponsor` | `profiles` | before insert | `20270103000000_sponsorship_accounts.sql` |
| `push_messages_stamp` | `push_messages` | before insert or update | `20261025000000_scheduled_pushes.sql` |
| `push_slots_stamp` | `push_slots` | before update | `20261025000000_scheduled_pushes.sql` |
| `spotify_opens_server_time` | `spotify_opens` | before insert | `20261016000000_spotify_opens_server_time.sql` |
| `stories_pin_expiry_trg` | `stories` | before insert or update | `20260724120000_prop0004_harden_stories.sql` |
| `trg_terms_acceptances_no_update` | `terms_acceptances` | BEFORE UPDATE | `20260907000000_terms_acceptance_log.sql` |
| `trg_terms_acceptances_pin` | `terms_acceptances` | BEFORE INSERT | `20260907000000_terms_acceptance_log.sql` |
| `trg_terms_acceptances_verify` | `terms_acceptances` | BEFORE INSERT | `20260923030000_upload_terms_acceptance.sql` |
| `trg_terms_versions_immutable` | `terms_versions` | BEFORE UPDATE OR DELETE | `20260907000000_terms_acceptance_log.sql` |
| `trg_track_copyright_scans_guard` | `track_copyright_scans` | BEFORE UPDATE | `20260922100000_track_copyright_scans.sql` |
| `trg_track_copyright_scans_snapshot` | `track_copyright_scans` | BEFORE INSERT | `20260923070000_freeze_the_empty_slot_and_keep_the_record.sql` |
| `trg_tracks_freeze_media` | `tracks` | BEFORE UPDATE | `20260922100000_track_copyright_scans.sql` |
| `trg_tracks_freeze_takedown` | `tracks` | BEFORE UPDATE | `20260923010000_track_takedown.sql` |
| `trg_tracks_block_taken_down_delete` | `tracks` | BEFORE DELETE | `20260923010000_track_takedown.sql` |
| `trg_track_scans_drop_unanswered` | `tracks` | AFTER DELETE | `20260923090000_an_unanswered_scan_is_not_a_record.sql` |
| `trg_tracks_stamp_created_at` | `tracks` | before insert | `20261105000000_server_time_on_writes.sql` |
| `trg_tracks_keep_created_at` | `tracks` | before update of created_at | `20261105000000_server_time_on_writes.sql` |
| `trg_tracks_keep_transcode_ledger` | `tracks` | before insert or update | `20261115000000_tracks_transcode_renditions.sql` |
| `trg_rec_takedown` | `tracks` | after update of taken_down_at | `20261227000000_recommendation_audio_pilot.sql` |

## Related

- Privileged functions: [rpc-reference.md](rpc-reference.md)
- Authorization policies: [../security/rls-policies.md](../security/rls-policies.md)
- Access model and rationale: [../security/model.md](../security/model.md)
