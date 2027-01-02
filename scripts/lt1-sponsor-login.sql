-- A ready-made sponsor for LT1, with a song to book. Paste into the LT1 project's SQL editor.
-- Logs in with the password every LT1 test account shares. Safe to run again. It also switches
-- sponsorships on, needs no minimum number of fans, and makes the newest song free to advertise on.

do $$
declare
  v_id uuid;
  v_song uuid;
  v_artist uuid;
begin
  if not exists (select 1 from auth.users where id = 'a1700000-0000-4000-8000-000000000099') then
    raise exception 'This is not LT1. Nothing was changed.';
  end if;
  select id into v_id from auth.users where email = 'sponsor@lt1.test';
  if v_id is null then
    v_id := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change, email_change_token_new)
    select '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', 'sponsor@lt1.test',
      m.encrypted_password, now(), '{"provider":"email","providers":["email"]}', '{"sponsor_sign_up":true}',
      now(), now(), '', '', '', ''
    from auth.users m where m.id = 'a1700000-0000-4000-8000-000000000099';
    insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v_id, v_id::text, 'email',
      jsonb_build_object('sub', v_id::text, 'email', 'sponsor@lt1.test', 'email_verified', true), now(), now(), now());
  end if;

  perform public.set_feature_flag('sponsorships', 'everyone');
  update public.sponsorship_settings set min_people = 0;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_id, 'role', 'authenticated')::text, true);
  perform public.sponsor_register('Mango Lane Snacks', 'Test Sponsor');

  select t.id, t.uploader_id into v_song, v_artist from public.tracks t
   where t.media_kind = 'audio' and public.sponsorship_song_live(t.id) order by t.created_at desc limit 1;
  if v_song is not null then
    if not public.sponsorship_is_verified(v_artist) then
      insert into public.profile_badges (user_id, badge) values (v_artist, 'verified');
    end if;
    perform set_config('request.jwt.claims', jsonb_build_object('sub', v_artist, 'role', 'authenticated')::text, true);
    perform public.sponsorship_artist_set_price(v_song, 'cover', 0, true);
    perform public.sponsorship_artist_set_price(v_song, 'notification', 0, true);
  end if;

  perform set_config('request.jwt.claims', '', true);
  perform public.sponsorship_ops_set_premium(v_id, 'sponsor', now() + interval '1 year');
end $$;

select 'sponsor@lt1.test' as sponsor_login,
  coalesce((select t.title || ' by ' || u.email from public.sponsorship_prices x join public.tracks t on t.id = x.track_id
    join auth.users u on u.id = t.uploader_id where x.price_paise is not null order by x.updated_at desc limit 1),
    'no song yet: upload one on LT1, then run this again') as song_to_book;
