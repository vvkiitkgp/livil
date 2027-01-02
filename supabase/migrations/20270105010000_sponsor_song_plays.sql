-- ============================================================================
-- Sponsorships: a song's plays over the last 30 days, for sponsors (ADR-0039)
-- ============================================================================
--
-- Totals only, never who: post_views says which person played what and when, and stays closed
-- (20260804050000).
--
-- The artist's own plays are left out, because a sponsor pays for other people. So this can be
-- lower than the plays on the song's page, which come from posts.views_count.
--
-- Plays of the upload and of every repost of it count. Days are days in India, like ad dates,
-- and the last one is today, so it is not over. listeners counts a person once, so it is not
-- the sum of the days.
--
-- SAFE FOR APPS ALREADY INSTALLED: one new function, which no released app calls. Nothing that
-- exists is changed. The web page hides the chart where this function is missing.

begin;

create or replace function public.sponsor_song_plays(p_track_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v record;
  v_last date := public.sponsorship_today();
  v_first date := v_last - 29;
begin
  perform public.sponsorship_need_open_shop();
  select t.uploader_id, public.sponsorship_offers(t.id, t.media_kind) as prices into v from public.tracks t where t.id = p_track_id;
  if not found or v.prices is null or not public.sponsorship_song_live(p_track_id) or not public.sponsorship_artist_eligible(v.uploader_id) then
    raise exception 'song_not_open';
  end if;
  return (
    with played as materialized (
      select (w.played_at at time zone 'Asia/Kolkata')::date as day, w.user_id
        from public.posts p join public.post_views w on w.post_id = p.id
       where p.track_id = p_track_id and w.user_id <> v.uploader_id
         and w.played_at >= v_first::timestamp at time zone 'Asia/Kolkata'
         and w.played_at < (v_last + 1)::timestamp at time zone 'Asia/Kolkata')
    select jsonb_build_object(
      'plays', (select count(*) from played),
      'listeners', (select count(distinct user_id) from played),
      'days', (select jsonb_agg(jsonb_build_object('day', d.day, 'plays', d.plays, 'listeners', d.listeners) order by d.day) from (
        select v_first + n as day, count(x.user_id) as plays, count(distinct x.user_id) as listeners
          from generate_series(0, 29) n left join played x on x.day = v_first + n group by n) d)));
end $$;
comment on function public.sponsor_song_plays(uuid) is
  'Plays and different listeners of one song, per day for 30 days, without the artist''s own. Totals only: never return who played.';

revoke execute on function public.sponsor_song_plays(uuid) from public, anon, authenticated, service_role;
grant execute on function public.sponsor_song_plays(uuid) to authenticated;

commit;
