# Application security audit: CMS before public exposure

Date: 2026-11-30. Revision audited: `a3395bb` (origin/main) plus the fixes on
branch `deploy/production-cms`. Method: read every file under `server/`,
`layers/admin/utils/` and `scripts/`, run `npm audit`, inspect the built
`.output`, and run the existing and new tests. Server-side, reverse-proxy and
ModSecurity behaviour is tested only after the Apache cut-over; everything
reachable on loopback was tested on the host (`PRODUCTION-TEST-RESULTS.md`).

## Findings

| ID | Severity | Status | Finding |
|---|---|---|---|
| SEC-01 | Medium | Fixed in code, verified locally | Behind a reverse proxy, every login attempt arrives from the proxy's socket address, so the 8-per-15-minutes throttle is shared by all clients. Anyone can lock the owner out indefinitely by sending 8 wrong passwords every 15 minutes. |
| SEC-02 | High (dependency) | Fixed, verified in the build | `vue-i18n` ≤ 11.4.13 (GHSA-83rm-6c8r-g728, XSS via `srcdoc` with `escapeParameter`) shipped in the runtime. The project uses neither `escapeParameter` nor `srcdoc`, so it was not exploitable here, but it is patched anyway. |
| SEC-03 | Medium | Fixed, verified on the host | A Node port on `127.0.0.1` is reachable by every local account (future WooCommerce PHP-FPM users), which bypasses ModSecurity, and the trusted `X-Forwarded-For` lets them dodge the throttle. |
| SEC-04 | Medium | Open (owner decision) | Single owner account with no MFA. |
| SEC-05 | Low (availability) | Open (test on host) | CRS's default request-body limits will likely block CMS saves and uploads. |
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
| HOST-01 | Low | Open (pre-existing) | `/etc/sudoers.d/48-wp-toolkit` mode 0644 |
| HOST-02 | Medium | Open (owner) | cPanel user `binzomah` has no 2FA enrolled (root has) |
| HOST-03 | Medium | Open (owner) | No off-site backups; WHM backups disabled; app-level DB backups are local only |
| HOST-04 | Low | Fixed | Package allowed unlimited FTP/email/SQL/lists and 4 Passenger apps; now 0 |
| HOST-05 | Info | Open (cut-over) | HTTP serves content without redirecting to HTTPS; staged include fixes it |

## Still to test on the host (Phase 09)

Forged `X-Forwarded-For` and `Host` through Apache; direct backend access
from another account; `.env`/DB/backup URL probes; ModSecurity behaviour on
login, save, upload and publish; TLS and redirects; live header check for
duplicates.
