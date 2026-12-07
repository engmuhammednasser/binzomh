# Application security audit: CMS before public exposure

Date: 2026-11-30. Revision audited: `a3395bb` (origin/main) plus the fixes on
branch `deploy/production-cms`. Method: read every file under `server/`,
`layers/admin/utils/` and `scripts/`, run `npm audit`, inspect the built
`.output`, and run the existing and new tests. Server-side, reverse-proxy and
Since 2026-11-30 16:00 UTC, the full request path (TLS → Apache →
ModSecurity → Basic Auth → Nitro) is tested through the restricted preview
(`PRODUCTION-TEST-RESULTS.md` §3).

## Findings

| ID | Severity | Status | Finding |
|---|---|---|---|
| SEC-01 | Medium | Fixed in code, verified locally | Behind a reverse proxy, every login attempt arrives from the proxy's socket address, so the 8-per-15-minutes throttle is shared by all clients. Anyone can lock the owner out indefinitely by sending 8 wrong passwords every 15 minutes. |
| SEC-02 | High (dependency) | Fixed, verified in the build | `vue-i18n` ≤ 11.4.13 (GHSA-83rm-6c8r-g728, XSS via `srcdoc` with `escapeParameter`) shipped in the runtime. The project uses neither `escapeParameter` nor `srcdoc`, so it was not exploitable here, but it is patched anyway. |
| SEC-03 | Medium | Fixed, verified on the host | A Node port on `127.0.0.1` is reachable by every local account (future WooCommerce PHP-FPM users), which bypasses ModSecurity, and the trusted `X-Forwarded-For` lets them dodge the throttle. |
| SEC-04 | Medium | Open (owner accepted) | No MFA on dashboard accounts. The Apache Basic Auth compensating control was removed on 2026-12-07 at the owner's request, for ease of use; the dashboard now relies on its own sign-in (per-IP throttle, session, CSRF, Origin check), owner-only account management and a sign-in log. Native TOTP is planned in `MFA-PLAN.md`. |
| SEC-05 | Low (availability) | Fixed, verified | Real CRS blocks of legitimate CMS calls: 911100 (PUT/PATCH) and 920420 (raw image body). Request-body limits did **not** block (`ProcessPartial`). Narrow exclusions are listed below. |
| SEC-08 | Medium | Fixed, verified | Candidate checks and the pre-deploy backup ran release code as `binzomah` without the service sandbox, so a malicious release could reach `public_html`, mail and the rest of the account before go-live. Both now run in transient systemd units with the service sandbox. |
| SEC-09 | Medium | Fixed, verified | Failure alerts were addressed to `root`, which cPanel does not deliver ("root cannot accept local mail deliveries"); every alert bounced. They now go to the WHM contact address. |
| SEC-10 | Low | Fixed, verified | The backup timer was enabled but not started (no next run). Started; next run is listed. |
| SEC-11 | Low | Fixed, verified | Artifact validation hardening: gzip check, escape-quoted listings, name and top-level allowlists, entry-count and unpacked-size limits (20 fixtures refused). |
| SEC-06 | Low | Accepted | The throttle is per client address only, with no per-account counter, so a distributed guess campaign is not throttled. The CLI generates long random passwords and scrypt is expensive, which makes online guessing impractical. |
| SEC-07 | Info | Accepted | `vue-i18n@10.0.8` remains in the lockfile as a dependency of the build-time `@intlify/vue-i18n-extensions@8`. It is absent from `.output/server` (the bundle carries 11.4.24) and is listed in `scripts/audit.mjs`. |

### SEC-01: fix

- New runtime option `admin.trustProxy` (`NUXT_ADMIN_TRUST_PROXY`, default
  `false`) in `nuxt.config.ts`.
- `clientAddress()` in `server/cms/http.ts`: when trusted, it uses the
  **last** `X-Forwarded-For` entry. Apache `mod_proxy` appends the address it
  received the request from, so anything a client forges sits further left
  and is ignored. Otherwise it uses the socket peer address, as before.
- `server/api/admin/login.post.ts` keys the throttle on it.
- Regression test: `tests/admin/api.test.mjs` →
  "login throttle keys on the proxy-appended client address only when a proxy
  is trusted". It shows that rotating forged left-hand entries does not reset
  the counter, and that the owner can still sign in from another address.
  The existing test that covers the untrusted mode still passes.
- Precondition: enable it only once SEC-03 is closed. Otherwise local users
  could forge the header.

### SEC-02: fix

`npm audit fix` without `--force` changed only the lockfile, within the
existing semver ranges: nuxt 4.6.2→4.7.0, nitropack 2.13.5→2.14.0,
vue 3.5.44→3.5.46, vue-i18n 11.4.12→11.4.24, node-forge 1.4.0→1.4.4
(dev-server only), and eslint/typescript-eslint/glob/minimatch patches. The
stale node-forge allowlist entry was removed. Lint, typecheck, both builds,
`npm test` (35/35) and `npm run test:admin` (13/13) pass.

### SEC-03: fix (verified 2026-11-30)

The nftables chain `app_backend` in `inet binz_guard` (hook output,
priority 10) lets only uid 0 and 65534 (Apache's `nobody`) open
127.0.0.1:3100/3101. It was added live and in `/etc/nftables/binz-guard.nft`,
and the persistent file was validated in an empty network namespace first.
Test: root 200, nobody 200, binzomah and binzops refused.
`NUXT_ADMIN_TRUST_PROXY=true` is enabled only because of this rule.

### SEC-04: options for the owner

1. Apache restricts `/(en|ar)/admin` and `/api/admin/*` to known source IPs.
   This is the strongest compensating control, if the office has a static IP.
2. An extra Apache Basic Auth layer on the same paths, as a second factor
   with its own credential.
3. Accept the risk (strong random password, throttle, WAF) and track MFA as
   a feature.

## Controls verified by code reading and existing tests

- **Passwords:** scrypt (N=65536, r=8, p=1, 64-byte key, 16-byte salt) with
  timing-safe comparison. A dummy hash for unknown emails prevents user
  enumeration by timing, and failures are generic.
- **Sessions:** 256-bit random token, stored as SHA-256. 8 h absolute and
  30 min idle expiry. A new token on every login, with any previous cookie's
  session deleted (rotation). Logout and owner reset delete server-side
  rows. The cookie is HttpOnly, SameSite=Strict, and Secure when
  `NUXT_ADMIN_SECURE_COOKIES=true`.
- **CSRF:** every mutation needs the per-session token (timing-safe) and an
  exact `Origin` match against `NUXT_ADMIN_ORIGIN`. `Sec-Fetch-Site:
  cross-site` is rejected. No CORS headers are emitted.
- **Authorization:** every `/api/admin/*` handler calls `requireSession`
  (login uses `adminContext` + origin). Unpublished media requires a session.
  There is one role, so no privilege escalation path exists.
- **Injection:** every SQL statement is a prepared statement with bound
  parameters. Copy paths and roster identities are allow-listed
  (`server/cms/validate.ts`; the test covers `__proto__` paths and
  `javascript:` URLs).
- **Path traversal:** media is stored as DB blobs under a random UUID name,
  and the image route checks `/^[a-f0-9-]+\.webp$/`. There is no filesystem
  path built from input.
- **Body limits:** streamed limit (1 MiB JSON by default, 4 KiB for login,
  10 MiB for media), and `Content-Length` is not trusted.
- **Uploads:** sharp decodes with `limitInputPixels` 25 MP, `failOn:
  warning`, no animation, formats limited to jpeg/png/webp/avif (SVG
  rejected). Output is re-encoded to WebP with metadata stripped, at most
  2400 px, with a 512 MiB total quota. `VIPS_CONCURRENCY=2` is planned to
  bound memory.
- **Host header:** SEO URLs come from `NUXT_PUBLIC_SITE_URL`, never from the
  request Host. The CSRF origin comes from configuration.
- **Headers:** Nitro sends nosniff, `X-Frame-Options: DENY`,
  strict-origin-when-cross-origin, Permissions-Policy and a hashed-script CSP
  with `frame-ancestors 'none'`. Admin and preview responses are `private,
  no-store` + `noindex`.
- **Exposure:** no client source maps in `.output/public` (0 files). Server
  maps exist only in `.output/server`, which Apache never serves. Public
  runtime config holds only the site URL, contact endpoint/field and the
  `adminEnabled` flag.

## Host findings relevant to the deployment

| ID | Severity | Status | Finding |
|---|---|---|---|
| HOST-01 | Low | Open (pre-existing; cause known) | `/etc/sudoers.d/48-wp-toolkit` mode 0644. Cause: the `wp-toolkit-cpanel` 6.11.8 RPM `%post` script writes the file with `cat > …` and never sets permissions, so it gets umask 022 → 0644. Effect: `visudo -c` exits 1 ("bad permissions, should be mode 0440"); sudo itself accepts the file (root-owned, not world-writable); the content (`wp-toolkit ALL=(ALL) NOPASSWD:ALL`) is world-readable. Remediation: `chmod 0440 /etc/sudoers.d/48-wp-toolkit` (safe), re-applied after every WP Toolkit update because `%post` recreates the file; also report it to cPanel/WebPros. Not changed, pending your approval |
| HOST-02 | Medium | Open (owner) | cPanel user `binzomah` has no 2FA enrolled (root has) |
| HOST-03 | Medium | Open (owner) | No off-site backups; WHM backups disabled; app-level DB backups are local only |
| HOST-04 | Low | Fixed | Package allowed unlimited FTP/email/SQL/lists and 4 Passenger apps; now 0 |
| HOST-05 | Info | Fixed | HTTP now redirects to HTTPS (and www to apex) for the domain; `/.well-known/` excluded |
| HOST-06 | Low | Open (approval) | Kernel/userland isolation on a shared host: `kernel.yama.ptrace_scope=0`, `kernel.dmesg_restrict=0`, `/proc` without `hidepid` (every user sees every process's command line), no CageFS (not CloudLinux). `fs.protected_{symlinks,hardlinks,regular,fifos}=1` and `kernel.unprivileged_bpf_disabled=2` are fine. Suggested: `ptrace_scope=1`, `dmesg_restrict=1`; `hidepid=2` only after checking cPanel compatibility. Not changed |
| HOST-07 | Medium | Open (owner) | GoDaddy recovery-console access is not verified, and no server-level restore has been tested. Not resolvable from the server |
| HOST-08 | Info | Observed | SMTP AUTH guessing from 20.91.241.65 in the exim log; check that cPHulk is blocking it |

## Still to test on the host (Phase 09)

Forged `X-Forwarded-For` and `Host` through Apache; direct backend access
from another account; `.env`/DB/backup URL probes; ModSecurity behaviour on
login, save, upload and publish; TLS and redirects; live header check for
duplicates.

## Basic Auth layer (removed 2026-12-07)

Removed from `ssl-binzomah-proxy.conf` at the owner's request, so admins
reach the dashboard login directly. `/etc/binzomah/apache/htpasswd-admin`
is no longer referenced and can be emptied. What follows describes the layer
as it was.


- Realm "Binzomah CMS", file `/etc/binzomah/apache/htpasswd-admin`
  (root:nobody 0640; directory root:nobody 0750). bcrypt cost 12
  (`htpasswd -B -C 12`). Separate from the CMS account, and separate from
  the preview realm/file.
- Scope (case-insensitive): `/admin`, `/en/admin…`, `/ar/admin…`,
  `/api/admin…`, and any request with `preview=1` in the query string.
  Verified on 28 variants, including `//`, percent-encoding, `..`, upper
  case and every method of every endpoint.
- Public routes (pages, `/api/content`, `/_nuxt`, published media) are
  unaffected (verified).
- `Authorization` is removed before proxying, so the app never sees Basic
  credentials. The CMS cookie, CSRF and Origin checks work unchanged behind
  it (verified: login, save, publish, upload, PATCH, logout).
- HTTPS only: the HTTP vhost redirects everything except `/.well-known/` to
  HTTPS, so credentials are never requested over plain HTTP.
- Limits: no lockout or throttle on Basic Auth itself (cPHulk does not
  cover Apache auth), and it is a second password, not a second factor. Use
  long random passwords (≥ 20 characters).

## Backend isolation review (UID-based nftables rule)

| Question | Finding (verified 2026-11-30) |
|---|---|
| Who can open 127.0.0.1:3100/3101? | uid 0 and 65534 only; binzomah and binzops refused |
| Apache worker identity | `nobody` (65534) for workers; the master runs as root |
| PHP / CGI identities | PHP 8.2/8.3 use the **CGI** handler through suEXEC → each account's own uid. No PHP-FPM pools exist yet (future WooCommerce pools will run as their account users). `mod_ruid2`, mpm-itk and suPHP are absent |
| Other processes as `nobody` | Only the 5 httpd workers. Anything Apache executes **without** suEXEC (scripts outside account docroots) would run as `nobody` and could reach the backend; no such third-party code is installed |
| IPv6 | Nitro binds 127.0.0.1 only; `[::1]:3100` is closed. The `inet` table covers both families anyway |
| Other loopback addresses / public IP | 127.0.0.2:3100 and 92.205.109.37:3100 closed |
| Candidate port 3101 | Covered by the same rule; candidates run only during a deploy |
| Persistence | The chain is in `/etc/nftables/binz-guard.nft` (included by `/etc/sysconfig/nftables.conf`); `nftables.service` is enabled. Loading the persistent config in a fresh network namespace reproduces the chain (no reboot or live reload needed) |
| Residual risks | (1) Anyone who can run code as `nobody` (an Apache module or a non-suEXEC script) can reach the backend; the app's own authentication still applies, but such code could forge `X-Forwarded-For` and dodge the login throttle. (2) If someone replaces `nftables.conf` without the `binz-guard` include, or flushes the ruleset, the chain disappears: the app then stays on loopback but is reachable by every local user. Recommended: a ChkServd or monitoring check that the chain exists |

**Unix socket alternative**: a socket in a `root:nobody 0750` directory
admits exactly the same principals (root + nobody), so it is **not** a
stronger boundary. Its one advantage is independence from the firewall
ruleset. Costs: Nitro creates the socket with the process umask and offers no
group/mode option, so it needs a post-start chgrp/chmod (a race window) or a
wrapper; every probe and test needs `--unix-socket`; the candidate needs a
second socket. Decision: keep the working nftables rule and add monitoring.
Revisit if the app is ever made to accept a listening fd from systemd socket
activation.

## Deployment privilege audit (binzdeploy → sudo → binzomah-deploy)

| Control | Implementation | Verified |
|---|---|---|
| SSH key restriction | `restrict,command="/usr/local/sbin/binzomah-deploy-gate"` (no pty, no forwarding, no agent, no user rc) | Port forward refused ("administratively prohibited") |
| Command parsing | The gate matches `SSH_ORIGINAL_COMMAND` exactly against `deploy`, `rollback`, `status`; no other value runs | 9 injection attempts (`;`, `&&`, `$()`, backticks, newline, case, padding, empty) refused |
| sudo | Three fixed command lines, no wildcards, `env_reset`, `secure_path` | `… status extra`, `… rollback; id`, `/bin/sh`, `systemctl`, `-u binzomah` all denied |
| Environment | sudo resets the environment; the script sets PATH and umask and `cd /`; it never sources or evals the env file (KEY=value lines are passed as data) | By review |
| Artifact size | ≤ 300 MiB compressed, ≤ 1 GiB unpacked, ≤ 20 000 entries | 1.1 GiB bomb refused |
| Artifact integrity | gzip CRC + full tar listing before extraction. The transport is the authenticated SSH channel, and CI verifies the SHA-256 before sending. No signature: authenticity = possession of the deploy key | By review |
| Paths | Allowlisted characters, relative only, no `.`/`..` components, only `RELEASE`, `.output/`, `tools/` at the top | Absolute, `../`, nested `..`, `./`, newline name and extra top-level entries refused |
| Links and special files | Only regular files and directories are accepted | Symlink, dir-symlink, hard link, char device and FIFO refused; no canary escaped |
| Release identifier | `commit=` must be exactly 40 hex chars; directory name = UTC time + 12 hex | Bad and injected commit refused |
| Ownership | Extracted as data by root with `--no-same-owner --no-same-permissions --no-overwrite-dir` into a root-only staging dir, then `root:binzomah` 0750/0640 | By inspection |
| Execution | No release file runs as root. The candidate server and backup tool run in sandboxed transient units as `binzomah`; the live service runs in the hardened unit | The sandbox cannot see `public_html` or mail; the code tree is read-only |
| Locking | `flock` on a root-only lock for deploy and rollback; the candidate does not inherit the lock fd | A concurrent run was refused (seen during testing) |
| Privileged files | The deploy identity cannot write the scripts, sudoers, systemd units, env file, nftables or Apache config, and cannot read the env file, sudoers or app tree | Checked as `binzdeploy` |

**Trust boundary of the CI deploy key.** Whoever holds it (or can run the
approved workflow) can: deploy **any** release they build, which then runs as
`binzomah` with full access to the CMS database (content, enquiries
including personal data, the owner's password hash, sessions) and media,
and with outbound network access; and trigger rollbacks and restarts
(availability). They **cannot**: get root, run arbitrary commands, change
Apache, systemd, firewall, env file or sudo, touch `public_html`, mail or
other accounts, or read server secrets outside the app. In short, an
authorised release has exactly the power of the application itself. Protect
the key and the `production` environment approval accordingly.

## ModSecurity exclusions (all observed, all narrow)

| Rule | Endpoint | Reason | Scope |
|---|---|---|---|
| 911100 Method not allowed | `/api/admin/workspace`, `/api/admin/enquiries` (exact) | The CMS uses PUT (save) and PATCH (enquiry status) | Removed for those two URIs only |
| 920420 Content type not allowed | `/api/admin/media` (exact) | The upload body is the raw image (`image/jpeg`, png, webp, avif) | Removed for that URI only; request-body inspection off for that URI (bytes are decoded and re-encoded by sharp); headers/URI still inspected |

Attack probes on proxied paths (XSS, SQLi, path traversal, command
injection) are still blocked with 403 after the exclusions.

## Enquiry settings and notifications (2026-12-01)

| Control | Implementation | Verified |
|---|---|---|
| Authorization | Every settings, recipient, test, retry and history endpoint calls `requireSession`; behind Apache Basic Auth too | 6 endpoints → 401 anonymous (API), and through Apache 401 without Basic Auth and 401 with Basic Auth but no CMS session |
| CSRF and Origin | Mutations need the session CSRF token and the exact Origin | 403 on a wrong token or a foreign Origin |
| Mass assignment | Explicit fields only; `maxRecipients`, ids and states cannot be set | Tested |
| Recipient injection | Public submissions cannot supply recipients (the field is ignored); test email takes a recipient **id**, not an address | Tested (API and Apache) |
| Header injection | Strict address syntax (no CR/LF, commas or angle brackets); the recipient is a sendmail argument; one message per recipient | Tested |
| SQL injection | Prepared statements; the column names in the settings update come from a fixed list | By review + tests |
| Stored XSS | Addresses and errors are rendered as text; errors come from a fixed vocabulary | Browser test |
| Flooding | Test email 3/10 min per editor and 10/day site-wide; retry 10/h per editor and 3 per message; notifications 40/h site-wide and 20/h per recipient | Tested |
| Duplicates | Unique (enquiry, recipient); accepted messages are never retried; stable Message-ID per delivery | Tested |
| Personal data | The audit holds editor actions and recipient addresses only (no customer data); the mailer log has ids and counts only; test emails carry no customer data | Tested |
| Rollback | Additive tables; the previous release serves with them present | Host test |

Residual: a crash between `sendmail` accepting a message and the database
update could re-send that one message (the same Message-ID lets clients
de-duplicate). "Accepted" is transport acceptance only.

## 2026-12-02

- Outbound mail is currently not DKIM-signed (no validated key); SPF is missing for the apex. Records prepared, awaiting approval (MAINTENANCE-2026-12-02.md). DMARC unchanged (p=quarantine).
- Kernel security update installed, not yet running (reboot pending approval).
