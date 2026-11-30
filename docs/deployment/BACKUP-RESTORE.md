# Backup and restore

Status: **planned, not implemented on the host.** Existing infrastructure
backups are limited: only the GoDaddy snapshot `prekernel261130`, which
predates later changes. WHM automated backups are deferred, there is no
off-site copy, and no restore has been tested. None of these count as
complete.

## What must be backed up

`/home/binzomah/app/shared/data/admin.sqlite` (WAL mode). It contains
published and draft content, revision history, uploaded images (blobs),
enquiries (personal data), the owner's password hash and sessions. Releases
are rebuildable from Git; `shared/config/production.env` holds no secrets
today but should still be recorded.

## Mechanism

`scripts/admin-backup.mjs` already uses SQLite's online backup API
(`node:sqlite` `backup()`), which is consistent with a WAL database. Never
`cp` the live `.sqlite` file: committed pages may still be sitting only in
`-wal`.

Planned host wrapper `/usr/local/sbin/binzomah-db-backup` (runs as
`binzomah`):

1. `NUXT_ADMIN_DB_PATH=… node <current>/scripts/admin-backup.mjs
   shared/backups/daily-<utc>.sqlite`. The release tarball must include
   `scripts/admin-backup.mjs` and `server/cms/database.ts`, or the wrapper
   must run against a pinned copy. Decide this when the tarball is built.
2. `PRAGMA integrity_check` on the copy must return `ok`, or the job fails.
3. `sha256sum` sidecar; files 0600, directory 0700.
4. Retention: 14 daily, 8 weekly (Sunday), plus every `pre-deploy-*` from
   the last 10 deploys.
5. Off-site: push the newest copy to storage outside the VPS. Options still
   need an owner decision (encrypted with `age` before upload; S3-compatible
   bucket or a second host).
6. Failure alert: `OnFailure=` unit that mails the WHM contact address.

Schedule: `binzomah-db-backup.timer`, `OnCalendar=*-*-* 02:30`,
`Persistent=true`, `RandomizedDelaySec=15m`. A backup also runs before every
deploy (see `DEPLOYMENT-PLAN.md`).

## Restore procedure (to be tested in Phase 08)

1. `systemctl stop binzomah-corporate`.
2. Move the current `shared/data` aside (`data.broken-<utc>`), keeping it.
3. Create a fresh `shared/data` (0700) and copy the backup in as
   `admin.sqlite`. Do not bring old `-wal`/`-shm` files.
4. `PRAGMA integrity_check`.
5. Start the service. Reset the owner (`npm run admin:account -- --reset`
   equivalent) to revoke sessions restored from the backup.

The restore test uses a separate DB path and a separate service port, never
the live database.
