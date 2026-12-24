-- ============================================================================
-- Feature flags: ship a feature switched off, turn it on once its app release is live
-- ============================================================================
--
-- Extends app_switches (20261013000000), which already holds the two Spotify switches
-- (ADR-0038, "Feature flags"). A flag is on for a caller when all three hold:
--   enabled        the switch itself
--   testers_only   if true, only the people in feature_testers
--   min_*_build    the app build is new enough to contain the feature
--
-- Additive. Shipped apps read only spotify_reposts_enabled() and
-- spotify_copied_links_enabled(), which are unchanged, and `enabled` keeps its meaning.
--
-- A new feature's own migration adds its row, always switched off:
--   insert into public.app_switches (key) values ('my_feature') on conflict (key) do nothing;
-- The owner then flips it in the SQL editor:
--   select public.set_feature_flag('my_feature', 'testers', p_min_ios => 84, p_min_android => 84);
--   select public.set_feature_flag('my_feature', 'everyone');
--   select public.set_feature_flag('my_feature', 'off');

alter table public.app_switches
  add column if not exists testers_only      boolean not null default false,
  add column if not exists min_ios_build     integer not null default 0,
  add column if not exists min_android_build integer not null default 0;

-- Who gets a flag that is still in testing. Filled by the owner:
--   insert into public.feature_testers select id from public.profiles where username = '…';
-- Server-only, so no grants on purpose: clients learn the answer from the functions below.
create table if not exists public.feature_testers (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.feature_testers enable row level security;
revoke all on public.feature_testers from anon, authenticated;

-- Every flag that is on for the caller, in this build of this app. The app and web ask this.
create or replace function public.feature_flags(p_platform text default 'web', p_build integer default null)
returns text[]
language sql
stable
security definer
set search_path = public, pg_temp
as $function$
  select coalesce(array_agg(s.key order by s.key), '{}')
  from public.app_switches s
  where s.enabled
    and (not s.testers_only or exists (select 1 from public.feature_testers t where t.user_id = auth.uid()))
    and case p_platform
          when 'ios' then coalesce(p_build, 0) >= s.min_ios_build
          when 'android' then coalesce(p_build, 0) >= s.min_android_build
          else true
        end;
$function$;

revoke execute on function public.feature_flags(text, integer) from public, anon;
grant execute on function public.feature_flags(text, integer) to authenticated;

-- One flag, for triggers, access rules and functions. Hiding a button is not enforcement: a
-- feature that writes something new checks this too. No build: the server cannot trust one.
create or replace function public.feature_on(p_key text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $function$
  select exists (
    select 1 from public.app_switches s
    where s.key = p_key and s.enabled
      and (not s.testers_only or exists (select 1 from public.feature_testers t where t.user_id = auth.uid()))
  );
$function$;

revoke execute on function public.feature_on(text) from public, anon;
grant execute on function public.feature_on(text) to authenticated;

-- For the owner, in the SQL editor. No client may call it. Builds left out stay as they are.
create or replace function public.set_feature_flag(
  p_key text, p_audience text, p_min_ios integer default null, p_min_android integer default null)
returns text
language plpgsql
set search_path = public, pg_temp
as $function$
begin
  if p_audience is null or p_audience not in ('off', 'testers', 'everyone') then
    raise exception 'The audience is off, testers or everyone';
  end if;
  -- Shipped apps ask these two through older functions that know nothing about testers, so
  -- "testers" would switch them on for everybody.
  if p_audience = 'testers' and p_key in ('spotify_reposts', 'spotify_copied_links') then
    raise exception '% can only be off or everyone', p_key;
  end if;
  update public.app_switches
     set enabled = p_audience <> 'off',
         testers_only = p_audience = 'testers',
         min_ios_build = coalesce(p_min_ios, min_ios_build),
         min_android_build = coalesce(p_min_android, min_android_build),
         updated_at = now()
   where key = p_key;
  if not found then raise exception 'There is no flag called %', p_key; end if;
  return p_key || ' is now on for: ' || case p_audience when 'off' then 'nobody' else p_audience end;
end $function$;

revoke execute on function public.set_feature_flag(text, text, integer, integer) from public, anon, authenticated;
