#!/bin/sh
set -eu
export GATEWAY_URL=http://127.0.0.1:3100 NEXT_TELEMETRY_DISABLED=1
pnpm install --prod=false --frozen-lockfile --ignore-scripts
for app in gateway identity catalogue inventory worker web; do
 pnpm --filter "@studio/$app" build
done
