# Operations runbook (draft)

Applies once the service exists on the host. Nothing here is verified yet.

| Task | Command (as `binzops` via sudo unless noted) |
|---|---|
| Status | `systemctl status binzomah-corporate` |
| Logs | `journalctl -u binzomah-corporate -n 200 --no-pager` |
| Restart | `systemctl restart binzomah-corporate` |
| Current release | `readlink -f /home/binzomah/app/current` and `cat …/RELEASE` |
| Deploy | GitHub Actions → "Deploy production" → run on a tag; needs approval in the `production` environment |
| Rollback | GitHub Actions → "Rollback production", or on the host: `/usr/local/sbin/binzomah-deploy rollback` (previous release, restart, smoke test) |
| Backup now | `systemctl start binzomah-db-backup.service` |
| Restore | `BACKUP-RESTORE.md` |
| Owner account | `sudo -u binzomah env NUXT_ADMIN_DB_PATH=… node scripts/admin-account.mjs --email=… [--reset]`. The new password is written to a private file; move it to a password manager and delete the file. |
| Apache config test | `apachectl configtest`, then `/scripts/restartsrv_httpd` |
| WAF blocks | `/etc/apache2/logs/modsec_audit.log`; note the rule ID and URI before changing anything |

Health checks: `curl -fsS https://binzomahcosmetics.com/en` (200),
`/api/content` (200 JSON), `/en/admin/login` (200, `no-store`).

Resource watch: `systemctl show binzomah-corporate -p MemoryCurrent`; the
budget is 768 MiB max and 640 MiB high.
