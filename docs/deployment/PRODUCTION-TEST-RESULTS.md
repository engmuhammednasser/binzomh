# Production test results

All runs on 2026-11-30. "Corrected" marks earlier claims that turned out to
be wrong.

## 1. Pre-deployment builds

| Check | Result |
|---|---|
| Local (Windows): audit, lint, typecheck, `npm test`, `test:admin`, browser suites | pass; 35/35, 13/13, 25+5 skipped by design, 24/24 |
| `almalinux@sha256:02df0571…` + Node 24.22.1 (release `69c4146`) | audit clean (1 build-time allowlist), 35/35, 13/13 |

## 2. Server, loopback (see the previous revision of this file for detail)

Deploy through the CI gate, refusal of a broken candidate, rollbacks,
SIGKILL recovery, hardening (`systemd-analyze security` 1.4), backend
isolation, CMS functional checks against a disposable DB, restore into a
separate DB, and loopback performance: all passed.

**Corrected:** the earlier report said "3 alert mails queued by exim". All
three **bounced** ("root cannot accept local mail deliveries"), so alerts
were never received. Fixed (SEC-09). It also said the backup timer was
enabled; it was enabled but **not started** (no next run). Fixed (SEC-10).

## 3. Full request path through the restricted preview

`deploy/server/tests/apache-integration.sh` (TLS → Apache 2.4.71 →
ModSecurity/CRS 3 → Basic Auth → Nitro → SQLite). The production DB was
backed up first and restored afterwards (restore drill). Final run:
**116 passed, 0 failed**.

| Group | Checks |
|---|---|
| Public visitors | Coming Soon unchanged (same SHA-256 before/after); `/en` and `/api/content` not proxied (404); HTTP→HTTPS 301 keeping path and query; www→apex 301; `/.well-known/` neither redirected nor proxied; forged preview cookie ignored |
| Preview gate | 401 without, with wrong, or with CMS-gate credentials; correct credentials → 302 to `/en` with a `binz_preview` cookie that is Secure, HttpOnly, SameSite=Lax |
| TLS / protocol | Certificate verifies against the system CAs (`ssl_verify_result=0`); HTTP/2 negotiated |
| Headers | HSTS, CSP, nosniff, X-Frame-Options, Referrer-Policy and Permissions-Policy each present exactly once; CSP has `frame-ancestors 'none'` and hashed scripts |
| Caching / compression | `/_nuxt/*` `public, max-age=31536000, immutable`; HTML served with brotli; admin pages `private, no-store` |
| Pages | All 12 EN/AR pages, sitemap, robots and `/api/content` 200; Arabic RTL |
| Host / forwarding | Sitemap and canonical use only `https://binzomahcosmetics.com`, even with a forged `X-Forwarded-Host`; an unknown `Host` header is not proxied |
| Basic Auth coverage | 28 admin requests → 401 (every API method, both locales, `/admin`, upper case, `//`, `%65n`, `..`, `?preview=1`); realm "Binzomah CMS"; preview credentials do not open the CMS; public routes need no credentials |
| CMS via Apache | Session login (foreign Origin 403), cookie Secure/HttpOnly/SameSite=Strict, PUT without CSRF 403, save 43 KB draft, draft private, publish → EN and AR text live in SSR, upload 2.7 MB and 10.2 MB JPEG (`image/jpeg`), SVG 422, unpublished image 401 for visitors, assign/publish/remove (null)/publish → image public then 401, enquiry POST + PATCH, logout revokes the session |
| Throttle | 8 failures with rotating forged `X-Forwarded-For` → 429; key = the real client address appended by Apache |
| WAF | 0 ModSecurity denials after the two narrow exclusions; before them, 911100 and 920420 blocked PUT/PATCH and uploads (observed, then excluded) |
| Restore drill | Pre-test backup integrity ok; after restore: users 0, media 0, published content hash identical, throttle table empty; temporary Basic Auth users removed |

Additional:

- WAF still blocks attacks on proxied paths: XSS, SQLi, `../../etc/passwd`
  and `;cat /etc/passwd` all got 403.
- Unsafe artifacts (`tests/unsafe-artifacts.sh`, 16 fixtures plus 4
  invariants): **20 ok / 0 fail**, repeated after every deploy-script change.
- Sandboxed candidate: release code sees only `/home/binzomah/app` (no
  `public_html`, no mail), and the code tree and `/etc` are read-only.
  Broken release refused; good release `69c4146` deployed through the CI
  gate, with the smoke test passing through Apache in preview mode.
- Owner-account command tested against a disposable DB (created; second run
  refused; ENOENT when `.data` is missing, with no change made).

## 4. Performance through Apache, TLS and ModSecurity (from the server itself)

Sequential, 200 requests each, one new TLS connection per request:

| Path | Direct (loopback) p50 / p95 / p99 | Through Apache p50 / p95 / p99 |
|---|---|---|
| `/en` | 15.3 / 27.9 / 38.8 ms | 37.7 / 46.1 / 50.4 ms |
| `/ar` | 13.3 / 19.0 / 23.5 ms | 37.0 / 44.1 / 45.9 ms |
| `/api/content` | 2.8 / 3.8 / 4.4 ms | 22.4 / 25.5 / 27.9 ms |
| `/_nuxt/*.js` | 1.3 / 2.7 / 4.4 ms | 45.2 / 50.5 / 55.6 ms |

- On one reused HTTP/2 connection, `/en` is p50 19.1, p95 27.1 and p99
  48.7 ms. The ~20 ms of added cost above is mostly the TLS handshake per
  new connection; browsers reuse connections.
- Load of 600 × `/en` at 10 concurrent new connections: 600/600 HTTP 200
  (0% errors), 54 req/s, p50 166, p95 240, p99 275 ms.
  - CPU: Node 12.4 s (≈ 20 ms per SSR page, capped at 150% by systemd) and
    httpd 8.5 s (TLS + brotli + WAF).
  - The host was 73% busy across 4 vCPU **including the curl load
    generator on the same machine**.
  - Memory: Node peak 156 MiB (limit 768), httpd 140 MiB; 5.8 GiB free
    during the run.
- Image processing through Apache: 2.7 MB in 0.93 s and 10.2 MB in 1.48 s;
  earlier loopback measurement of a 24 MP image peaked at 164 MiB.
- Compression: `/en` is 108 KB raw, 24.4 KB gzip, 23.0 KB brotli.
- Assessment: at 54 req/s of uncached SSR the site uses at most 1.5
  vCPU, by design, leaving ≥ 2.5 vCPU and > 5 GiB RAM for the WooCommerce
  stores. If traffic grows, the first lever is a short SSR cache for
  public pages (not enabled; it would need invalidation on publish).

## 5. Contact form (2026-12-01)

| Suite | Result |
|---|---|
| `tests/admin/contact.test.mjs` (dormant 404, EN/AR storage, 15 validation cases incl. CRLF/U+2028/NUL, 415/400/413/403 transport, honeypot, duplicate, XSS/SQL/mass assignment, rate limit + forged XFF, private inbox + PATCH, restart) | 10/10 |
| `tests/admin/enquiry-notify.test.mjs` (fixed recipient, encoded headers, injection in body only, no PII in log, retry×4 then failed + exit 1, hourly cap, stale skip, disabled) | 5/5 (Linux) |
| Admin browser E2E: Arabic form → CMS (details, markup shown as text, mobile search), desktop + mobile | 26/26 suite |
| Public: unit 35/35, browser 25 + 5 skipped by design; transport contract updated (JSON same-origin, FormData external) | pass |
| Linux build `6f6b842` (AlmaLinux digest) | audit clean, 35 + 29 tests |
| Host `contact-host.sh`: rollback compatibility, dormant endpoint through Apache/WAF (Arabic, 5000 chars, markup/SQL-looking JSON all reach the app; GET 404; CMS 401), real sendmail→exim from the mailer sandbox to the local mailbox (From/Reply-To verified, message deleted) | 17/17 |

Found and fixed during testing: the mailer timer never fired (`OnActiveSec` added); systemd sandbox options implying NoNewPrivileges broke setgid sendmail (removed from the mailer unit only); the audit gate blocked a new critical `cross-spawn` advisory (patched).

## 6. Dashboard-managed notifications (2026-12-01)

| Suite | Result |
|---|---|
| Contact API (switch closed/open, status endpoint, no recipients, notifications off, multi-recipient snapshot, recipients never from the request, plus the earlier validation and abuse cases) | 13/13 |
| Settings API (auth, CSRF/Origin, defaults, booleans only, add/normalise/invalid/duplicate/limit 10, edit/disable/remove, test email by id + 429, retry failed-only + bounded + safe history fields, restart persistence, audit) | 9/9 |
| Mailer, Linux (separate messages, one fails and the other is accepted, backoff, failed after 5 + exit 1, manual retry re-sends only the failed one, no redirection after change/disable/remove, notifications off: tests still sent and enquiries wait/expire, both caps) | 6/6 |
| Admin browser, desktop + mobile (settings CRUD + duplicate/invalid + test, Arabic recipient → submission → history; full regression) | 30/30, two consecutive runs |
| Public unit + browser | 35/35; 25 + 5 skipped by design |
| Linux build `03443ea` | audit clean; 35 + 41, 0 skipped |
| Host `contact-activate.sh` | migration, wiring, auth through Apache, open + EN/AR controlled submissions (deleted), real local mail path, rollback/forward: 44 ok + 1 false positive (corrected) |

Note: the admin browser suite had intermittent failures from typing before
hydration; a `visit()` helper now waits for the network to go idle after
navigation.
