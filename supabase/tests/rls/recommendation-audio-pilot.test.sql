-- Local disposable database only. Run after migration replay and auth trigger
-- removal, before the CI harness grants blanket access to app roles.
\set ON_ERROR_STOP on
begin;
create function pg_temp.assert(label text, passed boolean) returns void
language plpgsql as $$
begin
  if passed is distinct from true then raise exception 'FAIL: %',label; end if;
  raise notice 'PASS: %',label;
end $$;
create function pg_temp.denied(stmt text) returns boolean language plpgsql as $$
begin
  execute stmt;
  return false;
exception when insufficient_privilege or check_violation or invalid_parameter_value then
  return true;
end $$;

-- Assert actual ACLs before any harness overrides.
select pg_temp.assert('client and worker cannot read embeddings or dispatch state',
  not exists(select 1 from unnest(array['anon','authenticated','service_role','recommendation_worker']) r
    where has_table_privilege(r,'public.track_embeddings','SELECT')
       or has_table_privilege(r,'public.rec_settings','SELECT')
       or has_table_privilege(r,'public.rec_dispatch_state','SELECT')));
select pg_temp.assert('clients cannot execute worker RPCs',
  not exists(select 1 from unnest(array['anon','authenticated','service_role']) r
    cross join unnest(array['public.rec_claim_tracks(uuid[])','public.rec_finish_track(uuid,uuid,extensions.vector,text)',
      'public.rec_track_status(uuid)','public.rec_similar_tracks(uuid,integer)']) f
    where has_function_privilege(r,f,'EXECUTE')));
select pg_temp.assert('only service_role can execute serving/service RPCs',
  not exists(select 1 from unnest(array['anon','authenticated','recommendation_worker']) r
    cross join unnest(array['public.recommend_tracks(uuid,integer)','public.rec_service_track_status(uuid)',
      'public.rec_service_claim_track(uuid)','public.rec_service_finish_track(uuid,uuid,extensions.vector,text)']) f
    where has_function_privilege(r,f,'EXECUTE'))
  and not exists(select 1 from unnest(array['public.recommend_tracks(uuid,integer)','public.rec_service_track_status(uuid)',
      'public.rec_service_claim_track(uuid)','public.rec_service_finish_track(uuid,uuid,extensions.vector,text)']) f
    where not has_function_privilege('service_role',f,'EXECUTE')));
select pg_temp.assert('no API or worker role can execute internal eligibility or dispatch helpers',
  not exists(select 1 from unnest(array['anon','authenticated','service_role','recommendation_worker']) r
    cross join unnest(array['public.rec_eligible_tracks()','public.rec_dispatch_try(uuid)',
      'public.rec_dispatch_on_upload()','public.rec_catchup_dispatch(integer)']) f
    where has_function_privilege(r,f,'EXECUTE')));

-- All UUIDs, users, URLs and vectors below are synthetic.
insert into auth.users(id,email) values ('00000000-0000-4000-8000-000000000001','rec-fixture@example.test');
insert into public.profiles(id,username) values ('00000000-0000-4000-8000-000000000001','rec_fixture');
insert into public.tracks(id,uploader_id,title,media_kind,audio_url,duration_seconds)
select ('00000000-0000-4000-8000-00000000001'||i)::uuid,
 '00000000-0000-4000-8000-000000000001','Synthetic track '||i,'audio',
 'https://exampleproject.supabase.co/storage/v1/object/public/tracks-media/00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-00000000001'||i||'/audio.mp3',60
from generate_series(1,4) i;
-- A and B approved/published; C approved/unpublished; D published/unapproved.
insert into public.posts(id,author_id,kind,track_id)
select ('00000000-0000-4000-8000-00000000002'||i)::uuid,
 '00000000-0000-4000-8000-000000000001','upload',
 ('00000000-0000-4000-8000-00000000001'||i)::uuid
from unnest(array[1,2,4]) i;
\set a '00000000-0000-4000-8000-000000000011'
\set b '00000000-0000-4000-8000-000000000012'
\set c '00000000-0000-4000-8000-000000000013'
\set d '00000000-0000-4000-8000-000000000014'

set local role recommendation_worker;
select pg_temp.assert('disabled by default',public.rec_track_status(:'a')='not_eligible');
reset role;
update public.rec_settings set enabled=true,
 media_base='https://exampleproject.supabase.co/storage/v1/object/public/tracks-media/',
 approved_track_ids=array[:'a',:'b',:'c']::uuid[];
set local role recommendation_worker;
select pg_temp.assert('cannot read table',pg_temp.denied('select * from public.track_embeddings'));
select pg_temp.assert('unpublished excluded',public.rec_track_status(:'c')='not_eligible');
select pg_temp.assert('unapproved excluded',public.rec_track_status(:'d')='not_eligible');
select pg_temp.assert('no embedding yet',public.rec_track_status(:'a')='not_ready');
select lease_token::text as token_a from public.rec_claim_tracks(array[:'a']::uuid[]) \gset
select lease_token::text as token_b from public.rec_claim_tracks(array[:'b']::uuid[]) \gset
select pg_temp.assert('active lease not duplicated', (select count(*)=0 from public.rec_claim_tracks(array[:'a']::uuid[])));
select pg_temp.assert('processing status',public.rec_track_status(:'a')='processing');
select pg_temp.assert('wrong size rejected',pg_temp.denied(format(
 'select public.rec_finish_track(%L,%L,%L::extensions.vector)',:'a',:'token_a','[1,0]')));
select pg_temp.assert('wrong token rejected',not public.rec_finish_track(:'a','00000000-0000-4000-8000-000000000099',
 array_prepend(1.0::real,array_fill(0.0::real,array[521]))::extensions.vector));
select pg_temp.assert('valid result accepted',public.rec_finish_track(:'a',:'token_a',
 array_prepend(1.0::real,array_fill(0.0::real,array[521]))::extensions.vector));
select pg_temp.assert('successful processing not repeated',(select count(*)=0 from public.rec_claim_tracks(array[:'a']::uuid[])));
reset role;
-- Remove B's upload while processing, then publish it again with a new post UUID.
delete from public.posts where track_id=:'b';
select pg_temp.assert('unpublish deletes lease',not exists(select 1 from public.track_embeddings where track_id=:'b'));
insert into public.posts(id,author_id,kind,track_id) values
 ('00000000-0000-4000-8000-000000000032','00000000-0000-4000-8000-000000000001','upload',:'b');
set local role recommendation_worker;
select lease_token::text as new_token_b from public.rec_claim_tracks(array[:'b']::uuid[]) \gset
select pg_temp.assert('stale lease cannot complete',not public.rec_finish_track(:'b',:'token_b',
 array_prepend(1.0::real,array_fill(0.0::real,array[521]))::extensions.vector));
select pg_temp.assert('fresh lease succeeds',public.rec_finish_track(:'b',:'new_token_b',
 array_prepend(1.0::real,array_fill(0.0::real,array[521]))::extensions.vector));
select pg_temp.assert('exact ranking, no self-match, current post UUID',
 (select count(*)=1 and bool_and(track_id=:'b' and post_id='00000000-0000-4000-8000-000000000032' and abs(similarity-1)<0.000001)
  from public.rec_similar_tracks(:'a',50)));
reset role;
delete from public.posts where track_id=:'b';
select pg_temp.assert('unpublish removes completed embedding',not exists(select 1 from public.track_embeddings where track_id=:'b'));
set local role recommendation_worker;
select pg_temp.assert('unpublished absent from recommendations',(select count(*)=0 from public.rec_similar_tracks(:'a',50)));
reset role;

-- 20261228000000: media.* filename, allow_all_tracks, >3 batch claim, service_role RPCs, dispatch trigger.
insert into public.tracks(id,uploader_id,title,media_kind,audio_url,duration_seconds)
select ('00000000-0000-4000-8000-00000000001'||i)::uuid,
 '00000000-0000-4000-8000-000000000001','Synthetic media track '||i,'audio',
 'https://exampleproject.supabase.co/storage/v1/object/public/tracks-media/00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-00000000001'||i||'/media.mp3',60
from generate_series(5,8) i;
insert into public.posts(id,author_id,kind,track_id)
select ('00000000-0000-4000-8000-00000000002'||i)::uuid,
 '00000000-0000-4000-8000-000000000001','upload',
 ('00000000-0000-4000-8000-00000000001'||i)::uuid
from generate_series(5,8) i;
\set e '00000000-0000-4000-8000-000000000015'
\set f '00000000-0000-4000-8000-000000000016'
\set g '00000000-0000-4000-8000-000000000017'
\set h '00000000-0000-4000-8000-000000000018'

update public.rec_settings set allow_all_tracks = true;
select pg_temp.assert('allow_all_tracks includes unapproved and media.* tracks',
  (select count(*) = 5 from public.rec_eligible_tracks() where track_id in (:'d',:'e',:'f',:'g',:'h')));
set local role recommendation_worker;
select pg_temp.assert('batch claim accepts more than 3 tracks',
  (select count(*) = 4 from public.rec_claim_tracks(array[:'d',:'e',:'f',:'g']::uuid[])));
reset role;

set local role service_role;
select lease_token::text as token_h from public.rec_service_claim_track(:'h') \gset
select pg_temp.assert('service_role finish succeeds',
  public.rec_service_finish_track(:'h',:'token_h',
    array_prepend(1.0::real,array_fill(0.0::real,array[521]))::extensions.vector));
select pg_temp.assert('service_role status reports succeeded',
  public.rec_service_track_status(:'h') = 'succeeded');
select pg_temp.assert('recommend_tracks returns ranked match for service_role',
  (select count(*) = 1 and bool_and(track_id = :'h' and post_id = '00000000-0000-4000-8000-000000000028' and abs(similarity - 1) < 0.000001)
     from public.recommend_tracks(:'a', 10)));
reset role;

select pg_temp.assert('dispatch returns no_vault cleanly without blocking',
  public.rec_dispatch_try(:'e') in ('already_handled','no_vault'));
select pg_temp.assert('catchup runs cleanly without vault',
  public.rec_catchup_dispatch(5) = 0);
select pg_temp.assert('upload trigger is installed on public.posts',
  exists(select 1 from pg_trigger where tgrelid = 'public.posts'::regclass
    and tgname = 'trg_posts_rec_dispatch' and not tgisinternal));
rollback;
