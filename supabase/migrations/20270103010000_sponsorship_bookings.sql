-- ============================================================================
-- Sponsorships 2 of 4: requests, ad dates, slots and the money record (ADR-0039)
-- ============================================================================
--
-- A request holds one item per ad option per date. Everything hangs on the item:
--
--   pending  → accepted | declined | cancelled | expired | ad_rejected | song_removed
--   accepted → completed | song_removed | stopped
--
-- A trigger refuses any other step, writes the step to a log that cannot be edited, and records
-- the money that goes with it. So no function can move an item and forget the refund.
--
-- LOCK ORDER. Every function that takes more than one of these takes them in this order, and
-- re-reads what it checked before the lock:
--   T  the song         advisory lock. Sending shares it; accepting and stopping a song own it.
--   P  the upload post  FOR KEY SHARE, so deleting the song waits for us, or we see it gone.
--   R  the request      FOR UPDATE
--   W  the sponsor's wallet  FOR NO KEY UPDATE. Only sending takes money out of one.
--
-- SAFE FOR APPS ALREADY INSTALLED: only new objects, nothing attached to an existing table.

begin;

create or replace function public.sponsorship_today()
returns date language sql volatile set search_path = public, pg_temp as $$
  select (clock_timestamp() at time zone 'Asia/Kolkata')::date;
$$;

-- The moment an ad date is over.
create or replace function public.sponsorship_day_end(p_date date)
returns timestamptz language sql stable set search_path = public, pg_temp as $$
  select (p_date + 1)::timestamp at time zone 'Asia/Kolkata';
$$;

-- ── Tables ──────────────────────────────────────────────────────────────────
-- song_*, artist_name and company_* are copies: what was true when it was sent, readable after
-- the song or the account is gone.
create table if not exists public.sponsorship_requests (
  id             uuid primary key default gen_random_uuid(),
  sponsor_id     uuid not null references public.sponsor_accounts (id),
  artist_id      uuid not null,
  track_id       uuid not null,
  client_key     uuid not null,
  sent           jsonb not null,
  song_title     text not null,
  song_cover_url text,
  song_kind      text not null check (song_kind in ('audio', 'video')),
  artist_name    text,
  company_name   text not null,
  company_logo   text,
  company_site   text,
  -- The ad. One picture: the back of the cover on an audio song, the pill on a video.
  link_url       text,
  picture_path   text,
  preroll_path   text,
  preroll_ms     integer check (preroll_ms between 1000 and 10500),
  message        text check (char_length(message) between 1 and 100),
  phase          text not null default 'in_review'
                 check (phase in ('in_review', 'with_artist', 'answered', 'rejected', 'cancelled', 'closed')),
  created_at     timestamptz not null,
  -- Set when Livil lets it through. Until then the artist does not know it exists.
  approved_at    timestamptz,
  reviewed_at    timestamptz,
  reviewed_by    uuid,
  reject_reason  text check (char_length(reject_reason) <= 500),
  answered_at    timestamptz,
  unique (sponsor_id, client_key)
);
comment on column public.sponsorship_requests.phase is
  'Who it is waiting for. closed = every date ended before anyone answered. What happened to each date is on the items.';
create index if not exists sponsorship_requests_artist_idx on public.sponsorship_requests (artist_id, created_at desc);
create index if not exists sponsorship_requests_sponsor_idx on public.sponsorship_requests (sponsor_id, created_at desc);
create index if not exists sponsorship_requests_review_idx on public.sponsorship_requests (created_at) where phase = 'in_review';

create table if not exists public.sponsorship_items (
  id            uuid primary key default gen_random_uuid(),
  request_id    uuid not null references public.sponsorship_requests (id),
  track_id      uuid not null,
  option        text not null check (option in ('cover', 'pill', 'preroll', 'notification')),
  ad_date       date not null,
  price_paise   bigint not null check (price_paise >= 0),
  state         text not null default 'pending' check (state in ('pending', 'accepted', 'completed', 'declined',
                  'cancelled', 'expired', 'ad_rejected', 'song_removed', 'stopped')),
  slot_no       integer check (slot_no >= 1),
  -- The song vanished without a record of when, so a person decides who gets the money.
  needs_review  boolean not null default false,
  -- Who and why, for the log. Set with every change of state.
  last_actor    uuid,
  last_cause    text not null,
  unique (request_id, option, ad_date),
  constraint sponsorship_items_slot check (state not in ('accepted', 'completed') or slot_no is not null)
);
-- The backstop: two sponsors can never hold the same slot, whatever the functions do.
create unique index if not exists sponsorship_items_slot_idx
  on public.sponsorship_items (track_id, option, ad_date, slot_no) where state in ('accepted', 'completed');
create index if not exists sponsorship_items_open_idx
  on public.sponsorship_items (ad_date) where state in ('pending', 'accepted');

create table if not exists public.sponsorship_item_log (
  id          bigint generated always as identity primary key,
  item_id     uuid not null references public.sponsorship_items (id),
  from_state  text,
  to_state    text not null,
  actor       uuid,
  cause       text not null,
  at          timestamptz not null default clock_timestamp()
);
create index if not exists sponsorship_item_log_item_idx on public.sponsorship_item_log (item_id, id);

-- One row moves one amount from one wallet to another, so it cannot be out of balance.
-- Nothing is ever changed or removed.
create table if not exists public.sponsorship_money (
  id            bigint generated always as identity primary key,
  from_wallet   uuid not null references public.sponsorship_wallets (id),
  to_wallet     uuid not null references public.sponsorship_wallets (id),
  amount_paise  bigint not null check (amount_paise > 0),
  reason        text not null check (reason in ('top_up', 'hold', 'release', 'credit')),
  item_id       uuid references public.sponsorship_items (id),
  created_at    timestamptz not null default clock_timestamp(),
  constraint sponsorship_money_item check ((reason = 'top_up') = (item_id is null)),
  constraint sponsorship_money_two_sides check (from_wallet <> to_wallet)
);
create unique index if not exists sponsorship_money_one_hold on public.sponsorship_money (item_id) where reason = 'hold';
-- The money of a date ends once: back to the sponsor, or to the artist.
create unique index if not exists sponsorship_money_one_end on public.sponsorship_money (item_id) where reason in ('release', 'credit');
create index if not exists sponsorship_money_from_idx on public.sponsorship_money (from_wallet, id);
create index if not exists sponsorship_money_to_idx on public.sponsorship_money (to_wallet, id);

-- When a song stopped being able to carry ads. Written by the next file; read when accepting.
create table if not exists public.sponsorship_track_removals (
  id          bigint generated always as identity primary key,
  track_id    uuid not null,
  removed_at  timestamptz not null,
  cause       text not null check (cause in ('post_deleted', 'track_deleted', 'taken_down', 'stopped', 'swept'))
);
create index if not exists sponsorship_track_removals_idx on public.sponsorship_track_removals (track_id, removed_at);

-- For the dashboards. Not activity_notifications: installed apps draw that one, and it needs a profile.
create table if not exists public.sponsorship_notifications (
  id          bigint generated always as identity primary key,
  user_id     uuid not null,
  kind        text not null check (kind in (
                'livil_rejected', 'artist_answered', 'artist_declined', 'dates_expired', 'song_removed', 'ad_stopped',
                'new_request', 'request_cancelled', 'date_about_to_pass', 'date_completed', 'song_cannot_earn')),
  request_id  uuid references public.sponsorship_requests (id),
  data        jsonb not null default '{}'::jsonb,
  dedupe_key  text not null unique,
  created_at  timestamptz not null default clock_timestamp(),
  read_at     timestamptz
);
create index if not exists sponsorship_notifications_user_idx on public.sponsorship_notifications (user_id, id desc);

-- Server-only on purpose, as in the first file.
alter table public.sponsorship_requests       enable row level security;
alter table public.sponsorship_items          enable row level security;
alter table public.sponsorship_item_log       enable row level security;
alter table public.sponsorship_money          enable row level security;
alter table public.sponsorship_track_removals enable row level security;
alter table public.sponsorship_notifications  enable row level security;
revoke all on public.sponsorship_requests, public.sponsorship_items, public.sponsorship_item_log, public.sponsorship_money,
  public.sponsorship_track_removals, public.sponsorship_notifications from public, anon, authenticated, service_role;
-- Supabase can also open the counters behind the id columns.
revoke all on sequence public.sponsorship_item_log_id_seq, public.sponsorship_money_id_seq,
  public.sponsorship_track_removals_id_seq, public.sponsorship_notifications_id_seq from public, anon, authenticated, service_role;

-- ── What the tables themselves refuse ───────────────────────────────────────
create or replace function public.sponsorship_refuse_change()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception '% cannot be changed or removed', tg_table_name using errcode = '42501';
end $$;

create or replace trigger trg_sponsorship_money_fixed before update or delete on public.sponsorship_money
  for each row execute function public.sponsorship_refuse_change();
create or replace trigger trg_sponsorship_money_no_truncate before truncate on public.sponsorship_money
  for each statement execute function public.sponsorship_refuse_change();
create or replace trigger trg_sponsorship_log_fixed before update or delete on public.sponsorship_item_log
  for each row execute function public.sponsorship_refuse_change();
create or replace trigger trg_sponsorship_log_no_truncate before truncate on public.sponsorship_item_log
  for each statement execute function public.sponsorship_refuse_change();
create or replace trigger trg_sponsorship_removals_fixed before update or delete on public.sponsorship_track_removals
  for each row execute function public.sponsorship_refuse_change();
create or replace trigger trg_sponsorship_removals_no_truncate before truncate on public.sponsorship_track_removals
  for each statement execute function public.sponsorship_refuse_change();
create or replace trigger trg_sponsorship_items_kept before delete on public.sponsorship_items
  for each row execute function public.sponsorship_refuse_change();
create or replace trigger trg_sponsorship_requests_kept before delete on public.sponsorship_requests
  for each row execute function public.sponsorship_refuse_change();

-- What was sent is what Livil reviews, what the artist accepts and what runs.
create or replace function public.sponsorship_guard_request()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if to_jsonb(new) - array['phase', 'approved_at', 'reviewed_at', 'reviewed_by', 'reject_reason', 'answered_at']
     is distinct from to_jsonb(old) - array['phase', 'approved_at', 'reviewed_at', 'reviewed_by', 'reject_reason', 'answered_at'] then
    raise exception 'a sent request cannot be edited' using errcode = '42501';
  end if;
  if new.phase <> old.phase and not (
       (old.phase = 'in_review' and new.phase in ('with_artist', 'rejected', 'cancelled', 'closed'))
    or (old.phase = 'with_artist' and new.phase in ('answered', 'rejected', 'cancelled', 'closed'))) then
    raise exception 'request cannot go from % to %', old.phase, new.phase using errcode = '42501';
  end if;
  return new;
end $$;
create or replace trigger trg_sponsorship_requests_guard before update on public.sponsorship_requests
  for each row execute function public.sponsorship_guard_request();

create or replace function public.sponsorship_guard_item()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    if new.state <> 'pending' or new.needs_review then raise exception 'an item starts as pending' using errcode = '42501'; end if;
    return new;
  end if;
  if to_jsonb(new) - array['state', 'slot_no', 'needs_review', 'last_actor', 'last_cause']
     is distinct from to_jsonb(old) - array['state', 'slot_no', 'needs_review', 'last_actor', 'last_cause'] then
    raise exception 'an item cannot be edited' using errcode = '42501';
  end if;
  if new.state <> old.state and not (
       (old.state = 'pending' and new.state in ('accepted', 'declined', 'cancelled', 'expired', 'ad_rejected', 'song_removed'))
    or (old.state = 'accepted' and new.state in ('completed', 'song_removed', 'stopped'))) then
    raise exception 'item cannot go from % to %', old.state, new.state using errcode = '42501';
  end if;
  if new.slot_no is distinct from old.slot_no and not (old.state = 'pending' and new.state = 'accepted') then
    raise exception 'a slot is given once, on accepting' using errcode = '42501';
  end if;
  return new;
end $$;
create or replace trigger trg_sponsorship_items_guard before insert or update on public.sponsorship_items
  for each row execute function public.sponsorship_guard_item();

-- Checks every money row against its item, whoever writes it.
create or replace function public.sponsorship_guard_money()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_from public.sponsorship_wallets;
  v_to   public.sponsorship_wallets;
  v_item record;
  v_ok   boolean;
begin
  -- Ending money that is already held must keep working after paid bookings are switched off.
  if new.reason in ('top_up', 'hold') and not (select s.paid_bookings_enabled from public.sponsorship_settings s) then
    raise exception 'paid bookings are switched off' using errcode = '42501';
  end if;
  select * into v_from from public.sponsorship_wallets w where w.id = new.from_wallet;
  select * into v_to from public.sponsorship_wallets w where w.id = new.to_wallet;

  if new.reason = 'top_up' then
    if (v_from.kind, v_to.kind) is distinct from ('outside', 'sponsor') then raise exception 'wrong wallets for %', new.reason; end if;
    return new;
  end if;

  select i.price_paise, i.state, r.sponsor_id, r.artist_id into v_item
    from public.sponsorship_items i join public.sponsorship_requests r on r.id = i.request_id where i.id = new.item_id;
  if new.amount_paise is distinct from v_item.price_paise then raise exception 'the amount is not the price'; end if;
  v_ok := case new.reason
    when 'hold' then v_from.kind = 'sponsor' and v_from.owner_id = v_item.sponsor_id and v_to.kind = 'held' and v_item.state = 'pending'
    when 'release' then v_from.kind = 'held' and v_to.kind = 'sponsor' and v_to.owner_id = v_item.sponsor_id
                        and v_item.state not in ('pending', 'accepted', 'completed')
    when 'credit' then v_from.kind = 'held' and v_to.kind = 'artist' and v_to.owner_id = v_item.artist_id
                        and v_item.state = 'completed' end;
  if v_ok is not true then
    raise exception 'wrong wallets or state for %', new.reason;
  end if;
  -- Sending holds the wallet's lock and has checked the total. This stops it if that is ever wrong.
  if new.reason = 'hold' and public.sponsorship_balance(new.from_wallet) < new.amount_paise then raise exception 'not_enough_money'; end if;
  if new.reason <> 'hold' and not exists (select 1 from public.sponsorship_money m where m.item_id = new.item_id and m.reason = 'hold') then
    raise exception 'nothing was held for this date';
  end if;
  return new;
end $$;
create or replace trigger trg_sponsorship_money_guard before insert on public.sponsorship_money
  for each row execute function public.sponsorship_guard_money();

-- The only place that records money for a booking. The amount comes from the item, never from a caller.
create or replace function public.sponsorship_record_money(p_item_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v record;
  v_held uuid;
  v_other uuid;
begin
  select i.price_paise, r.sponsor_id, r.artist_id into v
    from public.sponsorship_items i join public.sponsorship_requests r on r.id = i.request_id where i.id = p_item_id;
  if v.price_paise = 0 then return; end if;  -- Free: the item log is the record.
  select w.id into v_held from public.sponsorship_wallets w where w.kind = 'held';
  select w.id into v_other from public.sponsorship_wallets w
   where (p_reason = 'credit' and w.kind = 'artist' and w.owner_id = v.artist_id)
      or (p_reason <> 'credit' and w.kind = 'sponsor' and w.owner_id = v.sponsor_id);
  insert into public.sponsorship_money (from_wallet, to_wallet, amount_paise, reason, item_id)
  values (case when p_reason = 'hold' then v_other else v_held end,
          case when p_reason = 'hold' then v_held else v_other end, v.price_paise, p_reason, p_item_id);
end $$;

create or replace function public.sponsorship_after_item()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' and new.state = old.state then return null; end if;
  insert into public.sponsorship_item_log (item_id, from_state, to_state, actor, cause)
  values (new.id, case when tg_op = 'UPDATE' then old.state end, new.state, new.last_actor, new.last_cause);

  if new.state = 'pending' then
    perform public.sponsorship_record_money(new.id, 'hold');
  elsif new.state = 'completed' then
    perform public.sponsorship_record_money(new.id, 'credit');
  elsif new.state <> 'accepted' then
    perform public.sponsorship_record_money(new.id, 'release');
  end if;
  return null;
end $$;
create or replace trigger trg_sponsorship_items_after after insert or update on public.sponsorship_items
  for each row execute function public.sponsorship_after_item();

create or replace function public.sponsorship_balance(p_wallet uuid)
returns bigint language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select sum(m.amount_paise) from public.sponsorship_money m where m.to_wallet = p_wallet), 0)::bigint
       - coalesce((select sum(m.amount_paise) from public.sponsorship_money m where m.from_wallet = p_wallet), 0)::bigint;
$$;

-- ── Small helpers ───────────────────────────────────────────────────────────
-- Never stops a booking: a duplicate is dropped.
create or replace function public.sponsorship_notify(p_user uuid, p_kind text, p_request uuid, p_key text, p_data jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = public, pg_temp as $$
  insert into public.sponsorship_notifications (user_id, kind, request_id, dedupe_key, data)
  values (p_user, p_kind, p_request, p_kind || ':' || p_user::text || ':' || p_key, p_data)
  on conflict (dedupe_key) do nothing;
$$;

create or replace function public.sponsorship_lock_track(p_track uuid, p_shared boolean)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_shared then perform pg_advisory_xact_lock_shared(hashtextextended('sponsorship-track:' || p_track::text, 0));
  else perform pg_advisory_xact_lock(hashtextextended('sponsorship-track:' || p_track::text, 0)); end if;
  perform 1 from public.posts p where p.track_id = p_track and p.kind = 'upload' order by p.id for key share;
end $$;

create or replace function public.sponsorship_removed_since(p_track uuid, p_since timestamptz)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.sponsorship_track_removals x where x.track_id = p_track and x.removed_at >= p_since);
$$;

-- One file the caller uploaded, of the right sort. Production records the real type; compare it
-- when it is there, because the name alone is the sponsor's word.
create or replace function public.sponsorship_file_ok(p_path text, p_kind text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select p_path ~ ('^[0-9a-f-]{36}/[0-9a-f-]{36}\.' ||
                   case p_kind when 'picture' then '(jpg|png|webp)' when 'audio' then '(mp3|m4a)' when 'video' then 'mp4' end || '$')
     and split_part(p_path, '/', 1) = auth.uid()::text
     and exists (select 1 from storage.objects o
                  where o.bucket_id = 'sponsor-ads' and o.name = p_path
                    and coalesce(to_jsonb(o) -> 'metadata' ->> 'mimetype', p_kind || '/') like
                        case p_kind when 'picture' then '%' else p_kind || '/%' end
                    and (p_kind <> 'picture' or coalesce(to_jsonb(o) -> 'metadata' ->> 'mimetype', 'image/') like 'image/%'));
$$;

-- ── Sending ─────────────────────────────────────────────────────────────────
-- p_dates: {"cover": ["2027-01-14", "2027-01-15"], "notification": ["2027-01-14"]}
-- Sending the same p_client_key again returns the first request, so a double tap books once.
create or replace function public.sponsor_send_request(
  p_client_key uuid, p_track_id uuid, p_dates jsonb, p_expected_total_paise bigint,
  p_link_url text default null, p_picture_path text default null, p_preroll_path text default null,
  p_preroll_ms integer default null, p_message text default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_sponsor  uuid;
  v_settings public.sponsorship_settings;
  v_sent     jsonb;
  v_found    record;
  v_song     record;
  v_wallet   uuid;
  v_id       uuid;
  v_total    bigint;
  v_prices   jsonb;
  v_rows     integer;
  v_options  text[];
  v_days     date[];
  v_picture  boolean;
  v_linked   boolean;
  v_message  text;
  v_today    date;
begin
  perform public.sponsorship_need_flag();
  v_sponsor := public.sponsorship_current_sponsor();
  if p_client_key is null or p_track_id is null or p_dates is null or jsonb_typeof(p_dates) <> 'object' then
    raise exception 'bad_request';
  end if;
  -- Before any lock and before anything is stored: a huge text would hold up the artist's own deletion.
  if octet_length(p_dates::text) > 20000 or greatest(char_length(p_link_url), char_length(p_picture_path), char_length(p_preroll_path),
       char_length(p_message)) > 300 then raise exception 'bad_request'; end if;
  v_sent := jsonb_build_object('track', p_track_id, 'dates', p_dates, 'total', p_expected_total_paise, 'link', p_link_url,
    'picture', p_picture_path, 'preroll', p_preroll_path, 'ms', p_preroll_ms, 'message', p_message);
  select r.id, r.sent into v_found from public.sponsorship_requests r where r.sponsor_id = v_sponsor and r.client_key = p_client_key;
  if found then
    if v_found.sent is distinct from v_sent then raise exception 'key_used'; end if;
    return v_found.id;
  end if;
  if not public.sponsorship_has_premium(auth.uid(), 'sponsor') then raise exception 'premium_needed' using errcode = '42501'; end if;
  select * into v_settings from public.sponsorship_settings;

  -- Bounded before it is unpacked.
  if exists (select 1 from jsonb_each(p_dates) e where jsonb_typeof(e.value) <> 'array')
     or (select count(*) from jsonb_object_keys(p_dates)) > 4 then raise exception 'bad_request'; end if;
  select coalesce(sum(jsonb_array_length(e.value)), 0) into v_rows from jsonb_each(p_dates) e;
  if v_rows = 0 then raise exception 'no_dates'; end if;
  if v_rows > v_settings.max_items_per_request then raise exception 'too_many_dates'; end if;

  perform public.sponsorship_lock_track(p_track_id, true);
  select w.id into v_wallet from public.sponsorship_wallets w
   where w.kind = 'sponsor' and w.owner_id = v_sponsor for no key update;

  -- Everything below is read after the locks.
  select r.id, r.sent into v_found from public.sponsorship_requests r where r.sponsor_id = v_sponsor and r.client_key = p_client_key;
  if found then
    if v_found.sent is distinct from v_sent then raise exception 'key_used'; end if;
    return v_found.id;
  end if;
  v_today := public.sponsorship_today();

  select t.uploader_id, t.title, t.cover_art_url, t.media_kind, coalesce(nullif(p.display_name, ''), p.username) as artist into v_song
    from public.tracks t join public.profiles p on p.id = t.uploader_id where t.id = p_track_id;
  if not found or not public.sponsorship_song_live(p_track_id) or not public.sponsorship_artist_eligible(v_song.uploader_id) then
    raise exception 'song_not_open';
  end if;

  begin
    select array_agg(e.key order by e.key, d.value), array_agg(d.value::date order by e.key, d.value) into v_options, v_days
      from jsonb_each(p_dates) e cross join lateral jsonb_array_elements_text(e.value) d;
  exception when data_exception then raise exception 'bad_request';
  end;
  if exists (select 1 from unnest(v_days) d where d is null or d <= v_today or d > v_today + v_settings.max_days_ahead) then
    raise exception 'bad_date';
  end if;
  if (select count(*) <> count(distinct (x.o, x.d)) from unnest(v_options, v_days) x (o, d)) then raise exception 'bad_request'; end if;
  -- Read once and used for the total and for every item: the artist can change a price at any moment.
  v_prices := public.sponsorship_offers(p_track_id, v_song.media_kind);
  if v_prices is null or exists (select 1 from unnest(v_options) o where not v_prices ? o) then raise exception 'option_not_offered'; end if;
  select sum((v_prices ->> o)::bigint) into v_total from unnest(v_options) o;
  if v_total is distinct from p_expected_total_paise then raise exception 'price_changed'; end if;
  if v_total > 0 and not v_settings.paid_bookings_enabled then raise exception 'paid_off'; end if;
  if v_total > 0 and public.sponsorship_balance(v_wallet) < v_total then raise exception 'not_enough_money'; end if;

  -- A song with one place a day: say so now, rather than let Livil review an ad that cannot run.
  if not public.sponsorship_has_premium(v_song.uploader_id, 'artist') and exists (
       select 1 from unnest(v_options, v_days) x (o, d) join public.sponsorship_items i
         on i.track_id = p_track_id and i.option = x.o and i.ad_date = x.d and i.state in ('accepted', 'completed')) then
    raise exception 'slot_taken';
  end if;

  -- The ad: what the chosen options need, and nothing else.
  v_picture := v_options && array['cover', 'pill'];
  v_linked := v_picture or 'notification' = any (v_options);
  if v_linked <> (p_link_url is not null) or (v_linked and not public.sponsorship_link_ok(p_link_url)) then raise exception 'bad_link'; end if;
  if v_picture <> (p_picture_path is not null)
     or (v_picture and not public.sponsorship_file_ok(p_picture_path, 'picture')) then raise exception 'bad_picture'; end if;
  if ('preroll' = any (v_options)) <> (p_preroll_path is not null) or (p_preroll_path is null) <> (p_preroll_ms is null)
     or (p_preroll_path is not null and (p_preroll_ms not between 1000 and 10500
         or not public.sponsorship_file_ok(p_preroll_path, v_song.media_kind))) then raise exception 'bad_preroll'; end if;
  v_message := nullif(btrim(p_message), '');
  if not public.sponsorship_plain_text(v_message) or ('notification' = any (v_options)) <> (v_message is not null) or char_length(v_message) > 100 then raise exception 'bad_message'; end if;

  insert into public.sponsorship_requests (sponsor_id, artist_id, track_id, client_key, sent, song_title, song_cover_url,
      song_kind, artist_name, company_name, company_logo, company_site, link_url, picture_path, preroll_path, preroll_ms, message, created_at)
    select v_sponsor, v_song.uploader_id, p_track_id, p_client_key, v_sent, v_song.title, v_song.cover_art_url,
           v_song.media_kind, v_song.artist, a.company_name, a.logo_path, a.website, p_link_url, p_picture_path, p_preroll_path,
           p_preroll_ms, v_message, clock_timestamp()
      from public.sponsor_accounts a where a.id = v_sponsor
    returning id into v_id;
  insert into public.sponsorship_items (request_id, track_id, option, ad_date, price_paise, last_actor, last_cause)
    select v_id, p_track_id, x.o, x.d, (v_prices ->> x.o)::bigint, auth.uid(), 'sent'
      from unnest(v_options, v_days) x (o, d)
     order by x.d, x.o;
  return v_id;
end $$;

-- ── Ending a request ────────────────────────────────────────────────────────
-- Any time until the artist answers.
create or replace function public.sponsor_cancel_request(p_request_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_sponsor uuid := public.sponsorship_current_sponsor();
  r public.sponsorship_requests;
begin
  select * into r from public.sponsorship_requests x where x.id = p_request_id and x.sponsor_id = v_sponsor for update;
  if not found then raise exception 'not_found'; end if;
  if r.phase = 'cancelled' then return; end if;
  if r.phase not in ('in_review', 'with_artist') then raise exception 'already_answered'; end if;
  update public.sponsorship_items set state = 'cancelled', last_actor = auth.uid(), last_cause = 'sponsor cancelled'
   where request_id = r.id and state = 'pending';
  update public.sponsorship_requests set phase = 'cancelled' where id = r.id;
  if r.phase = 'with_artist' then
    perform public.sponsorship_notify(r.artist_id, 'request_cancelled', r.id, r.id::text, jsonb_build_object('company', r.company_name, 'song', r.song_title));
  end if;
end $$;

-- Livil's check. Approving sends it to the artist. Rejecting also works on an approved request the
-- artist has not answered yet.
create or replace function public.sponsorship_ops_review(
  p_request_id uuid, p_approve boolean, p_reason text default null, p_preroll_checked boolean default false)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r public.sponsorship_requests;
  v_reason text := nullif(btrim(p_reason), '');
begin
  perform public.sponsorship_need_ops();
  select * into r from public.sponsorship_requests x where x.id = p_request_id for update;
  if not found then raise exception 'not_found'; end if;
  if exists (select 1 from public.sponsor_accounts a where a.id = r.sponsor_id and a.user_id = auth.uid()) then
    raise exception 'not_for_yourself' using errcode = '42501';
  end if;
  if p_approve is null then raise exception 'bad_request'; end if;

  if p_approve then
    if r.phase <> 'in_review' then raise exception 'already_reviewed'; end if;
    if public.sponsorship_removed_since(r.track_id, r.created_at) or not public.sponsorship_song_live(r.track_id) then
      raise exception 'song_not_open';
    end if;
    if not exists (select 1 from public.sponsorship_items i where i.request_id = r.id and i.state = 'pending'
                     and i.ad_date >= public.sponsorship_today()) then raise exception 'date_not_open'; end if;
    if r.preroll_path is not null and not coalesce(p_preroll_checked, false) then raise exception 'check_preroll_length'; end if;
    update public.sponsorship_requests set phase = 'with_artist', approved_at = clock_timestamp(), reviewed_at = clock_timestamp(), reviewed_by = auth.uid() where id = r.id;
    perform public.sponsorship_notify(r.artist_id, 'new_request', r.id, r.id::text, jsonb_build_object('company', r.company_name, 'song', r.song_title));
  else
    if r.phase not in ('in_review', 'with_artist') then raise exception 'already_answered'; end if;
    if v_reason is null or char_length(v_reason) > 500 then raise exception 'reason_missing'; end if;
    update public.sponsorship_items set state = 'ad_rejected', last_actor = auth.uid(), last_cause = 'Livil rejected the ad'
     where request_id = r.id and state = 'pending';
    update public.sponsorship_requests set phase = 'rejected', reject_reason = v_reason, reviewed_at = clock_timestamp(), reviewed_by = auth.uid()
     where id = r.id;
    perform public.sponsorship_notify((select a.user_id from public.sponsor_accounts a where a.id = r.sponsor_id), 'livil_rejected', r.id,
      r.id::text, jsonb_build_object('song', r.song_title, 'reason', v_reason));
    if r.phase = 'with_artist' then
      perform public.sponsorship_notify(r.artist_id, 'request_cancelled', r.id, r.id::text, jsonb_build_object('company', r.company_name, 'song', r.song_title));
    end if;
  end if;
end $$;

-- ── The artist's one answer ─────────────────────────────────────────────────
-- p_accept: the items to take. Everything else is declined, and there is no second answer.
-- All or nothing: if one slot is gone, nothing is accepted.
create or replace function public.sponsorship_artist_answer(p_request_id uuid, p_accept uuid[])
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_me     uuid := auth.uid();
  v_accept uuid[] := coalesce(array(select distinct x from unnest(p_accept) x where x is not null), '{}');
  v_many   boolean;
  v_slot   integer;
  v_today  date;
  r        public.sponsorship_requests;
  i        public.sponsorship_items;
  v_user   uuid;
begin
  if v_me is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  select * into r from public.sponsorship_requests x where x.id = p_request_id and x.artist_id = v_me and x.approved_at is not null;
  if not found then raise exception 'not_found'; end if;
  if cardinality(v_accept) > 0 then
    perform public.sponsorship_need_flag();
    perform public.sponsorship_lock_track(r.track_id, false);
  end if;
  select * into r from public.sponsorship_requests x where x.id = p_request_id for update;
  if r.phase <> 'with_artist' then raise exception 'already_answered'; end if;
  v_today := public.sponsorship_today();

  if cardinality(v_accept) > 0 then
    if public.sponsorship_removed_since(r.track_id, r.created_at) or not public.sponsorship_song_live(r.track_id) then
      raise exception 'song_not_open';
    end if;
    if not public.sponsorship_artist_eligible(v_me) then raise exception 'not_eligible' using errcode = '42501'; end if;
    select a.user_id into v_user from public.sponsor_accounts a join auth.users u on u.id = a.user_id where a.id = r.sponsor_id;
    if not found then raise exception 'sponsor_gone'; end if;
    -- Today can still be accepted: the artist has until the day is over (owner, 2027-01-02).
    if (select count(*) from public.sponsorship_items x
         where x.request_id = r.id and x.id = any (v_accept) and x.state = 'pending' and x.ad_date >= v_today) <> cardinality(v_accept) then
      raise exception 'date_not_open';
    end if;

    v_many := public.sponsorship_has_premium(v_me, 'artist');
    for i in select * from public.sponsorship_items x where x.id = any (v_accept) order by x.ad_date, x.option loop
      if not v_many and exists (select 1 from public.sponsorship_items x where x.track_id = i.track_id and x.option = i.option
                                 and x.ad_date = i.ad_date and x.state in ('accepted', 'completed')) then
        raise exception 'slot_taken' using detail = i.option || ' ' || i.ad_date;
      end if;
      -- Lowest free number. A stopped ad leaves a gap, so counting would collide.
      select min(n) into v_slot from generate_series(1, 1 + (select count(*)::int from public.sponsorship_items x
          where x.track_id = i.track_id and x.option = i.option and x.ad_date = i.ad_date and x.state in ('accepted', 'completed'))) n
       where not exists (select 1 from public.sponsorship_items x where x.track_id = i.track_id and x.option = i.option
                          and x.ad_date = i.ad_date and x.slot_no = n and x.state in ('accepted', 'completed'));
      update public.sponsorship_items set state = 'accepted', slot_no = v_slot, last_actor = v_me, last_cause = 'artist accepted' where id = i.id;
    end loop;
  else
    select a.user_id into v_user from public.sponsor_accounts a where a.id = r.sponsor_id;
  end if;

  update public.sponsorship_items x set state = case when x.ad_date < v_today then 'expired' else 'declined' end,
      last_actor = v_me, last_cause = case when x.ad_date < v_today then 'nobody answered in time' else 'artist declined' end
   where x.request_id = r.id and x.state = 'pending';
  update public.sponsorship_requests set phase = 'answered', answered_at = clock_timestamp() where id = r.id;
  perform public.sponsorship_notify(v_user, case when cardinality(v_accept) > 0 then 'artist_answered' else 'artist_declined' end,
    r.id, r.id::text, jsonb_build_object('song', r.song_title, 'accepted', cardinality(v_accept)));
end $$;

-- ── Livil stops an ad that was accepted ─────────────────────────────────────
-- Only dates that are not over. No p_item_ids: all of them. The money goes back to the sponsor.
create or replace function public.sponsorship_ops_stop_ad(p_request_id uuid, p_reason text, p_item_ids uuid[] default null)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r public.sponsorship_requests;
  v_reason text := nullif(btrim(p_reason), '');
  v_count integer;
  v_data jsonb;
begin
  perform public.sponsorship_need_ops();
  if v_reason is null or char_length(v_reason) > 500 then raise exception 'reason_missing'; end if;
  select * into r from public.sponsorship_requests x where x.id = p_request_id for update;
  if not found then raise exception 'not_found'; end if;
  update public.sponsorship_items x set state = 'stopped', last_actor = auth.uid(), last_cause = 'Livil stopped the ad: ' || v_reason
   where x.request_id = r.id and x.state = 'accepted' and not x.needs_review and x.ad_date >= public.sponsorship_today()
     and (p_item_ids is null or x.id = any (p_item_ids));
  get diagnostics v_count = row_count;
  if v_count > 0 then
    v_data := jsonb_build_object('song', r.song_title, 'company', r.company_name, 'reason', v_reason, 'dates', v_count);
    perform public.sponsorship_notify(a.user_id, 'ad_stopped', r.id, r.id::text || ':' || clock_timestamp()::text, v_data)
       from public.sponsor_accounts a where a.id = r.sponsor_id;
    perform public.sponsorship_notify(r.artist_id, 'ad_stopped', r.id, r.id::text || ':' || clock_timestamp()::text, v_data);
  end if;
  return v_count;
end $$;

-- A date the scheduled job would not decide.
create or replace function public.sponsorship_ops_resolve_item(p_item_id uuid, p_pay_artist boolean, p_reason text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r public.sponsorship_requests;
begin
  perform public.sponsorship_need_ops();
  if p_pay_artist is null or nullif(btrim(p_reason), '') is null then raise exception 'reason_missing'; end if;
  select * into r from public.sponsorship_requests x
   where x.id = (select i.request_id from public.sponsorship_items i where i.id = p_item_id) for update;
  if r.artist_id = auth.uid() then raise exception 'not_for_yourself' using errcode = '42501'; end if;
  update public.sponsorship_items i set needs_review = false, state = case when p_pay_artist then 'completed' else 'song_removed' end,
      last_actor = auth.uid(), last_cause = 'decided by Livil: ' || btrim(p_reason)
   where i.id = p_item_id and i.needs_review and i.state = 'accepted';
  if not found then raise exception 'not_found'; end if;
  if p_pay_artist then
    perform public.sponsorship_notify(u.id, 'date_completed', r.id, p_item_id::text, jsonb_build_object('song', r.song_title, 'company', r.company_name,
      'dates', (select jsonb_agg(i.ad_date) from public.sponsorship_items i where i.id = p_item_id))) from auth.users u where u.id = r.artist_id;
  else
    perform public.sponsorship_notify(a.user_id, 'song_removed', r.id, p_item_id::text, jsonb_build_object('song', r.song_title, 'dates', 1))
       from public.sponsor_accounts a where a.id = r.sponsor_id;
  end if;
end $$;

-- ── The cross-check ─────────────────────────────────────────────────────────
-- Recomputes what should be true from the dates, removals, log and money. Always empty.
create or replace function public.sponsorship_mismatches()
returns table (problem text, ref text) language sql stable security definer set search_path = public, pg_temp as $$
  with items as (
    select i.*, r.sponsor_id, r.artist_id, r.created_at as sent_at, public.sponsorship_day_end(i.ad_date) as day_end,
           (select count(*) from public.sponsorship_money m where m.item_id = i.id and m.reason = 'hold') as holds,
           (select string_agg(m.reason, ',') from public.sponsorship_money m where m.item_id = i.id and m.reason in ('release', 'credit')) as ends,
           (select l.to_state from public.sponsorship_item_log l where l.item_id = i.id order by l.id desc limit 1) as logged,
           (select l.at from public.sponsorship_item_log l where l.item_id = i.id and l.to_state = 'completed') as completed_at
      from public.sponsorship_items i join public.sponsorship_requests r on r.id = i.request_id)
  select 'money held does not match the price', id::text from items where holds <> (price_paise > 0)::int
  union all
  select 'money ended wrongly for the state', id::text from items where ends is distinct from
    case when price_paise = 0 or state in ('pending', 'accepted') then null
         when state = 'completed' then 'credit'
         else 'release' end
  union all
  select 'amount is not the price', i.id::text from items i join public.sponsorship_money m on m.item_id = i.id where m.amount_paise <> i.price_paise
  union all
  select 'state is not the last one logged', id::text from items where logged is distinct from state
  union all
  select 'log does not join up', l.item_id::text from (
    select x.item_id, x.from_state, lag(x.to_state) over (partition by x.item_id order by x.id) as before from public.sponsorship_item_log x) l
   where l.from_state is distinct from l.before
  union all
  select 'completed before the day was over', id::text from items where state = 'completed' and (completed_at is null or completed_at < day_end)
  union all
  select 'completed although the song was gone', i.id::text from items i
   where i.state = 'completed' and i.last_cause not like 'decided by Livil%' and exists (
     select 1 from public.sponsorship_track_removals x where x.track_id = i.track_id and x.removed_at >= i.sent_at and x.removed_at < i.day_end)
  union all
  select 'money held does not match the open dates', w.id::text from public.sponsorship_wallets w
   where w.kind = 'held' and public.sponsorship_balance(w.id) <>
     coalesce((select sum(i.price_paise) from public.sponsorship_items i where i.state in ('pending', 'accepted')), 0)
  union all
  select 'wallet below zero', w.id::text from public.sponsorship_wallets w where w.kind <> 'outside' and public.sponsorship_balance(w.id) < 0;
$$;

-- ── Grants ──────────────────────────────────────────────────────────────────
revoke execute on function public.sponsorship_today() from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_day_end(date) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_refuse_change() from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_guard_request() from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_guard_item() from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_guard_money() from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_record_money(uuid, text) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_after_item() from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_balance(uuid) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_notify(uuid, text, uuid, text, jsonb) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_lock_track(uuid, boolean) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_removed_since(uuid, timestamptz) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_file_ok(text, text) from public, anon, authenticated, service_role;
revoke execute on function public.sponsor_send_request(uuid, uuid, jsonb, bigint, text, text, text, integer, text) from public, anon, authenticated, service_role;
revoke execute on function public.sponsor_cancel_request(uuid) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_ops_review(uuid, boolean, text, boolean) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_artist_answer(uuid, uuid[]) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_ops_stop_ad(uuid, text, uuid[]) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_ops_resolve_item(uuid, boolean, text) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_mismatches() from public, anon, authenticated, service_role;

grant execute on function public.sponsor_send_request(uuid, uuid, jsonb, bigint, text, text, text, integer, text) to authenticated;
grant execute on function public.sponsor_cancel_request(uuid) to authenticated;
grant execute on function public.sponsorship_ops_review(uuid, boolean, text, boolean) to authenticated;
grant execute on function public.sponsorship_artist_answer(uuid, uuid[]) to authenticated;
grant execute on function public.sponsorship_ops_stop_ad(uuid, text, uuid[]) to authenticated;
grant execute on function public.sponsorship_ops_resolve_item(uuid, boolean, text) to authenticated;

commit;
