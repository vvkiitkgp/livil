-- ============================================================================
-- Sponsorships: since when an artist is verified, for sponsors only (ADR-0039)
-- ============================================================================
--
-- Award dates are closed to every client, because the date of a First 100 badge gives away who
-- was 2nd and who was 99th (20260919000000). This opens one date of one badge: Verified, which
-- has no limit and no order to protect. The badge name is fixed here and is not a parameter.
--
-- Only a sponsor with premium can ask, and only about an artist with a song they can book. It
-- returns a day, not a time.
--
-- SAFE FOR APPS ALREADY INSTALLED: one new function, which no released app calls. Nothing that
-- exists is changed. The web page leaves the date out where this function is missing.

begin;

create or replace function public.sponsor_artist_verified_on(p_artist_id uuid)
returns date language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.sponsorship_need_open_shop();
  return (select (b.awarded_at at time zone 'Asia/Kolkata')::date from public.profile_badges b
    where b.user_id = p_artist_id and b.badge = 'verified' and b.revoked_at is null
      and public.sponsorship_artist_eligible(p_artist_id)
      and exists (select 1 from public.tracks t
                   where t.uploader_id = p_artist_id and public.sponsorship_song_live(t.id)
                     and public.sponsorship_offers(t.id, t.media_kind) is not null));
end $$;
comment on function public.sponsor_artist_verified_on(uuid) is
  'The day an artist got the Verified badge, for a sponsor with premium. Never widen it to other badges: their dates give away the order of First 100.';

revoke execute on function public.sponsor_artist_verified_on(uuid) from public, anon, authenticated, service_role;
grant execute on function public.sponsor_artist_verified_on(uuid) to authenticated;

commit;
