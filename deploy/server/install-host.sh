#!/bin/bash
# One-time / idempotent host setup for the Binzomah corporate site.
# Run as root from the directory holding the files of deploy/server/:
#   sudo bash install-host.sh <deploy-public-key-file>
# Every file it replaces is copied first to /root/binzomah-config-backups/<utc>/.
set -euo pipefail
umask 022
src=$(cd "$(dirname "$0")" && pwd)
pubkey=${1:?usage: install-host.sh <deploy-public-key-file>}
stamp=$(date -u +%Y%m%dT%H%M%SZ)
backup=/root/binzomah-config-backups/$stamp
install -d -m 0700 "$backup"
keep() { [ -e "$1" ] && cp -a --parents "$1" "$backup/" || true; }

APP=/home/binzomah/app

echo '== identities'
if ! id binzdeploy >/dev/null 2>&1; then
  useradd --system --create-home --home-dir /var/lib/binzdeploy --shell /bin/bash --comment 'Binzomah CI deploy (forced command only)' binzdeploy
fi
passwd -l binzdeploy >/dev/null
install -d -m 0700 -o binzdeploy -g binzdeploy /var/lib/binzdeploy/.ssh
keep /var/lib/binzdeploy/.ssh/authorized_keys
key=$(grep -E '^ssh-ed25519 [A-Za-z0-9+/=]+ ' "$pubkey" | head -n 1)
[ -n "$key" ] || { echo 'deploy public key must be a single ssh-ed25519 line' >&2; exit 1; }
printf 'restrict,command="/usr/local/sbin/binzomah-deploy-gate" %s\n' "$key" > /var/lib/binzdeploy/.ssh/authorized_keys
chown binzdeploy:binzdeploy /var/lib/binzdeploy/.ssh/authorized_keys
chmod 0600 /var/lib/binzdeploy/.ssh/authorized_keys

echo '== directories'
install -d -m 0750 -o root -g binzomah "$APP" "$APP/releases" "$APP/shared" "$APP/shared/config"
install -d -m 0700 -o binzomah -g binzomah "$APP/shared/data" "$APP/shared/backups"

echo '== production environment'
if [ ! -f "$APP/shared/config/production.env" ]; then
  grep -E '^[A-Z_][A-Z0-9_]*=' "$src/production.env.example" > "$APP/shared/config/production.env"
fi
chown root:binzomah "$APP/shared/config/production.env"
chmod 0640 "$APP/shared/config/production.env"

echo '== programs'
for f in binzomah-deploy binzomah-deploy-gate binzomah-db-backup binzomah-alert binzomah-offsite-backup; do
  keep "/usr/local/sbin/$f"
  install -m 0755 -o root -g root "$src/$f" "/usr/local/sbin/$f"
done
# Enquiry mailer: root-owned code outside any release (a release cannot change it).
install -d -m 0755 -o root -g root /usr/local/lib/binzomah
keep /usr/local/lib/binzomah/enquiry-notify.mjs
install -m 0644 -o root -g root "$src/enquiry-notify.mjs" /usr/local/lib/binzomah/enquiry-notify.mjs
# Notifications stay OFF (empty NOTIFY_TO) until the recipient is approved.
if [ ! -f "$APP/shared/config/enquiry-notify.conf" ]; then
  grep -E '^[A-Z_][A-Z0-9_]*=' "$src/enquiry-notify.conf.example" > "$APP/shared/config/enquiry-notify.conf"
fi
chown root:binzomah "$APP/shared/config/enquiry-notify.conf"
chmod 0640 "$APP/shared/config/enquiry-notify.conf"

echo '== sudoers'
visudo -cqf "$src/sudoers-binzdeploy"
keep /etc/sudoers.d/binzdeploy
install -m 0440 -o root -g root "$src/sudoers-binzdeploy" /etc/sudoers.d/binzdeploy
# Only our file: a full `visudo -c` also reports unrelated vendor files.
visudo -cqf /etc/sudoers.d/binzdeploy

echo '== systemd'
for f in binzomah-corporate.service binzomah-db-backup.service binzomah-db-backup.timer binzomah-alert@.service binzomah-enquiry-notify.service binzomah-enquiry-notify.timer; do
  keep "/etc/systemd/system/$f"
  install -m 0644 -o root -g root "$src/systemd/$f" "/etc/systemd/system/$f"
done
systemd-analyze verify /etc/systemd/system/binzomah-corporate.service /etc/systemd/system/binzomah-db-backup.service /etc/systemd/system/binzomah-db-backup.timer \
  /etc/systemd/system/binzomah-enquiry-notify.service /etc/systemd/system/binzomah-enquiry-notify.timer
systemctl daemon-reload
systemctl enable binzomah-corporate.service
# --now: enabling alone does not start a timer until the next boot.
systemctl enable --now binzomah-db-backup.timer binzomah-enquiry-notify.timer

echo '== nftables (backend reachable only by Apache and root)'
guard=/etc/nftables/binz-guard.nft
keep "$guard"
keep /etc/sysconfig/nftables.conf
if ! nft list chain inet binz_guard app_backend >/dev/null 2>&1; then
  nft -f - <<'NFT'
add chain inet binz_guard app_backend { type filter hook output priority 10; policy accept; }
add rule inet binz_guard app_backend oifname "lo" tcp dport { 3100, 3101 } meta skuid { 0, 65534 } accept
add rule inet binz_guard app_backend oifname "lo" tcp dport { 3100, 3101 } counter reject with tcp reset
NFT
fi
if ! grep -q 'chain app_backend' "$guard"; then
  tmp=$(mktemp)
  # Insert the chain before the table's closing brace (the file's last "}").
  awk -v chainfile="$src/nftables/binz-app-guard.chain" '
    { lines[NR] = $0 } END {
      for (i = NR; i > 0; i--) if (lines[i] ~ /^}[[:space:]]*$/) { last = i; break }
      for (i = 1; i <= NR; i++) {
        if (i == last) { print ""; while ((getline l < chainfile) > 0) print l }
        print lines[i]
      }
    }' "$guard" > "$tmp"
  # Validate the full persistent ruleset in an empty network namespace before replacing the file.
  sed "s#include \"$guard\"#include \"$tmp\"#" /etc/sysconfig/nftables.conf > "$tmp.conf"
  unshare -n nft -c -f "$tmp.conf"
  cat "$tmp" > "$guard"   # rewrite in place: keeps the file's owner, mode and SELinux label
  rm -f "$tmp" "$tmp.conf"
fi
unshare -n nft -c -f /etc/sysconfig/nftables.conf

echo "== done; backups of replaced files in $backup"
