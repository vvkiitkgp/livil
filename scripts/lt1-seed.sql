-- Test accounts, chats and the LT1 page's powers. Run by scripts/lt1.sh after the migrations,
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
  (98, 'collab_test',        'Collaborator',        null),
  (99, 'me_test',            'Me on LT1',           null);

create function pg_temp.person(n int) returns uuid language sql immutable as
  $$ select ('a1700000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;

insert into lt1_guard.people (id, email, username, display_name, bio, created_at)
select pg_temp.person(n), case n when 98 then 'collab@lt1.test' when 99 then 'me@lt1.test' else username || '@lt1.test' end,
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
  case when email = 'collab@lt1.test' then extensions.crypt(:'collab_pw', extensions.gen_salt('bf'))
       when email like '%@lt1.test' or password_hash is null then extensions.crypt(:'pw', extensions.gen_salt('bf'))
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

-- ── The LT1 page (docs/lt1.html): who may use it, and what it can do ────────
-- Every function checks lt1_is_admin() first. Signing in as an artist gives none of this.
create function public.lt1_is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users where id = auth.uid() and email in ('me@lt1.test', 'collab@lt1.test'));
$$;

create function public.lt1_check() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.lt1_is_admin() then raise exception 'This login cannot manage LT1' using errcode = '42501'; end if;
end $$;

create function public.lt1_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.lt1_check();
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'name', p.display_name, 'username', p.username, 'bio', p.bio, 'photo', p.avatar_url,
      'email', u.email, 'fixed', u.email in ('me@lt1.test', 'collab@lt1.test'),
      'songs', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title,
                  'url', coalesce(t.audio_url, t.video_url), 'cover', t.cover_art_url) order by t.created_at desc), '[]'::jsonb)
                from public.tracks t where t.uploader_id = p.id and coalesce(t.audio_url, t.video_url) not like 'pending:%')
    ) order by u.email in ('me@lt1.test', 'collab@lt1.test'), lower(p.display_name)), '[]'::jsonb)
    from public.profiles p join auth.users u on u.id = p.id);
end $$;

-- No id: a new profile. Its password is the one every test account shares.
create function public.lt1_save_person(p_id uuid, p_name text, p_bio text, p_photo text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := p_id;
  v_base text;
  v_username text;
  v_try int := 1;
begin
  perform public.lt1_check();
  if coalesce(btrim(p_name), '') = '' then raise exception 'Give the profile a name'; end if;
  if v_id is null then
    v_id := gen_random_uuid();
    v_base := left(regexp_replace(lower(p_name), '[^a-z0-9]', '', 'g'), 20);
    if v_base = '' then v_base := 'person'; end if;
    v_username := v_base || '_test';
    while exists (select 1 from public.profiles where username = v_username)
       or exists (select 1 from auth.users where email = v_username || '@lt1.test') loop
      v_try := v_try + 1;
      v_username := v_base || v_try || '_test';
    end loop;
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change, email_change_token_new)
    select '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_username || '@lt1.test',
      m.encrypted_password, now(), '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('username', v_username, 'display_name', btrim(p_name)), now(), now(), '', '', '', ''
    from auth.users m where m.email = 'me@lt1.test';
    insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v_id, v_id::text, 'email', jsonb_build_object('sub', v_id::text,
      'email', v_username || '@lt1.test', 'email_verified', true), now(), now(), now());
  end if;
  update public.profiles set display_name = btrim(p_name), bio = nullif(btrim(p_bio), ''),
    avatar_url = p_photo, guide_seen_at = coalesce(guide_seen_at, now()) where id = v_id;
  if not found then raise exception 'That profile no longer exists'; end if;
  return v_id;
end $$;

create function public.lt1_delete_person(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.lt1_check();
  if exists (select 1 from auth.users where id = p_id and email in ('me@lt1.test', 'collab@lt1.test')) then
    raise exception 'This login is needed to manage LT1, so it cannot be deleted';
  end if;
  delete from public.tracks where uploader_id = p_id;
  delete from auth.users where id = p_id;
end $$;

-- Adds a song with its post, or changes the title and cover of one that exists.
create function public.lt1_save_song(p_id uuid, p_person uuid, p_title text, p_url text, p_cover text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_video boolean := p_url ~* '\.(mp4|mov)$';
begin
  perform public.lt1_check();
  if coalesce(btrim(p_title), '') = '' then raise exception 'Give the song a title'; end if;
  update public.tracks set title = left(btrim(p_title), 120), cover_art_url = p_cover where id = p_id;
  if found then return; end if;
  insert into public.tracks (id, uploader_id, title, media_kind, audio_url, video_url, cover_art_url)
  values (p_id, p_person, left(btrim(p_title), 120), case when v_video then 'video' else 'audio' end,
    case when not v_video then p_url end, case when v_video then p_url end, p_cover);
  insert into public.posts (author_id, kind, track_id) values (p_person, 'upload', p_id);
end $$;

create function public.lt1_delete_song(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.lt1_check();
  delete from public.posts where track_id = p_id;
  delete from public.tracks where id = p_id;
end $$;

revoke execute on function public.lt1_is_admin(), public.lt1_check(), public.lt1_list(),
  public.lt1_save_person(uuid, text, text, text), public.lt1_delete_person(uuid),
  public.lt1_save_song(uuid, uuid, text, text, text), public.lt1_delete_song(uuid) from public, anon;
grant execute on function public.lt1_is_admin(), public.lt1_list(),
  public.lt1_save_person(uuid, text, text, text), public.lt1_delete_person(uuid),
  public.lt1_save_song(uuid, uuid, text, text, text), public.lt1_delete_song(uuid) to authenticated;

create policy lt1_admin_files on storage.objects for all to authenticated
  using (bucket_id in ('tracks-media', 'avatars') and public.lt1_is_admin())
  with check (bucket_id in ('tracks-media', 'avatars') and public.lt1_is_admin());

update lt1_guard.state set complete = true;
