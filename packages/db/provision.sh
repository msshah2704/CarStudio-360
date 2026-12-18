set -eu
# Local Compose only
. ./.env
password=$(node -e 'console.log(new URL(process.argv[1]).password)' "$API_DATABASE_URL")
docker compose exec -T postgres psql -U studio -v ON_ERROR_STOP=1 -v password="$password" < packages/db/runtime.sql
