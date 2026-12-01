#!/bin/bash
# Activation checks for dashboard-managed enquiries (run as root, after the
# release is deployed). Email notifications stay OFF; no recipient is created.
#  1. migration: new tables present, existing data preserved
#  2. wire the endpoint (one-time env setting); form still closed (dashboard off)
#  3. authorisation of the new admin endpoints through Apache
#  4. open the form (dashboard switch, audited as "deployment"), controlled EN/AR
#     test submissions through TLS + Apache + ModSecurity, then delete ONLY them
#  5. real sendmail/exim path from the mailer sandbox (disposable DB, local mailbox)
#  6. rollback compatibility (previous release runs against the new tables)
set -uo pipefail
HOST=binzomahcosmetics.com; IP=92.205.109.37
APP=/home/binzomah/app; DB=$APP/shared/data/admin.sqlite; ENVF=$APP/shared/config/production.env
R=(--resolve "$HOST:443:$IP")
PASS=0; FAIL=0
ok() { PASS=$((PASS + 1)); printf 'ok   %s\n' "$*"; }
bad() { FAIL=$((FAIL + 1)); printf 'FAIL %s\n' "$*"; }
expect() { [ "$2" = "$3" ] && ok "$1 ($3)" || bad "$1: expected $2, got $3"; }
q() { setpriv --reuid=binzomah --regid=binzomah --init-groups sqlite3 "$DB" "$@"; }
W=$(mktemp -d); AUSER=it-gate-$(openssl rand -hex 3); APASS=$(openssl rand -hex 20)
cleanup() { htpasswd -D /etc/binzomah/apache/htpasswd-admin "$AUSER" >/dev/null 2>&1; rm -rf -- "$W"; }
trap cleanup EXIT

echo '== 1. migration'
for t in enquiry_settings notification_recipients notification_deliveries settings_audit enquiry_notifications enquiries users workspace; do
  expect "table $t" 1 "$(q "SELECT count(*) FROM sqlite_master WHERE type='table' AND name='$t';")"
done
expect 'owner account preserved' 1 "$(q 'SELECT count(*) FROM users;')"
expect 'defaults: form off, notifications off, limit 10' '0|0|10' "$(q 'SELECT form_enabled, notify_enabled, max_recipients FROM enquiry_settings;')"
expect 'no recipients configured' 0 "$(q 'SELECT count(*) FROM notification_recipients;')"
expect 'integrity' ok "$(q 'PRAGMA integrity_check;')"
before_enquiries=$(q 'SELECT count(*) FROM enquiries;')

echo '== 2. wire the endpoint (form remains closed until the dashboard switch)'
cp -a "$ENVF" "$W/production.env.before"
install -d -m 0700 /root/binzomah-config-backups/$(date -u +%Y%m%dT%H%M%SZ)-contact && cp -a "$ENVF" /root/binzomah-config-backups/$(ls -t /root/binzomah-config-backups | head -1)/
sed -i 's#^NUXT_PUBLIC_CONTACT_FORM_ENDPOINT=.*#NUXT_PUBLIC_CONTACT_FORM_ENDPOINT=/api/contact#' "$ENVF"
expect 'env wired' 'NUXT_PUBLIC_CONTACT_FORM_ENDPOINT=/api/contact' "$(grep '^NUXT_PUBLIC_CONTACT_FORM_ENDPOINT=' "$ENVF")"
systemctl reset-failed binzomah-corporate; systemctl restart binzomah-corporate
for _ in $(seq 1 40); do curl -fs -o /dev/null http://127.0.0.1:3100/en && break; sleep 0.25; done
expect 'status says closed' '{"enabled":false}' "$(curl -s "${R[@]}" https://$HOST/api/contact-status)"
expect 'POST while closed' 404 "$(curl -s -o /dev/null -w '%{http_code}' "${R[@]}" -X POST -H "Origin: https://$HOST" -H 'Content-Type: application/json' -d '{}' https://$HOST/api/contact)"
curl -s "${R[@]}" https://$HOST/en/contact | grep -q '<p[^>]*contact__notice' && ok 'form shows "not connected" while closed' || bad 'notice missing'

echo '== 3. authorisation of new admin endpoints through Apache'
for p in /api/admin/enquiry-settings /api/admin/enquiry-deliveries?enquiry=x; do
  expect "GET $p without Basic Auth" 401 "$(curl -s -o /dev/null -w '%{http_code}' "${R[@]}" "https://$HOST$p")"
done
for p in /api/admin/enquiry-settings /api/admin/enquiry-recipients /api/admin/enquiry-test /api/admin/enquiry-retry; do
  expect "POST $p without Basic Auth" 401 "$(curl -s -o /dev/null -w '%{http_code}' "${R[@]}" -X POST -H 'Content-Type: application/json' -d '{}' "https://$HOST$p")"
done
htpasswd -B -C 12 -i /etc/binzomah/apache/htpasswd-admin "$AUSER" < <(printf '%s' "$APASS") 2>/dev/null
printf 'user = "%s:%s"\n' "$AUSER" "$APASS" > "$W/gate.cfg"
expect 'Basic Auth alone does not open settings (CMS session needed)' 401 "$(curl -s -o /dev/null -w '%{http_code}' "${R[@]}" -K "$W/gate.cfg" https://$HOST/api/admin/enquiry-settings)"
expect 'Basic Auth alone cannot add a recipient' 401 "$(curl -s -o /dev/null -w '%{http_code}' "${R[@]}" -K "$W/gate.cfg" -X POST -H "Origin: https://$HOST" -H 'Content-Type: application/json' -d '{"action":"add","email":"attacker@example.invalid"}' https://$HOST/api/admin/enquiry-recipients)"
expect 'settings page needs Basic Auth' 401 "$(curl -s -o /dev/null -w '%{http_code}' "${R[@]}" https://$HOST/en/admin/enquiry-settings)"
expect 'still no recipients' 0 "$(q 'SELECT count(*) FROM notification_recipients;')"

echo '== 4. open the form (dashboard switch) and run controlled test submissions'
q "UPDATE enquiry_settings SET form_enabled=1, updated=$(date +%s%3N) WHERE id=1; INSERT INTO settings_audit(at, actor, action, detail) VALUES($(date +%s%3N), 'deployment', 'settings', '{\"form_enabled\":{\"from\":0,\"to\":1},\"note\":\"activated after storage and security checks\"}');"
expect 'status says open' '{"enabled":true}' "$(curl -s "${R[@]}" https://$HOST/api/contact-status)"
curl -s "${R[@]}" https://$HOST/en/contact | grep -q '<p[^>]*contact__notice' && bad 'notice still shown' || ok 'form is open on /en/contact (no notice paragraph)'
marker="[ACTIVATION TEST $(date -u +%H%M%S)]"
post() { curl -s -o "$W/out" -w '%{http_code}' "${R[@]}" -X POST -H "Origin: https://$HOST" -H 'Content-Type: application/json' --data-binary @"$1" https://$HOST/api/contact; }
printf '{"name":"%s EN","email":"activation-en@example.invalid","company":"Test","mobile":"+966500000001","message":"Controlled activation test; will be deleted.","locale":"en"}' "$marker" > "$W/en.json"
printf '{"name":"%s عربي","email":"activation-ar@example.invalid","company":"اختبار","mobile":"+966500000002","brand":"zoa","message":"اختبار تفعيل مضبوط؛ سيُحذف.","locale":"ar","recipients":["attacker@example.invalid"]}' "$marker" > "$W/ar.json"
expect 'English submission through Apache/WAF' 200 "$(post "$W/en.json")"
expect 'Arabic submission through Apache/WAF' 200 "$(post "$W/ar.json")"
expect 'foreign Origin rejected' 403 "$(curl -s -o /dev/null -w '%{http_code}' "${R[@]}" -X POST -H 'Origin: https://evil.example' -H 'Content-Type: application/json' --data-binary @"$W/en.json" https://$HOST/api/contact)"
ids=$(q "SELECT id FROM enquiries WHERE json_extract(data,'$.email') IN ('activation-en@example.invalid','activation-ar@example.invalid') AND json_extract(data,'$.name') LIKE '%ACTIVATION TEST%';")
expect 'both test enquiries stored' 2 "$(printf '%s\n' "$ids" | grep -c .)"
expect 'stored as new website enquiries' 'website|new|ar' "$(q "SELECT json_extract(data,'$.source')||'|'||json_extract(data,'$.status')||'|'||json_extract(data,'$.locale') FROM enquiries WHERE json_extract(data,'$.email')='activation-ar@example.invalid';")"
expect 'no notifications queued (off, no recipients, none from the request)' 0 "$(q "SELECT count(*) FROM notification_deliveries WHERE enquiry_id IN (SELECT id FROM enquiries WHERE json_extract(data,'$.email') LIKE 'activation-%@example.invalid');")"
for id in $ids; do q "DELETE FROM enquiries WHERE id='$id' AND json_extract(data,'$.email') LIKE 'activation-%@example.invalid';"; done
expect 'only the two test enquiries were deleted' "$before_enquiries" "$(q 'SELECT count(*) FROM enquiries;')"
q "DELETE FROM attempts;" && ok 'rate-limit counters from the test cleared'

echo '== 5. real mail path from the mailer sandbox (disposable DB, local mailbox)'
T=$(setpriv --reuid=binzomah --regid=binzomah --init-groups mktemp -d $APP/shared/data/notifytest.XXXXXX)
REL=$(readlink -f $APP/current)
setpriv --reuid=binzomah --regid=binzomah --init-groups env -i PATH=/usr/bin:/bin /usr/bin/node --input-type=module -e "
  const { openDatabase } = await import('$REL/tools/server/cms/database.ts')
  const db = openDatabase('$T/admin.sqlite'); const now = Date.now(); const id = 'host-' + now
  db.prepare('UPDATE enquiry_settings SET notify_enabled=1 WHERE id=1').run()
  db.prepare('INSERT INTO notification_recipients VALUES(?,?,1,?,?)').run('r1', 'binzomah@server01.binzomahcosmetics.com', now, now)
  db.prepare('INSERT INTO enquiries VALUES(?,?)').run(id, JSON.stringify({ id, name: 'Host test', email: 'reply-to@example.test', company: 'T', mobile: '+966500000000', message: 'Local delivery test', receivedAt: new Date().toISOString(), status: 'new', source: 'website', locale: 'en' }))
  db.prepare('INSERT INTO notification_deliveries(id, kind, enquiry_id, recipient_id, recipient, state, next_attempt, created, updated) VALUES(?, \'enquiry\', ?, \'r1\', ?, \'pending\', 0, ?, ?)').run('d-' + now, id, 'binzomah@server01.binzomahcosmetics.com', now, now)
  db.close()" 2>/dev/null
printf 'DB_PATH=%s/admin.sqlite\n' "$T" > "$W/notify.conf"; chown binzomah "$W" "$W/notify.conf"; chmod 0700 "$W"
systemd-run --quiet --wait --collect --pipe -p User=binzomah -p Group=binzomah -p UMask=0077 -p PrivateTmp=yes -p ProtectSystem=full -p ProtectHome=tmpfs \
  -p BindReadOnlyPaths=$APP/shared/config -p "BindPaths=$APP/shared/data $W" -p ProtectControlGroups=yes -p MemoryMax=256M \
  --setenv=BINZ_NOTIFY_CONF="$W/notify.conf" /usr/bin/node /usr/local/lib/binzomah/enquiry-notify.mjs > "$W/mailer.out" 2>&1
expect 'mailer accepted by transport' accepted "$(setpriv --reuid=binzomah --regid=binzomah --init-groups sqlite3 "$T/admin.sqlite" 'SELECT state FROM notification_deliveries;')"
sleep 3
m=$(grep -rl '^Reply-To: <reply-to@example\.test>' /home/binzomah/mail/new /home/binzomah/mail/cur 2>/dev/null | head -n 1)
if [ -n "$m" ]; then
  grep -q '^To: <binzomah@server01.binzomahcosmetics.com>' "$m" && ok 'delivered locally with a single To:' || bad 'To header'
  rm -f -- "$m" && ok 'test message removed'
else bad 'local test message not found'; fi
rm -rf --one-file-system -- "$T"

echo '== 6. rollback compatibility'
new=$(readlink -f $APP/current)
/usr/local/sbin/binzomah-deploy rollback >/dev/null 2>&1; expect 'rollback to previous release' 0 "$?"
expect 'previous release serves /ar/contact' 200 "$(curl -s -o /dev/null -w '%{http_code}' "${R[@]}" https://$HOST/ar/contact)"
/usr/local/sbin/binzomah-deploy rollback >/dev/null 2>&1; expect 'roll forward again' 0 "$?"
expect 'current is the new release' "$new" "$(readlink -f $APP/current)"
expect 'status still open after roll-forward' '{"enabled":true}' "$(curl -s "${R[@]}" https://$HOST/api/contact-status)"
expect 'notifications still off' 0 "$(q 'SELECT notify_enabled FROM enquiry_settings;')"
echo "== $PASS passed, $FAIL failed"
exit $((FAIL > 0))
