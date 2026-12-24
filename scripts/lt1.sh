#!/usr/bin/env bash
# lt1.sh: set up, rebuild and update LT1, the disposable test database (ADR-0038).
#
#   scripts/lt1.sh setup    save the connection to .env.lt1 (gitignored), once
#   scripts/lt1.sh reset    rebuild LT1 from supabase/migrations, keeping its people and songs
#   scripts/lt1.sh password change the password of the LT1 logins
#   scripts/lt1.sh apply    run only the migration files LT1 does not have yet
#   scripts/lt1.sh status   say what LT1 has, lacks, and gets wrong. Changes nothing
#
# It can only ever talk to LT1. The project ref is fixed below, Supabase's pooler picks
# the project from the user name, and that name must carry this ref. There is no flag,
# variable or default that points it anywhere else. A marker, pasted into LT1 by hand,
# must also be there before anything is written.
#
# Plain psql rather than `supabase db push`: four timestamps are shared by two migration
# files each, which the CLI's version-keyed history cannot represent.
#
# Runs on macOS's bash 3.2: no associative arrays, no mapfile.
set -euo pipefail

LT1_REF='dvgbjwhdwlpfltazawkb'
PROD_REF='fqzrmqnlgjeuxzinbqvs'
# Public by design, like the one in lib/supabase.ts. Scheduled jobs on LT1 send it.
LT1_ANON_KEY='sb_publishable_KFC0WNPSnCrKrrGT4eycyg_Ic9_i1El'

# Tables created before this date got their grants from Supabase automatically; later
# ones must grant their own (CLAUDE.md, "Production compatibility").
AUTO_GRANT_ENDS='20261030'

# Scheduled jobs left running on LT1. The rest are switched off: they send pushes, call
# other services, or delete accounts. Run one by hand to test it.
KEEP_JOBS="'refresh-music-scores','cron-history-prune'"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$ROOT/.env.lt1"
MIGRATIONS="$ROOT/supabase/migrations"
# Homebrew's libpq is keg-only, so psql is not on PATH after `brew install libpq`.
PATH="$PATH:/opt/homebrew/opt/libpq/bin:/usr/local/opt/libpq/bin"

die() { printf '\nSTOPPED: %s\n' "$*" >&2; exit 1; }
sha() { if command -v shasum >/dev/null; then shasum -a 256 "$1"; else sha256sum "$1"; fi | cut -d' ' -f1; }
q()   { psql -X -At -q -v ON_ERROR_STOP=1 "$@"; }

need_psql() {
  command -v psql >/dev/null || die 'psql (the database command line) is not installed. On a Mac:  brew install libpq'
}

# Splits a Supabase connection string, ignoring its password part, and refuses anything
# that is not LT1. Sets DB_USER, DB_HOST, DB_PORT.
parse_url() {
  local re='^postgres(ql)?://([^:@/]+)(:.*)?@([^:@/]+):([0-9]+)/postgres(\?.*)?$'
  case "$1" in *"$PROD_REF"*) die 'that is PRODUCTION. This script only works on LT1.' ;; esac
  [[ "$1" =~ $re ]] || die 'that does not look like a Supabase connection string.'
  DB_USER="${BASH_REMATCH[2]}"; DB_HOST="${BASH_REMATCH[4]}"; DB_PORT="${BASH_REMATCH[5]}"
  [ "$DB_USER" = "postgres.$LT1_REF" ] || die "that is not LT1's Session pooler string (its user should be postgres.$LT1_REF)."
  case "$DB_HOST" in *.pooler.supabase.com) ;; *) die "unexpected host: $DB_HOST" ;; esac
  [ "$DB_PORT" = 5432 ] || die 'use the "Session pooler" string (port 5432), not the "Transaction pooler" one.'
}

connect() {
  need_psql
  [ -f "$ENV_FILE" ] || die 'not set up yet. Run:  npm run lt1:setup'
  local url
  url="$(sed -n 's/^LT1_DATABASE_URL=//p' "$ENV_FILE")"
  PGPASSWORD="$(sed -n 's/^LT1_DB_PASSWORD=//p' "$ENV_FILE")"
  parse_url "$url"
  # Environment, not arguments: arguments are visible to every process on the machine.
  # Every PG* that could redirect the connection is cleared first.
  unset PGHOSTADDR PGSERVICE PGSERVICEFILE PGOPTIONS
  export PGHOST="$DB_HOST" PGPORT="$DB_PORT" PGUSER="$DB_USER" PGPASSWORD PGDATABASE=postgres
  export PGSSLMODE=require PGCONNECT_TIMEOUT=15
  q -c 'select 1' >/dev/null || die 'could not connect to LT1. Is it paused in the dashboard? Is the password right? To re-enter it: npm run lt1:setup'
}

MARKER_SQL="create schema if not exists lt1_guard;
create table if not exists lt1_guard.marker (this_is_lt1 boolean primary key);
insert into lt1_guard.marker values (true) on conflict do nothing;"

has_marker() { [ "$(q -c "select to_regclass('lt1_guard.marker') is not null")" = t ]; }

need_marker() {
  has_marker || die "this database is not marked as LT1. In the LT1 dashboard open SQL Editor, paste this and press Run:

$MARKER_SQL"
}

cmd_setup() {
  need_psql
  local url pass keep
  echo 'In the LT1 dashboard press "Connect" (top bar) and copy the "Session pooler" string.'
  printf 'Paste it here (leave [YOUR-PASSWORD] as it is): '; IFS= read -r url
  parse_url "$url"
  printf 'Database password (hidden while you type): '; IFS= read -rs pass; echo
  [ -n "$pass" ] || die 'no password entered.'
  keep=''; [ ! -f "$ENV_FILE" ] || keep="$(grep '^LT1_[A-Z]*_PASSWORD=' "$ENV_FILE" | grep -v '^LT1_DB_' || true)"
  ( umask 077; rm -f "$ENV_FILE"
    printf 'LT1_DATABASE_URL=postgresql://%s@%s:%s/postgres\nLT1_DB_PASSWORD=%s\n' \
      "$DB_USER" "$DB_HOST" "$DB_PORT" "$pass" > "$ENV_FILE"
    [ -z "$keep" ] || echo "$keep" >> "$ENV_FILE" )
  connect
  echo 'Connected to LT1.'
  need_marker
  # A teammate joining an LT1 already in use must not be told to rebuild it.
  if [ "$(q -c "select to_regclass('lt1_guard.applied') is not null")" = t ]; then
    echo 'All set. LT1 is already in use, so do not reset it. Next:  npm run lt1:status'
  else
    echo 'All set. Next:  npm run lt1:reset'
  fi
}

# Runs one migration and records it, in one transaction. Production's address and public
# key are swapped for LT1's on the way through, so a scheduled job can never call production.
run_file() {
  local f="$1" name tmp key
  name="$(basename "$f")"; tmp="$(mktemp)"; key="$LT1_ANON_KEY"
  sed -E -e "s/$PROD_REF/$LT1_REF/g" \
         -e "s/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/$key/g" "$f" > "$tmp"
  printf "\n;insert into lt1_guard.applied (file, sha256) values ('%s', '%s');\n" "$name" "$(sha "$f")" >> "$tmp"
  if ! q --single-transaction -f "$tmp" >/dev/null 2>"$tmp.err"; then
    grep -v 'NOTICE' "$tmp.err" | sed "s#$tmp#$name#g" >&2 || true
    rm -f "$tmp" "$tmp.err"
    die "$name failed, so nothing after it was run."
  fi
  rm -f "$tmp" "$tmp.err"
}

quiet_jobs() {
  q >/dev/null <<SQL
select cron.alter_job(jobid, active := jobname in ($KEEP_JOBS)) from cron.job;
SQL
}

cmd_reset() {
  connect; need_marker
  local answer others n=0 total f grants=on
  echo "This rebuilds LT1 ($(q -c 'select count(*) from auth.users') accounts). People, photos and songs are kept. Chats, likes, comments and"
  echo 'everything else start fresh.'
  echo 'Production is not touched.'
  if [ "$(q -c "select to_regclass('lt1_guard.applied') is not null")" = t ]; then
    others="$(compare | sed -n 's/^extra //p')"
    if [ -n "$others" ]; then
      printf '\nLT1 also has these files, which are not in your copy of the code. They may be a teammate'\''s work,\nand this removes them and their data. Ask first:\n%s\n\n' "$others"
    fi
  fi
  printf 'Type  reset lt1  to go ahead: '; IFS= read -r answer
  [ "$answer" = 'reset lt1' ] || die 'nothing was changed.'

  # Copied out of `public` first. Skipped when the last rebuild stopped halfway: the copy from
  # before it is still there, and is the good one.
  q >/dev/null <<'SQL' || die 'could not set the people and songs aside, so nothing was wiped.'
set client_min_messages = warning;
begin;
create table if not exists lt1_guard.state (complete boolean not null);
insert into lt1_guard.state select false where not exists (select 1 from lt1_guard.state);
create table if not exists lt1_guard.people (id uuid primary key, email text unique, password_hash text,
  username text, display_name text, bio text, avatar_url text, created_at timestamptz);
create table if not exists lt1_guard.songs (id uuid primary key, post_id uuid, person_id uuid, title text, media_kind text,
  audio_url text, video_url text, cover_url text, caption text, duration_seconds integer, waveform_peaks jsonb, created_at timestamptz);
alter table lt1_guard.songs add column if not exists credits jsonb not null default '[]';
do $$
begin
  if (select complete from lt1_guard.state) then
    delete from lt1_guard.people;
    insert into lt1_guard.people
      select u.id, u.email, u.encrypted_password, p.username, p.display_name, p.bio, p.avatar_url, p.created_at
      from auth.users u join public.profiles p on p.id = u.id where u.email is not null;
    delete from lt1_guard.songs;
    insert into lt1_guard.songs
      select t.id, o.id, t.uploader_id, t.title, t.media_kind, t.audio_url, t.video_url, t.cover_art_url,
             o.caption, t.duration_seconds, t.waveform_peaks, t.created_at,
             (select coalesce(jsonb_agg(jsonb_build_object('user_id', c.user_id, 'custom_name', c.custom_name, 'role', c.role,
                'status', c.status, 'created_at', c.created_at)), '[]') from public.track_collaborators c where c.track_id = t.id)
      from public.tracks t join public.posts o on o.track_id = t.id and o.kind = 'upload'
      join lt1_guard.people k on k.id = t.uploader_id
      where coalesce(t.audio_url, t.video_url) not like 'pending:%'
      on conflict do nothing;
  end if;
end $$;
update lt1_guard.state set complete = false;
commit;
SQL

  echo 'Wiping...'
  q >/dev/null 2>&1 <<'SQL' || die 'the wipe failed. Run "npm run lt1:status" and send the output to Claude.'
set client_min_messages = warning;
select 1 / (select count(*)::int from lt1_guard.marker);
create extension if not exists pg_cron with schema pg_catalog;
select cron.unschedule(jobid) from cron.job;
-- Also drops the sign-up trigger, which depends on public.handle_new_user().
drop schema if exists public cascade;
do $$
declare p record;
begin
  for p in select schemaname, tablename, policyname from pg_policies
            where (schemaname, tablename) in (('storage','objects'), ('storage','buckets'), ('realtime','messages'))
  loop
    execute format('drop policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
  end loop;
end $$;
delete from auth.users;
drop table if exists lt1_guard.applied;
drop table if exists lt1_guard.flags;
create table lt1_guard.applied (file text primary key, sha256 text not null, at timestamptz not null default now());

create schema public;
grant usage on schema public to anon, authenticated, service_role;
grant all on schema public to postgres;
alter default privileges in schema public grant all on tables    to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

-- Made in production's dashboard, so no migration creates it. The real function body
-- arrives with the migrations and replaces this one.
create function public.handle_new_user() returns trigger language plpgsql as $f$ begin return new; end $f$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
SQL

  total="$(ls "$MIGRATIONS"/*.sql | wc -l | tr -d ' ')"
  for f in "$MIGRATIONS"/*.sql; do
    n=$((n + 1))
    if [ "$grants" = on ] && [ "$(basename "$f" | cut -c1-8)" -gt "$AUTO_GRANT_ENDS" ]; then
      q >/dev/null <<'SQL'
alter default privileges in schema public revoke all on tables    from anon, authenticated, service_role;
alter default privileges in schema public revoke all on sequences from anon, authenticated, service_role;
SQL
      grants=off
    fi
    printf '\r\033[K[%s/%s] %s' "$n" "$total" "$(basename "$f")"
    run_file "$f"
  done
  printf '\r\033[KRan %s migration files.\n' "$total"
  quiet_jobs
  new_flags_on
  add_people
  add_page
  cmd_checks
  show_logins
}

# Made once and kept in .env.lt1. Not in the repo: LT1's address and key are public, so a
# committed password would let anyone in.
secret() {
  grep -q "^$1=" "$ENV_FILE" || echo "$1=$(node -p 'require("crypto").randomBytes(6).toString("hex")')" >> "$ENV_FILE"
  sed -n "s/^$1=//p" "$ENV_FILE"
}

# New feature flags start on here and off in production. Once each, so one switched off by hand
# stays off. The two Spotify switches keep the value their migrations gave them.
new_flags_on() {
  local on; on="$(q <<'SQL'
set client_min_messages = warning;
create table if not exists lt1_guard.flags (key text primary key);
with fresh as (insert into lt1_guard.flags select key from public.app_switches
    where key not in ('spotify_reposts', 'spotify_copied_links') on conflict do nothing returning key)
update public.app_switches s set enabled = true, testers_only = false from fresh f where f.key = s.key returning s.key;
SQL
  )"
  [ -z "$on" ] || printf 'ok    feature flags switched on: %s\n' "$(echo "$on" | tr '\n' ' ')"
}
# The password saved on this computer, if LT1 still accepts it. Somebody else may have set it.
login_password() {
  local pw; pw="$(sed -n "s/^$1=//p" "$ENV_FILE")"
  if [ -n "$pw" ] && [ "$({ printf "\\set pw '%s'\n" "$pw"; cat <<SQL
select encrypted_password = extensions.crypt(:'pw', encrypted_password) from auth.users where id = 'a1700000-0000-4000-8000-000000000$2';
SQL
  } | q -f -)" = t ]; then echo "$pw"; else echo '(not saved on this computer, ask a teammate)'; fi
}
show_logins() {
  cat <<EOF

Sign in to the LT1 page, or to the app on LT1:
  vvk.lt1@livil.com       $(login_password LT1_TEST_PASSWORD 099)
  susanth.lt1@livil.com   $(login_password LT1_COLLAB_PASSWORD 098)
Every artist uses the first password too, e.g. anirudh_test@lt1.test
EOF
}

# One password for both logins and every artist. Asked for, never an argument, so it stays out
# of the shell history and the public repo.
cmd_password() {
  connect; need_marker; need_built
  local pw
  umask 077
  read -rsp 'New password for the LT1 logins (nothing shows while you type): ' pw; echo
  case "$pw" in *[!A-Za-z0-9@._!#%+=-]*) die 'use only letters, numbers and @ . _ ! # % + = -' ;; esac
  [ "${#pw}" -ge 6 ] || die 'it needs at least 6 characters.'
  ( grep -vE '^LT1_(TEST|COLLAB)_PASSWORD=' "$ENV_FILE"
    printf 'LT1_TEST_PASSWORD=%s\nLT1_COLLAB_PASSWORD=%s\n' "$pw" "$pw" ) > "$ENV_FILE.new"
  chmod 600 "$ENV_FILE.new"; mv "$ENV_FILE.new" "$ENV_FILE"
  add_page
  { printf "\\set pw '%s'\n" "$pw"; cat <<'SQL'
update auth.users set encrypted_password = extensions.crypt(:'pw', extensions.gen_salt('bf'))
where email like '%@lt1.test' or id in ('a1700000-0000-4000-8000-000000000098', 'a1700000-0000-4000-8000-000000000099');
SQL
  } | q --single-transaction -f - >/dev/null || die 'the password was not changed.'
  echo 'ok    password changed for vvk.lt1@livil.com, susanth.lt1@livil.com and every artist'
}

# The web page's functions and its two logins. Safe to repeat.
add_page() {
  q --single-transaction -f "$ROOT/scripts/lt1-page.sql" >/dev/null || die 'setting up the LT1 page failed.'
  echo 'ok    the LT1 page is up to date'
}

add_people() {
  local pw collab; pw="$(secret LT1_TEST_PASSWORD)"; collab="$(secret LT1_COLLAB_PASSWORD)"
  { printf "\\set pw '%s'\n\\set collab_pw '%s'\n" "$pw" "$collab"; cat "$ROOT/scripts/lt1-seed.sql"; } \
    | q --single-transaction -f - >/dev/null || die 'adding the test accounts failed.'
  echo "ok    $(q -c 'select (select count(*) from lt1_guard.people) || $$ people and $$ || (select count(*) from lt1_guard.songs) || $$ songs are in place$$')"
}

# Prints "missing <file>", "changed <file>" or "extra <file>", one per line.
compare() {
  local have; have="$(q -c 'select file, sha256 from lt1_guard.applied' | tr '|' ' ')"
  { for f in "$MIGRATIONS"/*.sql; do echo "R $(basename "$f") $(sha "$f")"; done
    [ -z "$have" ] || echo "$have" | sed 's/^/D /'
  } | awk '$1=="R"{r[$2]=$3} $1=="D"{d[$2]=$3}
           END{for(f in r){if(!(f in d))print "missing",f; else if(d[f]!=r[f])print "changed",f}
               for(f in d)if(!(f in r))print "extra",f}' | sort
}

need_built() {
  [ "$(q -c "select to_regclass('lt1_guard.applied') is not null")" = t ] || die 'LT1 is empty. Run:  npm run lt1:reset'
}

cmd_apply() {
  connect; need_marker; need_built
  local diff f
  diff="$(compare)"
  if echo "$diff" | grep -q '^changed '; then
    echo "$diff" | grep '^changed '
    die 'these files were edited after LT1 ran them. Run:  npm run lt1:reset'
  fi
  for f in $(echo "$diff" | sed -n 's/^missing //p'); do
    echo "Running $f"
    run_file "$MIGRATIONS/$f"
  done
  quiet_jobs
  new_flags_on
  add_page
  cmd_checks
  show_logins
}

cmd_status() { connect; need_marker; need_built; cmd_checks; }

# One line per check, so the whole output can be pasted to Claude.
cmd_checks() {
  local diff out bad=0
  diff="$(compare)"
  if [ -z "$diff" ]; then echo 'ok    LT1 has every migration file'; else echo "$diff" | sed 's/^/note  /'; fi
  # A file, not $(...): macOS's bash 3.2 misparses a here-document inside one.
  out="$(mktemp)"
  q > "$out" <<SQL
with c(good, what) as (values
  ((select count(*) from pg_tables where schemaname = 'public') > 60, 'tables exist'),
  (not exists (select 1 from pg_tables where schemaname = 'public' and not rowsecurity), 'every table has row-level security on'),
  (has_table_privilege('authenticated', 'public.posts', 'select')
    and has_table_privilege('authenticated', 'public.profiles', 'select')
    and has_table_privilege('authenticated', 'public.messages', 'select'), 'the app may read posts, profiles and messages'),
  (exists (select 1 from pg_trigger where tgname = 'on_auth_user_created' and tgrelid = 'auth.users'::regclass), 'signing up creates a profile'),
  ((select count(*) from storage.buckets where id in ('tracks-media', 'avatars', 'chat-media')) = 3, 'the three file buckets exist'),
  (exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'), 'file access rules exist'),
  (exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'messages'), 'live chat updates are on'),
  (not exists (select 1 from public.push_config t where t::text like '%$PROD_REF%')
    and not exists (select 1 from public.chat_media_config t where t::text like '%$PROD_REF%')
    and not exists (select 1 from cron.job where command like '%$PROD_REF%'), 'nothing here points at production'),
  (not exists (select 1 from cron.job where active and jobname not in ($KEEP_JOBS)), 'risky scheduled jobs are off')
) select case when good then 'ok    ' else 'FAIL  ' end || what from c;
SQL
  cat "$out"
  if grep -q '^FAIL' "$out"; then bad=1; fi
  rm -f "$out"
  [ "$bad" = 0 ] || die 'LT1 has problems. Send the lines above to Claude.'
  echo 'LT1 is ready.'
}

case "${1:-}" in
  setup)  cmd_setup ;;
  reset)  cmd_reset ;;
  apply)  cmd_apply ;;
  password) cmd_password ;;
  status) cmd_status ;;
  *) sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
