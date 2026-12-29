#!/usr/bin/env bash
set -euo pipefail
# CI uses a temporary local cluster with no production credentials or network listener.
cluster=$(mktemp -d)
export PATH="$(pg_config --bindir):$PATH" PGHOST="$cluster"
initdb -D "$cluster/pgdata" -A trust > /dev/null
pg_ctl -D "$cluster/pgdata" -o "-k $cluster -c listen_addresses=''" -l "$cluster/pg.log" start
trap 'pg_ctl -D "$cluster/pgdata" stop; rm -rf "$cluster"' EXIT
sql(){ psql -d postgres -v ON_ERROR_STOP=1 "$@"; }
sql -f tests/events-fixture.sql
sql -f tests/events-check.sql
sql -f tests/hub-local.sql
# Real concurrent clients race for the final seat.
for id in 2 3 4 5; do
 (sql -c "set role authenticated; set test.actor='10000000-0000-4000-8000-00000000000$id'; select hl_event_action('reserve','20000000-0000-4000-8000-000000000001');" > "$cluster/$id" 2>&1 || true) &
done
wait
test "$(sql -Atc 'select count(*) from hl_private.hl_event_tickets')" = 1
test "$(grep -l 'Sold out' "$cluster"/[2345] | wc -l)" = 3
echo 'PASS event authorization, external links, moderation, wallet, cancellation, check-in and concurrent reservations'
if [[ -n "${CHROMIUM_PATH:-}" ]]; then
  HL_TEST_CLUSTER="$cluster" node tests/events-end-to-end.cjs
fi
