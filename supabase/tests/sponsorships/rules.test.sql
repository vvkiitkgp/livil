-- Sponsorships (ADR-0039): who may do what, every step a booking can take, and the money.
-- Runs BEFORE CI's blanket grants, so "a client cannot reach this" is tested on the migrations' own.
--
--     psql -v ON_ERROR_STOP=1 -f supabase/tests/sponsorships/rules.test.sql

\set ON_ERROR_STOP on
\set QUIET on
begin;
-- What a fresh database ships with, before the fixtures switch it on.
do $$ begin
  if (select enabled or testers_only from public.app_switches where key = 'sponsorships') then raise exception 'FAIL  the flag must ship off'; end if;
  if (select paid_bookings_enabled or min_people is not null from public.sponsorship_settings) then raise exception 'FAIL  settings must ship closed'; end if;
  -- A booking must outlive the song and the account.
  if exists (select 1 from pg_constraint c where c.contype = 'f' and c.conrelid::regclass::text like '%sponsor%'
              and c.confrelid::regclass::text not like '%sponsor%') then raise exception 'FAIL  a foreign key leaves the sponsorship tables'; end if;
end $$;
\ir fixtures.sql
\o /dev/null

-- ── 1. Accounts ─────────────────────────────────────────────────────────────
-- Exactly what signing up does in production, through the real trigger.
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
insert into auth.users (id, email) values ('5a000000-0000-0000-0000-000000000001', 'brand@test.local'), ('5a000002-0000-0000-0000-000000000002', 'riya@test.local');
drop trigger on_auth_user_created on auth.users;
select sptest.is('a normal sign-up still gets a profile', (select count(*)::text from public.profiles where id::text like '5a00000%'), '2');
\set brand '''5a000000-0000-0000-0000-000000000001'''
select sptest.person('stranger') as stranger \gset
insert into public.follows (follower_id, following_id) values (:'stranger', :brand);
select sptest.is('a stranger''s star does not block registering',
  (sptest.try(:brand, $$select public.sponsor_register('Mango Lane', 'Asha', '98', 'https://mango.example')$$) ~ '^[0-9a-f-]{36}$')::text, 'true');
select sptest.is('the placeholder profile is gone', (select count(*)::text from public.profiles where id = :brand), '0');
select sptest.is('registering twice is the same account', sptest.try(:brand, $$select public.sponsor_register('Other', 'X')$$),
  (select id::text from public.sponsor_accounts where user_id = :brand));
select sptest.is('a logo from outside the folder', sptest.try(:brand, format($$select public.sponsor_update_account('Mango Lane', 'Asha', null, null, null, %L)$$, :brand || '/../../chat-media/x.png')), 'logo_not_yours');
select sptest.is('a name with a line break', sptest.try(:brand, $$select public.sponsor_update_account(E'Livil\nOfficial', 'Asha')$$), 'bad_company_name');
select sptest.is('Hindi and a joined emoji are fine', sptest.try(:brand, format('select public.sponsor_update_account(%L, ''Asha'')', U&'\0915\094D\200D\0937 \+01F468\200D\+01F469')), '');
select sptest.is('a real update', sptest.try(:brand, format($$select public.sponsor_update_account('Mango Lane', 'Asha', null, 'https://mango.example/a?b=c#d', null, %L)$$, sptest.file(:brand, 'png'))), '');
select sptest.is('a sponsor cannot make a profile', sptest.try(:brand, format($$insert into public.profiles (id, username) values (%L, 'sneaky')$$, :brand)),
  'a sponsor account cannot have a profile');
select sptest.is('an existing user cannot be a sponsor', sptest.try(:'stranger', $$select public.sponsor_register('Nope', 'X')$$), 'already_on_livil');
select sptest.person('liker', false) as liker \gset
insert into public.follows (follower_id, following_id) values (:'liker', :'stranger');
select sptest.is('nor someone who already did something', sptest.try(:'liker', $$select public.sponsor_register('Nope', 'X')$$), 'already_on_livil');
select sptest.person('unconfirmed', false) as unconfirmed \gset
update auth.users set email_confirmed_at = null where id = :'unconfirmed';
select sptest.is('nor an unconfirmed email', sptest.try(:'unconfirmed', $$select public.sponsor_register('Nope', 'X')$$), 'confirm_email_first');
select sptest.is('ops cannot be a sponsor', sptest.try(sptest.ops(), $$select public.sponsor_register('Nope', 'X')$$), 'already_on_livil');
insert into public.feature_testers (user_id) values (:brand);
select sptest.is('a sponsor can be a tester', (select count(*)::text from public.feature_testers), '1');

-- ── 2. No way around the functions ──────────────────────────────────────────
select sptest.is('no client reads ' || c.relname, sptest.try(:brand, format('select count(*) from public.%I', c.relname), w.who), 'permission denied for table ' || c.relname)
  from pg_class c, (values ('authenticated'), ('anon'), ('service_role')) w (who)
 where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname like 'sponsor%';
select sptest.is('signed out: nothing', sptest.try(null, 'select public.sponsor_songs()', 'anon'), 'permission denied for function sponsor_songs');
select sptest.is('the job is not callable', sptest.try(:brand, 'select public.sponsorship_tick()'), 'permission denied for function sponsorship_tick');
select sptest.is('ops functions refuse others: ' || q, sptest.try(:brand, 'select public.' || q), 'not_authorised') from unnest(array[
  'sponsorship_ops_queue()', 'sponsorship_ops_run_tick()', 'sponsorship_ops_allow_song(gen_random_uuid())',
  'sponsorship_ops_stop_song(gen_random_uuid(), ''x'')', 'sponsorship_ops_stop_ad(gen_random_uuid(), ''x'')',
  'sponsorship_ops_review(gen_random_uuid(), true)', 'sponsorship_ops_resolve_item(gen_random_uuid(), true, ''x'')',
  'sponsorship_ops_set_premium(gen_random_uuid(), ''sponsor'', now() + interval ''1 day'')']) q;
select sptest.is('ops cannot give themselves premium', sptest.try(sptest.ops(),
  format($$select public.sponsorship_ops_set_premium(%L, 'artist', now() + interval '1 day')$$, sptest.ops())), 'not_for_yourself');
select sptest.is('no premium, no verified date', sptest.try(:brand, 'select public.sponsor_artist_verified_on(gen_random_uuid())'), 'premium_needed');
select sptest.is('no premium, no plays', sptest.try(:brand, 'select public.sponsor_song_plays(gen_random_uuid())'), 'premium_needed');
select sptest.is('no premium, no songs', sptest.try(:brand, 'select public.sponsor_songs()'), 'premium_needed');
select sptest.is('no premium, no sending', sptest.try(:brand, format($$select public.sponsor_send_request(gen_random_uuid(), gen_random_uuid(), '{"cover": ["2030-01-01"]}', 0)$$)), 'premium_needed');
select sptest.is('ops gives premium', sptest.try(sptest.ops(), format($$select public.sponsorship_ops_set_premium(%L, 'sponsor', now() + interval '1 year')$$, :brand)), '');

-- ── 3. Prices ───────────────────────────────────────────────────────────────
select sptest.artist('meera') as meera \gset
select sptest.song(:'meera') as song \gset
select sptest.song(:'meera', 'video') as video \gset
select sptest.song(:'stranger') as other_song \gset
\set set_price 'select public.sponsorship_artist_set_price(%L, %L, %s, %L)'
select sptest.is('not your song', sptest.try(:'meera', format(:'set_price', :'other_song', 'cover', 100, false)), 'not_found');
select sptest.is('not eligible', sptest.try(:'stranger', format(:'set_price', :'other_song', 'cover', 100, false)), 'not_eligible');
select sptest.is('zero needs a yes', sptest.try(:'meera', format(:'set_price', :'song', 'cover', 0, false)), 'confirm_free');
select sptest.is('zero with a yes', sptest.try(:'meera', format(:'set_price', :'song', 'cover', 0, true)), '');
select sptest.is('whole rupees', sptest.try(:'meera', format(:'set_price', :'song', 'cover', 150, false)), 'bad_price');
select sptest.is('no cover ad on a video', sptest.try(:'meera', format(:'set_price', :'video', 'cover', 100, false)), 'option_not_for_this_song');
update public.profile_badges set awarded_at = '2026-12-11T20:00:00Z' where user_id = :'meera' and badge = 'verified';
select sptest.is('since when verified, as the day in India', sptest.try(:brand, format('select public.sponsor_artist_verified_on(%L)', :'meera')), '2026-12-12');
select sptest.is('an artist cannot ask', sptest.try(:'meera', format('select public.sponsor_artist_verified_on(%L)', :'meera')), 'not_a_sponsor');
select sptest.is('signed out, no verified date', sptest.try(null, format('select public.sponsor_artist_verified_on(%L)', :'meera'), 'anon'), 'permission denied for function sponsor_artist_verified_on');
select sptest.is('free is listed', sptest.try(:brand, $$select public.sponsor_songs() -> 0 -> 'prices' ->> 'cover'$$), '0');
-- Plays: two by a fan, one of them on a repost; one by another fan just after midnight in India, 29
-- days ago; the artist's own; and one a minute before the 30 days begin.
insert into public.posts (author_id, kind, track_id, original_post_id) select :'stranger', 'repost', p.track_id, p.id from public.posts p where p.track_id = :'song';
insert into public.post_views (post_id, user_id, played_at)
  select p.id, (select id from public.profiles where username = x.who), x.at
    from (values ('upload', 'meera_f1', now()), ('repost', 'meera_f1', now()),
      ('upload', 'meera_f2', public.sponsorship_day_end(public.sponsorship_today() - 30) + interval '1 minute'),
      ('upload', 'meera', now()),
      ('upload', 'stranger', public.sponsorship_day_end(public.sponsorship_today() - 30) - interval '1 minute')) x (kind, who, at)
    join public.posts p on p.track_id = :'song' and p.kind = x.kind;
\set plays 'select public.sponsor_song_plays(%L) #>> %L'
select sptest.is('plays without the artist''s own', sptest.try(:brand, format(:'plays', :'song', '{plays}')), '3');
select sptest.is('a person counts once', sptest.try(:brand, format(:'plays', :'song', '{listeners}')), '2');
select sptest.is('thirty days', sptest.try(:brand, format('select jsonb_array_length(public.sponsor_song_plays(%L) -> ''days'')', :'song')), '30');
select sptest.is('the first day, in India', (sptest.try(:brand, format(:'plays', :'song', '{days,0}'))::jsonb = jsonb_build_object('day', public.sponsorship_today() - 29, 'plays', 1, 'listeners', 1))::text, 'true');
select sptest.is('today', (sptest.try(:brand, format(:'plays', :'song', '{days,29}'))::jsonb = jsonb_build_object('day', public.sponsorship_today(), 'plays', 2, 'listeners', 1))::text, 'true');
select sptest.is('an empty day is there', sptest.try(:brand, format(:'plays', :'song', '{days,10,plays}')), '0');
select sptest.is('an artist cannot ask for plays', sptest.try(:'meera', format('select public.sponsor_song_plays(%L)', :'song')), 'not_a_sponsor');
select sptest.is('signed out, no plays', sptest.try(null, format('select public.sponsor_song_plays(%L)', :'song'), 'anon'), 'permission denied for function sponsor_song_plays');
select sptest.price(:'song', 'cover', null);
select sptest.is('no price, not listed', sptest.try(:brand, 'select jsonb_array_length(public.sponsor_songs())'), '0');
select sptest.is('no song to book, no verified date', sptest.try(:brand, format('select public.sponsor_artist_verified_on(%L)', :'meera')), 'ok');
select sptest.is('no price, no plays', sptest.try(:brand, format('select public.sponsor_song_plays(%L)', :'song')), 'song_not_open');
select sptest.is('no price, not bookable', sptest.try(:brand, sptest.send_sql(:brand, :'song', '{cover}', '{1}')), 'option_not_offered');
update public.sponsorship_settings set min_people = null;
select sptest.is('no number decided, nobody eligible', sptest.try(:'meera', format(:'set_price', :'song', 'cover', 100, false)), 'not_eligible');
update public.sponsorship_settings set min_people = 3;
select sptest.is('the number is a setting', sptest.try(:'meera', format(:'set_price', :'song', 'cover', 100, false)), 'not_eligible');
insert into public.friendships (user_a_id, user_b_id, status, requested_by)
  select least(a, :'meera'::uuid), greatest(a, :'meera'::uuid), 'accepted', a from (select id a from public.profiles where username = 'meera_f1') x;
select sptest.is('a fan who is a friend counts once', sptest.try(:'meera', $$select public.sponsorship_artist_me() ->> 'people'$$), '2');
update public.sponsorship_settings set min_people = 2;
select sptest.price(:'song', 'cover', 30000), sptest.price(:'song', 'notification', 50000), sptest.price(:'song', 'preroll', 0);

-- ── 4. Sending ──────────────────────────────────────────────────────────────
select sptest.is('not enough money', sptest.try(:brand, sptest.send_sql(:brand, :'song', '{cover}', '{1}')), 'not_enough_money');
select sptest.fund(:brand, 500000);
select sptest.is('today is too late', sptest.try(:brand, sptest.send_sql(:brand, :'song', '{cover}', '{0}')), 'bad_date');
select sptest.is('too far ahead', sptest.try(:brand, sptest.send_sql(:brand, :'song', '{cover}', '{91}')), 'bad_date');
select sptest.is('the same date twice', sptest.try(:brand, sptest.send_sql(:brand, :'song', '{cover}', '{1,1}')), 'bad_request');
select sptest.is('a changed price', sptest.try(:brand, replace(sptest.send_sql(:brand, :'song', '{cover}', '{1}'), '30000', '100')), 'price_changed');
select sptest.is('no link, no cover', sptest.try(:brand, replace(sptest.send_sql(:brand, :'song', '{cover}', '{1}'), '''https://brand.example/offer''', 'null')), 'bad_link');
select sptest.is('bad link ' || l, sptest.try(:brand, replace(sptest.send_sql(:brand, :'song', '{cover}', '{1}'), 'https://brand.example/offer', l)), 'bad_link')
  from unnest(array['http://brand.example', 'javascript:alert(1)', 'https://127.0.0.1/x', 'https://a@evil.example', 'https://localhost', 'https://x.example/a b', 'https://x.example:8080/', 'https://x.example/<b>', U&'https://x.example/\202Egnp']) l;
select sptest.is('someone else''s file', sptest.try(:brand, sptest.send_sql(:'stranger', :'song', '{cover}', '{1}')), 'bad_picture');
select sptest.is('a file never uploaded', sptest.try(:brand, replace(sptest.send_sql(:brand, :'song', '{cover}', '{1}'), '.png', '.jpg')), 'bad_picture');
select sptest.is('a notification needs words', sptest.try(:brand, replace(sptest.send_sql(:brand, :'song', '{notification}', '{1}'), '20% off today', ' ')), 'bad_message');
select sptest.is('a huge message is refused before any lock', sptest.try(:brand, replace(sptest.send_sql(:brand, :'song', '{notification}', '{1}'), '20% off today', repeat(' ', 5000) || 'x')), 'bad_request');
select sptest.is('no text that reads backwards', sptest.try(:brand, replace(sptest.send_sql(:brand, :'song', '{notification}', '{1}'), '20% off', U&'20\202E off')), 'bad_message');
select sptest.is('at most 100 characters', sptest.try(:brand, replace(sptest.send_sql(:brand, :'song', '{notification}', '{1}'), '20% off today', repeat('x', 101))), 'bad_message');
update public.sponsorship_settings set paid_bookings_enabled = false;
select sptest.is('paid bookings off: refused', sptest.try(:brand, sptest.send_sql(:brand, :'song', '{cover}', '{1}')), 'paid_off');
select sptest.is('paid bookings off: free still works', (sptest.try(:brand, sptest.send_sql(:brand, :'song', '{preroll}', '{9}')) ~ '^[0-9a-f-]{36}$')::text, 'true');
update public.sponsorship_settings set paid_bookings_enabled = true;
select sptest.is('the send refused nothing wrongly', sptest.balance(:brand)::text, '500000');

select sptest.send_sql(:brand, :'song', '{cover,notification}', '{1,2,3}', 'c1000000-0000-0000-0000-000000000001') as send1 \gset
select sptest.try(:brand, :'send1') as r1 \gset
select sptest.is('a double tap books once', sptest.try(:brand, :'send1'), :'r1');
select sptest.is('the same key for something else', sptest.try(:brand, replace(:'send1', '20% off', '30% off')), 'key_used');
select sptest.is('the money is held', sptest.balance(:brand)::text, '260000');
select sptest.clean('after sending');

-- ── 5. Livil, then the artist ───────────────────────────────────────────────
select sptest.is('the artist cannot see it yet', sptest.try(:'meera', format('select public.sponsorship_request(%L)', :'r1')), 'not_found');
select sptest.is('nor answer it', sptest.try(:'meera', sptest.answer_sql(:'r1')), 'not_found');
select sptest.is('nor was told', (select count(*)::text from public.sponsorship_notifications where user_id = :'meera'), '0');
select sptest.is('nor read its picture', sptest.try(:'meera', format('select public.sponsorship_can_read_file(%L)', (select picture_path from public.sponsorship_requests where id = :'r1'))), 'false');
select sptest.is('approved', sptest.try(sptest.ops(), format('select public.sponsorship_ops_review(%L, true)', :'r1')), '');
select sptest.is('now told once', (select string_agg(kind, ',') from public.sponsorship_notifications where user_id = :'meera'), 'new_request');
select sptest.is('and can read the picture', sptest.try(:'meera', format('select public.sponsorship_can_read_file(%L)', (select picture_path from public.sponsorship_requests where id = :'r1'))), 'true');
select sptest.is('the artist never sees contact or reasons', (sptest.try(:'meera', format('select public.sponsorship_request(%L)', :'r1')) ~ 'contact|phone|gst|email|reject_reason|sponsor_id|client_key')::text, 'false');
select sptest.is('someone else gets the same "not found"', sptest.try(:'stranger', format('select public.sponsorship_request(%L)', :'r1')), 'not_found');
select sptest.is('nor can they answer', sptest.try(:'stranger', sptest.answer_sql(:'r1')), 'not_found');
select sptest.is('nor cancel', sptest.try(:'stranger', format('select public.sponsor_cancel_request(%L)', :'r1')), 'not_a_sponsor');

-- The example in the plan: some dates yes, the rest no.
select sptest.is('accepts two days', sptest.try(:'meera', sptest.answer_sql(:'r1', '{1,3}')), '');
select sptest.is('the rest is declined', sptest.states(:'r1'), 'accepted:4 declined:2');
select sptest.is('and its money is back at once', sptest.balance(:brand)::text, '340000');
select sptest.is('only one answer', sptest.try(:'meera', sptest.answer_sql(:'r1', '{2}')), 'already_answered');
select sptest.is('too late to cancel', sptest.try(:brand, format('select public.sponsor_cancel_request(%L)', :'r1')), 'already_answered');
select sptest.clean('after answering');

-- ── 6. One place a day, unless the artist has premium ───────────────────────
select sptest.sponsor('nimbus', 1000000) as nimbus \gset
select sptest.is('a taken day cannot be booked', sptest.try(:'nimbus', sptest.send_sql(:'nimbus', :'song', '{cover}', '{1}')), 'slot_taken');
select sptest.is('the sponsor sees which are taken', sptest.try(:'nimbus', format($$select public.sponsor_song_dates(%L) -> 'taken' -> 'cover' ->> 0$$, :'song')), (public.sponsorship_today() + 1)::text);
select sptest.is('… not by whom', (sptest.try(:'nimbus', format('select public.sponsor_song_dates(%L)', :'song')) ~ 'Mango')::text, 'false');
select sptest.sent_and_approved(:'nimbus', :'song', '{cover}', '{5}') as r2 \gset
select sptest.sent_and_approved(:brand, :'song', '{cover}', '{5,6}') as r3 \gset
select sptest.is('first accept', sptest.try(:'meera', sptest.answer_sql(:'r2')), '');
select sptest.is('second is refused whole', sptest.try(:'meera', sptest.answer_sql(:'r3')), 'slot_taken');
select sptest.is('and nothing of it was accepted', sptest.states(:'r3'), 'pending:2');
insert into public.sponsorship_premiums (user_id, kind, ends_at) values (:'meera', 'artist', now() + interval '1 day');
select sptest.is('with premium it fits', sptest.try(:'meera', sptest.answer_sql(:'r3')), '');
select sptest.is('in the next slot', (select slot_no::text from public.sponsorship_items where request_id = :'r3' and ad_date = public.sponsorship_today() + 5), '2');
delete from public.sponsorship_premiums where user_id = :'meera';
select sptest.sent_and_approved(:'nimbus', :'song', '{notification}', '{5}') as r4 \gset
select sptest.is('another option on the same day is free', sptest.try(:'meera', sptest.answer_sql(:'r4')), '');
select sptest.clean('after slots');

-- ── 7. Ends ─────────────────────────────────────────────────────────────────
select sptest.balance(:'nimbus') as before \gset
select sptest.send(:'nimbus', :'song', '{cover}', '{20}') as c1 \gset
select sptest.is('cancel', sptest.try(:'nimbus', format('select public.sponsor_cancel_request(%L)', :'c1')), '');
select sptest.is('cancel again is harmless', sptest.try(:'nimbus', format('select public.sponsor_cancel_request(%L)', :'c1')), '');
select sptest.send(:'nimbus', :'song', '{cover}', '{20}') as c2 \gset
select sptest.is('a rejection needs a reason', sptest.try(sptest.ops(), format('select public.sponsorship_ops_review(%L, false, '' '')', :'c2')), 'reason_missing');
select sptest.is('rejected', sptest.try(sptest.ops(), format('select public.sponsorship_ops_review(%L, false, ''The link does not open'')', :'c2')), '');
select sptest.is('the artist never learns of it', sptest.try(:'meera', format('select public.sponsorship_request(%L)', :'c2')), 'not_found');
select sptest.is('the sponsor sees why', sptest.try(:'nimbus', format('select public.sponsorship_request(%L) ->> ''reject_reason''', :'c2')), 'The link does not open');
select sptest.sent_and_approved(:'nimbus', :'song', '{cover}', '{20}') as c3 \gset
select sptest.is('declined whole', sptest.try(:'meera', format('select public.sponsorship_artist_answer(%L, ''{}'')', :'c3')), '');
select sptest.sent_and_approved(:'nimbus', :'song', '{cover}', '{20,22}') as c4 \gset
select sptest.age(:'c4', 21);
select sptest.send(:'nimbus', :'song', '{cover}', '{23}') as c5 \gset
select sptest.age(:'c5', 24);
select sptest.is('nor can Livil approve only passed days', sptest.try(sptest.ops(), format('select public.sponsorship_ops_review(%L, true)', :'c5')), 'date_not_open');
select sptest.is('the passed day cannot be accepted', sptest.try(:'meera', sptest.answer_sql(:'c4')), 'date_not_open');
select sptest.tick();
select sptest.is('the passed day expired, the other waits', sptest.states(:'c4'), 'expired:1 pending:1');
select sptest.is('the artist is warned once', (select count(*)::text from public.sponsorship_notifications where request_id = :'c4' and kind = 'date_about_to_pass'), '1');
select sptest.age(:'c4', 5);
select sptest.tick(), sptest.tick();
select sptest.is('all passed: closed', (select phase from public.sponsorship_requests where id = :'c4'), 'closed');
select sptest.is('every paisa came back', sptest.balance(:'nimbus')::text, :'before');
select sptest.clean('after every kind of end');

-- ── 8. The day passes ───────────────────────────────────────────────────────
select sptest.age(:'r1', 3);  -- its dates are now two days ago and today: the job gives a day 15 minutes to settle
select sptest.tick();
select sptest.is('the past day is paid, today is not', sptest.states(:'r1'), 'accepted:2 completed:2 declined:2');
select sptest.is('the artist has one day', sptest.balance(:'meera')::text, '80000');
select sptest.tick(), sptest.tick();
select sptest.is('running again pays nothing more', sptest.balance(:'meera')::text, '80000');
select sptest.is('the artist''s wallet page agrees', sptest.try(:'meera', $$select public.sponsorship_my_wallet() ->> 'balance_paise'$$), '80000');

-- ── 9. The song goes ────────────────────────────────────────────────────────
select sptest.balance(:brand) as before \gset
delete from public.posts where track_id = :'song' and kind = 'upload';
select sptest.is('noted', (select string_agg(cause, ',') from public.sponsorship_track_removals where track_id = :'song'), 'post_deleted');
select sptest.tick();
select sptest.is('today goes back, yesterday stays paid', sptest.states(:'r1'), 'completed:2 declined:2 song_removed:2');
select sptest.is('the artist keeps the day that passed', sptest.balance(:'meera')::text, '80000');
select sptest.is('the sponsor has today, and the later booking, back', (sptest.balance(:brand) - :before)::text, '140000');
insert into public.posts (author_id, kind, track_id) values (:'meera', 'upload', :'song');
select sptest.tick();
select sptest.is('posting it again revives nothing', sptest.states(:'r3'), 'song_removed:2');
select sptest.is('but it can be booked anew', (sptest.try(:brand, sptest.send_sql(:brand, :'song', '{cover}', '{1}')) ~ '^[0-9a-f-]{36}$')::text, 'true');
select sptest.clean('after a deleted song');

-- Late: the day ended, the song went after it, the job ran after both.
select sptest.sent_and_approved(:'nimbus', :'song', '{cover}', '{30}') as late \gset
select sptest.try(:'meera', sptest.answer_sql(:'late'));
select sptest.age(:'late', 33);
set local session_replication_role = replica;
update public.sponsorship_track_removals set removed_at = removed_at - interval '40 days' where track_id = :'song';
set local session_replication_role = origin;
select sptest.is('Livil takes it down', (sptest.try(sptest.ops(), format('select public.ops_take_down_track(%L, ''x'')', :'song')) !~ 'operator|denied|exist')::text, 'true');
select sptest.is('noted too', (select count(*)::text from public.sponsorship_track_removals where track_id = :'song' and cause = 'taken_down'), '1');
select sptest.tick();
select sptest.is('a late job still pays for a day that ended first', sptest.states(:'late'), 'completed:1');

-- Gone with no note: a person decides.
select sptest.try(sptest.ops(), format('select public.ops_restore_track(%L, ''x'')', :'song'));
select pg_sleep(0.01);
select sptest.sent_and_approved(:'nimbus', :'song', '{cover}', '{30,40}') as lost \gset
select sptest.try(:'meera', sptest.answer_sql(:'lost'));
select sptest.age(:'lost', 34);
set local session_replication_role = replica;
update public.sponsorship_track_removals set removed_at = removed_at - interval '40 days' where track_id = :'song' and removed_at > now() - interval '30 days';
update public.tracks set taken_down_at = now() where id = :'song';
set local session_replication_role = origin;
select sptest.tick();
select sptest.is('the open day goes back, the past one waits for Livil', sptest.states(:'lost'), 'accepted:1 song_removed:1');
select sptest.tick();
select sptest.is('and is never decided by the job', (select string_agg(state || needs_review, ',' order by state) from public.sponsorship_items where request_id = :'lost'), 'acceptedtrue,song_removedfalse');
select sptest.is('it is in the ops queue', sptest.try(sptest.ops(), $$select jsonb_array_length(public.sponsorship_ops_queue() -> 'undecided')$$), '1');
insert into public.ops_users (user_id) values (:'meera');
select sptest.is('not on your own money', sptest.try(:'meera', format('select public.sponsorship_ops_resolve_item(%L, true, ''mine'')',
  (select id from public.sponsorship_items where request_id = :'lost' and needs_review))), 'not_for_yourself');
delete from public.ops_users where user_id = :'meera';
select sptest.is('Livil decides', sptest.try(sptest.ops(), format('select public.sponsorship_ops_resolve_item(%L, true, ''it ran'')',
  (select id from public.sponsorship_items where request_id = :'lost' and needs_review))), '');
select sptest.is('and the artist hears', (select count(*)::text from public.sponsorship_notifications where request_id = :'lost' and kind = 'date_completed'), '1');
select sptest.is('paid', sptest.states(:'lost'), 'completed:1 song_removed:1');
select sptest.clean('after a lost song');

-- ── 10. Livil steps in ──────────────────────────────────────────────────────
select sptest.price(:'video', 'pill', 20000);
select sptest.balance(:'nimbus') as before \gset
select sptest.sent_and_approved(:'nimbus', :'video', '{pill}', '{3,4}') as s1 \gset
select sptest.try(:'meera', sptest.answer_sql(:'s1'));
select sptest.is('stop one day', sptest.try(sptest.ops(), format('select public.sponsorship_ops_stop_ad(%L, ''misleading'', array[%L]::uuid[])', :'s1',
  (select id from public.sponsorship_items where request_id = :'s1' and ad_date = public.sponsorship_today() + 3))), '1');
select sptest.is('its money went back', sptest.balance(:'nimbus')::text, (:before - 20000)::text);
select sptest.is('the other still runs', sptest.states(:'s1'), 'accepted:1 stopped:1');
select sptest.sent_and_approved(:brand, :'video', '{pill}', '{3}') as s2 \gset
select sptest.is('its place is free again', sptest.try(:'meera', sptest.answer_sql(:'s2')), '');
select sptest.is('stop the song', sptest.try(sptest.ops(), format('select public.sponsorship_ops_stop_song(%L, ''a copied song'')', :'video')), '');
select sptest.is('no new price', sptest.try(:'meera', format(:'set_price', :'video', 'pill', 100, false)), 'song_cannot_earn');
select sptest.is('no new booking', sptest.try(:brand, sptest.send_sql(:brand, :'video', '{pill}', '{6}')), 'song_not_open');
select sptest.is('allow it again', sptest.try(sptest.ops(), format('select public.sponsorship_ops_allow_song(%L)', :'video')), '');
select sptest.tick();
select sptest.is('the booked days went back anyway', sptest.states(:'s1') || ' / ' || sptest.states(:'s2'), 'song_removed:1 stopped:1 / song_removed:1');
select sptest.clean('after Livil stepped in');

-- ── 11. Accounts go ─────────────────────────────────────────────────────────
select sptest.sent_and_approved(:'nimbus', :'video', '{pill}', '{7}') as d1 \gset
select sptest.try(:'meera', sptest.answer_sql(:'d1'));
select sptest.sent_and_approved(:'nimbus', :'video', '{pill}', '{8}') as d2 \gset
select sptest.is('a sponsor can delete the account', sptest.try(:'nimbus', 'select public.delete_my_account()'), '');
select sptest.is('the artist cannot accept a gone sponsor', sptest.try(:'meera', sptest.answer_sql(:'d2')), 'sponsor_gone');
select sptest.tick();
select sptest.is('accepted still runs, waiting is cancelled', sptest.states(:'d1') || ' / ' || sptest.states(:'d2'), 'accepted:1 / cancelled:1');
select sptest.is('the artist hears the request is gone', (select count(*)::text from public.sponsorship_notifications where request_id = :'d2' and kind = 'request_cancelled'), '1');
select sptest.is('the person is erased', (select coalesce(contact_name, phone, gst_number, 'erased') from public.sponsor_accounts where user_id = :'nimbus'), 'erased');
select sptest.is('an old token is refused', sptest.try(:'nimbus', 'select public.sponsor_requests()'), 'not_a_sponsor');
select sptest.balance(:'meera') as earned \gset
select sptest.is('an artist with bookings can delete the account', sptest.try(:'meera', 'select public.delete_my_account()'), '');
select sptest.tick();
select sptest.is('the open date goes back', sptest.states(:'d1'), 'song_removed:1');
select sptest.is('what was earned stays recorded', sptest.balance(:'meera')::text, :'earned');
select sptest.clean('after deleted accounts');

-- A broken sponsorship table must never stop someone deleting a song.
select sptest.artist('tara') as tara \gset
select sptest.song(:'tara') as tsong \gset
select sptest.price(:'tsong', 'cover', 0);
savepoint broken;
alter table public.sponsorship_track_removals rename to sponsorship_track_removals_gone;
set local client_min_messages = error;
select sptest.is('deleting a song survives a broken sponsorship table', sptest.try(:'tara', 'select public.delete_my_account()'), '');
rollback to broken;

-- ── 12. The records cannot be edited ────────────────────────────────────────
select sptest.is(q, (sptest.try(null, q, 'postgres') ~ 'cannot be (changed|edited)|cannot go from')::text, 'true') from unnest(array[
  'update public.sponsorship_money set amount_paise = 1', 'delete from public.sponsorship_money', 'truncate public.sponsorship_money',
  'update public.sponsorship_item_log set cause = ''x''', 'delete from public.sponsorship_items', 'truncate public.sponsorship_item_log',
  'update public.sponsorship_items set price_paise = 1', 'update public.sponsorship_requests set link_url = ''https://evil.example''',
  'update public.sponsorship_items set state = ''accepted'', slot_no = 1 where state = ''completed''',
  'update public.sponsorship_track_removals set removed_at = now()']) q;

-- ── 13. Switched off ────────────────────────────────────────────────────────
select sptest.sent_and_approved(:brand, :'tsong', '{cover}', '{2}') as o1 \gset
select sptest.sent_and_approved(:brand, :'tsong', '{cover}', '{3}') as o2 \gset
update public.app_switches set enabled = false where key = 'sponsorships';
select sptest.is('off: no sending', sptest.try(:brand, sptest.send_sql(:brand, :'tsong', '{cover}', '{4}')), 'not_available');
select sptest.is('off: no list', sptest.try(:brand, 'select public.sponsor_songs()'), 'not_available');
select sptest.is('off: no accepting', sptest.try(:'tara', sptest.answer_sql(:'o1')), 'not_available');
select sptest.is('off: declining works', sptest.try(:'tara', format('select public.sponsorship_artist_answer(%L, null)', :'o1')), '');
select sptest.is('off: cancelling works', sptest.try(:brand, format('select public.sponsor_cancel_request(%L)', :'o2')), '');
select sptest.is('off: own requests stay readable', (sptest.try(:brand, 'select jsonb_array_length(public.sponsor_requests())')::int > 3)::text, 'true');
select sptest.is('off: no uploads', sptest.try(:brand, format('select public.sponsorship_can_upload(%L)', :brand || '/' || gen_random_uuid() || '.png')), 'false');
update public.app_switches set enabled = true where key = 'sponsorships';
select sptest.is('too many unused files today', sptest.try(:brand, format('select public.sponsorship_can_upload(%L)', :brand || '/' || gen_random_uuid() || '.png')), 'false');
update public.sponsorship_settings set max_unused_ad_files = 1000;
select sptest.is('on: uploads into your own folder', sptest.try(:brand, format('select public.sponsorship_can_upload(%L)', :brand || '/' || gen_random_uuid() || '.png')), 'true');
select sptest.is('not into another', sptest.try(:brand, format('select public.sponsorship_can_upload(%L)', gen_random_uuid() || '/' || gen_random_uuid() || '.png')), 'false');
select sptest.is('no pages or drawings with scripts', sptest.try(:brand, format('select public.sponsorship_can_upload(%L)', :brand || '/' || gen_random_uuid() || '.svg')), 'false');
select sptest.clean('at the end');
rollback;
\o
\echo 'sponsorship rules: all passed'
