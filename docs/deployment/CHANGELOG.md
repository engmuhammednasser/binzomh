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

## 2026-11-30: hardening and pre-production validation

Server (backups of replaced files in /root/binzomah-config-backups/):
- Apache: userdata includes for binzomahcosmetics.com (ssl `binzomah-proxy.conf`,
  std `binzomah-https.conf`) in **preview mode**; `/etc/binzomah/apache/`
  (mode file with preview token, empty `htpasswd-admin`/`htpasswd-preview`);
  rebuildhttpdconf, httpd -t, graceful. Coming Soon stays public.
- ModSecurity: two location-scoped exclusions (911100; 920420 + body
  inspection off on /api/admin/media). Engine and CRS unchanged.
- binzomah-deploy: hardened artifact validation; Apache-path smoke test;
  sandboxed candidate and backup.
- binzomah-alert: recipient = WHM contact address.
- Backup timer started. Stale checksum sidecars regenerated.
- Installed `/usr/local/sbin/binzomah-offsite-backup` (not scheduled).
- Removed three frozen exim bounces caused by the first test alerts.
- Releases deployed: `20261130T161026Z-69c4146dbaa6`, `20261130T161625Z-69c4146dbaa6` (live).
- Not changed: public_html, PHP, MariaDB, Redis, SSH, DNS, certificates,
  WP Toolkit sudoers file, kernel settings.

Repository: workflow pinned and restricted; docs MFA-PLAN, GITHUB-SETUP,
READINESS added; tests under `deploy/server/tests/`.

## 2026-12-01

- `/etc/sudoers.d/48-wp-toolkit`: chmod 0644 → 0440 after backup (`/root/binzomah-config-backups/20261201T101820Z-wp-toolkit-sudoers/`); ownership root:root verified; full `visudo -c` exit 0; `wp-toolkit` sudo rules still listed.
- Verified: first scheduled backup ran 2026-12-01 02:33:41 UTC (success, integrity ok, sha256 ok). Coming Soon unchanged. Kernel hardening deferred.

## 2026-12-01 10:39 UTC: public cut-over

- Pre-checks (release commit, service, TLS apex/www with 89 days left, DB integrity, latest scheduled backup) passed; consistent pre-launch backup `pre-launch-20261201T103923Z.sqlite`.
- `apache-site.sh live` (backup of the previous Apache files in `/root/binzomah-config-backups/20261201T103923Z-apache`). Post-checks 56/56, so no automatic revert was needed (`deploy/server/tests/cutover.sh`).
- Verified afterwards: redeploy of the same revision and two rollbacks through the CI gate in live mode; external check (public pages 200, HTTP→HTTPS and www→apex 301, admin 401, port 3100 closed from the internet, TLS valid).
- Live release `20261201T103948Z-69c4146dbaa6`. `public_html` (Coming Soon) untouched and available for rollback.

## 2026-12-01: contact form (dormant)

- Repo: `da07967` (feature), `6f6b842` (cross-spawn 7.1.2, critical advisory in build tooling, found by the audit gate; targeted update only). Later commit: mailer unit sandbox fix (setgid sendmail), timer `OnActiveSec`, test and comment updates (no functional app change).
- Server: mailer installed (`/usr/local/lib/binzomah/enquiry-notify.mjs`, `binzomah-enquiry-notify.{service,timer}`, `enquiry-notify.conf` with empty NOTIFY_TO). Release `20261201T121317Z-6f6b842ed7ec` deployed through the CI gate (pre-deploy backup, candidate, Apache probe). New table `enquiry_notifications` (additive). Rollback to the previous release and forward verified.
- Not changed: production.env (form still disconnected), DNS, ModSecurity, Apache.

## 2026-12-01 15:30 UTC: dashboard-managed enquiries, form opened

- Commit `03443ea` deployed through the CI gate (pre-deploy backup
  `pre-deploy-20261201T152739Z-03443ea3dc3e.sqlite`). Additive tables:
  enquiry_settings, notification_recipients, notification_deliveries,
  settings_audit.
- Mailer replaced (`/usr/local/lib/binzomah/enquiry-notify.mjs`); config
  rewritten to transport/sender/caps only (backup
  `/root/binzomah-config-backups/20261201T152710Z-mailer`).
- `production.env`: `NUXT_PUBLIC_CONTACT_FORM_ENDPOINT=/api/contact` (one-time
  wiring; backup under `/root/binzomah-config-backups/*-contact`). Form switched
  on after the checks (audit actor "deployment"). Notifications OFF; no
  recipients. Two controlled test enquiries were created and deleted by id.
- Host checks `contact-activate.sh`: 44/45, where the single failure was a
  test false positive (it matched the CSS class, not the notice); the check
  was corrected and re-verified manually.

## 2026-12-02: maintenance (see MAINTENANCE-2026-12-02.md)

- AutoSSL: 8 unused subdomains excluded (cPanel UAPI); certificates for apex, www and server01 unchanged.
- DKIM private key generated for binzomahcosmetics.com (cPanel dkim_keys_install); not signing until DNS is published.
- binzomah-alert: subjects labelled [ACTION REQUIRED] vs [TEST - no action needed] (backup in /root/binzomah-config-backups/*-alert).
- No DNS, kernel, reboot, DMARC or Microsoft 365 changes.
