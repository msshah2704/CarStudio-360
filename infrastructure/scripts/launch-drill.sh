#!/usr/bin/env bash
# Only use with a private, disposable local Compose project containing synthetic data.
set -euo pipefail
if [[ "${GITHUB_ACTIONS:-}" != true && "${COMPOSE_PROJECT_NAME:-}" != cs360security27 ]]; then
 echo "Use a disposable security test project." >&2
 exit 1
fi
export CHECK_DB="cleancheck_$(date +%s)"
restore="restore_$(date +%s)"
pg() { docker compose exec -T postgres "$@"; }
pg createdb -U studio "$CHECK_DB"
pg pg_dump -U studio --schema-only studio | pg psql -U studio -q -v ON_ERROR_STOP=1 -d "$CHECK_DB"
pnpm exec tsx --env-file=.env tests/clean-launch.mjs
pg createdb -U studio "$restore"
pg pg_dump -U studio -Fc "$CHECK_DB" | pg pg_restore -U studio --exit-on-error -d "$restore"
for db in "$CHECK_DB" "$restore"; do
 # Each administrator enrolls once and then completes one successful login.
 counts=$(pg psql -U studio -d "$db" -At -v ON_ERROR_STOP=1 -c "
   select (select count(*) from staff where factor is not null),
          (select count(*) from membership),
          count(distinct member) filter (where action='security.bootstrap'),
          count(distinct member) filter (where action='login'),
          count(*) from audit")
 if [[ "$counts" != "2|2|2|2|4" ]]; then
  echo "Unexpected staff|memberships|enrollments|logins|audit rows in $db: $counts" >&2
  exit 1
 fi
done
echo "PASS isolated PostgreSQL archive restore and record counts"
