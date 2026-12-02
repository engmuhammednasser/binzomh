# Server baseline

Target: `server01.binzomahcosmetics.com` (`92.205.109.37`), GoDaddy VPS, KVM.
Audited read-only on 2026-11-30 over SSH (`binzops`, host key pinned in
`known_hosts`, `StrictHostKeyChecking=yes`). The admin key is
passphrase-protected; the operator loads it into the Windows `ssh-agent`
before an agent connects.

## Verified

| Area | Verified state |
|---|---|
| OS / kernel / systemd | AlmaLinux 9.9, glibc 2.34, systemd 252; 4 vCPU, 7.5 GiB RAM, 4 GiB swap, 199 GB disk (8% used) |
| Node.js | `/usr/bin/node` v24.22.1, npm 11.19.1, `node:sqlite` 3.54.1, `sqlite3` CLI present |
| cPanel | 11.138.0.29; Apache 2.4.71 (cPanel) runs as `nobody` (uid 65534); event MPM; proxy, proxy_http, headers, rewrite, http2, security2 loaded; `remoteip` not loaded |
| Firewall | nftables. `inet binz_guard` (input policy drop: 22, 80, 443, 2083, 2087, 2224, DNS, mail) persisted in `/etc/nftables/binz-guard.nft`, included from `/etc/sysconfig/nftables.conf`. cPanel's `inet filter` (accept) and `cpanel_smtp_restrict` are also present. `ExecReload` flushes the whole ruleset, so changes are applied incrementally and never by reload |
| Listening | Public: SSH, HTTP(S), cPanel/WHM/webmail/DAV, mail, DNS, `nydus-ex-api` 2224. Loopback: MariaDB 3306, cPHulk, spamd, PowerDNS control, and the app on 127.0.0.1:3100 |
| SSH | Key only, `PermitRootLogin no`, no AllowUsers restriction |
| TLS | Let's Encrypt `CN=binzomahcosmetics.com` (SAN apex + www), valid to 2027-02-28; the HTTPS vhost is bound to the public IP |
| Apache vhost | `binzomahcosmetics.com` with aliases www, mail, cpanel, webmail, webdisk, cpcalendars, cpcontacts, autoconfig, autodiscover; `SuexecUserGroup binzomah`; since 2026-11-30 15:52 UTC the userdata includes are active (ssl `binzomah-proxy.conf`, std `binzomah-https.conf`) in preview mode |
| ModSecurity | Engine On; OWASP CRS 3 (cPanel vendor), `SecRequestBodyLimitAction ProcessPartial`; CRS tx limits: `arg_length=400`, `max_num_args=255`, `max_file_size=1 MiB` |
| Account `binzomah` | uid 1001, shell `noshell`, quota 10 GiB (400 KB used), DocumentRoot `public_html` (`.htaccess` with cPanel PHP handler, `index.html` Coming Soon, `.user.ini`, `.well-known`), mail routing **remote** (`/etc/remotedomains`), no databases, default FTP and system mailbox only |
| Package | Was unlimited FTP/POP/SQL/lists and 4 Passenger apps → **now 0** (P01-04) |
| WHM 2FA | Policy enabled; root enrolled; cPanel user `binzomah` **not** enrolled |
| WHM backups | `backupenable=0` (disabled), as stated in the brief |
| Mail for `root` | Not deliverable locally on cPanel ("root cannot accept local mail deliveries"); system alerts must use the contact address |
| Kernel | 5.14.0-741.27.1.el9_9; `fs.protected_*`=1, `unprivileged_bpf_disabled`=2, `ptrace_scope`=0, `dmesg_restrict`=0, `/proc` without hidepid; no CageFS |
| PHP handler | ea-php82/83 via CGI (suEXEC, per-account uid); no PHP-FPM pools yet |
| FileProtect / SymlinkProtect | FileProtect on; `SymlinkProtect On` |
| Apache include `cloudflare.conf` | Generated 2026-11-30 13:33 (CF ranges for `RemoteIPHeader`); inert because `mod_remoteip` is not loaded. DNS is not behind Cloudflare |

## Pre-existing items found (not changed)

- `/etc/sudoers.d/48-wp-toolkit` has mode 0644 (should be 0440), so
  `visudo -c` reports it. It belongs to cPanel WP Toolkit; fix it through
  that product or `chmod 0440` once WP Toolkit's behaviour is confirmed.
- `/home/binzomah/access-logs` and `/home/binzomah/www` are cPanel symlinks
  shown as 0777 (normal for symlinks).
- HTTP on the domain currently serves the Coming Soon page with 200 (no
  HTTPS redirect). The staged `std` include fixes this at cut-over.

## Added by this deployment

See `DEPLOYMENT-PROGRESS.md`: `/home/binzomah/app`, user `binzdeploy`,
`/usr/local/sbin/binzomah-*`, `/etc/sudoers.d/binzdeploy`, four systemd
units, the nftables chain `app_backend`, `/etc/binzomah/apache-staged/`, and
backups of replaced files in `/root/binzomah-config-backups/`.
