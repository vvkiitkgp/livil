-- PROPOSAL: manual, audio-only recommender pilot. Disabled until the authorised
-- production maintainer explicitly configures the storage origin and approved track IDs.
-- No callbacks, scheduled jobs or production credentials. Do not apply without review.
begin;

create schema if not exists extensions;
create extension if not exists vector with schema extensions;

create table public.rec_settings (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  media_base text check (media_base ~ '^https://[a-z0-9]+[.]supabase[.]co/storage/v1/object/public/tracks-media/$'),
  approved_track_ids uuid[] not null default '{}'::uuid[],
  check (not enabled or media_base is not null)
);
insert into public.rec_settings(singleton) values (true);

create table public.track_embeddings (
  track_id uuid not null references public.tracks(id) on delete cascade,
  model_version text not null check (model_version = 'clap-probe-v1'),
  status text not null check (status in ('processing','succeeded','failed')),
  embedding extensions.vector(522),
  error_code text check (error_code in ('download_failed','unsupported_media','resource_limit','inference_failed','invalid_embedding')),
  lease_token uuid,
  lease_expires_at timestamptz,
  attempts integer not null check (attempts between 1 and 2),
  updated_at timestamptz not null default now(),
  primary key(track_id,model_version),
  check (
    (status='processing' and embedding is null and error_code is null and lease_token is not null and lease_expires_at is not null)
    or (status='succeeded' and embedding is not null and error_code is null and lease_token is null and lease_expires_at is null)
    or (status='failed' and embedding is null and error_code is not null and lease_token is null and lease_expires_at is null)
  ),
  check (embedding is null or abs(1.0 + (embedding OPERATOR(extensions.<#>) embedding)) <= 0.001)
);
alter table public.rec_settings enable row level security;
alter table public.track_embeddings enable row level security;
-- No client-facing policies: these objects are server-only. Even the service role is
-- not needed for this pilot. The owner administers settings, the worker calls RPCs.
revoke all on public.rec_settings, public.track_embeddings from public, anon, authenticated, service_role;
do $$ begin
  if not exists (select 1 from pg_catalog.pg_roles where rolname='recommendation_worker') then
    create role recommendation_worker nologin nosuperuser nocreatedb nocreaterole noinherit noreplication nobypassrls;
  else
    raise exception 'recommendation_worker already exists; stop for manual access review';
  end if;
end $$;
revoke all on public.rec_settings, public.track_embeddings from recommendation_worker;
grant usage on schema public, extensions to recommendation_worker;

-- SECURITY DEFINER functions use a fixed empty search_path, qualified objects,
-- explicit grants, and an additional role check for exposed calls.
create function public.rec_require_worker() returns void
language plpgsql stable security invoker set search_path = '' as $$
begin
  if session_user <> 'recommendation_worker'
     and current_setting('role', true) is distinct from 'recommendation_worker' then
    raise exception 'recommendation worker required' using errcode='42501';
  end if;
end $$;

-- Internal eligibility: one canonical upload post per track. Scope intentionally
-- restricted to the approved manual audio pilot; not the entire live catalogue.
create function public.rec_eligible_tracks()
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
      ~ '^audio([.][a-zA-Z0-9]+){1,3}$'
$$;

-- Caller must explicitly supply 1-3 track IDs. Only owner-approved IDs are
-- eligible. A crashed job may be reclaimed once after its lease expires.
create function public.rec_claim_tracks(p_track_ids uuid[])
returns table(track_id uuid, media_url text, duration_seconds integer, lease_token uuid)
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  perform public.rec_require_worker();
  if p_track_ids is null or cardinality(p_track_ids) not between 1 and 3 or array_position(p_track_ids,null) is not null then
    raise exception 'supply one to three track IDs' using errcode='22023';
  end if;
  for r in
    select t.id,e.media_url,e.duration_seconds
    from public.tracks t join public.rec_eligible_tracks() e on e.track_id=t.id
    where t.id=any(p_track_ids)
    order by t.id for update of t skip locked
  loop
    -- Re-read after acquiring the parent lock; publication may have changed.
    if not exists(select 1 from public.rec_eligible_tracks() e where e.track_id=r.id and e.media_url=r.media_url) then
      continue;
    end if;
    return query
    insert into public.track_embeddings as x
      (track_id,model_version,status,lease_token,lease_expires_at,attempts)
    values(r.id,'clap-probe-v1','processing',pg_catalog.gen_random_uuid(),clock_timestamp()+interval '15 minutes',1)
    on conflict on constraint track_embeddings_pkey do update
      set lease_token=excluded.lease_token,lease_expires_at=excluded.lease_expires_at,
          attempts=x.attempts+1,updated_at=clock_timestamp()
      where x.status='processing' and x.lease_expires_at<=clock_timestamp() and x.attempts<2
    returning x.track_id,r.media_url,r.duration_seconds,x.lease_token;
  end loop;
end $$;

-- Lock the same parent row as claim/cleanup, recheck eligibility and accept only
-- the still-current lease. A deleted/re-published track cannot accept an old result.
create function public.rec_finish_track(
  p_track_id uuid,p_lease_token uuid,p_embedding extensions.vector default null,p_error_code text default null
) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform public.rec_require_worker();
  if (p_embedding is null)=(p_error_code is null) then
    raise exception 'provide exactly one of embedding or error code' using errcode='22023';
  end if;
  if p_embedding is not null and extensions.vector_dims(p_embedding)<>522 then
    raise exception 'embedding must have 522 dimensions' using errcode='22023';
  end if;
  perform t.id from public.tracks t where t.id=p_track_id for update;
  if not found or not exists(select 1 from public.rec_eligible_tracks() e where e.track_id=p_track_id) then return false; end if;
  update public.track_embeddings x
    set status=case when p_embedding is null then 'failed' else 'succeeded' end,
        embedding=p_embedding,error_code=p_error_code,
        lease_token=null,lease_expires_at=null,updated_at=clock_timestamp()
    where x.track_id=p_track_id and x.model_version='clap-probe-v1'
      and x.status='processing' and x.lease_token=p_lease_token and x.lease_expires_at>clock_timestamp();
  return found;
end $$;

create function public.rec_track_status(p_track_id uuid)
returns text language plpgsql stable security definer set search_path = '' as $$
declare s text;
begin
  perform public.rec_require_worker();
  if not exists(select 1 from public.rec_eligible_tracks() e where e.track_id=p_track_id) then return 'not_eligible'; end if;
  select case when x.status='processing' and x.lease_expires_at<=now() then 'expired' else x.status end
    into s from public.track_embeddings x where x.track_id=p_track_id and x.model_version='clap-probe-v1';
  return coalesce(s,'not_ready');
end $$;

-- Worker-only candidate generation, NOT viewer-authorised output.
-- The future Edge Function MUST first check the seed with the caller's JWT and
-- then re-query candidate upload posts/tracks under that JWT, rejecting hidden
-- content and restoring ranking order before responding to a client.
create function public.rec_similar_tracks(p_track_id uuid,p_limit integer default 50)
returns table(track_id uuid,post_id uuid,similarity double precision)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.rec_require_worker();
  return query
    select c.track_id,e.post_id,1-(c.embedding OPERATOR(extensions.<=>) s.embedding)
    from public.track_embeddings s
    join public.track_embeddings c on c.model_version=s.model_version and c.track_id<>s.track_id and c.status='succeeded'
    join public.rec_eligible_tracks() e on e.track_id=c.track_id
    where s.track_id=p_track_id and s.model_version='clap-probe-v1' and s.status='succeeded'
      and exists(select 1 from public.rec_eligible_tracks() a where a.track_id=p_track_id)
    order by c.embedding OPERATOR(extensions.<=>) s.embedding,c.track_id
    limit least(greatest(coalesce(p_limit,50),1),100);
end $$;

-- Invalidate when the last genuine upload disappears. Lock ordering serialises
-- cleanup with worker writes; the track FK also covers physical track deletion.
create function public.rec_drop_unpublished_embedding()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.kind='upload' and old.track_id is not null then
    perform t.id from public.tracks t where t.id=old.track_id for update;
    if found and not exists(
      select 1 from public.posts p join public.tracks t on t.id=p.track_id
      where p.track_id=old.track_id and p.kind='upload' and p.author_id=t.uploader_id
    ) then
      delete from public.track_embeddings x where x.track_id=old.track_id;
    end if;
  end if;
  return null;
end $$;
create trigger trg_rec_unpublish after delete or update of kind,track_id,author_id on public.posts
for each row execute function public.rec_drop_unpublished_embedding();

create function public.rec_drop_takedown_embedding()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.track_embeddings x where x.track_id=new.id;
  return null;
end $$;
create trigger trg_rec_takedown after update of taken_down_at on public.tracks
for each row when (new.taken_down_at is not null and old.taken_down_at is distinct from new.taken_down_at)
execute function public.rec_drop_takedown_embedding();

revoke all on function public.rec_require_worker() from public,anon,authenticated,service_role;
revoke all on function public.rec_eligible_tracks() from public,anon,authenticated,service_role;
revoke all on function public.rec_claim_tracks(uuid[]) from public,anon,authenticated,service_role;
revoke all on function public.rec_finish_track(uuid,uuid,extensions.vector,text) from public,anon,authenticated,service_role;
revoke all on function public.rec_track_status(uuid) from public,anon,authenticated,service_role;
revoke all on function public.rec_similar_tracks(uuid,integer) from public,anon,authenticated,service_role;
revoke all on function public.rec_drop_unpublished_embedding() from public,anon,authenticated,service_role;
revoke all on function public.rec_drop_takedown_embedding() from public,anon,authenticated,service_role;
grant execute on function public.rec_claim_tracks(uuid[]),public.rec_finish_track(uuid,uuid,extensions.vector,text),
public.rec_track_status(uuid),public.rec_similar_tracks(uuid,integer) to recommendation_worker;
commit;
