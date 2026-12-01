#!/bin/bash
# Public cut-over with automatic revert. Run as root on the server:
#   bash cutover.sh <expected-commit-prefix>
# Pre-checks -> consistent pre-launch backup -> apache-site.sh live ->
# post-checks. Any critical post-check failure -> apache-site.sh preview and
# verification that Coming Soon is back.
set -uo pipefail
EXPECT=${1:?expected release commit prefix}
HOST=binzomahcosmetics.com; IP=92.205.109.37
APP=/home/binzomah/app; DB=$APP/shared/data/admin.sqlite; B=$APP/shared/backups
APACHE=/home/binzops/binzomah-stage/server/apache
COMING_SOON=466b8849544ff04f
R=(--resolve "$HOST:443:$IP" --resolve "$HOST:80:$IP" --resolve "www.$HOST:443:$IP")
PASS=0; FAIL=0
ok() { PASS=$((PASS + 1)); printf 'ok   %s\n' "$*"; }
bad() { FAIL=$((FAIL + 1)); printf 'FAIL %s\n' "$*"; }
expect() { [ "$2" = "$3" ] && ok "$1 ($3)" || bad "$1: expected $2, got $3"; }
code() { curl -s -o /dev/null -w '%{http_code}' "${R[@]}" "$@"; }
as_app() { setpriv --reuid=binzomah --regid=binzomah --init-groups --inh-caps=-all env -i PATH=/usr/bin:/bin HOME=/nonexistent "$@"; }

echo '== pre-checks'
rel=$(readlink -f "$APP/current"); commit=$(sed -n 's/^commit=//p' "$rel/RELEASE")
[[ $commit == "$EXPECT"* ]] && ok "deployed release $(basename "$rel") commit $commit" || { bad "deployed commit $commit does not match $EXPECT"; exit 1; }
expect 'service active' active "$(systemctl is-active binzomah-corporate)"
expect 'loopback /en' 200 "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3100/en)"
expect 'TLS verifies for apex' 0 "$(curl -s -o /dev/null -w '%{ssl_verify_result}' "${R[@]}" https://$HOST/)"
expect 'TLS verifies for www' 0 "$(curl -s -o /dev/null -w '%{ssl_verify_result}' "${R[@]}" https://www.$HOST/)"
days=$(( ($(date -d "$(echo | openssl s_client -connect $IP:443 -servername $HOST 2>/dev/null | openssl x509 -noout -enddate | cut -d= -f2)" +%s) - $(date +%s)) / 86400 ))
[ "$days" -gt 14 ] && ok "certificate valid for $days more days" || bad "certificate expires in $days days"
expect 'live DB integrity' ok "$(as_app sqlite3 -readonly "$DB" 'PRAGMA integrity_check;')"
echo "   CMS: users=$(as_app sqlite3 -readonly "$DB" 'SELECT count(*) FROM users;') revision=$(as_app sqlite3 -readonly "$DB" 'SELECT revision||"/published "||published_revision FROM workspace;') media=$(as_app sqlite3 -readonly "$DB" 'SELECT count(*) FROM media;')"
last=$(find "$B" -maxdepth 1 -name 'daily-*.sqlite' -printf '%T@ %p\n' | sort -rn | head -n 1 | cut -d' ' -f2-)
expect "latest scheduled backup $(basename "$last") checksum" ok "$(cd "$B" && sha256sum -c --quiet "$(basename "$last").sha256" >/dev/null 2>&1 && echo ok)"
expect 'Coming Soon currently public' "$COMING_SOON" "$(curl -s "${R[@]}" https://$HOST/ | sha256sum | cut -c1-16)"
expect 'site mode is preview' 0 "$(grep -c '^Define BINZ_LIVE$' /etc/binzomah/apache/site-mode.conf)"
[ "$FAIL" = 0 ] || { echo "pre-checks failed; nothing changed"; exit 1; }

echo '== pre-launch backup'
PRE=$B/pre-launch-$(date -u +%Y%m%dT%H%M%SZ).sqlite
systemd-run --quiet --wait --collect --pipe -p User=binzomah -p Group=binzomah -p UMask=0077 -p ProtectSystem=strict -p ProtectHome=tmpfs \
  -p BindReadOnlyPaths=$APP -p "BindPaths=$APP/shared/data $B" -p NoNewPrivileges=yes -p PrivateTmp=yes \
  --setenv=NUXT_ADMIN_DB_PATH="$DB" /usr/bin/node "$rel/tools/scripts/admin-backup.mjs" "$PRE" >/dev/null
as_app sqlite3 "$PRE" 'PRAGMA journal_mode=DELETE;' >/dev/null
as_app sh -c 'cd "$1" && sha256sum "$2" > "$2.sha256"' _ "$B" "$(basename "$PRE")"
expect "pre-launch backup $(basename "$PRE") integrity" ok "$(as_app sqlite3 -readonly "$PRE" 'PRAGMA integrity_check;')"
[ "$FAIL" = 0 ] || { echo "backup failed; nothing changed"; exit 1; }

echo '== switch to live'
(cd "$APACHE" && bash apache-site.sh live) || { echo 'apache-site.sh live failed (previous config restored by the script)'; exit 1; }
sleep 2

echo '== post-checks (no credentials, no preview cookie)'
for p in /en /ar /en/about /ar/about /en/brands /ar/brands /en/capabilities /ar/capabilities /en/network /ar/network /en/contact /ar/contact /sitemap.xml /robots.txt /api/content; do
  expect "public $p" 200 "$(code "https://$HOST$p")"
done
r=$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "${R[@]}" https://$HOST/)
[[ $r =~ ^30[1-8]\ https://binzomahcosmetics\.com/(en|ar)/?$ || $r == 200* ]] && ok "root / ($r)" || bad "root /: $r"
[ "$(curl -sL "${R[@]}" https://$HOST/ | sha256sum | cut -c1-16)" != "$COMING_SOON" ] && ok 'root no longer serves Coming Soon' || bad 'root still serves Coming Soon'
curl -s "${R[@]}" https://$HOST/en | grep -q '<html[^>]*lang="en' && ok 'English page lang=en' || bad 'English lang'
curl -s "${R[@]}" https://$HOST/ar | grep -q 'dir="rtl"' && ok 'Arabic page dir=rtl' || bad 'Arabic rtl'
expect 'HTTP -> HTTPS' '301 https://binzomahcosmetics.com/en' "$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "${R[@]}" http://$HOST/en)"
expect 'www -> apex' '301 https://binzomahcosmetics.com/ar' "$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "${R[@]}" https://www.$HOST/ar)"
expect 'HTTP /.well-known not redirected' 404 "$(code http://$HOST/.well-known/acme-challenge/cutover-probe)"
canon=$(curl -s "${R[@]}" https://$HOST/ar/brands | grep -oE '<link[^>]*rel="canonical"[^>]*>' | grep -oE 'href="[^"]*"' | head -n 1)
expect 'canonical /ar/brands' 'href="https://binzomahcosmetics.com/ar/brands"' "$canon"
expect 'sitemap origins' 0 "$(curl -s "${R[@]}" https://$HOST/sitemap.xml | grep -oE '(<loc>|href=")https?://[^/<"]*' | sed -E 's/^(<loc>|href=")//' | sort -u | grep -vc '^https://binzomahcosmetics.com$')"
expect 'robots points to sitemap' 'Sitemap: https://binzomahcosmetics.com/sitemap.xml' "$(curl -s "${R[@]}" https://$HOST/robots.txt | grep '^Sitemap:')"
H=$(curl -s -D - -o /dev/null "${R[@]}" -H 'Accept-Encoding: br' https://$HOST/en | tr -d '\r' | tr 'A-Z' 'a-z')
for h in strict-transport-security content-security-policy x-content-type-options x-frame-options referrer-policy permissions-policy; do
  expect "header $h once" 1 "$(grep -c "^$h:" <<<"$H")"
done
expect 'HTTP/2' 2 "$(curl -s -o /dev/null -w '%{http_version}' "${R[@]}" https://$HOST/en)"
echo '-- CMS still protected'
for p in /en/admin /ar/admin/login /admin /api/admin/session /api/admin/workspace /en?preview=1; do
  expect "Basic Auth on $p" 401 "$(code "https://$HOST$p")"
done
expect 'preview entry gone in live mode (not proxied, not special)' 404 "$(code https://$HOST/__binzomah-preview)"
echo '-- protections'
expect 'WAF blocks XSS probe' 403 "$(code "https://$HOST/en?q=%3Cscript%3Ealert(1)%3C/script%3E")"
expect 'WAF blocks SQLi probe' 403 "$(code "https://$HOST/en?id=1%27%20OR%20%271%27=%271")"
expect 'ModSecurity engine on' 1 "$(grep -c 'SecRuleEngine "On"' /etc/apache2/conf.d/modsec/modsec2.cpanel.conf)"
expect 'backend listens on loopback only' '127.0.0.1:3100' "$(ss -tlnH 'sport = :3100' | awk '{print $4}')"
expect 'backend isolation rule present' 1 "$(nft list chain inet binz_guard app_backend 2>/dev/null | grep -c 'skuid { 0, 65534 } accept')"
expect 'unauthorised local user refused' 000 "$(setpriv --reuid=binzomah --regid=binzomah --init-groups curl -s -o /dev/null -w '%{http_code}' --max-time 3 http://127.0.0.1:3100/en)"

echo "== $PASS passed, $FAIL failed"
if [ "$FAIL" -gt 0 ]; then
  echo '== CRITICAL CHECK FAILED: reverting to preview mode'
  (cd "$APACHE" && bash apache-site.sh preview)
  sleep 2
  expect 'Coming Soon restored' "$COMING_SOON" "$(curl -s "${R[@]}" https://$HOST/ | sha256sum | cut -c1-16)"
  exit 1
fi
echo "LIVE: https://$HOST is public. Pre-launch backup: $PRE"
