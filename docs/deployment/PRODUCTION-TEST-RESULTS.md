# Production test results

## 1. Pre-deployment (local, 2026-11-30)

| Check | Expected | Actual |
|---|---|---|
| Audit, lint, typecheck | clean | pass (1 allowlisted build-time advisory, SEC-07) |
| `npm test` / `test:admin` | all pass | 35/35, 13/13 |
| `test:browser` / `test:admin:browser` | all pass | 25 pass + 5 skipped by design / 24/24 |
| Same suite in `almalinux:9`, Node 24.22.1 | all pass | 35/35, 13/13 |

## 2. On the server, loopback (2026-11-30, release `0673a68`)

The public domain was not switched yet, so these run against `127.0.0.1:3100`
(live service) or `:3101` (disposable database). All of them passed unless
marked.

### Deployment and operations
| Test | Expected | Actual |
|---|---|---|
| First deploy (root via sudo) | live, probes 200 | ✅ |
| Deploy through CI key → forced command → sudo | live, pre-deploy backup | ✅ |
| Gate given `id; sudo -l` | refused | ✅ "allowed commands: …", exit 2 |
| Broken release (server exits) | refused, live unchanged | ✅ candidate failed, release removed, live untouched |
| Rollback ×2 through the gate | swaps current/previous, probes 200 | ✅ |
| SIGKILL of the main process | systemd restarts it | ✅ restarted, 200 |
| Planned restarts > StartLimitBurst | must not block deploys | ❌ initially (`start-limit-hit`) → fixed with `reset-failed` before planned restarts |
| Runtime identity | binzomah, no caps | ✅ CapEff/CapBnd 0, NoNewPrivs 1, seccomp 2 |
| Sandbox | release read-only, data writable, other homes hidden | ✅ |
| `systemd-analyze security` | low exposure | ✅ 1.4 OK |
| Listening socket | 127.0.0.1:3100 only | ✅ |

### Security
| Test | Expected | Actual |
|---|---|---|
| Backend from root / nobody (Apache) | allowed | ✅ 200 / 200 |
| Backend from binzomah / binzops | refused | ✅ connection reset |
| Anonymous `/api/admin/*`, `/en/admin` | 401 / 302 | ✅ |
| Login with a foreign Origin | 403 | ✅ |
| Wrong password vs unknown user | same 401 message | ✅ |
| Session cookie | Secure, HttpOnly, SameSite=Strict | ✅ |
| PUT with a wrong CSRF token / look-alike Origin | 403 | ✅ |
| Draft private until publish; publish updates `/api/content` and SSR | yes | ✅ |
| SVG with onload, shell script as image | 422 | ✅ |
| Unpublished upload fetched anonymously | 401 | ✅ |
| Logout | session revoked server-side | ✅ |
| Throttle with rotating forged left-hand XFF | locked; other client unaffected | ✅ 429 for the attacker, 200 for another client |
| Security headers | nosniff, DENY, referrer, permissions, CSP | ✅ |
| Admin pages | `private, no-store`, `noindex` | ✅ |

### Backups
| Test | Expected | Actual |
|---|---|---|
| Timer-driven backup service | success, integrity ok, sha256 | ✅ (after fixing pruning under pipefail) |
| Failure alert | mail sent | ✅ 3 alert mails queued by exim during testing |
| Restore into a separate DB and port | same published content | ✅ hash match, 7 tables, `/en` 200 |
| Content persists across restart | yes | ✅ |

### Performance (loopback, single service, CPUQuota 150%)
| Metric | Result |
|---|---|
| Idle memory | 31 MiB (58 MiB just after start) |
| `/en`, `/ar`, `/en/brands`, `/ar/network` | p50 14–22 ms, p95 19–29 ms; 83–110 KB HTML |
| `/api/content`, `/sitemap.xml` | p50 3 ms, 1 ms |
| 400 × `/en` at 10 concurrent | 400/400 200, 62 req/s, p95 202 ms, 8.6 s CPU; peak memory 108 MiB |
| 24 MP JPEG upload (2.7 MB) | 648 ms; process peak RSS 164 MiB (limit 768 MiB) |
| Cold start to first 200 | ~1 s (deploy logs) |
| Host during load | load avg 0.29; 5.9 GiB available |

## 3. Through Apache / TLS / ModSecurity

Not run: the cut-over has not been approved yet. Planned: HTTP→HTTPS and
www→apex redirects, certificate names, HSTS, duplicate-header check,
brotli/gzip, `/.well-known` still served from `public_html`, CMS save
(1 MiB JSON) and 10 MiB upload through ModSecurity, forged
XFF/Host through the proxy, and probes for `.env`, `.sqlite`, backups and
port 3100 from outside.
