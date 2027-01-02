-- ============================================================================
-- Sponsorships 4 of 4: ad files, what the dashboards read, and who may call what (ADR-0039)
-- ============================================================================
--
-- Reads are functions because each side may see only part of a request:
--   sponsor  its own, whole
--   artist   after Livil approves it: company, logo, website, the ad, dates and prices. Never the
--            contact person, phone, GST number or wallet
--   Livil    everything
-- A sponsor is never told who else booked a song, only that an option is taken.
--
-- SAFE FOR APPS ALREADY INSTALLED: a new private bucket with its own policies, and new functions.

begin;

-- ── Ad files and logos ──────────────────────────────────────────────────────
-- Private. Clients can add and read, never replace or remove: what Livil reviewed is what runs.
-- Path: {login id}/{uuid}.{ext}
insert into storage.buckets (id, name, public) values ('sponsor-ads', 'sponsor-ads', false) on conflict (id) do nothing;
do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'storage' and table_name = 'buckets' and column_name = 'file_size_limit') then
    update storage.buckets set public = false, file_size_limit = 26214400,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'video/mp4']
     where id = 'sponsor-ads';
  end if;
end $$;

-- A picture may come before there is an account: it is the logo asked for at sign-up.
create or replace function public.sponsorship_can_upload(p_name text)
returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_me uuid := auth.uid();
begin
  if v_me is null or not public.feature_on('sponsorships')
     or p_name !~ '^[0-9a-f-]{36}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png|webp|mp3|m4a|mp4)$'
     or split_part(p_name, '/', 1) <> v_me::text
     or exists (select 1 from public.profiles p where p.id = v_me and p.username_set) then return false; end if;
  if p_name !~ '\.(jpg|png|webp)$' and not public.sponsorship_has_premium(v_me, 'sponsor') then return false; end if;
  return (select count(*) from storage.objects o
           where o.bucket_id = 'sponsor-ads' and o.name like v_me::text || '/%' and o.created_at > now() - interval '24 hours'
             and not exists (select 1 from public.sponsor_accounts a join public.sponsorship_requests r on r.sponsor_id = a.id
                              where a.user_id = v_me and o.name in (r.picture_path, r.preroll_path)))
         < (select s.max_unused_ad_files from public.sponsorship_settings s);
end $$;

create or replace function public.sponsorship_can_read_file(p_name text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select auth.uid() is not null and (
    split_part(p_name, '/', 1) = auth.uid()::text
    or public.is_ops()
    or exists (select 1 from public.sponsorship_requests r where r.artist_id = auth.uid() and r.approved_at is not null
                and p_name in (r.picture_path, r.preroll_path, r.company_logo)));
$$;

drop policy if exists "sponsor_ads_insert" on storage.objects;
create policy "sponsor_ads_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'sponsor-ads' and public.sponsorship_can_upload(name));
drop policy if exists "sponsor_ads_select" on storage.objects;
create policy "sponsor_ads_select" on storage.objects for select to authenticated
  using (bucket_id = 'sponsor-ads' and public.sponsorship_can_read_file(name));

-- ── Sponsor ─────────────────────────────────────────────────────────────────
-- Null when the login is not a sponsor, which is how the web app tells the two apart.
create or replace function public.sponsor_me()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', a.id, 'company_name', a.company_name, 'logo_path', a.logo_path, 'website', a.website,
      'contact_name', a.contact_name, 'phone', a.phone, 'gst_number', a.gst_number, 'created_at', a.created_at,
      'premium_until', (select max(x.ends_at) from public.sponsorship_premiums x
                         where x.user_id = a.user_id and x.kind = 'sponsor' and x.starts_at <= now() and x.ends_at > now()),
      'paid_bookings', (select s.paid_bookings_enabled from public.sponsorship_settings s),
      'max_days_ahead', (select s.max_days_ahead from public.sponsorship_settings s))
    from public.sponsor_accounts a join auth.users u on u.id = a.user_id where a.user_id = auth.uid();
$$;

create or replace function public.sponsorship_need_open_shop()
returns void language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.sponsorship_need_flag();
  perform public.sponsorship_current_sponsor();
  if not public.sponsorship_has_premium(auth.uid(), 'sponsor') then raise exception 'premium_needed' using errcode = '42501'; end if;
end $$;

-- What an artist offers on one song: {"cover": 30000, "notification": 0}. Null when nothing.
create or replace function public.sponsorship_offers(p_track uuid, p_media_kind text)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_object_agg(x.option, x.price_paise) from public.sponsorship_prices x
   where x.track_id = p_track and x.price_paise is not null and public.sponsorship_option_fits(x.option, p_media_kind);
$$;

-- Songs a sponsor can book, most played first.
create or replace function public.sponsor_songs(p_search text default null, p_limit integer default 30, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_like text := '%' || replace(replace(replace(btrim(coalesce(p_search, '')), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  perform public.sponsorship_need_open_shop();
  return (select coalesce(jsonb_agg(to_jsonb(s) order by s.plays desc, s.track_id), '[]') from (
    select t.id as track_id, t.title, t.media_kind, t.cover_art_url, t.audio_url, t.video_url, t.duration_seconds,
           p.id as artist_id, p.username as artist_username, coalesce(nullif(p.display_name, ''), p.username) as artist_name,
           x.plays, x.comments, public.sponsorship_offers(t.id, t.media_kind) as prices
      from (select distinct pr.track_id from public.sponsorship_prices pr where pr.price_paise is not null) priced
      join public.tracks t on t.id = priced.track_id
      join public.profiles p on p.id = t.uploader_id
      cross join lateral (select coalesce(sum(o.views_count), 0)::bigint as plays, coalesce(sum(o.comments_count), 0)::bigint as comments
                            from public.posts o where o.track_id = t.id) x
     where (t.title ilike v_like or p.username ilike v_like or p.display_name ilike v_like)
       and public.sponsorship_offers(t.id, t.media_kind) is not null
       and public.sponsorship_song_live(t.id) and public.sponsorship_artist_eligible(t.uploader_id)
     order by x.plays desc, t.id
     limit least(greatest(coalesce(p_limit, 30), 1), 100) offset greatest(coalesce(p_offset, 0), 0)) s);
end $$;

-- Prices and the dates that are gone. may_take_turns: this artist can take several sponsors a day.
create or replace function public.sponsor_song_dates(p_track_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v record;
  v_many boolean;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_ahead integer;
begin
  perform public.sponsorship_need_open_shop();
  select t.uploader_id, t.media_kind, public.sponsorship_offers(t.id, t.media_kind) as prices into v from public.tracks t where t.id = p_track_id;
  if not found or v.prices is null or not public.sponsorship_song_live(p_track_id) or not public.sponsorship_artist_eligible(v.uploader_id) then
    raise exception 'song_not_open';
  end if;
  v_many := public.sponsorship_has_premium(v.uploader_id, 'artist');
  select s.max_days_ahead into v_ahead from public.sponsorship_settings s;
  return jsonb_build_object('prices', v.prices, 'may_take_turns', v_many, 'first_date', v_today + 1, 'last_date', v_today + v_ahead,
    'taken', case when v_many then '{}'::jsonb else coalesce((
      select jsonb_object_agg(x.option, x.dates) from (
        select i.option, jsonb_agg(distinct i.ad_date) as dates from public.sponsorship_items i
         where i.track_id = p_track_id and i.state in ('accepted', 'completed') and i.ad_date > v_today group by i.option) x), '{}') end);
end $$;

-- ── One request, as each side may see it ────────────────────────────────────
create or replace function public.sponsorship_request_json(r public.sponsorship_requests, p_side text)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', r.id, 'phase', r.phase, 'created_at', r.created_at, 'answered_at', r.answered_at,
      'track_id', r.track_id, 'song_title', r.song_title, 'song_cover_url', r.song_cover_url, 'song_kind', r.song_kind,
      'artist_id', r.artist_id, 'artist_name', r.artist_name,
      'company_name', r.company_name, 'company_logo', r.company_logo, 'company_site', r.company_site,
      'link_url', r.link_url, 'picture_path', r.picture_path, 'preroll_path', r.preroll_path, 'preroll_ms', r.preroll_ms, 'message', r.message,
      'items', (select jsonb_agg(jsonb_build_object('id', i.id, 'option', i.option, 'date', i.ad_date, 'price_paise', i.price_paise,
                    'state', i.state, 'needs_review', i.needs_review,
                    -- For a free artist: someone else already has this place.
                    'taken', p_side = 'artist' and i.state = 'pending' and exists (select 1 from public.sponsorship_items o
                       where o.track_id = i.track_id and o.option = i.option and o.ad_date = i.ad_date and o.state in ('accepted', 'completed')))
                  order by i.ad_date, i.option) from public.sponsorship_items i where i.request_id = r.id))
    || case when p_side in ('sponsor', 'ops') then jsonb_build_object('reject_reason', r.reject_reason, 'reviewed_at', r.reviewed_at) else '{}' end
    || case when p_side = 'ops' then jsonb_build_object('reviewed_by', r.reviewed_by, 'sponsor_id', r.sponsor_id,
         'contact', (select jsonb_build_object('name', a.contact_name, 'phone', a.phone, 'gst_number', a.gst_number, 'email', u.email)
                       from public.sponsor_accounts a left join auth.users u on u.id = a.user_id where a.id = r.sponsor_id),
         'log', (select coalesce(jsonb_agg(jsonb_build_object('item_id', l.item_id, 'from', l.from_state, 'to', l.to_state, 'actor', l.actor,
                    'cause', l.cause, 'at', l.at) order by l.id), '[]')
                   from public.sponsorship_item_log l join public.sponsorship_items i on i.id = l.item_id where i.request_id = r.id))
       else '{}' end;
$$;

-- Newest first. p_before is the created_at of the last one you have.
create or replace function public.sponsor_requests(p_before timestamptz default null, p_limit integer default 30)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_sponsor uuid := public.sponsorship_current_sponsor();
begin
  return (select coalesce(jsonb_agg(public.sponsorship_request_json(r, 'sponsor') order by r.created_at desc), '[]') from (
    select * from public.sponsorship_requests x where x.sponsor_id = v_sponsor and x.created_at < coalesce(p_before, 'infinity')
     order by x.created_at desc limit least(greatest(coalesce(p_limit, 30), 1), 100)) r);
end $$;

create or replace function public.sponsorship_artist_requests(p_before timestamptz default null, p_limit integer default 30)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(public.sponsorship_request_json(r, 'artist') order by r.created_at desc), '[]') from (
    select * from public.sponsorship_requests x
     where x.artist_id = auth.uid() and x.approved_at is not null and x.created_at < coalesce(p_before, 'infinity')
     order by x.created_at desc limit least(greatest(coalesce(p_limit, 30), 1), 100)) r);
end $$;

-- For a notification or a link. Answers each side with its own view.
create or replace function public.sponsorship_request(p_request_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare r public.sponsorship_requests;
begin
  select * into r from public.sponsorship_requests x where x.id = p_request_id;
  if found and auth.uid() is not null then
    if exists (select 1 from public.sponsor_accounts a where a.id = r.sponsor_id and a.user_id = auth.uid()) then
      return public.sponsorship_request_json(r, 'sponsor');
    elsif r.artist_id = auth.uid() and r.approved_at is not null then
      return public.sponsorship_request_json(r, 'artist');
    elsif public.is_ops() then
      return public.sponsorship_request_json(r, 'ops');
    end if;
  end if;
  raise exception 'not_found';
end $$;

-- ── Artist ──────────────────────────────────────────────────────────────────
create or replace function public.sponsorship_artist_me()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.sponsorship_need_flag();
  return jsonb_build_object('verified', public.sponsorship_is_verified(auth.uid()), 'people', public.sponsorship_people_count(auth.uid()),
    'people_needed', (select s.min_people from public.sponsorship_settings s), 'eligible', public.sponsorship_artist_eligible(auth.uid()),
    'premium_until', (select max(x.ends_at) from public.sponsorship_premiums x
                       where x.user_id = auth.uid() and x.kind = 'artist' and x.starts_at <= now() and x.ends_at > now()));
end $$;

create or replace function public.sponsorship_artist_songs()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.sponsorship_need_flag();
  return (select coalesce(jsonb_agg(jsonb_build_object('track_id', t.id, 'title', t.title, 'media_kind', t.media_kind,
      'cover_art_url', t.cover_art_url, 'prices', coalesce(public.sponsorship_offers(t.id, t.media_kind), '{}'),
      'can_earn', public.sponsorship_song_live(t.id),
      'stopped_reason', (select s.reason from public.sponsorship_song_stops s where s.track_id = t.id and s.lifted_at is null))
      order by t.created_at desc), '[]')
    from public.tracks t where t.uploader_id = auth.uid()
      and exists (select 1 from public.posts p where p.track_id = t.id and p.kind = 'upload' and p.author_id = t.uploader_id));
end $$;

create or replace function public.sponsorship_artist_calendar(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 100 then raise exception 'bad_date'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('date', i.ad_date, 'option', i.option, 'state', i.state, 'price_paise', i.price_paise,
      'request_id', r.id, 'company_name', r.company_name, 'company_logo', r.company_logo, 'song_title', r.song_title)
      order by i.ad_date, r.company_name, i.option), '[]')
    from public.sponsorship_items i join public.sponsorship_requests r on r.id = i.request_id
   where r.artist_id = auth.uid() and r.approved_at is not null and i.ad_date between p_from and p_to and i.state in ('pending', 'accepted', 'completed'));
end $$;

-- ── Both ────────────────────────────────────────────────────────────────────
-- The caller's wallet. on_hold: a sponsor's money waiting for dates, or what an artist is still to earn.
create or replace function public.sponsorship_my_wallet(p_before bigint default null, p_limit integer default 50)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_wallet uuid;
  v_sponsor uuid;
begin
  if auth.uid() is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  select a.id into v_sponsor from public.sponsor_accounts a where a.user_id = auth.uid();
  select w.id into v_wallet from public.sponsorship_wallets w
   where (w.kind = 'sponsor' and w.owner_id = v_sponsor) or (v_sponsor is null and w.kind = 'artist' and w.owner_id = auth.uid());
  return jsonb_build_object('balance_paise', public.sponsorship_balance(v_wallet),
    'on_hold_paise', (select coalesce(sum(i.price_paise), 0) from public.sponsorship_items i join public.sponsorship_requests r on r.id = i.request_id
                       where (r.sponsor_id = v_sponsor and i.state in ('pending', 'accepted')) or (v_sponsor is null and r.artist_id = auth.uid() and i.state = 'accepted')),
    'entries', (select coalesce(jsonb_agg(to_jsonb(e) order by e.id desc), '[]') from (
      select m.id, case when m.to_wallet = v_wallet then m.amount_paise else -m.amount_paise end as amount_paise, m.reason, m.created_at,
             i.ad_date, i.option, r.id as request_id, r.song_title, r.company_name
        from public.sponsorship_money m
        left join public.sponsorship_items i on i.id = m.item_id
        left join public.sponsorship_requests r on r.id = i.request_id
       where v_wallet in (m.from_wallet, m.to_wallet) and m.id < coalesce(p_before, 9223372036854775807)
       order by m.id desc limit least(greatest(coalesce(p_limit, 50), 1), 200)) e));
end $$;

create or replace function public.sponsorship_my_notifications(p_before bigint default null, p_limit integer default 30)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'unread', (select count(*) from public.sponsorship_notifications n where n.user_id = auth.uid() and n.read_at is null),
    'items', (select coalesce(jsonb_agg(to_jsonb(x) order by x.id desc), '[]') from (
      select n.id, n.kind, n.request_id, n.data, n.created_at, n.read_at from public.sponsorship_notifications n
       where n.user_id = auth.uid() and n.id < coalesce(p_before, 9223372036854775807)
       order by n.id desc limit least(greatest(coalesce(p_limit, 30), 1), 100)) x));
$$;

create or replace function public.sponsorship_read_notifications(p_up_to bigint)
returns void language sql security definer set search_path = public, pg_temp as $$
  update public.sponsorship_notifications set read_at = now() where user_id = auth.uid() and read_at is null and id <= p_up_to;
$$;

-- ── Livil ───────────────────────────────────────────────────────────────────
-- waiting: ads to check, oldest first. undecided: dates the job left to a person.
create or replace function public.sponsorship_ops_queue()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.sponsorship_need_ops();
  return jsonb_build_object(
    'waiting', (select coalesce(jsonb_agg(public.sponsorship_request_json(r, 'ops') order by r.created_at), '[]') from (
        select * from public.sponsorship_requests x where x.phase = 'in_review' order by x.created_at limit 100) r),
    'undecided', (select coalesce(jsonb_agg(public.sponsorship_request_json(r, 'ops') order by r.created_at), '[]') from public.sponsorship_requests r
        where exists (select 1 from public.sponsorship_items i where i.request_id = r.id and i.needs_review)));
end $$;

-- ── Grants ──────────────────────────────────────────────────────────────────
revoke execute on function public.sponsorship_can_upload(text) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_can_read_file(text) from public, anon, authenticated, service_role;
revoke execute on function public.sponsor_me() from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_need_open_shop() from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_offers(uuid, text) from public, anon, authenticated, service_role;
revoke execute on function public.sponsor_songs(text, integer, integer) from public, anon, authenticated, service_role;
revoke execute on function public.sponsor_song_dates(uuid) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_request_json(public.sponsorship_requests, text) from public, anon, authenticated, service_role;
revoke execute on function public.sponsor_requests(timestamptz, integer) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_artist_requests(timestamptz, integer) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_request(uuid) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_artist_me() from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_artist_songs() from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_artist_calendar(date, date) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_my_wallet(bigint, integer) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_my_notifications(bigint, integer) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_read_notifications(bigint) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_ops_queue() from public, anon, authenticated, service_role;

grant execute on function public.sponsorship_can_upload(text) to authenticated;
grant execute on function public.sponsorship_can_read_file(text) to authenticated;
grant execute on function public.sponsor_me() to authenticated;
grant execute on function public.sponsor_songs(text, integer, integer) to authenticated;
grant execute on function public.sponsor_song_dates(uuid) to authenticated;
grant execute on function public.sponsor_requests(timestamptz, integer) to authenticated;
grant execute on function public.sponsorship_artist_requests(timestamptz, integer) to authenticated;
grant execute on function public.sponsorship_request(uuid) to authenticated;
grant execute on function public.sponsorship_artist_me() to authenticated;
grant execute on function public.sponsorship_artist_songs() to authenticated;
grant execute on function public.sponsorship_artist_calendar(date, date) to authenticated;
grant execute on function public.sponsorship_my_wallet(bigint, integer) to authenticated;
grant execute on function public.sponsorship_my_notifications(bigint, integer) to authenticated;
grant execute on function public.sponsorship_read_notifications(bigint) to authenticated;
grant execute on function public.sponsorship_ops_queue() to authenticated;

-- ── The exact list of what a signed-in client may call ──────────────────────
-- A function or table that slips out of step with this list stops the migration.
do $$
declare
  v_expected text[] := array[
    'sponsor_cancel_request', 'sponsor_me', 'sponsor_register', 'sponsor_requests', 'sponsor_send_request', 'sponsor_song_dates',
    'sponsor_songs', 'sponsor_update_account',
    'sponsorship_artist_answer', 'sponsorship_artist_calendar', 'sponsorship_artist_me', 'sponsorship_artist_requests',
    'sponsorship_artist_set_price', 'sponsorship_artist_songs',
    'sponsorship_can_read_file', 'sponsorship_can_upload',
    'sponsorship_my_notifications', 'sponsorship_my_wallet',
    'sponsorship_ops_allow_song', 'sponsorship_ops_queue', 'sponsorship_ops_resolve_item', 'sponsorship_ops_review',
    'sponsorship_ops_run_tick', 'sponsorship_ops_set_premium', 'sponsorship_ops_stop_ad', 'sponsorship_ops_stop_song',
    'sponsorship_read_notifications', 'sponsorship_request'];
  v_actual text[];
  v_bad text;
begin
  select array_agg(p.proname::text order by p.proname) into v_actual from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname like 'sponsor%' and has_function_privilege('authenticated', p.oid, 'execute');
  if v_actual is distinct from (select array_agg(x order by x) from unnest(v_expected) x) then
    raise exception 'functions a client may call differ from the list: %', v_actual;
  end if;
  select string_agg(p.proname, ', ') into v_bad from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname like 'sponsor%'
     and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('service_role', p.oid, 'execute'));
  if v_bad is not null then raise exception 'callable without signing in: %', v_bad; end if;
  select string_agg(c.relname || ' ' || x.who, ', ') into v_bad
    from pg_class c cross join (values ('anon'), ('authenticated'), ('service_role')) x (who)
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'S') and c.relname like 'sponsor%'
     and case when c.relkind = 'S' then has_sequence_privilege(x.who, c.oid, 'usage, select, update')
              else has_table_privilege(x.who, c.oid, 'select, insert, update, delete, truncate') or not c.relrowsecurity end;
  if v_bad is not null then raise exception 'clients can reach sponsorship tables directly: %', v_bad; end if;
end $$;

commit;
