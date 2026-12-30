-- Removes the FOR UPDATE lock on public.tracks from rec_drop_unpublished_embedding()
-- to avoid deadlocks with reposts during post deletes/updates. Finish and serve RPCs
-- already re-check track eligibility, so this row lock is not needed.
begin;

create or replace function public.rec_drop_unpublished_embedding()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.kind='upload' and old.track_id is not null then
    if not exists(
      select 1 from public.posts p join public.tracks t on t.id=p.track_id
      where p.track_id=old.track_id and p.kind='upload' and p.author_id=t.uploader_id
    ) then
      delete from public.track_embeddings x where x.track_id=old.track_id;
    end if;
  end if;
  return null;
end $$;

revoke all on function public.rec_drop_unpublished_embedding() from public,anon,authenticated,service_role;

commit;
