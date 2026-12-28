begin;

create or replace function public.rec_eligible_tracks()
returns table(track_id uuid, post_id uuid, media_url text, duration_seconds integer)
language sql stable security definer set search_path = '' as $$
  select t.id,p.id,t.audio_url,t.duration_seconds
  from public.tracks t
  cross join public.rec_settings cfg
  cross join lateral (
    select p0.id from public.posts p0
    where p0.track_id=t.id and p0.author_id=t.uploader_id and p0.kind='upload'
    order by p0.created_at,p0.id limit 1
  ) p
  where cfg.enabled and t.id=any(cfg.approved_track_ids)
    and t.media_kind='audio' and t.taken_down_at is null
    and public.auth_email_confirmed(t.uploader_id)
    and t.duration_seconds between 1 and 600
    and starts_with(t.audio_url,cfg.media_base||t.uploader_id::text||'/'||t.id::text||'/')
    and substring(t.audio_url from length(cfg.media_base||t.uploader_id::text||'/'||t.id::text||'/')+1)
      ~ '^(audio|media)([.][a-zA-Z0-9]+){1,3}$'
$$;

revoke all on function public.rec_eligible_tracks() from public,anon,authenticated,service_role;

commit;
