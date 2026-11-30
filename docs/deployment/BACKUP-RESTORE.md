# Backup and restore

Status: **implemented and verified on the host 2026-11-30**, except the off-site copy. Existing infrastructure
backups are limited: only the GoDaddy snapshot `prekernel261130`, which
predates later changes. WHM automated backups are deferred, there is no
off-site copy, and no server-level (snapshot) restore has been tested. None
of these infrastructure items count as complete.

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

Host wrapper `/usr/local/sbin/binzomah-db-backup` (runs as `binzomah`
via `binzomah-db-backup.service`):

1. `node current/tools/scripts/admin-backup.mjs shared/backups/<kind>-<utc>.sqlite`
   (each release ships the tool under `tools/`), then
   `PRAGMA journal_mode=DELETE` so the copy is one self-contained file.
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

## Verified results (2026-11-30)

- Timer `binzomah-db-backup.timer` enabled **and started** (it was only enabled at first); next run 2026-12-01 02:3x UTC.
- Retention test: 16 dated dummy files plus the real copies → exactly the 14 newest daily copies kept; dummies removed afterwards.
- All 9 backup files: `integrity_check` ok and sha256 sidecars verify. Three sidecars written before the single-file conversion were stale and were regenerated after a passing integrity check.
- Permissions: directory `binzomah` 0700, files 0600. Disk: 8% of 199 GB used; backups 1.6 MB.
- A manual run gave success: integrity ok, sha256 sidecar, storage and disk
  usage reported.
- **Corrected:** the first alerts went to `root` and bounced. Alerts now go to the WHM contact address; a test alert was accepted by the GoDaddy relay (`250 2.0.0 mail accepted for delivery`, 15:49 UTC). Arrival in the inbox still needs your confirmation.
- Pre-deploy backups were written by every deploy.
- Restore test: the latest daily copy, in a fresh directory, on a separate
  port: integrity ok, 7 tables, `/api/content` hash identical to live.
- Not done: the off-site copy (owner to choose a destination), and an
  end-to-end GoDaddy snapshot restore.

## Encrypted off-site copy (prepared, not enabled)

`/usr/local/sbin/binzomah-offsite-backup` (in Git: `deploy/server/binzomah-offsite-backup`).

- Encrypts the newest local copy to an **OpenPGP public key** whose
  private key stays offline with you. The server and the storage provider
  cannot decrypt.
- Uploads with `curl --aws-sigv4` (curl 7.76.1 on the server; any
  S3-compatible provider) and verifies the result with a signed HEAD.
  Credentials are read from `/etc/binzomah/offsite.conf` (root 0600) and
  passed on stdin, never as arguments.
- `selftest` (encrypt and decrypt with a throwaway key, no network): **ok**
  on 2026-11-30. `upload` without config: refused (exit 1).
- Not enabled: no provider chosen, no account created, no data sent.

To enable it after approval:
1. Choose a provider/region. Create a bucket with versioning or object
   lock, and an access key limited to PutObject on one prefix.
2. Generate an OpenPGP key pair offline. Put only the public key on the
   server as `/etc/binzomah/offsite-recipient.asc`.
3. Write `/etc/binzomah/offsite.conf` (root 0600) with the keys listed in
   the script header.
4. Run `sudo /usr/local/sbin/binzomah-offsite-backup upload`, download
   the object, and decrypt it offline to prove recovery.
5. Then add a timer (for example daily at 03:15) with `OnFailure=binzomah-alert@%n.service`.
