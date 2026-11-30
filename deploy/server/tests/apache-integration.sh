#!/bin/bash
# End-to-end test through the real request path: TLS -> Apache (ModSecurity,
# Basic Auth, preview gate) -> Nitro -> SQLite. Run as root on the server:
#   bash apache-integration.sh
# The production database is backed up first and restored at the end (also a
# restore drill). Temporary Basic Auth users and a temporary CMS user are
# created with random secrets that are never printed and are removed afterwards.
set -uo pipefail
umask 077
HOST=binzomahcosmetics.com
IP=92.205.109.37
APP=/home/binzomah/app
REL=$(readlink -f "$APP/current")
ETC=/etc/binzomah/apache
DB=$APP/shared/data/admin.sqlite
NODE=/usr/bin/node
W=$(mktemp -d /root/binzomah-it.XXXXXX)
JAR=$W/jar
PASS=0; FAIL=0
ok() { PASS=$((PASS + 1)); printf 'ok   %s\n' "$*"; }
bad() { FAIL=$((FAIL + 1)); printf 'FAIL %s\n' "$*"; }
expect() { [ "$2" = "$3" ] && ok "$1 ($3)" || bad "$1: expected $2, got $3"; }
as_app() { setpriv --reuid=binzomah --regid=binzomah --init-groups --inh-caps=-all env -i PATH=/usr/bin:/bin HOME=/nonexistent "$@"; }
rnd() { openssl rand -hex "$1"; }
c() { curl -s --resolve "$HOST:443:$IP" --resolve "$HOST:80:$IP" --resolve "www.$HOST:443:$IP" "$@"; }
code() { c -o /dev/null -w '%{http_code}' "$@"; }

PV_USER=it-preview-$(rnd 4); PV_PASS=$(rnd 24)
AD_USER=it-admin-$(rnd 4); AD_PASS=$(rnd 24)
CMS_EMAIL=it-$(rnd 4)@example.invalid; CMS_PASS=$(rnd 24)
printf 'user = "%s:%s"\n' "$PV_USER" "$PV_PASS" > "$W/pv.cfg"
printf 'user = "%s:%s"\n' "$AD_USER" "$AD_PASS" > "$W/ad.cfg"
printf '{"email":"%s","password":"%s"}' "$CMS_EMAIL" "$CMS_PASS" > "$W/login.json"
ADM=(-K "$W/ad.cfg" -b "$JAR" -c "$JAR")

cleanup() {
  htpasswd -D "$ETC/htpasswd-preview" "$PV_USER" >/dev/null 2>&1
  htpasswd -D "$ETC/htpasswd-admin" "$AD_USER" >/dev/null 2>&1
  rm -rf -- "$W"
}
trap cleanup EXIT

modsec_log=/etc/apache2/logs/modsec_audit.log
err_log=/etc/apache2/logs/error_log
ms0=$(stat -c %s "$modsec_log" 2>/dev/null || echo 0)
er0=$(stat -c %s "$err_log" 2>/dev/null || echo 0)

echo '== setup'
stamp=$(date -u +%Y%m%dT%H%M%SZ)
PRE=$APP/shared/backups/pre-integration-$stamp.sqlite
as_app NUXT_ADMIN_DB_PATH="$DB" "$NODE" "$REL/tools/scripts/admin-backup.mjs" "$PRE" >/dev/null
as_app sqlite3 "$PRE" 'PRAGMA journal_mode=DELETE;' >/dev/null
expect 'pre-test backup integrity' ok "$(as_app sqlite3 -readonly "$PRE" 'PRAGMA integrity_check;')"
as_app sh -c 'cd "$1" && sha256sum "$2" > "$2.sha256"' _ "$(dirname "$PRE")" "$(basename "$PRE")"
users0=$(as_app sqlite3 -readonly "$DB" 'SELECT count(*) FROM users;')
content0=$(curl -s http://127.0.0.1:3100/api/content | sha256sum | cut -c1-16)
htpasswd -B -C 12 -i "$ETC/htpasswd-preview" "$PV_USER" < <(printf '%s' "$PV_PASS") 2>/dev/null
htpasswd -B -C 12 -i "$ETC/htpasswd-admin" "$AD_USER" < <(printf '%s' "$AD_PASS") 2>/dev/null
as_app CMS_EMAIL="$CMS_EMAIL" CMS_PASS="$CMS_PASS" "$NODE" --input-type=module -e "
  const { openDatabase } = await import('$REL/tools/server/cms/database.ts')
  const { hashPassword } = await import('$REL/tools/server/cms/password.ts')
  const db = openDatabase('$DB')
  db.prepare('INSERT INTO users VALUES(?,?)').run(process.env.CMS_EMAIL, await hashPassword(process.env.CMS_PASS))
  db.close()"

echo '== public visitors (no preview cookie)'
expect 'apex / still Coming Soon' "$(sha256sum < /home/binzomah/public_html/index.html | cut -c1-16)" "$(c https://$HOST/ | sha256sum | cut -c1-16)"
expect 'public /en not proxied' 404 "$(code https://$HOST/en)"
expect 'public /api/content not proxied' 404 "$(code https://$HOST/api/content)"
expect 'HTTP -> HTTPS' '301 https://binzomahcosmetics.com/en?a=1' "$(c -o /dev/null -w '%{http_code} %{redirect_url}' "http://$HOST/en?a=1")"
expect 'www -> apex' '301 https://binzomahcosmetics.com/ar' "$(c -o /dev/null -w '%{http_code} %{redirect_url}' https://www.$HOST/ar)"
expect 'HTTP /.well-known not redirected' 404 "$(code http://$HOST/.well-known/acme-challenge/it-probe)"
expect 'HTTPS /.well-known not proxied' 404 "$(code https://$HOST/.well-known/pki-validation/it-probe)"
expect 'forged preview cookie' 404 "$(code -H 'Cookie: binz_preview=0000' https://$HOST/en)"

echo '== preview gate'
expect 'preview entry without credentials' 401 "$(code https://$HOST/__binzomah-preview)"
expect 'preview entry with wrong password' 401 "$(code -u "$PV_USER:wrong" https://$HOST/__binzomah-preview)"
expect 'admin credentials do not open preview' 401 "$(code -K "$W/ad.cfg" https://$HOST/__binzomah-preview)"
hdr=$(c -D - -o /dev/null -K "$W/pv.cfg" -c "$JAR" https://$HOST/__binzomah-preview | tr -d '\r')
expect 'preview entry redirects to /en' 'https://binzomahcosmetics.com/en' "$(sed -n 's/^location: //Ip' <<<"$hdr")"
ck=$(grep -i '^set-cookie: binz_preview=' <<<"$hdr")
[[ $ck =~ [Ss]ecure && $ck =~ HttpOnly && $ck =~ SameSite=Lax ]] && ok 'preview cookie is Secure, HttpOnly, SameSite=Lax' || bad "preview cookie flags: ${ck%%=*}"
expect 'preview: /en via proxy' 200 "$(code -b "$JAR" https://$HOST/en)"
VJAR=$W/visitor.jar; cp "$JAR" "$VJAR"   # preview cookie only; never gets the CMS session

echo '== TLS, HTTP/2, headers, caching, compression'
expect 'certificate verifies for apex (system CA)' 0 "$(c -o /dev/null -w '%{ssl_verify_result}' -b "$JAR" https://$HOST/en)"
expect 'HTTP/2 negotiated' 2 "$(c -o /dev/null -w '%{http_version}' -b "$JAR" https://$HOST/en)"
H=$(c -D - -o "$W/en.html" -b "$JAR" -H 'Accept-Encoding: br, gzip' https://$HOST/en | tr -d '\r' | tr 'A-Z' 'a-z')
for h in strict-transport-security content-security-policy x-content-type-options x-frame-options referrer-policy permissions-policy; do
  expect "header $h exactly once" 1 "$(grep -c "^$h:" <<<"$H")"
done
expect 'HTML compressed' br "$(sed -n 's/^content-encoding: //p' <<<"$H")"
grep -q "frame-ancestors 'none'" <<<"$H" && ok 'CSP frame-ancestors none' || bad 'CSP frame-ancestors missing'
grep -q "script-src 'self' 'sha256-" <<<"$H" && ok 'CSP hashes inline scripts (no unsafe-inline for scripts)' || bad 'CSP script-src unexpected'
asset=$(c -b "$JAR" --compressed https://$HOST/en | grep -o '/_nuxt/[A-Za-z0-9._-]*\.js' | head -n 1)
expect "asset $asset cache" 'public, max-age=31536000, immutable' "$(c -I -b "$JAR" "https://$HOST$asset" | tr -d '\r' | sed -n 's/^cache-control: //Ip')"
for p in /en /ar /en/about /ar/about /en/brands /ar/brands /en/capabilities /ar/capabilities /en/network /ar/network /en/contact /ar/contact /sitemap.xml /robots.txt /api/content; do
  expect "page $p" 200 "$(code -b "$JAR" "https://$HOST$p")"
done
c -b "$JAR" https://$HOST/ar | grep -q 'dir="rtl"' && ok 'Arabic page is RTL' || bad 'Arabic page not RTL'
expect 'sitemap <loc>/href use canonical origin only' 0 "$(c -b "$JAR" https://$HOST/sitemap.xml | grep -oE '(<loc>|href=")https?://[^/<"]*' | sed -E 's/^(<loc>|href=")//' | sort -u | grep -vc '^https://binzomahcosmetics.com$')"
expect 'forged X-Forwarded-Host ignored by SEO URLs' 0 "$(c -b "$JAR" -H 'X-Forwarded-Host: evil.example' https://$HOST/sitemap.xml | grep -c evil.example)"
canon=$(c -b "$JAR" -H 'X-Forwarded-Host: evil.example' https://$HOST/en | grep -oE '<link[^>]*rel="canonical"[^>]*>' | grep -oE 'href="[^"]*"' | head -n 1)
expect 'canonical link (forged X-Forwarded-Host)' 'href="https://binzomahcosmetics.com/en"' "$canon"
expect 'unknown Host header not proxied' 0 "$(curl -sk --resolve "$HOST:443:$IP" -H 'Host: evil.example' https://$HOST/en | grep -c '__NUXT')"

echo '== Basic Auth coverage of every admin route (preview cookie, no admin creds)'
for spec in 'GET /en/admin' 'GET /ar/admin' 'GET /en/admin/login' 'GET /ar/admin/media' 'GET /admin' 'GET /EN/Admin' 'GET /en/admin/' 'GET /en//admin' 'GET /%65n/admin' 'GET /en/admin/../admin' 'GET /api/admin/session' 'GET /api/admin/workspace' 'PUT /api/admin/workspace' 'POST /api/admin/login' 'POST /api/admin/logout' 'POST /api/admin/publish' 'POST /api/admin/restore' 'GET /api/admin/preview' 'GET /api/admin/enquiries' 'POST /api/admin/enquiries' 'PATCH /api/admin/enquiries' 'GET /api/admin/media' 'POST /api/admin/media' 'GET /API/ADMIN/session' 'GET /api//admin/session' 'GET /%61pi/admin/session' 'GET /en?preview=1' 'GET /ar/brands?x=1&preview=1'; do
  m=${spec%% *}; p=${spec#* }
  r=$(c -o /dev/null -w '%{http_code}' --path-as-is -X "$m" -b "$JAR" "https://$HOST$p")
  expect "unauthenticated $m $p" 401 "$r"
done
realm=$(c -D - -o /dev/null -b "$JAR" https://$HOST/api/admin/session | tr -d '\r' | sed -n 's/^www-authenticate: //Ip')
expect 'realm' 'Basic realm="Binzomah CMS"' "$realm"
expect 'preview credentials do not open the CMS' 401 "$(code -K "$W/pv.cfg" -b "$JAR" https://$HOST/api/admin/session)"
expect 'public /api/content needs no auth' 200 "$(code -b "$JAR" https://$HOST/api/content)"
expect 'public home needs no auth' 200 "$(code -b "$JAR" https://$HOST/ar)"

echo '== CMS through Apache (Basic Auth + session + CSRF)'
expect 'Basic Auth passes; app still requires its own session' 401 "$(code "${ADM[@]}" https://$HOST/api/admin/session)"
expect 'dashboard login page' 200 "$(code "${ADM[@]}" https://$HOST/en/admin/login)"
expect 'login with foreign Origin' 403 "$(code "${ADM[@]}" -H 'Origin: https://evil.example' -H 'Content-Type: application/json' --data-binary @"$W/login.json" https://$HOST/api/admin/login)"
L=$(c "${ADM[@]}" -D "$W/login.h" -H "Origin: https://$HOST" -H 'Content-Type: application/json' --data-binary @"$W/login.json" https://$HOST/api/admin/login)
expect 'CMS login through Apache' 200 "$(sed -n '1s/^HTTP\/[0-9.]* \([0-9]*\).*/\1/p' "$W/login.h")"
sc=$(tr -d '\r' < "$W/login.h" | grep -i '^set-cookie: binzomh_session=')
[[ $sc =~ HttpOnly && $sc =~ [Ss]ecure && $sc =~ SameSite=Strict ]] && ok 'session cookie Secure, HttpOnly, SameSite=Strict' || bad 'session cookie flags'
CSRF=$("$NODE" -e 'console.log(JSON.parse(process.argv[1]).csrf)' "$L")
MUT=("${ADM[@]}" -H "Origin: https://$HOST" -H "x-csrf-token: $CSRF")
expect 'session visible with both layers' 200 "$(code "${ADM[@]}" https://$HOST/api/admin/session)"
c "${ADM[@]}" https://$HOST/api/admin/workspace > "$W/ws.json"
marker="Integration $(rnd 4)"
"$NODE" -e '
  const fs = require("fs"); const ws = JSON.parse(fs.readFileSync(process.argv[1]))
  ws.draft.copy.home.find(r => r.path === "hero.headline").en = process.argv[2]
  ws.draft.copy.home.find(r => r.path === "hero.headline").ar = "عنوان تجريبي للتكامل — اختبار"
  fs.writeFileSync(process.argv[3], JSON.stringify({ revision: ws.revision, draft: ws.draft }))' "$W/ws.json" "$marker" "$W/put.json"
echo "   workspace PUT body: $(stat -c %s "$W/put.json") bytes"
expect 'PUT without CSRF token' 403 "$(code "${ADM[@]}" -X PUT -H "Origin: https://$HOST" -H 'Content-Type: application/json' --data-binary @"$W/put.json" https://$HOST/api/admin/workspace)"
r=$(c "${MUT[@]}" -o "$W/saved.json" -w '%{http_code}' -X PUT -H 'Content-Type: application/json' --data-binary @"$W/put.json" https://$HOST/api/admin/workspace)
expect 'save draft (full workspace JSON through ModSecurity)' 200 "$r"
expect 'draft not public before publish' 0 "$(c -b "$JAR" https://$HOST/api/content | grep -c "$marker")"
rev=$("$NODE" -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1])).revision)' "$W/saved.json")
expect 'publish' 200 "$(code "${MUT[@]}" -H 'Content-Type: application/json' --data-binary "{\"revision\":$rev}" https://$HOST/api/admin/publish)"
expect 'published text on /en (SSR)' 1 "$(c -b "$JAR" https://$HOST/en | grep -c "$marker")"
c -b "$JAR" https://$HOST/ar | grep -q 'عنوان تجريبي للتكامل' && ok 'published Arabic text on /ar' || bad 'Arabic text missing on /ar'

SHARP=$REL/.output/server/node_modules/sharp/dist/index.mjs
"$NODE" --input-type=module -e "
  const { default: sharp } = await import('$SHARP')
  const fs = await import('node:fs')
  const small = await sharp({ create: { width: 6000, height: 4000, channels: 3, noise: { type: 'gaussian', mean: 128, sigma: 12 } } }).jpeg({ quality: 70 }).toBuffer()
  let big
  for (const q of [97, 95, 93, 90, 85]) { big = await sharp({ create: { width: 4000, height: 3000, channels: 3, noise: { type: 'gaussian', mean: 128, sigma: 60 } } }).jpeg({ quality: q }).toBuffer(); if (big.length < 10 * 1024 * 1024) break }
  fs.writeFileSync('$W/small.jpg', small); fs.writeFileSync('$W/big.jpg', big)
  fs.writeFileSync('$W/evil.svg', '<svg xmlns=\"http://www.w3.org/2000/svg\" onload=\"alert(1)\"/>')"
echo "   upload sizes: small=$(stat -c %s "$W/small.jpg") big=$(stat -c %s "$W/big.jpg")"
for f in small big; do
  r=$(c "${MUT[@]}" -o "$W/$f.up.json" -w '%{http_code} %{time_total}' -H 'Content-Type: image/jpeg' --data-binary @"$W/$f.jpg" https://$HOST/api/admin/media)
  expect "upload $f JPEG (image/jpeg through ModSecurity) [${r#* }s]" 200 "${r%% *}"
done
expect 'SVG upload rejected by the app' 422 "$(code "${MUT[@]}" -H 'Content-Type: image/svg+xml' --data-binary @"$W/evil.svg" https://$HOST/api/admin/media)"
src=$("$NODE" -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1])).src)' "$W/small.up.json" 2>/dev/null)
expect 'unpublished upload hidden from visitors' 401 "$(code -b "$VJAR" "https://$HOST$src")"
expect 'upload visible to the signed-in editor' 200 "$(code "${ADM[@]}" "https://$HOST$src")"
c "${ADM[@]}" https://$HOST/api/admin/workspace > "$W/ws2.json"
"$NODE" -e '
  const fs = require("fs"); const ws = JSON.parse(fs.readFileSync(process.argv[1])); const img = JSON.parse(fs.readFileSync(process.argv[2]))
  ws.draft.slots["home-hero"] = img
  fs.writeFileSync(process.argv[3], JSON.stringify({ revision: ws.revision, draft: ws.draft }))' "$W/ws2.json" "$W/small.up.json" "$W/put2.json"
r=$(c "${MUT[@]}" -o "$W/saved2.json" -w '%{http_code}' -X PUT -H 'Content-Type: application/json' --data-binary @"$W/put2.json" https://$HOST/api/admin/workspace); expect 'assign image to slot' 200 "$r"
rev=$("$NODE" -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1])).revision)' "$W/saved2.json")
expect 'publish with image' 200 "$(code "${MUT[@]}" -H 'Content-Type: application/json' --data-binary "{\"revision\":$rev}" https://$HOST/api/admin/publish)"
expect 'published image public' 200 "$(code -b "$VJAR" "https://$HOST$src")"
c "${ADM[@]}" https://$HOST/api/admin/workspace > "$W/ws3.json"   # fresh revision after publish
"$NODE" -e '
  const fs = require("fs"); const ws = JSON.parse(fs.readFileSync(process.argv[1])); ws.draft.slots["home-hero"] = null
  fs.writeFileSync(process.argv[2], JSON.stringify({ revision: ws.revision, draft: ws.draft }))' "$W/ws3.json" "$W/put3.json"
r=$(c "${MUT[@]}" -o "$W/saved3.json" -w '%{http_code}' -X PUT -H 'Content-Type: application/json' --data-binary @"$W/put3.json" https://$HOST/api/admin/workspace); expect 'remove image from slot' 200 "$r"
rev=$("$NODE" -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1])).revision)' "$W/saved3.json")
expect 'publish without image' 200 "$(code "${MUT[@]}" -H 'Content-Type: application/json' --data-binary "{\"revision\":$rev}" https://$HOST/api/admin/publish)"
expect 'removed image no longer public' 401 "$(code -b "$VJAR" "https://$HOST$src")"
printf '{"name":"Integration Test","email":"it@example.invalid","company":"","message":"Integration test enquiry — اختبار"}' > "$W/enq.json"
r=$(c "${MUT[@]}" -o "$W/enq.out" -w '%{http_code}' -H 'Content-Type: application/json' --data-binary @"$W/enq.json" https://$HOST/api/admin/enquiries); expect 'capture enquiry (POST)' 200 "$r"
eid=$("$NODE" -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1])).id)' "$W/enq.out" 2>/dev/null)
r=$(c "${MUT[@]}" -o /dev/null -w '%{http_code}' -X PATCH -H 'Content-Type: application/json' --data-binary "{\"id\":\"$eid\",\"status\":\"replied\",\"previous\":\"new\"}" https://$HOST/api/admin/enquiries); expect 'update enquiry status (PATCH through ModSecurity)' 200 "$r"
expect 'admin responses are no-store' 'private, no-store' "$(c -I "${ADM[@]}" https://$HOST/en/admin/login | tr -d '\r' | sed -n 's/^cache-control: //Ip')"
expect 'logout' 200 "$(code "${MUT[@]}" -H 'Content-Type: application/json' --data-binary '{}' https://$HOST/api/admin/logout)"
expect 'session revoked after logout' 401 "$(code "${ADM[@]}" https://$HOST/api/admin/workspace)"

echo '== forged forwarding headers and login throttle through Apache'
for n in 1 2 3 4 5 6 7 8; do
  c "${ADM[@]}" -o /dev/null -H "Origin: https://$HOST" -H "X-Forwarded-For: 10.66.0.$n" -H 'Content-Type: application/json' --data-binary '{"email":"x@example.invalid","password":"wrong"}' https://$HOST/api/admin/login
done
expect 'locked after 8 failures despite rotating forged X-Forwarded-For' 429 "$(code "${ADM[@]}" -H "Origin: https://$HOST" -H 'X-Forwarded-For: 10.77.7.7' -H 'Content-Type: application/json' --data-binary @"$W/login.json" https://$HOST/api/admin/login)"
key=$(printf '%s' "$IP" | sha256sum | cut -d' ' -f1)
expect 'throttle keyed on the real client address appended by Apache' 1 "$(as_app sqlite3 -readonly "$DB" "SELECT count(*) FROM attempts WHERE key='$key';")"

echo '== WAF events during this run'
ms1=$(stat -c %s "$modsec_log" 2>/dev/null || echo 0); er1=$(stat -c %s "$err_log" 2>/dev/null || echo 0)
tail -c +$((ms0 + 1)) "$modsec_log" 2>/dev/null | grep -oE '\[id "[0-9]+"\]|\[msg "[^"]*"\]' | paste - - | sort | uniq -c | sed 's/^/   /' | head -n 20
blocks=$(tail -c +$((er0 + 1)) "$err_log" 2>/dev/null | grep -c 'ModSecurity: Access denied')
expect 'ModSecurity denials' 0 "$blocks"
tail -c +$((er0 + 1)) "$err_log" 2>/dev/null | grep 'ModSecurity' | grep -oE '\[id "[0-9]+"\]|\[uri "[^"]*"\]|\[msg "[^"]*"\]' | paste - - - | sort | uniq -c | head -n 10 | sed 's/^/   /'

echo '== restore the pre-test database (restore drill)'
systemctl stop binzomah-corporate
TESTED=$APP/shared/data.integration-$stamp
mv -T "$APP/shared/data" "$TESTED"
install -d -m 0700 -o binzomah -g binzomah "$APP/shared/data"
as_app cp "$PRE" "$DB"
expect 'restored integrity' ok "$(as_app sqlite3 -readonly "$DB" 'PRAGMA integrity_check;')"
systemctl reset-failed binzomah-corporate 2>/dev/null; systemctl start binzomah-corporate
for _ in $(seq 1 40); do curl -fs -o /dev/null http://127.0.0.1:3100/en && break; sleep 0.25; done
expect 'users after restore (temporary CMS user gone)' "$users0" "$(as_app sqlite3 -readonly "$DB" 'SELECT count(*) FROM users;')"
expect 'media after restore' 0 "$(as_app sqlite3 -readonly "$DB" 'SELECT count(*) FROM media;')"
expect 'published content identical to before the test' "$content0" "$(curl -s http://127.0.0.1:3100/api/content | sha256sum | cut -c1-16)"
expect 'throttle state cleared' 0 "$(as_app sqlite3 -readonly "$DB" 'SELECT count(*) FROM attempts;')"
rm -rf --one-file-system -- "$TESTED"
htpasswd -D "$ETC/htpasswd-preview" "$PV_USER" >/dev/null 2>&1; htpasswd -D "$ETC/htpasswd-admin" "$AD_USER" >/dev/null 2>&1
expect 'temporary Basic Auth users removed' 0 "$(cat "$ETC/htpasswd-preview" "$ETC/htpasswd-admin" | grep -c '^it-')"
echo "== $PASS passed, $FAIL failed"
exit $((FAIL > 0))
