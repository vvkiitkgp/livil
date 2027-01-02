-- Sponsorships (ADR-0039): two people acting at the same second, on real connections.
-- Commits its fixtures, so give it a throwaway copy of the database:
--
--     createdb -T postgres races
--     psql -d races -v conn="host=localhost user=postgres password=postgres dbname=races" \
--          -f supabase/tests/sponsorships/races.test.sql

\set ON_ERROR_STOP on
\set QUIET on
create extension if not exists dblink with schema extensions;
begin;
\ir fixtures.sql
commit;
-- A test that waits on itself fails instead of hanging.
set statement_timeout = '60s';
\o /dev/null
select extensions.dblink_connect('s' || n, :'conn') from generate_series(1, 8) n;

create function sptest.take(p_conn text) returns text language plpgsql as $$
declare v text; x text;
begin
  for x in select r from extensions.dblink_get_result(p_conn) t (r text) loop v := x; end loop;
  perform * from extensions.dblink_get_result(p_conn) t (r text);
  return v;
end $$;

-- A finishes its work but has not committed when B starts. Returns "A's result | B's result", and
-- fails unless B really had to wait (or, with p_waits false, really did not).
create function sptest.race(p_a uuid, p_a_sql text, p_b uuid, p_b_sql text, p_waits boolean default true,
  p_a_role text default 'authenticated', p_b_role text default 'authenticated') returns text language plpgsql as $$
declare a text; b text; busy integer;
begin
  perform extensions.dblink_exec('s1', 'begin');
  select r into a from extensions.dblink('s1', format('select sptest.try(%L, %L, %L)', p_a, p_a_sql, p_a_role)) t (r text);
  perform extensions.dblink_send_query('s2', format('select sptest.try(%L, %L, %L)', p_b, p_b_sql, p_b_role));
  perform pg_sleep(0.15);
  busy := extensions.dblink_is_busy('s2');
  perform extensions.dblink_exec('s1', 'commit');
  b := sptest.take('s2');
  if (busy = 1) is distinct from p_waits then raise exception 'FAIL  B % wait (% | %)', case busy when 1 then 'did' else 'did not' end, a, b; end if;
  return regexp_replace(a, '^[0-9a-f-]{36}$', 'id') || ' | ' || regexp_replace(b, '^[0-9a-f-]{36}$', 'id');
end $$;

select sptest.artist('meera') as meera \gset
select sptest.song(:'meera') as song \gset
select sptest.price(:'song', 'cover', 10000), sptest.price(:'song', 'preroll', 0);
select sptest.sponsor('mango', 10000000) as mango \gset
select sptest.sponsor('nimbus', 10000000) as nimbus \gset

-- ── One place, two requests ─────────────────────────────────────────────────
select sptest.sent_and_approved(:'mango', :'song', '{cover}', '{1}') as a, sptest.sent_and_approved(:'nimbus', :'song', '{cover}', '{1}') as b \gset
select sptest.is('two accepts, one place', sptest.race(:'meera', sptest.answer_sql(:'a'), :'meera', sptest.answer_sql(:'b')), ' | slot_taken');
select sptest.is('the other still waits', sptest.states(:'b'), 'pending:1');
insert into public.sponsorship_premiums (user_id, kind, ends_at) values (:'meera', 'artist', now() + interval '1 day');
select sptest.sent_and_approved(:'mango', :'song', '{cover}', '{1}') as c \gset
select sptest.is('two accepts with premium', sptest.race(:'meera', sptest.answer_sql(:'b'), :'meera', sptest.answer_sql(:'c')), ' | ');
select sptest.is('each has its own slot', (select string_agg(slot_no::text, ',' order by slot_no) from public.sponsorship_items where state = 'accepted'), '1,2,3');
delete from public.sponsorship_premiums where user_id = :'meera';

-- ── Accept against cancel and reject ────────────────────────────────────────
select sptest.sent_and_approved(:'mango', :'song', '{cover}', '{2}') as a, sptest.sent_and_approved(:'mango', :'song', '{cover}', '{3}') as b,
       sptest.sent_and_approved(:'mango', :'song', '{cover}', '{4}') as c \gset
\set cancel 'select public.sponsor_cancel_request(%L)'
select sptest.is('accept, then cancel', sptest.race(:'meera', sptest.answer_sql(:'a'), :'mango', format(:'cancel', :'a')), ' | already_answered');
select sptest.is('cancel, then accept', sptest.race(:'mango', format(:'cancel', :'b'), :'meera', sptest.answer_sql(:'b')), ' | already_answered');
select sptest.is('accept, then Livil rejects', sptest.race(:'meera', sptest.answer_sql(:'c'), sptest.ops(), format('select public.sponsorship_ops_review(%L, false, ''x'')', :'c')), ' | already_answered');

-- ── One wallet, one key ─────────────────────────────────────────────────────
select sptest.sponsor('tiny', 10000) as tiny \gset
select sptest.send_sql(:'tiny', :'song', '{cover}', '{10}') as send1, sptest.send_sql(:'tiny', :'song', '{cover}', '{11}') as send2 \gset
select sptest.is('money for one, two sends', sptest.race(:'tiny', :'send1', :'tiny', :'send2'), 'id | not_enough_money');
select sptest.send_sql(:'mango', :'song', '{cover}', '{12}') as twice \gset
select sptest.is('a double tap', sptest.race(:'mango', :'twice', :'mango', :'twice'), 'id | id');
select sptest.is('booked once', (select count(*)::text from public.sponsorship_items where ad_date = public.sponsorship_today() + 12), '1');

-- The price flips on one connection while the other keeps sending for the low total.
create procedure sptest.flip(p_track uuid) language plpgsql as $$
begin
  for n in 1..1500 loop
    update public.sponsorship_prices set price_paise = case when price_paise = 10000 then 9000000 else 10000 end where track_id = p_track and option = 'cover';
    commit;
  end loop;
end $$;
select sptest.sponsor('steady', 1000000000) as steady \gset
select extensions.dblink_send_query('s1', format('call sptest.flip(%L)', :'song'));
do $$
declare v_sql text; v_user uuid := (select user_id from public.sponsor_accounts where company_name = 'Steady'); v_track uuid := (select id from public.tracks limit 1);
  v_day integer; n integer := 0; r text;
begin
  while extensions.dblink_is_busy('s1') = 1 loop
    n := n + 1; v_day := 20 + n % 60;
    v_sql := format('select public.sponsor_send_request(gen_random_uuid(), %L, %L, 10000, ''https://a.example'', %L)', v_track,
      jsonb_build_object('cover', jsonb_build_array(public.sponsorship_today() + v_day)), sptest.file(v_user, 'png'));
    commit;
    r := sptest.try(v_user, v_sql);
    commit;
  end loop;
end $$;
select sptest.take('s1');
select sptest.is('every item costs what the sponsor agreed to', (select count(*)::text from public.sponsorship_items i join public.sponsorship_requests r on r.id = i.request_id
  join public.sponsor_accounts a on a.id = r.sponsor_id where a.company_name = 'Steady' and i.price_paise <> 10000), '0');
select sptest.is('and some were sent', ((select count(*) from public.sponsorship_requests r join public.sponsor_accounts a on a.id = r.sponsor_id where a.company_name = 'Steady') > 5)::text, 'true');
update public.sponsorship_prices set price_paise = 10000 where track_id = :'song' and option = 'cover';

-- ── The job ─────────────────────────────────────────────────────────────────
select sptest.sent_and_approved(:'mango', :'song', '{cover}', '{5}') as a, sptest.sent_and_approved(:'mango', :'song', '{cover}', '{6}') as b \gset
select sptest.age(:'a', 6), sptest.age(:'b', 7);
select sptest.is('the job skips a request being cancelled', (sptest.race(:'mango', format(:'cancel', :'a'), null, 'select public.sponsorship_tick()', false, 'authenticated', 'postgres') ~ '"failed": 0')::text, 'true');
select sptest.is('… which stays cancelled', sptest.states(:'a') || ' / ' || sptest.states(:'b'), 'cancelled:1 / expired:1');
select sptest.sent_and_approved(:'mango', :'song', '{cover}', '{5}') as a \gset
select sptest.age(:'a', 6);
select sptest.is('the job, then a cancel', (sptest.race(null, 'select public.sponsorship_tick()', :'mango', format(:'cancel', :'a'), true, 'postgres') ~ 'already_answered$')::text, 'true');
select sptest.is('two jobs at once', (sptest.race(null, 'select public.sponsorship_tick()', null, 'select public.sponsorship_tick()', false, 'postgres', 'postgres') ~ 'busy')::text, 'true');

-- ── The song goes ───────────────────────────────────────────────────────────
\set drop_post 'delete from public.posts where track_id = %L and kind = ''upload'''
select sptest.sent_and_approved(:'mango', :'song', '{cover}', '{7}') as a, sptest.sent_and_approved(:'mango', :'song', '{cover}', '{8}') as b \gset
select sptest.is('accept, then delete the post', sptest.race(:'meera', sptest.answer_sql(:'a'), null, format(:'drop_post', :'song'), true, 'authenticated', 'postgres'), ' | ok');
select sptest.tick();
select sptest.is('all its dates went back', sptest.states(:'a') || ' / ' || sptest.states(:'b'), 'song_removed:1 / song_removed:1');
insert into public.posts (author_id, kind, track_id) values (:'meera', 'upload', :'song');
select sptest.sent_and_approved(:'mango', :'song', '{cover}', '{7}') as a \gset
select sptest.is('delete the post, then accept', sptest.race(null, format(:'drop_post', :'song'), :'meera', sptest.answer_sql(:'a'), true, 'postgres'), 'ok | song_not_open');
insert into public.posts (author_id, kind, track_id) values (:'meera', 'upload', :'song');
select sptest.send_sql(:'mango', :'song', '{cover}', '{9}') as send1 \gset
select sptest.is('send, then delete the post', sptest.race(:'mango', :'send1', null, format(:'drop_post', :'song'), true, 'authenticated', 'postgres'), 'id | ok');
insert into public.posts (author_id, kind, track_id) values (:'meera', 'upload', :'song');
select sptest.send_sql(:'mango', :'song', '{cover}', '{9}') as send1 \gset
select sptest.is('delete the post, then send', sptest.race(null, format(:'drop_post', :'song'), :'mango', :'send1', true, 'postgres'), 'ok | song_not_open');
select sptest.tick();
select sptest.is('nothing is left open on it', (select count(*)::text from public.sponsorship_items where track_id = :'song' and state in ('pending', 'accepted')), '0');

-- Two copies of the upload deleted at once: each delete still sees the other, so neither notes it.
insert into public.posts (author_id, kind, track_id) values (:'meera', 'upload', :'song'), (:'meera', 'upload', :'song');
select sptest.sent_and_approved(:'mango', :'song', '{cover}', '{9}') as a \gset
\set drop_one 'delete from public.posts where id = (select id from public.posts where track_id = %L and kind = ''upload'' order by id %s limit 1)'
select sptest.is('two uploads, two deletes', sptest.race(null, format(:'drop_one', :'song', 'asc'), null, format(:'drop_one', :'song', 'desc'), false, 'postgres', 'postgres'), 'ok | ok');
select sptest.tick();
select sptest.is('the sweep catches it', sptest.states(:'a'), 'song_removed:1');

-- ── Livil stops the song ────────────────────────────────────────────────────
insert into public.posts (author_id, kind, track_id) values (:'meera', 'upload', :'song');
\set stop_song 'select public.sponsorship_ops_stop_song(%L, ''x'')'
select sptest.sent_and_approved(:'mango', :'song', '{cover}', '{9}') as a, sptest.sent_and_approved(:'nimbus', :'song', '{cover}', '{10}') as b \gset
select sptest.is('accept, then stop the song', sptest.race(:'meera', sptest.answer_sql(:'a'), sptest.ops(), format(:'stop_song', :'song')), ' | ');
select sptest.try(sptest.ops(), format('select public.sponsorship_ops_allow_song(%L)', :'song'));
select sptest.is('stop and allow, then accept the old one', sptest.try(:'meera', sptest.answer_sql(:'b')), 'song_not_open');
select sptest.send_sql(:'mango', :'song', '{cover}', '{11}') as send1 \gset
select sptest.is('send, then stop the song', sptest.race(:'mango', :'send1', sptest.ops(), format(:'stop_song', :'song')), 'id | ');
select sptest.try(sptest.ops(), format('select public.sponsorship_ops_allow_song(%L)', :'song'));
select sptest.tick();

-- ── Becoming a sponsor ──────────────────────────────────────────────────────
\set register 'select public.sponsor_register(''Brand'', ''X'')'
select sptest.person('new_brand1', false) as n1, sptest.person('new_brand2', false) as n2, sptest.person('new_brand3', false) as n3, sptest.person('new_brand4', false) as n4, sptest.person('new_brand5', false) as n5 \gset
select sptest.is('register, then a star by the same login', (sptest.race(:'n1', :'register', null, format('insert into public.follows (follower_id, following_id) values (%L, %L)', :'n1', :'meera'), true, 'authenticated', 'postgres') ~ '^id \| .*foreign key')::text, 'true');
select sptest.is('a star, then register', sptest.race(null, format('insert into public.follows (follower_id, following_id) values (%L, %L)', :'n2', :'meera'), :'n2', :'register', true, 'postgres'), 'ok | already_on_livil');
select sptest.is('register, then a new profile', sptest.race(:'n3', :'register', null, format('insert into public.profiles (id, username) values (%L, ''again'')', :'n3'), true, 'authenticated', 'postgres'), 'id | a sponsor account cannot have a profile');
select sptest.is('a username, then register', sptest.race(null, format('update public.profiles set username_set = true where id = %L', :'n4'), :'n4', :'register', true, 'postgres'), 'ok | already_on_livil');
select sptest.is('register twice', sptest.race(:'n5', :'register', :'n5', :'register'), 'id | id');

-- ── The artist leaves while accepting ───────────────────────────────────────
select sptest.sent_and_approved(:'nimbus', :'song', '{cover}', '{20}') as a \gset
select sptest.is('accept, then delete the account', sptest.race(:'meera', sptest.answer_sql(:'a'), :'meera', 'select public.delete_my_account()'), ' | ');
select sptest.tick();
select sptest.is('the date went back', sptest.states(:'a'), 'song_removed:1');
select sptest.artist('tara') as tara \gset
select sptest.song(:'tara') as tsong \gset
select sptest.price(:'tsong', 'cover', 10000);
select sptest.sent_and_approved(:'nimbus', :'tsong', '{cover}', '{20}') as a \gset
select sptest.is('delete the account, then accept', sptest.race(:'tara', 'select public.delete_my_account()', :'tara', sptest.answer_sql(:'a')), ' | song_not_open');
select sptest.tick();
select sptest.clean('after every race');

-- ── Everybody at once ───────────────────────────────────────────────────────
-- Eight connections pick random actions on three songs for many rounds. No deadlock, no slot given
-- twice, and every paisa accounted for.
create table sptest.cast_ (kind text, id uuid);
insert into sptest.cast_ select 'artist', sptest.artist('storm_a' || n) from generate_series(1, 2) n;
insert into sptest.cast_ select 'song', sptest.song(id) from sptest.cast_, generate_series(1, 2) where kind = 'artist';
insert into sptest.cast_ select 'sponsor', sptest.sponsor('storm_s' || n, 3000000) from generate_series(1, 3) n;
select sptest.price(id, 'cover', 10000), sptest.price(id, 'notification', 0) from sptest.cast_ where kind = 'song';
insert into public.sponsorship_premiums (user_id, kind, ends_at) select id, 'artist', now() + interval '1 day' from sptest.cast_ where kind = 'artist' limit 1;

create function sptest.random_act() returns text language plpgsql as $$
declare v_song uuid; v_sponsor uuid; r record; d integer[]; x float := random();
begin
  perform set_config('deadlock_timeout', '100ms', true);
  select id into v_song from sptest.cast_ where kind = 'song' order by random() limit 1;
  select id into v_sponsor from sptest.cast_ where kind = 'sponsor' order by random() limit 1;
  select q.id, q.artist_id, a.user_id, q.phase into r from public.sponsorship_requests q join public.sponsor_accounts a on a.id = q.sponsor_id
   where q.track_id = v_song and q.phase in ('in_review', 'with_artist') order by random() limit 1;
  if r.id is null or x < 0.3 then
    d := array(select distinct 1 + floor(random() * 4)::int from generate_series(1, 2));
    return 'send ' || sptest.try(v_sponsor, sptest.send_sql(v_sponsor, v_song, case when random() < 0.5 then '{cover}' else '{cover,notification}' end::text[], d));
  elsif r.phase = 'in_review' and x < 0.9 then return 'review ' || sptest.try(sptest.ops(), format('select public.sponsorship_ops_review(%L, %L, ''x'')', r.id, random() < 0.9));
  elsif x < 0.7 then return 'answer ' || sptest.try(r.artist_id, sptest.answer_sql(r.id));
  elsif x < 0.8 then return 'cancel ' || sptest.try(r.user_id, format('select public.sponsor_cancel_request(%L)', r.id));
  elsif x < 0.86 then return 'tick ' || sptest.try(null, 'select public.sponsorship_tick()', 'postgres');
  elsif x < 0.91 then return 'stop ad ' || sptest.try(sptest.ops(), format('select public.sponsorship_ops_stop_ad(%L, ''x'')', (select request_id from public.sponsorship_items where state = 'accepted' and track_id = v_song limit 1)));
  elsif x < 0.95 then return 'stop song ' || sptest.try(sptest.ops(), format('select public.sponsorship_ops_stop_song(%L, ''x'')', v_song)) || sptest.try(sptest.ops(), format('select public.sponsorship_ops_allow_song(%L)', v_song));
  else
    delete from public.posts where track_id = v_song and kind = 'upload';
    insert into public.posts (author_id, kind, track_id) select uploader_id, 'upload', id from public.tracks where id = v_song;
    return 'repost';
  end if;
end $$;

create table sptest.storm_log (act text);
do $$
declare n integer; round integer; got text;
begin
  for round in 1..150 loop
    for n in 1..8 loop perform extensions.dblink_send_query('s' || n, 'select sptest.random_act()'); end loop;
    for n in 1..8 loop got := sptest.take('s' || n); insert into sptest.storm_log values (coalesce(got, 'ERROR')); end loop;
  end loop;
end $$;
select sptest.tick();
\o
\echo 'what the storm did:'
select regexp_replace(regexp_replace(act, '[0-9a-f-]{36}', 'id'), '\{.*', '') as act, count(*) from sptest.storm_log group by 1 order by 1;
\o /dev/null
select sptest.is('no deadlock and no unexpected error', (select string_agg(distinct act, '; ') from sptest.storm_log
  where act !~ '^(repost|tick \{"(busy": true|failed": 0, "requests": [0-9]+)\}|stop (ad|song) ?[0-9]*|stop ad not_found|(review|answer|cancel) |send ([0-9a-f-]{36}|slot_taken|song_not_open|not_enough_money)|(review|answer|cancel) (already_answered|already_reviewed|slot_taken|song_not_open))$'), null);
select sptest.is('it did something', ((select count(*) from sptest.storm_log where act in ('answer ', 'cancel ') or act ~ 'send [0-9a-f]') > 200)::text, 'true');
select sptest.is('a free artist never has two on one date', (select count(*)::text from (
  select 1 from public.sponsorship_items i join public.sponsorship_requests r on r.id = i.request_id
   where i.state in ('accepted', 'completed') and not public.sponsorship_has_premium(r.artist_id, 'artist') and i.track_id in (select id from sptest.cast_)
   group by i.track_id, i.option, i.ad_date having count(*) > 1) x), '0');
select sptest.is('all the money is still there', (select sum(public.sponsorship_balance(id))::text from public.sponsorship_wallets), '0');
select sptest.clean('after the storm');
\o
\echo 'sponsorship races: all passed'
