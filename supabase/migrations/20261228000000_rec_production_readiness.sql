-- Production-readiness updates following 20261227000000 / 20261227010000:
-- 1. Opt-in catalog mode (allow_all_tracks, default false) and 1-100 batch claim cap.
-- 2. service_role-only serving and ingestion RPCs (track_embeddings stays deny-all).
-- 3. Non-blocking AFTER INSERT trigger on public.posts (kind = 'upload') modeled on
--    20261117000000_transcode_dispatch_on_upload.sql, using pg_net + Vault secret
--    `rec_process_track_ingest_key`, plus a 10-minute pg_cron catch-up job.
--
-- Disabled until an operator sets rec_settings.enabled = true, configures media_base,
-- adds Vault secret `rec_process_track_ingest_key`, and sets EMBEDDING_MODE on the
-- `process-track` Edge Function (default: off).
begin;

-- ── 1. Settings & eligibility ───────────────────────────────────────────────
alter table public.rec_settings
  add column if not exists allow_all_tracks boolean not null default false;

create or replace function public.rec_eligible_tracks()
returns table(track_id uuid, post_id uuid, media_url text, duration_seconds integer)
language sql stable security definer set search_path = '' as $$
  select t.id, p.id, t.audio_url, t.duration_seconds
  from public.tracks t
  cross join public.rec_settings cfg
  cross join lateral (
    select p0.id from public.posts p0
    where p0.track_id = t.id and p0.author_id = t.uploader_id and p0.kind = 'upload'
    order by p0.created_at, p0.id limit 1
  ) p
  where cfg.enabled
    and (cfg.allow_all_tracks or t.id = any(cfg.approved_track_ids))
    and t.media_kind = 'audio'
    and t.taken_down_at is null
    and public.auth_email_confirmed(t.uploader_id)
    and t.duration_seconds between 1 and 600
    and starts_with(t.audio_url, cfg.media_base || t.uploader_id::text || '/' || t.id::text || '/')
    and substring(t.audio_url from length(cfg.media_base || t.uploader_id::text || '/' || t.id::text || '/') + 1)
      ~ '^(audio|media)([.][a-zA-Z0-9]+){1,3}$'
$$;
revoke all on function public.rec_eligible_tracks()
  from public, anon, authenticated, service_role, recommendation_worker;

-- Lift the manual pilot cap from 3 to 100 tracks per batch.
create or replace function public.rec_claim_tracks(p_track_ids uuid[])
returns table(track_id uuid, media_url text, duration_seconds integer, lease_token uuid)
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  perform public.rec_require_worker();
  if p_track_ids is null or cardinality(p_track_ids) not between 1 and 100 or array_position(p_track_ids, null) is not null then
    raise exception 'supply one to 100 track IDs' using errcode = '22023';
  end if;
  for r in
    select t.id, e.media_url, e.duration_seconds
    from public.tracks t join public.rec_eligible_tracks() e on e.track_id = t.id
    where t.id = any(p_track_ids)
    order by t.id for update of t skip locked
  loop
    if not exists(select 1 from public.rec_eligible_tracks() e where e.track_id = r.id and e.media_url = r.media_url) then
      continue;
    end if;
    return query
    insert into public.track_embeddings as x
      (track_id, model_version, status, lease_token, lease_expires_at, attempts)
    values(r.id, 'clap-probe-v1', 'processing', pg_catalog.gen_random_uuid(), clock_timestamp() + interval '15 minutes', 1)
    on conflict on constraint track_embeddings_pkey do update
      set lease_token = excluded.lease_token,
          lease_expires_at = excluded.lease_expires_at,
          attempts = x.attempts + 1,
          updated_at = clock_timestamp()
      where x.status = 'processing' and x.lease_expires_at <= clock_timestamp() and x.attempts < 2
    returning x.track_id, r.media_url, r.duration_seconds, x.lease_token;
  end loop;
end $$;
revoke all on function public.rec_claim_tracks(uuid[])
  from public, anon, authenticated, service_role;
grant execute on function public.rec_claim_tracks(uuid[])
  to recommendation_worker;

-- ── 2. service_role serving & ingestion RPCs ────────────────────────────────
-- Candidate generation only; the `recommendations` Edge Function MUST verify a
-- signed-in user JWT and re-query tracks and posts under that JWT before returning.
create or replace function public.recommend_tracks(
  p_track_id uuid,
  p_limit integer default 10
)
returns table (
  track_id uuid,
  post_id uuid,
  similarity double precision
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.track_id,
    e.post_id,
    1 - (c.embedding operator(extensions.<=>) s.embedding) as similarity
  from public.track_embeddings s
  join public.track_embeddings c
    on c.model_version = s.model_version
   and c.track_id <> s.track_id
   and c.status = 'succeeded'
  join public.rec_eligible_tracks() e
    on e.track_id = c.track_id
  where s.track_id = p_track_id
    and s.model_version = 'clap-probe-v1'
    and s.status = 'succeeded'
    and exists (
      select 1
      from public.rec_eligible_tracks() a
      where a.track_id = p_track_id
    )
  order by c.embedding operator(extensions.<=>) s.embedding, c.track_id
  limit least(greatest(coalesce(p_limit, 10), 1), 50);
$$;

create or replace function public.rec_service_track_status(p_track_id uuid)
returns text
language plpgsql stable security definer set search_path = '' as $$
declare s text;
begin
  if not exists(select 1 from public.rec_eligible_tracks() e where e.track_id = p_track_id) then
    return 'not_eligible';
  end if;
  select case when x.status = 'processing' and x.lease_expires_at <= now() then 'expired' else x.status end
    into s
    from public.track_embeddings x
   where x.track_id = p_track_id and x.model_version = 'clap-probe-v1';
  return coalesce(s, 'not_ready');
end $$;

create or replace function public.rec_service_claim_track(p_track_id uuid)
returns table(track_id uuid, media_url text, duration_seconds integer, lease_token uuid)
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if p_track_id is null then
    raise exception 'track_id required' using errcode = '22023';
  end if;
  select t.id, e.media_url, e.duration_seconds
    into r
    from public.tracks t join public.rec_eligible_tracks() e on e.track_id = t.id
   where t.id = p_track_id
     for update of t skip locked;
  if not found then
    return;
  end if;
  if not exists(select 1 from public.rec_eligible_tracks() e where e.track_id = r.id and e.media_url = r.media_url) then
    return;
  end if;
  return query
  insert into public.track_embeddings as x
    (track_id, model_version, status, lease_token, lease_expires_at, attempts)
  values(r.id, 'clap-probe-v1', 'processing', pg_catalog.gen_random_uuid(), clock_timestamp() + interval '15 minutes', 1)
  on conflict on constraint track_embeddings_pkey do update
    set lease_token = excluded.lease_token,
        lease_expires_at = excluded.lease_expires_at,
        attempts = x.attempts + 1,
        updated_at = clock_timestamp()
    where x.status = 'processing' and x.lease_expires_at <= clock_timestamp() and x.attempts < 2
  returning x.track_id, r.media_url, r.duration_seconds, x.lease_token;
end $$;

create or replace function public.rec_service_finish_track(
  p_track_id uuid,
  p_lease_token uuid,
  p_embedding extensions.vector default null,
  p_error_code text default null
)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if (p_embedding is null) = (p_error_code is null) then
    raise exception 'provide exactly one of embedding or error code' using errcode = '22023';
  end if;
  if p_embedding is not null and extensions.vector_dims(p_embedding) <> 522 then
    raise exception 'embedding must have 522 dimensions' using errcode = '22023';
  end if;
  perform t.id from public.tracks t where t.id = p_track_id for update;
  if not found or not exists(select 1 from public.rec_eligible_tracks() e where e.track_id = p_track_id) then
    return false;
  end if;
  update public.track_embeddings x
     set status = case when p_embedding is null then 'failed' else 'succeeded' end,
         embedding = p_embedding,
         error_code = p_error_code,
         lease_token = null,
         lease_expires_at = null,
         updated_at = clock_timestamp()
   where x.track_id = p_track_id
     and x.model_version = 'clap-probe-v1'
     and x.status = 'processing'
     and x.lease_token = p_lease_token
     and x.lease_expires_at > clock_timestamp();
  return found;
end $$;

revoke all on function public.recommend_tracks(uuid, integer)
  from public, anon, authenticated, recommendation_worker;
revoke all on function public.rec_service_track_status(uuid)
  from public, anon, authenticated, recommendation_worker;
revoke all on function public.rec_service_claim_track(uuid)
  from public, anon, authenticated, recommendation_worker;
revoke all on function public.rec_service_finish_track(uuid, uuid, extensions.vector, text)
  from public, anon, authenticated, recommendation_worker;

grant execute on function
  public.recommend_tracks(uuid, integer),
  public.rec_service_track_status(uuid),
  public.rec_service_claim_track(uuid),
  public.rec_service_finish_track(uuid, uuid, extensions.vector, text)
  to service_role;

-- ── 3. Auto-embedding dispatch on upload + catch-up ─────────────────────────
create table if not exists public.rec_dispatch_state (
  id                integer primary key default 1 check (id = 1),
  window_started_at timestamptz,
  window_count      integer not null default 0 check (window_count >= 0),
  pending           boolean not null default false,
  pending_since     timestamptz,
  dispatches        bigint not null default 0
);
comment on table public.rec_dispatch_state is
  'One row. Burst cap (10 calls/minute) for automatic process-track dispatch on '
  'public.posts upload inserts. Server-only: no client or service_role grant.';
alter table public.rec_dispatch_state enable row level security;
revoke all on public.rec_dispatch_state
  from public, anon, authenticated, service_role, recommendation_worker;
insert into public.rec_dispatch_state (id) values (1) on conflict (id) do nothing;

create or replace function public.rec_dispatch_try(p_track_id uuid)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_token      text;
  v_media_base text;
  v_enabled    boolean;
  v_url        text;
  v_claimed    boolean;
begin
  if p_track_id is null then
    return 'not_eligible';
  end if;

  select cfg.enabled, cfg.media_base
    into v_enabled, v_media_base
    from public.rec_settings cfg
   where cfg.singleton;

  if not coalesce(v_enabled, false) or v_media_base is null then
    return 'disabled';
  end if;

  if not exists (select 1 from public.rec_eligible_tracks() e where e.track_id = p_track_id) then
    return 'not_eligible';
  end if;

  if exists (
    select 1
      from public.track_embeddings x
     where x.track_id = p_track_id
       and x.model_version = 'clap-probe-v1'
       and (
         x.status in ('succeeded', 'failed')
         or (x.status = 'processing' and x.lease_expires_at > clock_timestamp())
       )
  ) then
    return 'already_handled';
  end if;

  if pg_catalog.to_regclass('vault.decrypted_secrets') is null then
    return 'no_vault';
  end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1'
     into v_token
    using 'rec_process_track_ingest_key';
  if v_token is null or pg_catalog.btrim(v_token) = '' then
    return 'no_token';
  end if;

  if pg_catalog.to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then
    return 'no_pg_net';
  end if;

  -- Burst cap: max 10 immediate dispatches per 60-second window.
  update public.rec_dispatch_state
     set window_started_at = case
           when window_started_at is null or window_started_at <= clock_timestamp() - interval '60 seconds'
             then clock_timestamp()
           else window_started_at
         end,
         window_count = case
           when window_started_at is null or window_started_at <= clock_timestamp() - interval '60 seconds'
             then 1
           else window_count + 1
         end,
         dispatches = dispatches + 1
   where id = 1
     and (
       window_started_at is null
       or window_started_at <= clock_timestamp() - interval '60 seconds'
       or window_count < 10
     )
  returning true into v_claimed;

  if v_claimed is null then
    update public.rec_dispatch_state
       set pending = true, pending_since = coalesce(pending_since, clock_timestamp())
     where id = 1;
    if not found then
      return 'no_state';
    end if;
    return 'deferred';
  end if;

  v_url := pg_catalog.regexp_replace(
    v_media_base,
    '/storage/v1/object/public/tracks-media/$',
    '/functions/v1/process-track'
  );

  perform net.http_post(
    url := v_url,
    body := pg_catalog.jsonb_build_object('track_id', p_track_id),
    params := '{}'::jsonb,
    headers := pg_catalog.jsonb_build_object(
      'X-Ingest-Key', pg_catalog.btrim(v_token),
      'Content-Type', 'application/json'
    ),
    timeout_milliseconds := 10000
  );

  return 'sent';
end;
$$;

create or replace function public.rec_dispatch_on_upload()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    if new.track_id is not null then
      perform public.rec_dispatch_try(new.track_id);
    end if;
  exception when others then
    -- An upload is never blocked by recommendation plumbing.
    raise warning 'rec_dispatch_on_upload: % (post %)', sqlerrm, new.id;
  end;
  return new;
end;
$$;

create or replace function public.rec_catchup_dispatch(p_batch_limit integer default 5)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_row      record;
  v_sent     integer := 0;
  v_result   text;
  v_deferred boolean := false;
begin
  if not exists (select 1 from public.rec_settings cfg where cfg.singleton and cfg.enabled) then
    return 0;
  end if;

  for v_row in
    select e.track_id
      from public.rec_eligible_tracks() e
      left join public.track_embeddings x
        on x.track_id = e.track_id
       and x.model_version = 'clap-probe-v1'
     where x.track_id is null
        or (x.status = 'processing' and x.lease_expires_at <= clock_timestamp() and x.attempts < 2)
     order by (x.track_id is not null), e.track_id
     limit least(greatest(coalesce(p_batch_limit, 5), 1), 10)
  loop
    v_result := public.rec_dispatch_try(v_row.track_id);
    if v_result = 'sent' then
      v_sent := v_sent + 1;
    elsif v_result = 'deferred' then
      v_deferred := true;
      exit;
    elsif v_result in ('disabled', 'no_vault', 'no_token', 'no_pg_net') then
      exit;
    end if;
  end loop;

  if not v_deferred then
    update public.rec_dispatch_state
       set pending = false, pending_since = null
     where id = 1 and pending;
  end if;

  return v_sent;
end;
$$;

revoke all on function public.rec_dispatch_try(uuid)
  from public, anon, authenticated, service_role, recommendation_worker;
revoke all on function public.rec_dispatch_on_upload()
  from public, anon, authenticated, service_role, recommendation_worker;
revoke all on function public.rec_catchup_dispatch(integer)
  from public, anon, authenticated, service_role, recommendation_worker;

drop trigger if exists trg_posts_rec_dispatch on public.posts;
create trigger trg_posts_rec_dispatch
  after insert on public.posts
  for each row
  when (new.kind = 'upload')
  execute function public.rec_dispatch_on_upload();

do $$
begin
  if pg_catalog.to_regprocedure('cron.schedule(text,text,text)') is null then
    raise notice 'pg_cron is not installed — rec-embedding-catchup was NOT scheduled';
    return;
  end if;
  perform cron.schedule(
    'rec-embedding-catchup',
    '*/10 * * * *',
    'select public.rec_catchup_dispatch(5)'
  );
end $$;

commit;
