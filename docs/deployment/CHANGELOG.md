# Deployment changelog

## 2026-11-30: branch `deploy/production-cms`

- Security (SEC-01): the login throttle can key on the proxy-appended client
  address (`NUXT_ADMIN_TRUST_PROXY`, default off). Files:
  `nuxt.config.ts`, `server/cms/http.ts`, `server/api/admin/login.post.ts`,
  `tests/admin/api.test.mjs`.
- Security (SEC-02): `npm audit fix` without `--force`, lockfile only. Patches
  runtime `vue-i18n` to 11.4.24 and Nuxt to 4.7.0 / Nitro 2.14.0 within the
  existing ranges. `scripts/audit.mjs`: removed the resolved node-forge entry
  and documented the build-time-only vue-i18n 10.0.8.
- Docs: `docs/deployment/*` created.
- Server: no changes made.

## 2026-11-30: server changes (all reversible; backups in /root/binzomah-config-backups/)

- Created user `binzdeploy` (system, password locked, forced-command key).
- Created `/home/binzomah/app` (releases, shared/config|data|backups).
- Installed `/usr/local/sbin/binzomah-{deploy,deploy-gate,db-backup,alert}`
  and `/etc/sudoers.d/binzdeploy`.
- Installed and enabled `binzomah-corporate.service` and
  `binzomah-db-backup.timer`; installed `binzomah-db-backup.service` and
  `binzomah-alert@.service`.
- nftables: added chain `app_backend` to `inet binz_guard` (live and in
  `/etc/nftables/binz-guard.nft`).
- WHM package `binzomah-corporate` and account `binzomah`: MAXFTP, MAXPOP,
  MAXSQL and MAXLST set to 0; MAXPASSENGERAPPS 4 → 0.
- Staged (inactive) Apache includes in `/etc/binzomah/apache-staged/`.
- Deployed releases `20261130T150344Z-0673a68cb24c` and
  `20261130T150604Z-0673a68cb24c` (live on loopback).
- Not changed: Apache config, `public_html`, PHP, MariaDB, Redis, SSH,
  DNS, certificates, ModSecurity.
