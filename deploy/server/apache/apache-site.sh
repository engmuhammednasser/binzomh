#!/bin/bash
# Manage the Binzomah Apache includes through cPanel's supported userdata
# mechanism. Run as root from the deploy/server/apache directory.
#   apache-site.sh install   install/refresh includes in PREVIEW mode (Coming Soon stays public)
#   apache-site.sh live      public cut-over: add "Define BINZ_LIVE" to the mode file
#   apache-site.sh preview   roll back from live to preview
#   apache-site.sh remove    remove the includes entirely (original vhost behaviour)
# Every change: backup -> rebuildhttpdconf -> httpd -t -> graceful restart;
# a failed syntax check restores the previous files before Apache is touched.
set -euo pipefail
umask 077
src=$(cd "$(dirname "$0")" && pwd)
USERDATA=/etc/apache2/conf.d/userdata
SSL_DIR=$USERDATA/ssl/2_4/binzomah/binzomahcosmetics.com
STD_DIR=$USERDATA/std/2_4/binzomah/binzomahcosmetics.com
SSL_FILE=$SSL_DIR/binzomah-proxy.conf
STD_FILE=$STD_DIR/binzomah-https.conf
ETC=/etc/binzomah/apache
MODE=$ETC/site-mode.conf
stamp=$(date -u +%Y%m%dT%H%M%SZ)
backup=/root/binzomah-config-backups/$stamp-apache
install -d -m 0700 "$backup"
for f in "$SSL_FILE" "$STD_FILE" "$MODE"; do [ -e "$f" ] && cp -a --parents "$f" "$backup/"; done

restore_backup() {
  local f
  for f in "$SSL_FILE" "$STD_FILE" "$MODE"; do
    if [ -e "$backup$f" ]; then cp -a "$backup$f" "$f"; elif [ "$f" != "$MODE" ]; then rm -f "$f"; fi
  done
  /usr/local/cpanel/scripts/rebuildhttpdconf >/dev/null
}
apply() {
  local out
  /usr/local/cpanel/scripts/rebuildhttpdconf >/dev/null
  if ! out=$(/usr/sbin/httpd -t 2>&1); then
    printf '%s\nhttpd -t failed; restoring the previous Apache includes (Apache not restarted)\n' "$out" >&2
    restore_backup
    /usr/sbin/httpd -t
    exit 1
  fi
  printf '%s\n' "$out" | tail -n 1
  /usr/sbin/apachectl graceful
  echo "applied; previous files saved in $backup"
}

case "${1:-}" in
  install)
    install -d -m 0750 -o root -g nobody /etc/binzomah "$ETC"
    if [ ! -f "$MODE" ]; then
      printf '# Root-only. Preview token = value of the binz_preview cookie. Rotate by\n# replacing it and running "apache-site.sh install".\nDefine BINZ_PREVIEW_TOKEN %s\n' "$(openssl rand -hex 32)" > "$MODE"
    fi
    chown root:root "$MODE"; chmod 0600 "$MODE"
    for h in htpasswd-admin htpasswd-preview; do
      [ -f "$ETC/$h" ] || : > "$ETC/$h"
      chown root:nobody "$ETC/$h"; chmod 0640 "$ETC/$h"
    done
    install -d -m 0755 "$SSL_DIR" "$STD_DIR"
    install -m 0644 -o root -g root "$src/ssl-binzomah-proxy.conf" "$SSL_FILE"
    install -m 0644 -o root -g root "$src/std-binzomah-redirect.conf" "$STD_FILE"
    apply ;;
  live)
    grep -q '^Define BINZ_LIVE$' "$MODE" || echo 'Define BINZ_LIVE' >> "$MODE"
    apply ;;
  preview)
    sed -i '/^Define BINZ_LIVE$/d' "$MODE"
    apply ;;
  remove)
    rm -f "$SSL_FILE" "$STD_FILE"
    apply ;;
  *) echo 'usage: apache-site.sh install|live|preview|remove' >&2; exit 2 ;;
esac
