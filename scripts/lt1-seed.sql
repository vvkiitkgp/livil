-- Test accounts and chats. Run by scripts/lt1.sh after the migrations,
-- which sets :pw (every test account) and :collab_pw (the collaborator).
--
-- People and songs live in lt1_guard.people / lt1_guard.songs, outside `public`, so a reset
-- can put them back. The list below is only used the first time. The accounts borrow real
-- artists' names so screens look real, and each bio says it is a test account.
--
-- None of this is a migration, on purpose: it must never exist in production.

create temp table seed_people (n int primary key, username text, name text, about text);
insert into seed_people values
  (1,  'anirudh_test',       'Anirudh Ravichander', 'Tamil · Telugu'),
  (2,  'arijit_test',        'Arijit Singh',        'Hindi · Bengali'),
  (3,  'shreya_test',        'Shreya Ghoshal',      'Hindi · Bengali'),
  (4,  'sidsriram_test',     'Sid Sriram',          'Tamil · Telugu'),
  (5,  'thaman_test',        'Thaman S',            'Telugu'),
  (6,  'dsp_test',           'Devi Sri Prasad',     'Telugu · Tamil'),
  (7,  'arrahman_test',      'A. R. Rahman',        'Tamil · Hindi'),
  (8,  'vineeth_test',       'Vineeth Sreenivasan', 'Malayalam'),
  (9,  'sushin_test',        'Sushin Shyam',        'Malayalam'),
  (10, 'chithra_test',       'K. S. Chithra',       'Malayalam · Tamil · Telugu'),
  (11, 'bts_test',           'BTS',                 'Korean'),
  (12, 'shakira_test',       'Shakira',             'Spanish · English'),
  (13, 'rosalia_test',       'Rosalía',             'Spanish'),
  (14, 'badbunny_test',      'Bad Bunny',           'Spanish'),
  (15, 'taylor_test',        'Taylor Swift',        'English'),
  (16, 'theweeknd_test',     'The Weeknd',          'English'),
  (17, 'edsheeran_test',     'Ed Sheeran',          'English'),
  (18, 'hanszimmer_test',    'Hans Zimmer',         'Film scores'),
  (98, 'susanth_test',       'Susanth',             null),
  (99, 'vvk_test',           'Vvk',                 null);

create function pg_temp.person(n int) returns uuid language sql immutable as
  $$ select ('a1700000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;

insert into lt1_guard.people (id, email, username, display_name, bio, created_at)
select pg_temp.person(n), case n when 98 then 'susanth.lt1@livil.com' when 99 then 'vvk.lt1@livil.com' else username || '@lt1.test' end,
  username, name, case when n < 90 then about || E'\nTest account, not the real artist.' end, now() - interval '90 days'
from seed_people
where n >= 90 or not exists (select 1 from lt1_guard.people)
on conflict do nothing;

-- ── Accounts. The sign-up trigger makes each profile from this metadata ─────
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email,
  -- An account made by signing up in the app keeps its own password.
  case when id = pg_temp.person(98) then extensions.crypt(:'collab_pw', extensions.gen_salt('bf'))
       when id = pg_temp.person(99) or email like '%@lt1.test' or password_hash is null then extensions.crypt(:'pw', extensions.gen_salt('bf'))
       else password_hash end,
  now(), '{"provider":"email","providers":["email"]}'::jsonb,
  jsonb_build_object('username', username, 'display_name', display_name), created_at, now(), '', '', '', ''
from lt1_guard.people;

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), id, id::text, 'email',
  jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true), now(), now(), now()
from auth.users;

update public.profiles p set bio = k.bio, avatar_url = k.avatar_url, guide_seen_at = now()
from lt1_guard.people k where p.id = k.id;

-- Its trigger records the signed-in user, and there is none here.
alter table public.terms_acceptances disable trigger user;
insert into public.terms_acceptances (user_id, version, source)
select p.id, v.version, 'signup'
from lt1_guard.people p, (select version from public.terms_versions where effective_at <= now()
                          order by effective_at desc limit 1) v;
alter table public.terms_acceptances enable trigger user;

-- ── Songs kept from before the reset ────────────────────────────────────────
insert into public.tracks (id, uploader_id, title, media_kind, audio_url, video_url, cover_art_url, duration_seconds, waveform_peaks, created_at)
select id, person_id, title, media_kind, audio_url, video_url, cover_url, duration_seconds, waveform_peaks, created_at
from lt1_guard.songs;
insert into public.track_collaborators (track_id, user_id, custom_name, role, status, created_at)
select s.id, p.id, c ->> 'custom_name', c ->> 'role', c ->> 'status', (c ->> 'created_at')::timestamptz
from lt1_guard.songs s cross join jsonb_array_elements(s.credits) c left join public.profiles p on p.id = (c ->> 'user_id')::uuid;
insert into public.posts (id, author_id, kind, track_id, caption, created_at)
select post_id, person_id, 'upload', id, caption, created_at from lt1_guard.songs;

-- ── Me: friends, one request waiting, people I star. Skips anyone deleted ───
insert into public.friendships (user_a_id, user_b_id, status, requested_by, accepted_at)
select p.id, pg_temp.person(99), case n when 8 then 'pending' else 'accepted' end,
  p.id, case n when 8 then null else now() - interval '20 days' end
from unnest(array[1, 2, 3, 4, 7, 11, 8]) n join public.profiles p on p.id = pg_temp.person(n);

insert into public.follows (follower_id, following_id)
select pg_temp.person(99), p.id from unnest(array[12, 15, 16, 18]) n join public.profiles p on p.id = pg_temp.person(n);

-- ── Chats: neutral lines only, since the names belong to real people ────────
create temp table seed_members as
select ('a1700000-0000-4000-a000-' || lpad(c::text, 12, '0'))::uuid as chat, c, m, p.id
from (values (1, 1), (1, 99), (2, 2), (2, 99), (11, 11), (11, 99), (50, 3), (50, 4), (50, 7), (50, 99)) v(c, m)
join public.profiles p on p.id = pg_temp.person(m);
delete from seed_members where c in (select c from seed_members group by c having count(*) < 2);

insert into public.conversations (id, kind, name, created_by)
select distinct chat, case c when 50 then 'group' else 'dm' end, case c when 50 then 'LT1 test group' end, pg_temp.person(99)
from seed_members;
insert into public.conversation_members (conversation_id, user_id, role)
select chat, id, 'member' from seed_members;

insert into public.messages (conversation_id, sender_id, kind, body, created_at)
select s.chat, s.id, 'text', v.body, now() - v.ago * interval '1 minute'
from (values
  (1, 99, 'Test message from me', 200), (1, 1, 'Test reply 👍', 190), (1, 99, 'Checking a longer message, long enough to wrap onto a second line in the bubble', 180), (1, 1, 'Got it', 30),
  (2, 2, 'Test message', 900), (2, 99, 'Test reply', 890),
  (11, 11, 'Hello from a test account 👋', 1500),
  (50, 3, 'First message in the group', 300), (50, 4, 'Second message', 290), (50, 99, 'Third, from me', 280), (50, 7, '🎵', 60)
) v(c, m, body, ago) join seed_members s on s.c = v.c and s.m = v.m;

update lt1_guard.state set complete = true;
