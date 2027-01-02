-- ============================================================================
-- Sponsorships 3 of 4: songs that go away, and the job that settles dates (ADR-0039)
-- ============================================================================
--
-- Deleting a song never touches a booking. A small trigger notes when it happened, and the
-- scheduled job ends the dates: back to the sponsor if the song went before the day was over,
-- to the artist otherwise. The answer depends on the recorded times, so a late run gives the
-- same result as a punctual one.
--
-- SAFE FOR APPS ALREADY INSTALLED (2.2.1, 1843c3c)
--   Three AFTER triggers on posts and tracks. Each acts only on songs that were ever priced,
--   writes one row, takes no lock and swallows its own errors, so deleting a post, a song or an
--   account behaves exactly as today. A missed note is caught by the sweep below.

begin;

create or replace function public.sponsorship_note_removal(p_track uuid, p_cause text)
returns void language sql security definer set search_path = public, pg_temp as $$
  insert into public.sponsorship_track_removals (track_id, removed_at, cause)
  select p_track, clock_timestamp(), p_cause
   where exists (select 1 from public.sponsorship_prices x where x.track_id = p_track);
$$;

create or replace function public.sponsorship_on_post_deleted()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  begin
    if not exists (select 1 from public.posts p join public.tracks t on t.id = p.track_id
                    where p.track_id = old.track_id and p.kind = 'upload' and p.author_id = t.uploader_id) then
      perform public.sponsorship_note_removal(old.track_id, 'post_deleted');
    end if;
  exception when others then
    raise warning 'sponsorship_on_post_deleted: % (track %)', sqlerrm, old.track_id;
  end;
  return null;
end $$;

create or replace function public.sponsorship_on_track_gone()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  begin
    perform public.sponsorship_note_removal(old.id, case tg_op when 'DELETE' then 'track_deleted' else 'taken_down' end);
  exception when others then
    raise warning 'sponsorship_on_track_gone: % (track %)', sqlerrm, old.id;
  end;
  return null;
end $$;

create or replace trigger trg_posts_sponsorship_removed after delete on public.posts
  for each row when (old.kind = 'upload' and old.track_id is not null) execute function public.sponsorship_on_post_deleted();
create or replace trigger trg_tracks_sponsorship_deleted after delete on public.tracks
  for each row execute function public.sponsorship_on_track_gone();
create or replace trigger trg_tracks_sponsorship_taken_down after update of taken_down_at on public.tracks
  for each row when (old.taken_down_at is null and new.taken_down_at is not null) execute function public.sponsorship_on_track_gone();

-- ── "Stop monetization" and its undo ────────────────────────────────────────
-- The song stays on Livil. Booked dates that are not over go back to the sponsor, and allowing
-- the song again does not bring them back.
create or replace function public.sponsorship_ops_stop_song(p_track_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_reason text := nullif(btrim(p_reason), '');
  v_song record;
begin
  perform public.sponsorship_need_ops();
  if v_reason is null or char_length(v_reason) > 500 then raise exception 'reason_missing'; end if;
  perform public.sponsorship_lock_track(p_track_id, false);
  select t.uploader_id, t.title into v_song from public.tracks t where t.id = p_track_id;
  if not found then raise exception 'not_found'; end if;
  if exists (select 1 from public.sponsorship_song_stops s where s.track_id = p_track_id and s.lifted_at is null) then return; end if;
  insert into public.sponsorship_song_stops (track_id, reason, stopped_by) values (p_track_id, v_reason, auth.uid());
  perform public.sponsorship_note_removal(p_track_id, 'stopped');
  perform public.sponsorship_notify(v_song.uploader_id, 'song_cannot_earn', null, p_track_id::text || ':' || clock_timestamp()::text,
    jsonb_build_object('song', v_song.title, 'reason', v_reason));
end $$;

create or replace function public.sponsorship_ops_allow_song(p_track_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.sponsorship_need_ops();
  perform public.sponsorship_lock_track(p_track_id, false);
  update public.sponsorship_song_stops set lifted_at = clock_timestamp(), lifted_by = auth.uid()
   where track_id = p_track_id and lifted_at is null;
end $$;

-- ── The scheduled job ───────────────────────────────────────────────────────
-- One request. The caller holds its lock.
create or replace function public.sponsorship_settle_request(p_request_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r public.sponsorship_requests;
  i public.sponsorship_items;
  v_user     uuid;      -- the sponsor's login, null once deleted
  v_now      timestamptz := clock_timestamp();
  v_noted    timestamptz;
  v_swept    boolean;
  v_end      timestamptz;
  v_to       text;
  v_cause    text;
  v_done     date[] := '{}';
  v_expired  integer := 0;
  v_removed  integer := 0;
begin
  select * into r from public.sponsorship_requests x where x.id = p_request_id;
  select u.id into v_user from public.sponsor_accounts a join auth.users u on u.id = a.user_id where a.id = r.sponsor_id;
  select min(x.removed_at) filter (where x.cause <> 'swept'), coalesce(bool_or(x.cause = 'swept'), false) into v_noted, v_swept
    from public.sponsorship_track_removals x where x.track_id = r.track_id and x.removed_at >= r.created_at;

  for i in select * from public.sponsorship_items x
            where x.request_id = r.id and x.state in ('pending', 'accepted') and not x.needs_review order by x.ad_date, x.option loop
    v_end := public.sponsorship_day_end(i.ad_date);
    v_to := null;
    if v_noted < v_end or (v_swept and v_now < v_end) then
      v_to := 'song_removed'; v_cause := 'the song is no longer on Livil or cannot earn';
      v_removed := v_removed + 1;
    elsif i.state = 'pending' and v_now >= v_end then
      v_to := 'expired'; v_cause := 'nobody answered in time';
      v_expired := v_expired + 1;
    elsif i.state = 'pending' and v_user is null then
      v_to := 'cancelled'; v_cause := 'the sponsor deleted the account';
    elsif i.state = 'accepted' and v_now >= v_end + interval '15 minutes' then
      -- The margin lets a deletion that began before midnight finish and be seen.
      if v_swept then
        update public.sponsorship_items set needs_review = true, last_cause = 'the song went missing, time unknown' where id = i.id;
      else
        v_to := 'completed'; v_cause := 'the day is over';
        v_done := v_done || i.ad_date;
      end if;
    end if;
    if v_to is not null then
      update public.sponsorship_items set state = v_to, last_actor = null, last_cause = v_cause where id = i.id;
    end if;
  end loop;

  if r.phase in ('in_review', 'with_artist')
     and not exists (select 1 from public.sponsorship_items x where x.request_id = r.id and x.state = 'pending') then
    update public.sponsorship_requests set phase = 'closed' where id = r.id;
    if r.phase = 'with_artist' and v_user is null then
      perform public.sponsorship_notify(r.artist_id, 'request_cancelled', r.id, r.id::text, jsonb_build_object('company', r.company_name, 'song', r.song_title));
    end if;
  end if;

  if v_user is not null and v_expired > 0 then
    perform public.sponsorship_notify(v_user, 'dates_expired', r.id, r.id::text || ':' || v_now::text, jsonb_build_object('song', r.song_title, 'dates', v_expired));
  end if;
  if v_user is not null and v_removed > 0 then
    perform public.sponsorship_notify(v_user, 'song_removed', r.id, r.id::text || ':' || v_now::text, jsonb_build_object('song', r.song_title, 'dates', v_removed));
  end if;
  if cardinality(v_done) > 0 and exists (select 1 from auth.users u where u.id = r.artist_id) then
    perform public.sponsorship_notify(r.artist_id, 'date_completed', r.id, r.id::text || ':' || v_now::text,
      jsonb_build_object('song', r.song_title, 'company', r.company_name, 'dates', to_jsonb(v_done)));
  end if;
  -- Once, the day before the first date still waiting.
  if r.phase = 'with_artist' and exists (select 1 from public.sponsorship_items x where x.request_id = r.id and x.state = 'pending'
                                          and x.ad_date <= public.sponsorship_today() + 1) then
    perform public.sponsorship_notify(r.artist_id, 'date_about_to_pass', r.id, r.id::text, jsonb_build_object('song', r.song_title, 'company', r.company_name));
  end if;
end $$;

-- Every 5 minutes. Runs whether or not the flag is on, so nothing already booked is stranded.
-- Safe to run twice, or by hand (LT1 has no schedule). A request somebody is answering right now
-- is skipped until the next run; one that fails does not stop the others.
create or replace function public.sponsorship_tick()
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_at timestamptz;
  v_id uuid;
  v_settled integer := 0;
  v_failed integer := 0;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('sponsorship-tick', 0)) then return jsonb_build_object('busy', true); end if;

  -- Songs that are gone without a note. The time is taken before looking, so a request sent
  -- after the song came back is never caught by it.
  v_at := clock_timestamp();
  insert into public.sponsorship_track_removals (track_id, removed_at, cause)
    select distinct r.track_id, v_at, 'swept' from public.sponsorship_requests r
     where r.created_at <= v_at and not public.sponsorship_removed_since(r.track_id, r.created_at)
       and exists (select 1 from public.sponsorship_items i where i.request_id = r.id and i.state in ('pending', 'accepted'))
       and not public.sponsorship_song_live(r.track_id);

  for v_id in
    select distinct i.request_id from public.sponsorship_items i
      join public.sponsorship_requests r on r.id = i.request_id
      join public.sponsor_accounts a on a.id = r.sponsor_id
     where i.state in ('pending', 'accepted') and not i.needs_review
       and (i.ad_date <= public.sponsorship_today() + 1
            or public.sponsorship_removed_since(r.track_id, r.created_at)
            or not exists (select 1 from auth.users u where u.id = a.user_id))
  loop
    begin
      perform 1 from public.sponsorship_requests r where r.id = v_id for update skip locked;
      if found then
        perform public.sponsorship_settle_request(v_id);
        v_settled := v_settled + 1;
      end if;
    exception when others then
      v_failed := v_failed + 1;
      raise warning 'sponsorship_tick: request %: %', v_id, sqlerrm;
    end;
  end loop;

  -- A deleted sponsor keeps a company name on past bookings and nothing about a person.
  update public.sponsor_accounts a set contact_name = null, phone = null, gst_number = null, scrubbed_at = clock_timestamp()
   where a.scrubbed_at is null and not exists (select 1 from auth.users u where u.id = a.user_id);
  delete from public.sponsorship_notifications n where not exists (select 1 from auth.users u where u.id = n.user_id);

  return jsonb_build_object('requests', v_settled, 'failed', v_failed);
end $$;

-- Once a night, apart from the job above, because it reads all history. Fails loudly: the run
-- shows as failed in cron.job_run_details.
create or replace function public.sponsorship_nightly_check()
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_found text;
begin
  select string_agg(problem || ' ' || ref, '; ') into v_found from (select * from public.sponsorship_mismatches() limit 20) x;
  if v_found is not null then raise exception 'sponsorship records disagree: %', v_found; end if;
end $$;

create or replace function public.sponsorship_ops_run_tick()
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.sponsorship_need_ops();
  return public.sponsorship_tick();
end $$;

do $$
begin
  if to_regprocedure('cron.schedule(text,text,text)') is null then
    raise exception 'pg_cron is not installed: enable it (Database → Extensions → pg_cron) first';
  end if;
  perform cron.schedule('sponsorship-tick', '*/5 * * * *', 'select public.sponsorship_tick()');
  perform cron.schedule('sponsorship-nightly-check', '40 21 * * *', 'select public.sponsorship_nightly_check()');
end $$;

-- ── Grants ──────────────────────────────────────────────────────────────────
revoke execute on function public.sponsorship_note_removal(uuid, text) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_on_post_deleted() from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_on_track_gone() from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_ops_stop_song(uuid, text) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_ops_allow_song(uuid) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_settle_request(uuid) from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_tick() from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_nightly_check() from public, anon, authenticated, service_role;
revoke execute on function public.sponsorship_ops_run_tick() from public, anon, authenticated, service_role;

grant execute on function public.sponsorship_ops_stop_song(uuid, text) to authenticated;
grant execute on function public.sponsorship_ops_allow_song(uuid) to authenticated;
grant execute on function public.sponsorship_ops_run_tick() to authenticated;

commit;
