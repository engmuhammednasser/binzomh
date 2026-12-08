# Security audit — 2026-12-07

Scope: application code (server API, sign-in, uploads, CSP, client rendering
of CMS data), the live site from outside (headers, TLS, exposed paths,
redirects, CORS), the server read-only (Apache, ModSecurity, firewall,
SSH, kernel, services, backups) and dependencies. No load or attack traffic
was sent to production; DDoS resilience is assessed from configuration.

## Summary

The application itself is in good shape: no critical or high findings in
the code. The main risk is **availability under a flood (DDoS)**: there is
no edge network in front of the single origin server, no per-address HTTP
rate limit and no connection-limiting firewall, and every public page is
rendered by one Node process. A pending **critical kernel update** also
needs a reboot.

| # | Severity | Area | Finding | Fix (needs approval?) |
|---|---|---|---|---|
| H1 | High | DDoS | No CDN/edge in front of the server; one origin IP takes all traffic. Volumetric attacks cannot be absorbed on the server itself | Put Cloudflare (free plan or higher) in front: proxied DNS, "Under attack" mode available, rate-limit rules. **DNS change — owner decision** |
| H2 | High | DDoS | Every public page is rendered on request by one Node process (MemoryMax 768 MB). No per-IP request rate limit in Apache, no connection limit in the firewall (CSF/LFD not installed; nftables only accepts ports) | Cache public pages (Nitro route cache / SWR, invalidated on publish); per-IP connection and request limits (CSF `CT_LIMIT`/`SYNFLOOD`/`PORTFLOOD` or nftables meters); ModSecurity DoS rules. **Server change** |
| H3 | High | OS | Critical kernel security update pending (ALSA-2026:105696, kernel 5.14.0-741.29.1); 7 days uptime | Install and reboot in a quiet window. **Reboot — owner approval** |
| M1 | Medium | Sign-in | 5 wrong passwords from any address lock an account for 15 min; repeating it keeps any admin (owners too) locked out | Count failures per account **and address**, or use a growing delay; notify owners on lock |
| M2 | Medium | Privilege | Editors can add enquiry-notification recipients (`enquiry-recipients.post.ts`, `enquiry-settings.post.ts` use `requireSession`), i.e. route customers' personal data to any outside address | Require `requireOwner` for recipient and notification changes |
| M3 | Medium | Exposure | Public services not needed by the site: FTP 21, plaintext POP3/IMAP 110/143, non-TLS cPanel/WHM/Webmail 2082/2086/2095, WebDAV 2077–2080 | Close unused ports / force TLS-only variants in WHM. **Server change** |
| M4 | Medium | Recovery | CMS database backups are kept only on the same server (daily/weekly in `app/shared/backups`) | Copy backups off the server (encrypted) and test a restore |
| L1 | Low | Sign-in | A locked account answers 429 immediately (no scrypt), so lock state and account existence are detectable | Same 401 response and timing for locked accounts |
| L2 | Low | CPU | scrypt (64 MiB, ~100 ms) runs for every unauthenticated login; spread across many addresses it can occupy Node's worker threads | Global cap on concurrent logins (site-wide limit like the contact form) |
| L3 | Low | CPU | `/images/admin/<uuid>.webp` parses the whole published workspace before checking the file exists | Look up the media row first; cache published paths per revision |
| L4 | Low | Storage | `logins` keeps every refused attempt for 180 days; a distributed flood adds many rows | Log `ip-limit` refusals once per window; prune `attempts` periodically |
| L5 | Low | Info | `X-Powered-By: Nuxt` header; `Timeout 180` in Apache | Remove the header; lower `Timeout` to ~60 s |
| I1 | Info | Hardening | No `/.well-known/security.txt`; HSTS without `includeSubDomains`/preload | Add security.txt; extend HSTS after checking subdomains |
| I2 | Info | Config | Origin check falls back to the request Host if `NUXT_ADMIN_ORIGIN` is empty (set in production) | Fail at startup in production when it is empty |

## Status

Fixed in code (branch `security/audit-code-fixes`): M1 (lock per account
and address, `account_locks` table), M2 (owner-only recipients and switches;
the page is read-only for editors), L1 (locked answers like a wrong password,
with the same scrypt work), L2 (60 sign-ins a minute site-wide), L3 (media
row checked first), L4 (`ip-limit` logged once per address per window), I2
(server refuses to start in production without `NUXT_ADMIN_ORIGIN`).
Applied on the server (2026-12-07): H3 (kernel 5.14.0-741.29.1, rebooted);
H2 in part (nftables per-address limits on 80/443: at most 100 open and 30
new connections a second, IPv6 per /64; file `deploy/server/nftables/binz-guard.nft`);
L5 (`X-Powered-By` removed, `Timeout 60` for the site). M3 is mostly
covered already: `binz_guard` drops 21, 2077–2082, 2086, 2095, 3306, 8080
and 8443; plaintext POP3/IMAP (110/143) closed the same day (only local
webmail logged in, over a secured connection). HSTS now has includeSubDomains
(only the apex and www resolve publicly, both on valid HTTPS).
Done 2026-12-08: H1 (Cloudflare active, see CLOUDFLARE-SETUP.md).
Open: H2 page caching (rendering is ~20 ms a
page; an in-app cache risks serving draft previews and is bypassed by query
strings, so cache at the edge with Cloudflare instead),
M4 (off-server copy to confirm). I1 done 2026-12-08: security.txt served from public_html/.well-known (copy in deploy/server/well-known/; renew before Expires 2027-12-08).

## Verified as good

- TLS 1.2/1.3 only, valid certificate (until 2027-02-28); HTTP and `www`
  redirect to `https://binzomahcosmetics.com`.
- Headers: CSP with script hashes, HSTS, `X-Frame-Options: DENY`,
  `nosniff`, Referrer-Policy, Permissions-Policy; no CORS on the public API;
  TRACE refused.
- No exposed files: `.env`, `.git`, `package.json`, `.htaccess` → 403;
  database, build output, server-status → 404.
- Apache: event MPM, `RequestReadTimeout` set (slow-request protection),
  `KeepAliveTimeout 3`, ModSecurity on with OWASP CRS, narrowly scoped
  exclusions; `Authorization` stripped before the app.
- SSH: key-only, root login off; cPHulk enabled; SYN cookies on.
- App service: runs as its own user, `ProtectSystem=strict`, `PrivateTmp`,
  `NoNewPrivileges`, memory and task limits, restarts on failure; bound to
  127.0.0.1 and guarded by the `binz_guard` nftables table.
- Code: hashed session tokens with idle/absolute expiry; CSRF + exact Origin
  on every mutation; owner-only account management; scrypt with dummy work
  for unknown users; streamed body limits; uploads re-encoded by sharp with
  pixel limits and size quotas; contact form with per-client/day/site limits
  and honeypot; http(s)-only URLs from the CMS; no `v-html`; no secrets in git.
- Dependencies: no high/critical advisories in shipped code (remaining ones
  are build-time only and documented in `scripts/audit.mjs`).

## Not covered

The enquiry mailer script (`enquiry-notify.mjs`) for header injection (its
input is already stripped of control characters), cPanel/WHM account
security, mail server configuration, and an actual load test (should be run
against a staging copy, never production).

## Re-audit — 2026-12-08

Repeated from scratch after the fixes and Cloudflare: independent code review
(server, admin layer, deploy scripts, sudoers), the live site through
Cloudflare, and the server read-only. No critical, high or medium findings.

| # | Severity | Finding | Fix |
|---|---|---|---|
| R1 | Low | `enquiries` has no total cap: within per-client limits a distributed sender could add up to ~7,200 rows a day (16 KiB each) | Cap new enquiries per day site-wide (429 above it); prune spam/archived |
| R2 | Low | `attempts` rows are pruned only on sign-in, so contact-form keys accumulate | Delete expired rows inside `allowHit` |
| R3 | Low | The origin (92.205.109.37) still answers 80/443 directly, bypassing Cloudflare | Accept 80/443 only from Cloudflare's ranges (planned 2026-12-10/11) |
| R4 | Info | `X11Forwarding yes` in sshd | Turn off |
| R5 | Info | Sessions trust the session row alone; safe today because removing a user deletes their sessions | Keep that rule for any future role or account change |

Verified as good (2026-12-08):
- Live: HSTS with includeSubDomains, CSP, `X-Frame-Options`, nosniff and
  Referrer-Policy. No `X-Powered-By`. TLS 1.0/1.1 refused. Hidden files
  answer 403. Dashboard APIs and `?preview=1` answer 401 without a session.
  Sign-in with a foreign Origin or none gets 403. No CORS. TRACE refused.
- Cloudflare: public pages HIT; `/admin`, `/api` and previews DYNAMIC; no
  Set-Cookie and no draft banner on cached pages.
- Server: kernel current, no security updates pending, no reboot needed, no
  failed units. `binz_guard` limits active. SSH key-only, root login off.
  ModSecurity on. App unit sandboxed. Secrets file 640 root:binzomah, data
  700/600. Certificate valid until 2027-02-28.
- Backups: daily at 02:30 with sha256, plus pre-deploy and pre-reboot copies.
  The off-site script self-test passes (encrypt → decrypt gives an identical
  copy). Its public key is installed at `/etc/binzomah/offsite-recipient.asc`
  (fingerprint `7EA1A59B 42043518 03194C7D A5FF8CC8 FEF2D568`); the private
  key is kept offline by the owner.
- M4 is in progress: the storage is Cloudflare R2, waiting for the owner to
  activate R2 on the account.

Fixed 2026-12-08: R1 (contact form: at most 500 enquiries a day site-wide),
R2 (`allowHit` drops expired `attempts` rows), R4 (`X11Forwarding no` via
`/etc/ssh/sshd_config.d/01-binzomah-hardening.conf`, copy in
`deploy/server/ssh/`). R3 is scheduled.
