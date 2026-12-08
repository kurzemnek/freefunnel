#!/bin/sh
set -eu

cd /app/apps/realtime
node /usr/local/bin/write-partykit-env.mjs
export NODE_OPTIONS="${NODE_OPTIONS:-} --no-node-snapshot"
export HOSTNAME="${HOSTNAME:-0.0.0.0}"
exec pnpm exec partykit dev --port "${PORT:-1999}"
