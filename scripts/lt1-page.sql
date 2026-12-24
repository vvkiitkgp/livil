-- What /studio/lt1 (web/src/screens/Lt1.tsx) may do on LT1, and the two logins that may do it.
-- Run by every `lt1:reset` and `lt1:apply`, so it must be safe to repeat.
-- Never a migration: it must not exist in production.
--
-- Every function checks lt1_is_admin() first. The two managers are known by their fixed ids
-- (…098, …099), not by email. Signing in as an artist gives none of this.

-- Logins made before 2026-12-25 were called me@ and collab@lt1.test. Passwords are unchanged.
create temp table lt1_managers on commit drop as
select * from (values
  ('a1700000-0000-4000-8000-000000000098'::uuid, 'susanth.lt1@livil.com', 'susanth_test', 'Susanth', 'collab_test', 'Collaborator'),
  ('a1700000-0000-4000-8000-000000000099'::uuid, 'vvk.lt1@livil.com', 'vvk_test', 'Vvk', 'me_test', 'Me on LT1')
) v(id, email, username, name, old_username, old_name);

update auth.users u set email = m.email, raw_user_meta_data = u.raw_user_meta_data || jsonb_build_object('username', m.username, 'display_name', m.name)
from lt1_managers m where u.id = m.id and u.email <> m.email;
update auth.identities i set identity_data = i.identity_data || jsonb_build_object('email', m.email)
from lt1_managers m where i.user_id = m.id and i.provider = 'email' and i.identity_data ->> 'email' <> m.email;
alter table public.profiles disable trigger trg_enforce_username_immutable;
update public.profiles p set username = m.username from lt1_managers m where p.id = m.id and p.username = m.old_username;
alter table public.profiles enable trigger trg_enforce_username_immutable;
update public.profiles p set display_name = m.name from lt1_managers m where p.id = m.id and p.display_name = m.old_name;

create or replace function public.lt1_is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.uid() in ('a1700000-0000-4000-8000-000000000098', 'a1700000-0000-4000-8000-000000000099'), false)
     and exists (select 1 from auth.users where id = auth.uid());
$$;

create or replace function public.lt1_check() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.lt1_is_admin() then raise exception 'This login cannot manage LT1' using errcode = '42501'; end if;
end $$;

create or replace function public.lt1_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.lt1_check();
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'name', p.display_name, 'username', p.username, 'bio', p.bio, 'photo', p.avatar_url,
      'email', u.email, 'fixed', p.id in ('a1700000-0000-4000-8000-000000000098', 'a1700000-0000-4000-8000-000000000099'),
      'songs', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title,
                  'url', coalesce(t.audio_url, t.video_url), 'cover', t.cover_art_url) order by t.created_at desc), '[]'::jsonb)
                from public.tracks t where t.uploader_id = p.id and coalesce(t.audio_url, t.video_url) not like 'pending:%')
    ) order by p.id in ('a1700000-0000-4000-8000-000000000098', 'a1700000-0000-4000-8000-000000000099'), lower(p.display_name)), '[]'::jsonb)
    from public.profiles p join auth.users u on u.id = p.id);
end $$;

-- No id: a new profile. Its password is the one every test account shares.
create or replace function public.lt1_save_person(p_id uuid, p_name text, p_bio text, p_photo text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := p_id;
  v_base text;
  v_username text;
  v_try int := 1;
begin
  perform public.lt1_check();
  if coalesce(btrim(p_name), '') = '' then raise exception 'Give the profile a name'; end if;
  if v_id is null then
    v_id := gen_random_uuid();
    v_base := left(regexp_replace(lower(p_name), '[^a-z0-9]', '', 'g'), 20);
    if v_base = '' then v_base := 'person'; end if;
    v_username := v_base || '_test';
    while exists (select 1 from public.profiles where username = v_username)
       or exists (select 1 from auth.users where email = v_username || '@lt1.test') loop
      v_try := v_try + 1;
      v_username := v_base || v_try || '_test';
    end loop;
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change, email_change_token_new)
    select '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_username || '@lt1.test',
      m.encrypted_password, now(), '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('username', v_username, 'display_name', btrim(p_name)), now(), now(), '', '', '', ''
    from auth.users m where m.id = 'a1700000-0000-4000-8000-000000000099';
    insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v_id, v_id::text, 'email', jsonb_build_object('sub', v_id::text,
      'email', v_username || '@lt1.test', 'email_verified', true), now(), now(), now());
  end if;
  update public.profiles set display_name = btrim(p_name), bio = nullif(btrim(p_bio), ''),
    avatar_url = p_photo, guide_seen_at = coalesce(guide_seen_at, now()) where id = v_id;
  if not found then raise exception 'That profile no longer exists'; end if;
  return v_id;
end $$;

create or replace function public.lt1_delete_person(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.lt1_check();
  if p_id in ('a1700000-0000-4000-8000-000000000098', 'a1700000-0000-4000-8000-000000000099') then
    raise exception 'This login is needed to manage LT1, so it cannot be deleted';
  end if;
  delete from public.tracks where uploader_id = p_id;
  delete from auth.users where id = p_id;
end $$;

-- Adds a song with its post, or changes the title and cover of one that exists.
create or replace function public.lt1_save_song(p_id uuid, p_person uuid, p_title text, p_url text, p_cover text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_video boolean := p_url ~* '\.(mp4|mov)$';
begin
  perform public.lt1_check();
  if coalesce(btrim(p_title), '') = '' then raise exception 'Give the song a title'; end if;
  update public.tracks set title = left(btrim(p_title), 120), cover_art_url = p_cover where id = p_id;
  if found then return; end if;
  insert into public.tracks (id, uploader_id, title, media_kind, audio_url, video_url, cover_art_url)
  values (p_id, p_person, left(btrim(p_title), 120), case when v_video then 'video' else 'audio' end,
    case when not v_video then p_url end, case when v_video then p_url end, p_cover);
  insert into public.posts (author_id, kind, track_id) values (p_person, 'upload', p_id);
end $$;

create or replace function public.lt1_delete_song(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.lt1_check();
  delete from public.posts where track_id = p_id;
  delete from public.tracks where id = p_id;
end $$;

revoke execute on function public.lt1_is_admin(), public.lt1_check(), public.lt1_list(),
  public.lt1_save_person(uuid, text, text, text), public.lt1_delete_person(uuid),
  public.lt1_save_song(uuid, uuid, text, text, text), public.lt1_delete_song(uuid) from public, anon;
grant execute on function public.lt1_is_admin(), public.lt1_list(),
  public.lt1_save_person(uuid, text, text, text), public.lt1_delete_person(uuid),
  public.lt1_save_song(uuid, uuid, text, text, text), public.lt1_delete_song(uuid) to authenticated;

drop policy if exists lt1_admin_files on storage.objects;
create policy lt1_admin_files on storage.objects for all to authenticated
  using (bucket_id in ('tracks-media', 'avatars') and public.lt1_is_admin())
  with check (bucket_id in ('tracks-media', 'avatars') and public.lt1_is_admin());
