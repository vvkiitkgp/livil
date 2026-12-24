-- Feature flags (20261224000000).
--
-- Pins: a flag is off until switched on; "testers" reaches only testers; an app build too old
-- never hears of it; the two Spotify switches old apps ask for do not change; and no client
-- can flip a flag, read the testers, or ask while signed out.
--
--     psql -v ON_ERROR_STOP=1 -f supabase/tests/rls/feature-flags.test.sql

\set ON_ERROR_STOP on
begin;

-- ── Harness ─────────────────────────────────────────────────────────────────
create or replace function pg_temp.assert(label text, actual boolean, expected boolean)
returns void language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL  %  (expected %, got %)', label, expected, actual;
  end if;
  raise notice 'ok    %', label;
end $$;

create or replace function pg_temp.set_user(uid uuid)
returns void language plpgsql as $$
begin
  execute format('create or replace function auth.uid() returns uuid language sql stable as $f$ select %L::uuid $f$', uid);
end $$;

-- True when the statement succeeded; false when the database refused it for ANY reason.
-- SECURITY INVOKER, so `set local role` is respected.
create or replace function pg_temp.allows(stmt text)
returns boolean language plpgsql as $$
begin
  execute stmt;
  return true;
exception
  when others then return false;
end $$;

grant usage on schema auth to authenticated;


insert into auth.users (id, email) values
  ('f1000000-0000-0000-0000-000000000001', 'flag-tester@example.com'),
  ('f2000000-0000-0000-0000-000000000002', 'flag-other@example.com');
insert into public.profiles (id, username) values
  ('f1000000-0000-0000-0000-000000000001', 'flag_tester'),
  ('f2000000-0000-0000-0000-000000000002', 'flag_other')
on conflict do nothing;
insert into public.feature_testers values ('f1000000-0000-0000-0000-000000000001');
insert into public.app_switches (key) values ('demo_flag');

select spotify_reposts_enabled() as reposts, spotify_copied_links_enabled() as copied \gset

-- ── 1. Off by default ───────────────────────────────────────────────────────
select pg_temp.set_user('f1000000-0000-0000-0000-000000000001');
select pg_temp.assert('1   a new flag is off, even for a tester', 'demo_flag' = any (feature_flags()), false);
select pg_temp.assert('1a  … and on the server', feature_on('demo_flag'), false);

-- ── 2. Testers ──────────────────────────────────────────────────────────────
select set_feature_flag('demo_flag', 'testers', p_min_ios => 90, p_min_android => 95);
select pg_temp.assert('2   testers: a tester has it', 'demo_flag' = any (feature_flags()), true);
select pg_temp.assert('2a  … and the server agrees', feature_on('demo_flag'), true);
select pg_temp.set_user('f2000000-0000-0000-0000-000000000002');
select pg_temp.assert('2b  testers: nobody else has it', 'demo_flag' = any (feature_flags()), false);
select pg_temp.assert('2c  … and the server agrees', feature_on('demo_flag'), false);

-- ── 3. Builds ───────────────────────────────────────────────────────────────
select set_feature_flag('demo_flag', 'everyone');
select pg_temp.assert('3   everyone: web', 'demo_flag' = any (feature_flags()), true);
select pg_temp.assert('3a  iPhone below the minimum', 'demo_flag' = any (feature_flags('ios', 89)), false);
select pg_temp.assert('3b  iPhone at the minimum', 'demo_flag' = any (feature_flags('ios', 90)), true);
select pg_temp.assert('3c  Android has its own minimum', 'demo_flag' = any (feature_flags('android', 94)), false);
select pg_temp.assert('3d  Android at the minimum', 'demo_flag' = any (feature_flags('android', 95)), true);
select pg_temp.assert('3e  a phone that sends no build', 'demo_flag' = any (feature_flags('ios')), false);
select set_feature_flag('demo_flag', 'off');
select pg_temp.set_user('f1000000-0000-0000-0000-000000000001');
select pg_temp.assert('3f  switched off again', 'demo_flag' = any (feature_flags()), false);

-- ── 4. Mistakes are refused ─────────────────────────────────────────────────
select pg_temp.assert('4   an unknown flag', pg_temp.allows($q$select set_feature_flag('demo_flga', 'everyone')$q$), false);
select pg_temp.assert('4a  an unknown audience', pg_temp.allows($q$select set_feature_flag('demo_flag', 'all')$q$), false);
select pg_temp.assert('4b  no audience', pg_temp.allows($q$select set_feature_flag('demo_flag', null)$q$), false);
select pg_temp.assert('4c  testers, for a switch old apps ask about',
  pg_temp.allows($q$select set_feature_flag('spotify_reposts', 'testers')$q$), false);

-- ── 5. The older switches ───────────────────────────────────────────────────
select pg_temp.assert('5   spotify_reposts is unchanged', spotify_reposts_enabled(), :'reposts'::boolean);
select pg_temp.assert('5a  spotify_copied_links is unchanged', spotify_copied_links_enabled(), :'copied'::boolean);

-- ── 6. Clients ──────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.assert('6   signed in: may ask', pg_temp.allows('select public.feature_flags()'), true);
select pg_temp.assert('6a  … but not switch',
  pg_temp.allows($q$select public.set_feature_flag('demo_flag', 'everyone')$q$), false);
-- The CI harness grants tables back, so assert outcomes: row-level security shows no rows.
select pg_temp.allows($q$update public.app_switches set enabled = true where key = 'demo_flag'$q$);
select pg_temp.allows($q$insert into public.feature_testers values ('f2000000-0000-0000-0000-000000000002')$q$);
reset role;
select pg_temp.assert('6b  a client update changed nothing',
  (select enabled from public.app_switches where key = 'demo_flag'), false);
select pg_temp.assert('6c  a client cannot become a tester', (select count(*) = 1 from public.feature_testers), true);
set local role anon;
select pg_temp.assert('6d  signed out: may not ask', pg_temp.allows('select public.feature_flags()'), false);
select pg_temp.assert('6e  … nor about one flag', pg_temp.allows($q$select public.feature_on('demo_flag')$q$), false);
reset role;

-- ── 7. Deleting an account ──────────────────────────────────────────────────
delete from public.profiles where id = 'f1000000-0000-0000-0000-000000000001';
select pg_temp.assert('7   a deleted tester leaves the list', (select count(*) = 0 from public.feature_testers), true);

rollback;
