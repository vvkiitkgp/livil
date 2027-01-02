-- People, songs, sponsors and bookings for the sponsorship tests. Included by the other two files
-- here; never run on a real database.

drop trigger if exists on_auth_user_created on auth.users;
create schema sptest;
create or replace function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('sptest.uid', true), '')::uuid $$;
grant usage on schema auth, sptest to authenticated, anon;
-- As in production. CI gives clients their table access only after these tests.
grant usage on schema public to authenticated, anon;
grant select, insert, update on public.profiles to authenticated;

-- Runs one statement as a signed-in client. Returns its value, or the error.
create function sptest.try(p_uid uuid, p_sql text, p_role text default 'authenticated') returns text language plpgsql as $$
declare v text;
begin
  perform set_config('sptest.uid', coalesce(p_uid::text, ''), true);
  perform set_config('role', p_role, true);
  if p_sql ilike 'select%' then execute p_sql into v; else execute p_sql; end if;
  perform set_config('role', 'none', true);
  return coalesce(v, 'ok');
exception when others then
  return case when sqlstate in ('40P01', '40001') then 'DEADLOCK ' else '' end || sqlerrm;
end $$;

create function sptest.is(p_label text, p_got text, p_want text) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then raise exception 'FAIL  %: wanted "%", got "%"', p_label, p_want, p_got; end if;
  raise notice 'ok    %', p_label;
end $$;

create function sptest.person(p_name text, p_onboarded boolean default true) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into auth.users (id, email) values (v, p_name || '@test.local');
  insert into public.profiles (id, username, username_set) values (v, p_name, p_onboarded);
  return v;
end $$;

-- Verified, with two fans. The test settings ask for two people.
create function sptest.artist(p_name text) returns uuid language plpgsql as $$
declare v uuid := sptest.person(p_name);
begin
  insert into public.profile_badges (user_id, badge) values (v, 'verified');
  insert into public.follows (follower_id, following_id) values (sptest.person(p_name || '_f1'), v), (sptest.person(p_name || '_f2'), v);
  return v;
end $$;

create function sptest.song(p_artist uuid, p_kind text default 'audio') returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into public.tracks (uploader_id, title, media_kind, audio_url, video_url)
  values (p_artist, 'Song', p_kind, case p_kind when 'audio' then 'https://x/a.mp3' end, case p_kind when 'video' then 'https://x/v.mp4' end)
  returning id into v;
  insert into public.posts (author_id, kind, track_id) values (p_artist, 'upload', v);
  return v;
end $$;

create function sptest.price(p_track uuid, p_option text, p_paise bigint) returns void language plpgsql as $$
begin
  perform sptest.is('price ' || p_option, sptest.try((select uploader_id from public.tracks where id = p_track),
    format('select public.sponsorship_artist_set_price(%L, %L, %s, true)', p_track, p_option, coalesce(p_paise::text, 'null'))), '');
end $$;

create function sptest.fund(p_user uuid, p_paise bigint) returns void language sql as $$
  insert into public.sponsorship_money (from_wallet, to_wallet, amount_paise, reason)
  select o.id, w.id, p_paise, 'top_up' from public.sponsorship_wallets o, public.sponsorship_wallets w, public.sponsor_accounts a
   where o.kind = 'outside' and a.user_id = p_user and w.kind = 'sponsor' and w.owner_id = a.id;
$$;

create function sptest.sponsor(p_name text, p_paise bigint default 0) returns uuid language plpgsql as $$
declare v uuid := sptest.person(p_name, false); r text;
begin
  r := sptest.try(v, format('select public.sponsor_register(%L, %L)', initcap(p_name), 'Contact'));
  if r !~ '^[0-9a-f-]{36}$' then raise exception 'FAIL  register %: %', p_name, r; end if;
  insert into public.sponsorship_premiums (user_id, kind, ends_at) values (v, 'sponsor', now() + interval '1 year');
  if p_paise > 0 then perform sptest.fund(v, p_paise); end if;
  return v;
end $$;

create function sptest.file(p_user uuid, p_ext text) returns text language sql as $$
  insert into storage.objects (bucket_id, name, owner) values ('sponsor-ads', p_user || '/' || gen_random_uuid() || '.' || p_ext, p_user) returning name;
$$;

-- The send statement, with whatever ad the chosen options need. p_days count from today.
create function sptest.send_sql(p_user uuid, p_track uuid, p_options text[], p_days integer[], p_key uuid default gen_random_uuid())
returns text language sql as $$
  select format('select public.sponsor_send_request(%L, %L, %L::jsonb, %s, %L, %L, %L, %L, %L)', p_key, p_track,
    (select jsonb_object_agg(o, (select jsonb_agg(public.sponsorship_today() + d) from unnest(p_days) d)) from unnest(p_options) o),
    (select coalesce(sum(price_paise), 0) * cardinality(p_days) from public.sponsorship_prices where track_id = p_track and option = any (p_options)),
    case when p_options && array['cover', 'pill', 'notification'] then 'https://brand.example/offer' end,
    case when p_options && array['cover', 'pill'] then sptest.file(p_user, 'png') end,
    case when 'preroll' = any (p_options) then sptest.file(p_user, case t.media_kind when 'audio' then 'mp3' else 'mp4' end) end,
    case when 'preroll' = any (p_options) then 10000 end,
    case when 'notification' = any (p_options) then '20% off today' end)
  from public.tracks t where t.id = p_track;
$$;

create function sptest.send(p_user uuid, p_track uuid, p_options text[], p_days integer[]) returns uuid language plpgsql as $$
declare r text := sptest.try(p_user, sptest.send_sql(p_user, p_track, p_options, p_days));
begin
  if r !~ '^[0-9a-f-]{36}$' then raise exception 'FAIL  send: %', r; end if;
  return r::uuid;
end $$;

create function sptest.ops() returns uuid language sql as $$ select user_id from public.ops_users limit 1 $$;

create function sptest.sent_and_approved(p_user uuid, p_track uuid, p_options text[], p_days integer[]) returns uuid language plpgsql as $$
declare v uuid := sptest.send(p_user, p_track, p_options, p_days);
begin
  perform sptest.is('Livil approves', sptest.try(sptest.ops(), format('select public.sponsorship_ops_review(%L, true, null, true)', v)), '');
  return v;
end $$;

-- p_days null: every date.
create function sptest.answer_sql(p_request uuid, p_days integer[] default null) returns text language sql as $$
  select format('select public.sponsorship_artist_answer(%L, %L)', p_request,
    (select coalesce(array_agg(id), '{}') from public.sponsorship_items where request_id = p_request
       and (p_days is null or ad_date - public.sponsorship_today() = any (p_days))));
$$;

-- Moves a booking into the past, as if that many days went by.
create function sptest.age(p_request uuid, p_days integer) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  update public.sponsorship_requests set created_at = created_at - make_interval(days => p_days) where id = p_request;
  update public.sponsorship_items set ad_date = ad_date - p_days where request_id = p_request;
  set local session_replication_role = origin;
end $$;

create function sptest.tick() returns jsonb language sql as $$ select public.sponsorship_tick() $$;

-- "accepted:2 declined:1"
create function sptest.states(p_request uuid) returns text language sql as $$
  select string_agg(state || ':' || n, ' ' order by state) from
    (select state, count(*) n from public.sponsorship_items where request_id = p_request group by state) x;
$$;

create function sptest.balance(p_user uuid) returns bigint language sql as $$
  select coalesce(sum(public.sponsorship_balance(w.id)), 0)::bigint from public.sponsorship_wallets w
   where w.owner_id = p_user or w.owner_id = (select id from public.sponsor_accounts where user_id = p_user);
$$;

create function sptest.clean(p_label text) returns void language plpgsql as $$
begin
  perform sptest.is(p_label || ': money, dates and log agree', (select string_agg(problem || ' ' || ref, '; ') from public.sponsorship_mismatches()), null);
end $$;

insert into auth.users (id, email) values ('0b500000-0000-0000-0000-000000000001', 'ops@test.local');
insert into public.profiles (id, username, username_set) values ('0b500000-0000-0000-0000-000000000001', 'sp_ops', true);
insert into public.ops_users (user_id) values ('0b500000-0000-0000-0000-000000000001');
update public.app_switches set enabled = true where key = 'sponsorships';
update public.sponsorship_settings set min_people = 2, paid_bookings_enabled = true;
