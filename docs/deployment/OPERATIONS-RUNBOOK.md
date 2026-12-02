# Operations runbook

Server `92.205.109.37`, admin SSH as `binzops` (key in your agent), commands
with `sudo`. Server-side copies of the deploy scripts are in
`~/binzomah-stage/server/` (same files as `deploy/server/` in Git).

## Everyday

| Task | Command |
|---|---|
| Status | `sudo /usr/local/sbin/binzomah-deploy status` and `systemctl status binzomah-corporate` |
| Logs | `journalctl -u binzomah-corporate -n 200 --no-pager` |
| Restart | `sudo systemctl reset-failed binzomah-corporate; sudo systemctl restart binzomah-corporate` |
| Deploy | GitHub → Actions → "Deploy production" → Run workflow (main or `v*` tag) → approve in `production` |
| Rollback | Same workflow with `action=rollback`, or on the server: `sudo /usr/local/sbin/binzomah-deploy rollback` |
| Backup now | `sudo systemctl start binzomah-db-backup.service` |
| Next backup | `systemctl list-timers binzomah-db-backup.timer` |
| Apache mode | `sudo bash ~/binzomah-stage/server/apache/apache-site.sh install\|live\|preview\|remove` |
| WAF blocks | `sudo grep ModSecurity /etc/apache2/logs/error_log \| tail` (rule id and uri) |
| Backend isolation | `sudo nft list chain inet binz_guard app_backend` must show the skuid rule |

## Create the CMS owner account (you run this personally)

1. Run this on the server. The email is the only argument. The password is
   generated, never shown on the command line, and written to a 0600 file
   owned by `binzomah`:

   ```bash
   sudo install -d -m 0700 -o binzomah -g binzomah /home/binzomah/app/shared/data/.data
   sudo systemd-run --quiet --wait --collect --pipe -p User=binzomah -p Group=binzomah -p UMask=0077 \
     -p ProtectSystem=strict -p ProtectHome=tmpfs -p BindReadOnlyPaths=/home/binzomah/app \
     -p BindPaths=/home/binzomah/app/shared/data -p NoNewPrivileges=yes -p PrivateTmp=yes \
     -p WorkingDirectory=/home/binzomah/app/shared/data \
     --setenv=NUXT_ADMIN_DB_PATH=/home/binzomah/app/shared/data/admin.sqlite \
     /usr/bin/node /home/binzomah/app/current/tools/scripts/admin-account.mjs --email=YOUR.ADDRESS@binzomahcosmetics.com
   ```

   (Tested 2026-11-30 against a disposable database: owner created, file
   0600 `binzomah`, second run refused with "An owner already exists".
   Without the `install -d` line the tool stops with ENOENT before changing
   anything.)

   It refuses to run if an owner already exists (use `--reset` only on
   purpose; it replaces the owner and revokes every session). It changes
   only the users, sessions and attempts tables. Content, media and history
   are untouched.
2. Read the generated password once, store it in your password manager,
   then remove the file securely:

   ```bash
   sudo cat /home/binzomah/app/shared/data/.data/admin-local-access.txt
   sudo shred -u /home/binzomah/app/shared/data/.data/admin-local-access.txt
   ```
3. Clear the terminal scrollback afterwards. The shell history contains only
   the commands, not the password.

## Basic Auth credentials (separate from the CMS account)

Both files start **empty**, so nobody can pass until you add a user. Create
the users interactively; the password is typed at a prompt, not on the
command line:

```bash
sudo htpasswd -B -C 12 /etc/binzomah/apache/htpasswd-admin   <cms-gate-username>
sudo htpasswd -B -C 12 /etc/binzomah/apache/htpasswd-preview <preview-username>
```

No Apache restart is needed. Remove a user with `sudo htpasswd -D <file> <user>`.
Use different usernames and passwords from the CMS account (≥ 20 random
characters).

## Restricted preview (before launch)

Open `https://binzomahcosmetics.com/__binzomah-preview`, sign in with a
preview user. The browser gets an 8-hour `binz_preview` cookie and goes to
`/en`. The CMS is at `/en/admin` (CMS gate user, then the CMS owner login).
End the preview with `/__binzomah-preview-off`. Everyone else keeps seeing
Coming Soon. To revoke every preview cookie, generate a new token:
`sudo sed -i '/BINZ_PREVIEW_TOKEN/d' /etc/binzomah/apache/site-mode.conf` and
then `apache-site.sh install` (it creates a new token).

## Public cut-over (after business approval)

1. `sudo /usr/local/sbin/binzomah-deploy status` → service active, latest release.
2. `sudo systemctl start binzomah-db-backup.service` → result success.
3. `cd ~/binzomah-stage/server/apache && sudo bash apache-site.sh live`
   (adds `Define BINZ_LIVE`, rebuilds, `httpd -t`, graceful restart; restores
   the previous files automatically if the syntax check fails).
4. Verify without a cookie: `/en` 200, `/ar` 200, `/en/admin` 401,
   `/api/admin/session` 401, `http://` → 301, `www` → 301, `/sitemap.xml`
   200.
5. Keep `public_html/index.html` (Coming Soon) untouched; it is the rollback.

**Rollback of the cut-over**: `sudo bash apache-site.sh preview` (back to
Coming Soon in seconds; graceful restart, no data change). Full removal of
the proxy: `apache-site.sh remove`.

## Restore the CMS database

1. `sudo systemctl stop binzomah-corporate`
2. `sudo mv /home/binzomah/app/shared/data /home/binzomah/app/shared/data.broken-$(date -u +%Y%m%dT%H%M%SZ)`
3. `sudo install -d -m 0700 -o binzomah -g binzomah /home/binzomah/app/shared/data`
4. `sudo -u binzomah cp /home/binzomah/app/shared/backups/<backup>.sqlite /home/binzomah/app/shared/data/admin.sqlite`
   (check first with `sha256sum -c <backup>.sqlite.sha256` inside the backups directory)
5. `sudo -u binzomah sqlite3 -readonly /home/binzomah/app/shared/data/admin.sqlite 'PRAGMA integrity_check;'` → `ok`
6. `sudo systemctl reset-failed binzomah-corporate; sudo systemctl start binzomah-corporate`
7. Reset the owner if sessions from the backup must be revoked (owner command above with `--reset`).

This exact sequence was exercised on 2026-11-30 (integration test teardown).

## Alerts

Failures of the service or the backup mail the WHM contact address
(`CONTACTEMAIL` in `/etc/wwwacct.conf`) through the GoDaddy relay. Local
delivery to `root` is not possible on this cPanel. Test with
`sudo systemctl start binzomah-alert@manual-test.service`, then confirm the
mail actually arrived in the inbox (not only accepted by the relay).

## Enquiries and notifications

- Recipients, the form switch and the notification switch: Dashboard → **Enquiry settings** (`CONTACT-FORM.md`). There is nothing to edit on the server.
- Mailer state: `journalctl -u binzomah-enquiry-notify.service -n 20 --no-pager` (ids and counts only).
- Queue at a glance: `sudo -u binzomah sqlite3 -readonly /home/binzomah/app/shared/data/admin.sqlite "SELECT state, count(*) FROM notification_deliveries GROUP BY state;"`
- Emergency stop of email: untick *Send email notifications* in the dashboard (or `systemctl stop binzomah-enquiry-notify.timer`).
- Close the form in an emergency: untick *Accept enquiries from the website*; as a last resort, empty `NUXT_PUBLIC_CONTACT_FORM_ENDPOINT` and restart.

## Reboot and email authentication

See `MAINTENANCE-2026-12-02.md` for the pre/post-reboot checklists and the DNS records. Alert subjects: `[ACTION REQUIRED]` = real failure; `[TEST - no action needed]` = synthetic.
