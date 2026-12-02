#!/bin/bash
# Runs cms-smoke.mjs against the live release code with a disposable database,
# then checks that published content survives a restart. Run as root:
#   sudo bash cms-smoke.sh
set -euo pipefail
APP=/home/binzomah/app
REL=$(readlink -f "$APP/current")
T=$(setpriv --reuid=binzomah --regid=binzomah --init-groups mktemp -d "$APP/shared/backups/smoke.XXXXXX")
PID=''
cleanup() { if [ -n "$PID" ]; then kill "$PID" 2>/dev/null || true; fi; rm -rf --one-file-system -- "$T"; }
trap cleanup EXIT
as_app() { setpriv --reuid=binzomah --regid=binzomah --init-groups --inh-caps=-all env -i PATH=/usr/bin:/bin HOME=/nonexistent "$@"; }

export SMOKE_EMAIL="smoke-$(date +%s)@example.invalid"
export SMOKE_PASSWORD="$(head -c 24 /dev/urandom | base64 | tr -d '/+=')"
as_app SMOKE_EMAIL="$SMOKE_EMAIL" SMOKE_PASSWORD="$SMOKE_PASSWORD" /usr/bin/node --input-type=module -e "
  const { openDatabase } = await import('$REL/tools/server/cms/database.ts')
  const { hashPassword } = await import('$REL/tools/server/cms/password.ts')
  const db = openDatabase('$T/admin.sqlite')
  db.prepare('INSERT INTO users VALUES(?,?)').run(process.env.SMOKE_EMAIL, await hashPassword(process.env.SMOKE_PASSWORD))
  db.close()"

start() {
  # Simple command (not the as_app function) so $! is node's own PID.
  setpriv --reuid=binzomah --regid=binzomah --init-groups --inh-caps=-all env -i PATH=/usr/bin:/bin HOME=/nonexistent \
    NODE_ENV=production NUXT_ADMIN_ENABLED=true NUXT_ADMIN_DB_PATH="$T/admin.sqlite" NUXT_ADMIN_ORIGIN=https://binzomahcosmetics.com \
    NUXT_ADMIN_SECURE_COOKIES=true NUXT_ADMIN_TRUST_PROXY=true NUXT_PUBLIC_SITE_URL=https://binzomahcosmetics.com VIPS_CONCURRENCY=2 \
    NODE_OPTIONS=--max-old-space-size=384 NITRO_HOST=127.0.0.1 NITRO_PORT=3101 /usr/bin/node "$REL/.output/server/index.mjs" >>"$T/server.log" 2>&1 &
  PID=$!
  for _ in $(seq 1 60); do curl -fs -o /dev/null http://127.0.0.1:3101/en && return 0; sleep 0.25; done
  return 1
}
start
SMOKE_ORIGIN=https://binzomahcosmetics.com SMOKE_PID=$PID SMOKE_SHARP="$REL/.output/server/node_modules/sharp/dist/index.mjs" \
  /usr/bin/node "$(dirname "$0")/cms-smoke.mjs" | tee "$T/result.json" || { echo '--- server log ---'; tail -n 30 "$T/server.log"; }
marker=$(sed -n 's/^ "marker": "\(.*\)"$/\1/p' "$T/result.json")
kill "$PID"; wait "$PID" 2>/dev/null || true
start
if curl -fs http://127.0.0.1:3101/api/content | grep -q "$marker"; then echo 'persistence after restart: ok'; else echo 'persistence after restart: FAILED'; exit 1; fi
