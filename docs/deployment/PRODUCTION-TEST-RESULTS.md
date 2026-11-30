# Production test results

## Local pre-deployment verification (2026-11-30, Windows, Node 24.19.0)

Branch `deploy/production-cms` (base `a3395bb`) with the SEC-01/SEC-02 fixes.
These results validate the code. They are **not** production results:
nothing has run on the server yet.

| Check | Expected | Actual |
|---|---|---|
| `node scripts/audit.mjs` | no high/critical outside the allowlist | pass (1 allowlisted: SEC-07) |
| `npm run lint` | clean | pass |
| `npm run typecheck` | clean | pass |
| `npm run build` + `npm test` | all pass | 35/35 pass |
| `npm run test:browser` (SSR, desktop + mobile, EN/AR) | all pass | 25 pass, 5 skipped by design (mobile-only or static-only cases) |
| `npm run build:admin` + `npm run test:admin` | all pass, incl. new proxy-throttle test | 13/13 pass |
| `npm run test:admin:browser` | all pass | 24/24 pass |
| Client source maps in `.output/public` | none | 0 |
| Runtime `vue-i18n` in `.output/server` | ≥ 11.4.14 | 11.4.24 |

The local Node (24.19.0) is below `engines` (≥ 24.20.0). The server's
24.22.1 satisfies it, and the CI build must use the server's Node 24 stream.

## On-host tests (Phase 09)

Not started: blocked on SSH access. The functional, security and
performance matrix from the brief is copied into this file when it runs,
with expected versus actual results for each row.
