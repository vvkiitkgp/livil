-- ============================================================================
-- Sponsorships 1 of 4: sponsor accounts, settings, premium, eligibility, prices (ADR-0039)
-- ============================================================================
--
-- Sponsors book ad options on songs. This file holds who they are and what is for sale; the
-- bookings, the scheduled job and the dashboard reads follow in the next three files.
--
-- SHAPE, for all four files
--   * Every object is named sponsor*. Every table has RLS on, no policies and no client grants:
--     clients reach the data only through the functions listed in the last file, which also
--     fails to apply if that list and the real grants ever disagree.
--   * No foreign key points at auth.users, profiles, tracks or posts. A booking must outlive the
--     song and the account, and a foreign key could block or slow their deletion.
--   * Money is bigint paise. Ad days are Asia/Kolkata calendar dates.
--   * Errors are short codes ('not_found', 'slot_taken') that the dashboards turn into words.
--     "Not yours" and "does not exist" are both 'not_found'.
--
-- WHY THIS IS SAFE FOR APPS ALREADY INSTALLED (checked at 2.2.1, 1843c3c)
--   * Everything is new except two things. The feature_testers key now points at auth.users, a
--     server-only table no app reads. And profiles gains one BEFORE INSERT trigger, which acts
--     only when the account is already a sponsor. Shipped apps never insert a profile.
--   * handle_new_user() is untouched. Everything here is behind the flag `sponsorships`, off.

begin;

insert into public.app_switches (key) values ('sponsorships') on conflict (key) do nothing;

-- A sponsor has no profile, so a tester list keyed to profiles could never contain one.
-- Deleting an account still removes the row, through auth.users.
alter table public.feature_testers drop constraint if exists feature_testers_user_id_fkey;
alter table public.feature_testers
  add constraint feature_testers_user_id_fkey foreign key (user_id) references auth.users (id) on delete cascade;

-- ── Settings ────────────────────────────────────────────────────────────────
-- One row, changed in the SQL editor. NULL means "not decided", and everything that depends on
-- an undecided value stays closed.
create table if not exists public.sponsorship_settings (
  singleton              boolean primary key default true check (singleton),
  -- Fans + friends an artist needs. NULL: no artist can earn yet.
  min_people             integer check (min_people >= 0),
  -- While false, any request that costs money is refused and no money can be recorded.
  paid_bookings_enabled  boolean not null default false,
  -- Who gets the money of a paid date that Livil stops.
  stopped_ad_money       text check (stopped_ad_money in ('sponsor', 'artist')),
  max_days_ahead         integer not null default 90 check (max_days_ahead between 1 and 365),
  max_items_per_request  integer not null default 120 check (max_items_per_request between 1 and 500),
  max_price_paise        bigint not null default 10000000 check (max_price_paise > 0),
  -- New files a sponsor may upload in 24 hours without using them in a request.
  max_unused_ad_files    integer not null default 20 check (max_unused_ad_files > 0),
  -- For the payments work. In hundredths of a percent, and paise.
  top_up_fee_bps         integer check (top_up_fee_bps between 0 and 10000),
  withdrawal_fee_bps     integer check (withdrawal_fee_bps between 0 and 10000),
  tax_bps                integer check (tax_bps between 0 and 10000),
  sponsor_premium_month_paise bigint check (sponsor_premium_month_paise >= 0),
  sponsor_premium_year_paise  bigint check (sponsor_premium_year_paise >= 0),
  artist_premium_month_paise  bigint check (artist_premium_month_paise >= 0),
  artist_premium_year_paise   bigint check (artist_premium_year_paise >= 0),
  constraint sponsorship_settings_paid_needs_a_stop_rule
    check (not paid_bookings_enabled or stopped_ad_money is not null)
);
insert into public.sponsorship_settings (singleton) values (true) on conflict do nothing;

-- ── Who ─────────────────────────────────────────────────────────────────────
create table if not exists public.sponsor_accounts (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null unique,
  company_name  text not null check (char_length(btrim(company_name)) between 2 and 80),
  logo_path     text check (char_length(logo_path) <= 300),
  website       text check (char_length(website) <= 300),
  -- Livil only. Never shown to an artist, and emptied when the account is deleted.
  contact_name  text check (char_length(contact_name) <= 80),
  phone         text check (char_length(phone) <= 20),
  gst_number    text check (char_length(gst_number) <= 20),
  created_at    timestamptz not null default now(),
  scrubbed_at   timestamptz
);

-- One row per stretch of premium. Ending early moves ends_at.
create table if not exists public.sponsorship_premiums (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null,
  kind        text not null check (kind in ('sponsor', 'artist')),
  starts_at   timestamptz not null default now(),
  ends_at     timestamptz not null,
  created_by  uuid,
  created_at  timestamptz not null default now(),
  constraint sponsorship_premiums_order check (ends_at >= starts_at)
);
create index if not exists sponsorship_premiums_user_idx on public.sponsorship_premiums (user_id, kind, ends_at desc);

-- Where money can be. 'held' is money waiting for a date to be over; 'outside' is everything that
-- is not on Livil. Made with the account or the first price, and never holds a balance: the
-- entries in the next file are the only truth. Says who is owed what, not who keeps the cash.
create table if not exists public.sponsorship_wallets (
  id        uuid primary key default gen_random_uuid(),
  kind      text not null check (kind in ('sponsor', 'artist', 'held', 'outside')),
  owner_id  uuid,
  constraint sponsorship_wallets_owner check ((kind in ('sponsor', 'artist')) = (owner_id is not null)),
  constraint sponsorship_wallets_one_each unique nulls not distinct (kind, owner_id)
);
comment on column public.sponsorship_wallets.owner_id is
  'sponsor: sponsor_accounts.id. artist: the login id, kept after the account is gone.';
insert into public.sponsorship_wallets (kind) values ('held'), ('outside') on conflict do nothing;

-- ── What is for sale ────────────────────────────────────────────────────────
-- price_paise NULL = not offered. 0 = free, a price the artist chose.
create table if not exists public.sponsorship_prices (
  track_id     uuid not null,
  option       text not null check (option in ('cover', 'pill', 'preroll', 'notification')),
  price_paise  bigint check (price_paise >= 0 and price_paise % 100 = 0),
  updated_at   timestamptz not null default now(),
  primary key (track_id, option)
);

-- Livil said this song cannot earn. A lifted stop stays as history.
create table if not exists public.sponsorship_song_stops (
  id          uuid primary key default gen_random_uuid(),
  track_id    uuid not null,
  reason      text not null check (char_length(btrim(reason)) between 1 and 500),
  stopped_by  uuid,
  stopped_at  timestamptz not null default now(),
  lifted_by   uuid,
  lifted_at   timestamptz
);
create unique index if not exists sponsorship_song_stops_live_idx
  on public.sponsorship_song_stops (track_id) where lifted_at is null;

-- Server-only on purpose: no client or service_role grants. See the header.
alter table public.sponsorship_settings   enable row level security;
alter table public.sponsor_accounts       enable row level security;
alter table public.sponsorship_premiums   enable row level security;
alter table public.sponsorship_wallets    enable row level security;
alter table public.sponsorship_prices     enable row level security;
alter table public.sponsorship_song_stops enable row level security;
revoke all on public.sponsorship_settings, public.sponsor_accounts, public.sponsorship_premiums,
  public.sponsorship_wallets, public.sponsorship_prices, public.sponsorship_song_stops from public, anon, authenticated, service_role;

-- ── Rules, used by every other function ─────────────────────────────────────
create or replace function public.sponsorship_has_premium(p_user uuid, p_kind text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.sponsorship_premiums x
    where x.user_id = p_user and x.kind = p_kind and now() >= x.starts_at and now() < x.ends_at);
$$;

-- Fans and friends, each person once, confirmed accounts only.
create or replace function public.sponsorship_people_count(p_user uuid)
returns integer language sql stable security definer set search_path = public, pg_temp as $$
  select count(*)::int from (
    select f.follower_id as id from public.follows f where f.following_id = p_user
    union
    select case when fr.user_a_id = p_user then fr.user_b_id else fr.user_a_id end
      from public.friendships fr
     where fr.status = 'accepted' and p_user in (fr.user_a_id, fr.user_b_id)
  ) people
  join auth.users u on u.id = people.id and u.email_confirmed_at is not null;
$$;

create or replace function public.sponsorship_is_verified(p_user uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.profile_badges b
    where b.user_id = p_user and b.badge = 'verified' and b.revoked_at is null);
$$;

create or replace function public.sponsorship_artist_eligible(p_user uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select public.sponsorship_is_verified(p_user)
     and coalesce(public.sponsorship_people_count(p_user) >=
                  (select s.min_people from public.sponsorship_settings s), false);
$$;

-- On Livil right now and allowed to earn: posted by its uploader, not taken down, not stopped.
create or replace function public.sponsorship_song_live(p_track uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.tracks t
      join public.posts p on p.track_id = t.id and p.kind = 'upload' and p.author_id = t.uploader_id
     where t.id = p_track and t.taken_down_at is null)
  and not exists (select 1 from public.sponsorship_song_stops s where s.track_id = p_track and s.lifted_at is null);
$$;

-- A song without a cover on screen (video) offers the pill instead of the rotating cover.
create or replace function public.sponsorship_option_fits(p_option text, p_media_kind text)
returns boolean language sql immutable set search_path = public, pg_temp as $$
  select case p_option when 'cover' then p_media_kind = 'audio' when 'pill' then p_media_kind = 'video'
    when 'preroll' then true when 'notification' then true else false end;
$$;

-- What an artist offers on one song: {"cover": 30000, "notification": 0}. Null when nothing.
create or replace function public.sponsorship_offers(p_track uuid, p_media_kind text)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_object_agg(x.option, x.price_paise) from public.sponsorship_prices x
   where x.track_id = p_track and x.price_paise is not null and public.sponsorship_option_fits(x.option, p_media_kind);
$$;

-- The caller's own sponsor account, or an error. A deleted login can hold a valid token for a
-- while, so the account must still exist.
create or replace function public.sponsorship_current_sponsor()
returns uuid language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  select a.id into v_id from public.sponsor_accounts a join auth.users u on u.id = a.user_id
   where a.user_id = auth.uid() and a.scrubbed_at is null;
  if v_id is null then raise exception 'not_a_sponsor' using errcode = '42501'; end if;
  return v_id;
end $$;

create or replace function public.sponsorship_need_flag()
returns void language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  if not public.feature_on('sponsorships') then raise exception 'not_available' using errcode = '42501'; end if;
end $$;

create or replace function public.sponsorship_need_ops()
returns void language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  -- The owner in the SQL editor has no login. A client never arrives as postgres.
  if auth.uid() is null and session_user = 'postgres' then return; end if;
  if auth.uid() is null or not public.is_ops() then raise exception 'not_authorised' using errcode = '42501'; end if;
end $$;

-- ── Becoming a sponsor ──────────────────────────────────────────────────────
-- A profile and a sponsor account never exist for the same login. sponsor_register() removes
-- the profile; this stops a new one. Both take the same lock, then look in a later statement.
create or replace function public.sponsorship_refuse_profile()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('sponsor-identity:' || new.id::text, 0));
  if exists (select 1 from public.sponsor_accounts a where a.user_id = new.id) then
    raise exception 'a sponsor account cannot have a profile' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists trg_profiles_refuse_sponsor on public.profiles;
create trigger trg_profiles_refuse_sponsor before insert on public.profiles
  for each row execute function public.sponsorship_refuse_profile();

-- Turns a brand-new login into a sponsor account. Signing up gives everyone a placeholder
-- profile (username_set = false); this removes it. Anyone who chose a username, or did anything
-- on Livil, is refused: they need another email. What OTHER people did to the placeholder (a
-- star, a friend request) does not count, or a stranger could block a registration.
create or replace function public.sponsor_register(
  p_company_name text, p_contact_name text, p_phone text default null, p_website text default null,
  p_gst_number text default null, p_logo_path text default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_me uuid := auth.uid();
  v_id uuid;
  v_named boolean;
begin
  perform public.sponsorship_need_flag();
  perform pg_advisory_xact_lock(hashtextextended('sponsor-identity:' || v_me::text, 0));

  select a.id into v_id from public.sponsor_accounts a where a.user_id = v_me;
  if found then return v_id; end if;

  if not exists (select 1 from auth.users u where u.id = v_me and u.email_confirmed_at is not null) then
    raise exception 'confirm_email_first' using errcode = '42501';
  end if;
  if not public.sponsorship_plain_text(p_company_name) then raise exception 'bad_company_name'; end if;
  if coalesce(btrim(p_contact_name), '') = '' then raise exception 'contact_name_missing'; end if;
  if p_logo_path is not null and not public.sponsorship_file_ok(p_logo_path, 'picture') then
    raise exception 'logo_not_yours' using errcode = '42501';
  end if;
  if nullif(btrim(p_website), '') is not null and not public.sponsorship_link_ok(btrim(p_website)) then
    raise exception 'bad_link';
  end if;

  -- Holds off every insert that points at this profile, so the checks below stay true.
  select p.username_set into v_named from public.profiles p where p.id = v_me for update;
  if coalesce(v_named, false) or public.is_ops()
     or exists (select 1 from public.tracks x where x.uploader_id = v_me)
     or exists (select 1 from public.posts x where x.author_id = v_me)
     or exists (select 1 from public.albums x where x.uploader_id = v_me)
     or exists (select 1 from public.playlists x where x.user_id = v_me)
     or exists (select 1 from public.stories x where x.author_id = v_me)
     or exists (select 1 from public.messages x where x.sender_id = v_me)
     or exists (select 1 from public.jam_rooms x where x.host_id = v_me)
     or exists (select 1 from public.post_comments x where x.author_id = v_me)
     or exists (select 1 from public.post_comment_likes x where x.user_id = v_me)
     or exists (select 1 from public.post_likes x where x.user_id = v_me)
     or exists (select 1 from public.post_views x where x.user_id = v_me)
     or exists (select 1 from public.follows x where x.follower_id = v_me)
     or exists (select 1 from public.friendships x where v_me in (x.user_a_id, x.user_b_id)
                 and (x.status = 'accepted' or x.requested_by = v_me))
  then
    raise exception 'already_on_livil' using errcode = '42501';
  end if;

  -- A two-person chat somebody opened with the placeholder goes with it, as it does when an
  -- account is deleted (delete_my_account). The sponsor never wrote in it: checked above.
  delete from public.conversations c
   where c.kind = 'dm'
     and exists (select 1 from public.conversation_members m where m.conversation_id = c.id and m.user_id = v_me)
     and (select count(*) from public.conversation_members m where m.conversation_id = c.id) = 2;
  delete from public.profiles p where p.id = v_me;

  insert into public.sponsor_accounts (user_id, company_name, contact_name, phone, website, gst_number, logo_path)
  values (v_me, btrim(p_company_name), btrim(p_contact_name), nullif(btrim(p_phone), ''),
          nullif(btrim(p_website), ''), nullif(upper(btrim(p_gst_number)), ''), p_logo_path)
  returning id into v_id;
  insert into public.sponsorship_wallets (kind, owner_id) values ('sponsor', v_id);
  return v_id;
end $$;

-- No line breaks, invisible characters or ones that reorder text, so Livil reads what people will see.
create or replace function public.sponsorship_plain_text(p_text text)
returns boolean language sql immutable set search_path = public, pg_temp as $$
  select coalesce(p_text !~ U&'[\0001-\001F\007F-\009F\200B-\200F\2028-\202E\2060-\2069\FEFF]', true);
$$;

-- https, a real host name (so no bare IP address), no user:password@ and no port.
create or replace function public.sponsorship_link_ok(p_link text)
returns boolean language sql immutable set search_path = public, pg_temp as $$
  select coalesce(char_length(p_link) <= 300
    and p_link ~* '^https://([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])([/?#][!#-;=?-\[\]-~]*)?$', false);
$$;

create or replace function public.sponsor_update_account(
  p_company_name text, p_contact_name text, p_phone text default null, p_website text default null,
  p_gst_number text default null, p_logo_path text default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid := public.sponsorship_current_sponsor();
begin
  if not public.sponsorship_plain_text(p_company_name) then raise exception 'bad_company_name'; end if;
  if coalesce(btrim(p_contact_name), '') = '' then raise exception 'contact_name_missing'; end if;
  if p_logo_path is not null and not public.sponsorship_file_ok(p_logo_path, 'picture') then
    raise exception 'logo_not_yours' using errcode = '42501';
  end if;
  if nullif(btrim(p_website), '') is not null and not public.sponsorship_link_ok(btrim(p_website)) then
    raise exception 'bad_link';
  end if;
  update public.sponsor_accounts set company_name = btrim(p_company_name), contact_name = btrim(p_contact_name),
    phone = nullif(btrim(p_phone), ''), website = nullif(btrim(p_website), ''),
    gst_number = nullif(upper(btrim(p_gst_number)), ''), logo_path = p_logo_path
   where id = v_id;
end $$;

-- ── Prices ──────────────────────────────────────────────────────────────────
-- Waiting requests and accepted dates keep the price they were sent with.
create or replace function public.sponsorship_artist_set_price(
  p_track_id uuid, p_option text, p_price_paise bigint, p_confirm_free boolean default false)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_kind text;
begin
  perform public.sponsorship_need_flag();
  select t.media_kind into v_kind from public.tracks t where t.id = p_track_id and t.uploader_id = auth.uid();
  if not found then raise exception 'not_found'; end if;
  if not coalesce(public.sponsorship_option_fits(p_option, v_kind), false) then raise exception 'option_not_for_this_song'; end if;

  -- Taking a price away is always allowed.
  if p_price_paise is not null then
    if not public.sponsorship_artist_eligible(auth.uid()) then raise exception 'not_eligible' using errcode = '42501'; end if;
    if not public.sponsorship_song_live(p_track_id) then raise exception 'song_cannot_earn'; end if;
    if p_price_paise < 0 or p_price_paise % 100 <> 0
       or p_price_paise > (select s.max_price_paise from public.sponsorship_settings s) then
      raise exception 'bad_price';
    end if;
    if p_price_paise = 0 and not coalesce(p_confirm_free, false) then raise exception 'confirm_free'; end if;
  end if;

  insert into public.sponsorship_wallets (kind, owner_id) values ('artist', auth.uid()) on conflict do nothing;
  insert into public.sponsorship_prices (track_id, option, price_paise) values (p_track_id, p_option, p_price_paise)
  on conflict (track_id, option) do update set price_paise = excluded.price_paise, updated_at = now();
end $$;

-- ── Premium, switched on by Livil for now ───────────────────────────────────
-- p_until in the past, or null, ends it.
create or replace function public.sponsorship_ops_set_premium(p_user_id uuid, p_kind text, p_until timestamptz)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.sponsorship_need_ops();
  if p_user_id = auth.uid() then raise exception 'not_for_yourself' using errcode = '42501'; end if;
  if p_kind is null or p_kind not in ('sponsor', 'artist') then raise exception 'bad_kind'; end if;
  if (p_kind = 'sponsor' and not exists (select 1 from public.sponsor_accounts a where a.user_id = p_user_id and a.scrubbed_at is null))
     or (p_kind = 'artist' and not exists (select 1 from public.profiles p where p.id = p_user_id)) then
    raise exception 'not_found';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('sponsorship-premium:' || p_user_id::text || p_kind, 0));
  update public.sponsorship_premiums x set ends_at = now()
   where x.user_id = p_user_id and x.kind = p_kind and x.ends_at > now();
  if p_until > now() then
    insert into public.sponsorship_premiums (user_id, kind, ends_at, created_by) values (p_user_id, p_kind, p_until, auth.uid());
  end if;
end $$;

-- ── Grants ──────────────────────────────────────────────────────────────────
-- Supabase lets everyone execute a new function, so each is closed by name, then opened.
revoke execute on function public.sponsorship_has_premium(uuid, text) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_people_count(uuid) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_is_verified(uuid) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_artist_eligible(uuid) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_song_live(uuid) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_option_fits(text, text) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_plain_text(text) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_offers(uuid, text) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_link_ok(text) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_current_sponsor() from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_need_flag() from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_need_ops() from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_refuse_profile() from public, anon, authenticated, service_role;
revoke execute on function public.sponsor_register(text, text, text, text, text, text) from public, anon, authenticated, service_role;
revoke execute on function public.sponsor_update_account(text, text, text, text, text, text) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_artist_set_price(uuid, text, bigint, boolean) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_ops_set_premium(uuid, text, timestamptz) from public, anon, authenticated, service_role;

grant execute on function public.sponsor_register(text, text, text, text, text, text) to authenticated;
grant execute on function public.sponsor_update_account(text, text, text, text, text, text) to authenticated;
grant execute on function public.sponsorship_artist_set_price(uuid, text, bigint, boolean) to authenticated;
grant execute on function public.sponsorship_ops_set_premium(uuid, text, timestamptz) to authenticated;

commit;
