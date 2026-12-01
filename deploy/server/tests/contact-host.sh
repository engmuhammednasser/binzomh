#!/bin/bash
# On-host checks for the contact feature (run as root). Non-destructive:
#  1. rollback compatibility (previous release runs against the new table)
#  2. the endpoint through TLS + Apache + ModSecurity while dormant
#  3. the real sendmail/exim path in the mailer's sandbox, with a disposable
#     database and delivery to the local system mailbox only (no external mail)
set -uo pipefail
HOST=binzomahcosmetics.com; IP=92.205.109.37
R=(--resolve "$HOST:443:$IP")
PASS=0; FAIL=0
ok() { PASS=$((PASS + 1)); printf 'ok   %s\n' "$*"; }
bad() { FAIL=$((FAIL + 1)); printf 'FAIL %s\n' "$*"; }
expect() { [ "$2" = "$3" ] && ok "$1 ($3)" || bad "$1: expected $2, got $3"; }
W=$(mktemp -d); trap 'rm -rf -- "$W"' EXIT

echo '== 1. rollback compatibility with the new table'
new=$(readlink -f /home/binzomah/app/current)
/usr/local/sbin/binzomah-deploy rollback >/dev/null 2>&1; expect 'rollback to the previous release' 0 "$?"
expect 'old release serves /en' 200 "$(curl -s -o /dev/null -w '%{http_code}' "${R[@]}" https://$HOST/en)"
expect 'old release serves /api/content' 200 "$(curl -s -o /dev/null -w '%{http_code}' "${R[@]}" https://$HOST/api/content)"
/usr/local/sbin/binzomah-deploy rollback >/dev/null 2>&1; expect 'roll forward again' 0 "$?"
expect 'current is the contact release' "$new" "$(readlink -f /home/binzomah/app/current)"

echo '== 2. dormant endpoint through Apache + ModSecurity (404 = passed the WAF, app refused)'
post() { curl -s -o /dev/null -w '%{http_code}' "${R[@]}" -X POST -H "Origin: https://$HOST" "$@" "https://$HOST/api/contact"; }
long=$(head -c 5000 /dev/zero | tr '\0' 'a')
printf '{"name":"سارة العتيبي","email":"sara@example.test","company":"صيدلية","mobile":"+966 50 000 0000","brand":"zoa","message":"نرغب في التعاون مع شركتكم.","locale":"ar"}' > "$W/ar.json"
printf '{"name":"Long","email":"l@example.test","company":"C","mobile":"+966500000000","message":"%s"}' "$long" > "$W/long.json"
printf '{"name":"<script>alert(1)</script>","email":"x@example.test","company":"R\\u0027); DROP TABLE enquiries;--","mobile":"+966500000000","message":"<img src=x onerror=alert(1)> SELECT * FROM users WHERE 1=1"}' > "$W/evil.json"
expect 'Arabic JSON enquiry' 404 "$(post -H 'Content-Type: application/json' --data-binary @"$W/ar.json")"
expect '5000-character JSON message' 404 "$(post -H 'Content-Type: application/json' --data-binary @"$W/long.json")"
code=$(post -H 'Content-Type: application/json' --data-binary @"$W/evil.json")
echo "   markup/SQL-looking JSON enquiry -> $code (403 = WAF blocked it; 404 = reached the dormant app)"
echo "   form-encoded 5000-char message -> $(post --data-urlencode "message=$long" -d name=a) (informational)"
expect 'GET /api/contact not a public read route' 404 "$(curl -s -o /dev/null -w '%{http_code}' "${R[@]}" https://$HOST/api/contact)"
expect 'CMS enquiries still behind Basic Auth' 401 "$(curl -s -o /dev/null -w '%{http_code}' "${R[@]}" https://$HOST/api/admin/enquiries)"
expect 'public site unaffected' 200 "$(curl -s -o /dev/null -w '%{http_code}' "${R[@]}" https://$HOST/ar/contact)"
curl -s "${R[@]}" https://$HOST/en/contact | grep -q 'contact__notice' && ok 'form still shows "not connected" (dormant)' || bad 'form notice missing'

echo '== 3. real sendmail/exim path in the mailer sandbox (disposable DB, local mailbox only)'
T=$(setpriv --reuid=binzomah --regid=binzomah --init-groups mktemp -d /home/binzomah/app/shared/data/notifytest.XXXXXX)
NODE=/usr/bin/node REL=$(readlink -f /home/binzomah/app/current)
setpriv --reuid=binzomah --regid=binzomah --init-groups env -i PATH=/usr/bin:/bin "$NODE" --input-type=module -e "
  const { openDatabase } = await import('$REL/tools/server/cms/database.ts')
  const db = openDatabase('$T/admin.sqlite'); const id = 'host-test-' + Date.now(); const now = Date.now()
  db.prepare('INSERT INTO enquiries VALUES(?,?)').run(id, JSON.stringify({ id, name: 'Host test', email: 'reply-to@example.test', company: 'Test', mobile: '+966500000000', message: 'Local delivery test', receivedAt: new Date().toISOString(), status: 'new', source: 'website', locale: 'en' }))
  db.prepare('INSERT INTO enquiry_notifications VALUES(?,\'pending\',0,?,?)').run(id, now, now)
  db.close()" 2>/dev/null
printf 'NOTIFY_TO=binzomah@server01.binzomahcosmetics.com\nNOTIFY_FROM=website@binzomahcosmetics.com\nENVELOPE_FROM=binzomah@server01.binzomahcosmetics.com\nDB_PATH=%s/admin.sqlite\n' "$T" > "$W/notify.conf"
chown binzomah "$W" "$W/notify.conf"; chmod 0700 "$W"
mark=$(stat -c %s /var/log/exim_mainlog)
# Same sandbox as binzomah-enquiry-notify.service (nothing that implies NoNewPrivileges).
systemd-run --quiet --wait --collect --pipe -p User=binzomah -p Group=binzomah -p UMask=0077 -p PrivateTmp=yes \
  -p ProtectSystem=full -p ProtectHome=tmpfs -p BindReadOnlyPaths=/home/binzomah/app/shared/config -p "BindPaths=/home/binzomah/app/shared/data $W" \
  -p ProtectControlGroups=yes -p MemoryMax=256M \
  --setenv=BINZ_NOTIFY_CONF="$W/notify.conf" "$NODE" /usr/local/lib/binzomah/enquiry-notify.mjs > "$W/out" 2>&1; rc=$?
expect 'mailer exit in the service sandbox' 0 "$rc"
grep -q '^sent host-test-' "$W/out" && ok 'mailer reports sent' || { bad "mailer output: $(tail -n 3 "$W/out")"; }
sleep 3
log=$(tail -c +$((mark + 1)) /var/log/exim_mainlog)
grep -qE '<= binzomah@server01\.binzomahcosmetics\.com U=binzomah' <<<"$log" && ok 'exim accepted it from user binzomah (envelope sender kept)' || bad 'exim acceptance not found'
grep -qE '=> binzomah .*R=(localuser|virtual_user|local_user)' <<<"$log" && ok 'delivered locally only' || echo "   exim: $(grep -E ' (=>|\*\*|==) ' <<<"$log" | sed -E 's/([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@/\1***@/g' | tail -n 2)"
m=$(grep -rl '^Reply-To: <reply-to@example\.test>' /home/binzomah/mail/new /home/binzomah/mail/cur 2>/dev/null | head -n 1)
if [ -n "$m" ]; then
  grep -qE '^Reply-To: <reply-to@example\.test>' "$m" && ok 'Reply-To is the visitor' || bad 'Reply-To missing'
  grep -qE '^From: =\?UTF-8\?B\?[^?]+\?= <website@binzomahcosmetics\.com>' "$m" && ok 'From is the website sender' || bad "From: $(grep -m1 '^From:' "$m")"
  rm -f -- "$m" && ok 'test message removed from the local mailbox'
else bad 'test message not found in the local mailbox'; fi
rm -rf --one-file-system -- "$T"
echo "== $PASS passed, $FAIL failed"
exit $((FAIL > 0))
