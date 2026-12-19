#!/usr/bin/env bash
# Runs the database checks on a throwaway local Postgres:
#   1. starts an empty Postgres in a temp folder
#   2. loads a small stand-in for Supabase (tests/shim.sql)
#   3. applies every migration in order
#   4. runs every test file in supabase/tests (except shim.sql)
# Needs Postgres 15 or newer installed (initdb, pg_ctl, psql). No Docker.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
migrations="$here/../migrations"

bindir="${PG_BINDIR:-}"
if [ -z "$bindir" ]; then
  if command -v pg_config >/dev/null 2>&1 && [ -x "$(pg_config --bindir)/initdb" ]; then
    bindir="$(pg_config --bindir)"
  else
    bindir="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)"
  fi
fi
[ -x "$bindir/initdb" ] || { echo "Postgres not found; set PG_BINDIR" >&2; exit 1; }

work="$(mktemp -d)"
port="${PGTEST_PORT:-54329}"
cleanup() { "$bindir/pg_ctl" -D "$work/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$work"; }
trap cleanup EXIT

"$bindir/initdb" -D "$work/data" -U postgres -A trust >/dev/null
"$bindir/pg_ctl" -D "$work/data" -o "-p $port -k $work -c listen_addresses='' -c wal_level=logical" -l "$work/log" -w start >/dev/null

run() { "$bindir/psql" -h "$work" -p "$port" -U postgres -d postgres -X -q -v ON_ERROR_STOP=1 "$@"; }

run -f "$here/shim.sql" >/dev/null
for f in $(ls "$migrations"/*.sql | sort); do
  echo "migration: $(basename "$f")"
  run -f "$f" >/dev/null
done
for f in $(ls "$here"/*.sql | sort); do
  [ "$(basename "$f")" = "shim.sql" ] && continue
  echo "tests: $(basename "$f")"
  run -f "$f" 2>&1 >/dev/null | sed -e 's/^psql:[^ ]* NOTICE:  /  /'
done
