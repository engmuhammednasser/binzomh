# Production maintenance: 2026-12-02

## Task 01: email deliverability

### Confirmed (server config, exim logs, authoritative and public DNS)

| Item | Finding |
|---|---|
| Path | App/mailer → local exim (`sendmail`, setgid `mailtrap`) → smarthost `n1smtpout.europe.secureserver.net` (route `send_to_smart_host`, TLS 1.3, cert verified, **no SMTP AUTH**) → recipient |
| Website notification | Envelope `binzomah@server01.binzomahcosmetics.com`; `From: website@binzomahcosmetics.com`; `Reply-To:` the visitor. The real enquiry (2026-12-01 15:35 UTC) was accepted by the relay with `250 2.0.0 … mail accepted for delivery` |
| Monitoring alerts | Envelope and From `root@server01.binzomahcosmetics.com` → WHM contact address (binzomah.net) |
| SPF apex `binzomahcosmetics.com` | **None** |
| SPF `server01.binzomahcosmetics.com` | `v=spf1 include:secureserver.net -all` (→ `include:spf-0.secureserver.net`) |
| DKIM | exim signs only when the sender domain's key **validates in public DNS** (cPanel `DKIM::ValidityCache`); the signing domain is the sender domain (`get_dkim_domain`). `server01` has a key but no DNS record, and the apex had no key, so **neither website notifications nor alerts are DKIM-signed today** |
| DMARC | `v=DMARC1; p=quarantine; adkim=r; aspf=r; rua=mailto:dmarc_rua@onsecureserver.net;` (unchanged) |
| MX apex | None (the domain receives no mail; binzomah.net is Microsoft 365, untouched) |
| PTR of the VPS | `37.109.205.92.host.secureserver.net` (irrelevant for delivery: mail leaves through the GoDaddy relay) |
| Inbound DKIM checks | `acl_dkim_disable=1` (only affects mail arriving at this server) |

### Assessment (assumptions to confirm with the Junk message's headers)

- DMARC probably **passed** for website notifications: relaxed alignment of
  SPF `server01.…` with `From: …@binzomahcosmetics.com` (same
  organisational domain). Microsoft 365's Junk verdict is then most likely a
  low-reputation decision: no DKIM at all, no SPF on the visible domain, a
  brand-new sending domain and a shared relay. Confirm with the
  `Authentication-Results`, `X-Forefront-Antispam-Report` (SCL, SFV, CAT) and
  `X-MS-Exchange-Organization-SCL` lines of that message.
- Whether the GoDaddy relay **preserves** DKIM signatures cannot be observed
  from the server (no signed message has been sent yet). It is confirmed by
  the first signed message's headers (`dkim=pass header.d=binzomahcosmetics.com`).

### Proposed DNS records (GoDaddy DNS, zone binzomahcosmetics.com): **not applied, awaiting approval**

| # | Type | Host (GoDaddy "Name") | Value | TTL |
|---|---|---|---|---|
| 1 | TXT | `@` | `v=spf1 include:secureserver.net -all` | 1 hour (3600) |
| 2 | TXT | `default._domainkey` | `v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAtg3Pd/XzZJLUI4lix4PS8/acL7u2m1/1ZxUgxi919WUDPueqG8RJ/O1GjXtux1OcTZXZ4PGJLbfv2OEiVRizIzHdykVcVrlDcB7Khm1OxYLmAqO+b5w2lVFDZSCaieDVOYbCc4j9fU1m1IiJzShTWYJ4M0XB6SHXfINs6ruJmI8kpf9AuNGqfIkmaLtaWNihq2fDjPwl+Bkeu6FyjNvoyT8nRqVhrn0xgwJe64Nzrob9w+pWBgB/RYMj8ho1dtKu6d2zaAlDSha6WAXXLp7ENClSRH4ejgQCT1xQf5VXSJc4tozNwPE1qqPMr2cfeJsFGiIfL91fBMwLW9Y2w7+EtwIDAQAB` | 1 hour |
| 3 | TXT | `default._domainkey.server01` | `v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA2IK77bhLEJGoDYHm+F44KWEz8TO5XromvPgsAgZ2GKUzqcuFNiDP9fOCgS9Qk0oTl51sEJMgfhX9jW1iDgGp1Ua/urAiEoANn1ypBM8e96ZodRWKx4AMh0mitR4NO9odzgL7lDlgw6vhjkCpotTau3jjBlztH4+UJb0T7pebQ3Bn0vttnafIH9g+W1uwua/mz2ZdbhFcb5cNzcC4icVw9RlyriMyQgtWaBAlcDU4SLeoIBcvPdtafC2UrPswBom/LDlsIegeK1e3DMLfAbKj4H589AuFWVeV3LvYQRUTunhnxBd9P7lPUxTZZmIgQGh98sfObbsKV4swycsRFZBQ7QIDAQAB` | 1 hour |

- **Not changed:** DMARC stays `p=quarantine`. No MX is added. No second SPF
  record is created (the apex has none today; `server01` keeps its own). The
  relay is not whitelisted anywhere. binzomah.net is untouched.
- Record 1 authorises only GoDaddy's relay for the apex. Nothing else sends
  as `@binzomahcosmetics.com` (no MX, no Microsoft 365 on this domain).
  Confirmed from configuration; re-check if another sending service is
  ever added.
- Record 3 is optional but signs the monitoring alerts (`server01`).
- The private keys never leave the server
  (`/var/cpanel/domain_keys/private/<domain>`, `root:mail 0640`). They were
  created on 2026-12-02 with cPanel's `dkim_keys_install`. Exim will not
  sign with them until the public records validate (current state:
  `MISSING`).

### After the records are published (small server change, also needs your go-ahead)

1. `uapi --user=binzomah EmailAuth validate_current_dkims domain=binzomahcosmetics.com` → `VALID`.
2. In `/home/binzomah/app/shared/config/enquiry-notify.conf`, set
   `ENVELOPE_FROM=website@binzomahcosmetics.com`. The envelope, the From
   address and the DKIM signing domain then all become
   `binzomahcosmetics.com`, so SPF and DKIM both align with DMARC directly.
   No restart is needed; the mailer reads the file on every run.
3. Dashboard → Enquiry settings → **Send test** → in Outlook, check the
   headers: `spf=pass smtp.mailfrom=binzomahcosmetics.com`,
   `dkim=pass header.d=binzomahcosmetics.com`, `dmarc=pass`. If the relay
   breaks the signature, `dkim=fail` will show it.
4. In Microsoft 365, report the first Junk copies as "Not junk" from the
   recipients' mailboxes (or submit them in the Defender portal as "Should
   not have been blocked"). That is a per-message correction, **not** an
   allow-list of the relay.

Dynamic recipients (dashboard) are unaffected by all of the above.

## Task 02: AutoSSL cleanup, done

- Confirmed: none of the 8 names has a DNS record (public resolvers), and
  the domain receives no mail. The latest AutoSSL log showed "No local
  authority" for each, so they could never be validated.
- Applied with cPanel's supported API (`uapi --user=binzomah SSL add_autossl_excluded_domains`):
  `mail`, `cpanel`, `webmail`, `webdisk`, `cpcontacts`, `cpcalendars`,
  `autodiscover`, `autoconfig` `.binzomahcosmetics.com` are now excluded.
- Unchanged and verified: Let's Encrypt for `binzomahcosmetics.com` + `www`
  (valid to 2027-02-28) and `server01.binzomahcosmetics.com` (valid to
  2027-02-28); AutoSSL provider LetsEncrypt enabled; notifications not
  touched; no DNS records created; website 200.
- Undo: `uapi --user=binzomah SSL remove_autossl_excluded_domains domains=…`.

## Task 03: reboot readiness (read-only), verdict: READY, awaiting your approval

| Check | Result |
|---|---|
| Running kernel | 5.14.0-741.27.1.el9_9 |
| Installed | 687.58.1.el9_8, 741.27.1.el9_9, **741.28.1.el9_9** |
| GRUB default | `/boot/vmlinuz-5.14.0-741.28.1.el9_9.x86_64` |
| `needs-restarting -r` | "Reboot is required" |
| dnf history | #38 2026-12-02 00:09 (27 packages, automatic update), #37 2026-12-01 (4 packages) |
| Failed units | `logrotate.service` only. **Pre-existing and unrelated to the reboot:** the postrotate script of `/var/lib/mysql/server01-slow.log` runs `mysql` as root without credentials (`ERROR 1045`). Fix (needs approval, operator-owned config): in `/etc/logrotate.d/binzomah-mariadb-slow`, use `mysqladmin --defaults-extra-file=/root/.my.cnf flush-slow-log` (or the same `mysql` command with `--defaults-extra-file=/root/.my.cnf`), then `logrotate -d` and `systemctl reset-failed logrotate` |
| httpd, mariadb, exim, dovecot, cpanel, crond, chronyd, sshd, nftables, binzomah-corporate | active + enabled (start on boot) |
| PHP-FPM | `ea-php83-php-fpm` active |
| MariaDB | answers (`mysqladmin status`) |
| Timers | enquiry-notify (every minute), db-backup (next 2026-12-03 02:44 UTC); last backup 2026-12-02 02:43 UTC succeeded |
| nftables persistence | The persistent config loaded in an empty namespace reproduces the `app_backend` chain |
| Disk / memory | 184 GB free (8% used) / 5.4 GB available |
| GoDaddy backup and recovery console | **Not verifiable from the server.** Only the old on-demand snapshot `prekernel261130` is known; recovery-console login is still unverified (HOST-07) |

### Pre-reboot checklist (in order)

1. Choose a quiet window (expect about 2–5 minutes of downtime). Confirm
   access to the GoDaddy console in case SSH does not return.
2. Take a fresh GoDaddy on-demand snapshot in the GoDaddy panel.
3. `sudo systemctl start binzomah-db-backup.service` → `Result=success`;
   copy the newest backup off the server
   (`/home/binzomah/app/shared/backups/daily-*.sqlite` + `.sha256`) with
   `scp` to your PC.
4. `sudo /usr/local/sbin/binzomah-deploy status` → service active; note the
   current release.
5. Confirm that the email queue is empty:
   `sudo -u binzomah sqlite3 -readonly /home/binzomah/app/shared/data/admin.sqlite "SELECT state,count(*) FROM notification_deliveries GROUP BY state;"`
   (no `pending`/`retrying`).
6. Optional: temporarily untick *Accept enquiries from the website* (the
   form shows "not connected" instead of failing mid-submit).
7. Reboot: `sudo systemctl reboot` (or WHM → Graceful Server Reboot).

### Post-reboot checks

| # | Check | Command / action | Expected |
|---|---|---|---|
| 1 | New kernel | `uname -r` | `5.14.0-741.28.1.el9_9.x86_64`; `needs-restarting -r` → no reboot needed |
| 2 | SSH / WHM | `ssh binzops@92.205.109.37`; open `https://server01.binzomahcosmetics.com:2087` | login works (WHM 2FA) |
| 3 | Failed units | `systemctl --failed` | none (or only the known `logrotate`) |
| 4 | Website | `curl -sI https://binzomahcosmetics.com/en` and `/ar` | 200, HTTP/2, HSTS |
| 5 | Service | `systemctl is-active binzomah-corporate`; `sudo /usr/local/sbin/binzomah-deploy status` | active; same release |
| 6 | CMS auth | `curl -s -o /dev/null -w '%{http_code}' https://binzomahcosmetics.com/api/admin/session` | 401; dashboard login works in the browser |
| 7 | Contact form | `curl -s https://binzomahcosmetics.com/api/contact-status` | `{"enabled":true}` (re-tick if unticked in step 6) |
| 8 | Notifications | `systemctl list-timers 'binzomah-*'`; dashboard → Send test | both timers scheduled; test accepted |
| 9 | SQLite | `sudo -u binzomah sqlite3 -readonly /home/binzomah/app/shared/data/admin.sqlite 'PRAGMA integrity_check;'` | `ok` |
| 10 | Firewall | `sudo nft list chain inet binz_guard app_backend`; `sudo nft list table inet binz_guard \| head` | chain with `skuid { 0, 65534 }`; inbound policy drop |
| 11 | Backend isolation | `sudo -u binzomah curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3100/en` | `000` (refused) |
| 12 | MariaDB, PHP-FPM | `systemctl is-active mariadb ea-php83-php-fpm`; `sudo mysqladmin status` | active; status line |
| 13 | Exim | `systemctl is-active exim`; `sudo exim -bpc` | active; queue small |
| 14 | Security Advisor | WHM → Security Center → Security Advisor | kernel/reboot notice gone; no new High items |

## Task 04: monitoring

- Every production unit routes failures to the alert unit
  (`OnFailure=binzomah-alert@…`): `binzomah-corporate`,
  `binzomah-db-backup`, `binzomah-enquiry-notify`. Recipient: the WHM
  contact address (binzomah.net). The earlier synthetic messages reached the
  mailbox (your confirmation).
- Change: the alert subject now says which kind it is.
  - Real failure: `[ACTION REQUIRED] [server01.binzomahcosmetics.com] <unit> failed`
  - Synthetic (unit name contains "test"): `[TEST - no action needed] …`
  - Verified 2026-12-02 with `binzomah-alert@synthetic-label-test`.
- WHM's own notifications (Security Advisor, AutoSSL, kernel) are unchanged
  and **not** disabled. They come from cPanel's iContact and are unaffected
  by this script.
- Not tested: a real unit failure was not provoked in production (by
  design). The path is identical except for the subject label.

## Remaining risks

| Class | Risk |
|---|---|
| Medium | Notifications may keep landing in Junk until records 1–2 are published, the envelope is switched and Microsoft 365 learns the sender |
| Medium | Kernel update pending until the approved reboot; the GoDaddy recovery path is unverified |
| Low | `logrotate.service` failing daily on the MariaDB slow-log postrotate (fix above, needs approval) |
| Low | DKIM preservation by the GoDaddy relay is unconfirmed until the first signed message |
| Info | A shared relay (secureserver.net) means part of the reputation is outside our control |
