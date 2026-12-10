#!/bin/sh
# Starts the API (Docker CMD and `npm start`). AletCloud app hosting has no release step, so this
# is also where migrations run: every deploy migrates before the new version takes traffic.
#   RUN_MIGRATIONS=false   skip migrations
#   SEED_ON_START=true     first deploy: starting catalogue, settings, website photos and the first
#                          administrator (skips anything that exists), and set up the bucket
set -e

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  node dist/scripts/migrate.js
fi

if [ "${SEED_ON_START:-false}" = "true" ]; then
  node dist/scripts/seed.js
  node dist/scripts/setup-storage.js || echo "! storage setup failed; finish it in the storage console"
fi

exec node --enable-source-maps dist/src/index.js
