# Deployment progress

Gates: **I** = IMPLEMENTED, **R** = REVIEWED, **V** = VERIFIED. A task is
COMPLETE only when all three pass.

Branch `deploy/production-cms` (worktree `C:\Projects\binzomh-web-deploy`),
based on `a3395bb` = `origin/main`. The operator's uncommitted work on
`design-system/step-1` is not part of this deployment and was not touched.
Nothing has been pushed.

## Stopping point (2026-11-30 15:15 UTC)

The site and CMS run in production mode on the server, **on loopback only**
(`127.0.0.1:3100`). The public domain still serves the Coming Soon page from
`public_html`. The next step is the Apache cut-over (P06-02), which waits
for explicit owner approval because it publishes the site. The decisions
listed at the end are also needed before CMS go-live.

Live release: `20261130T150604Z-0673a68cb24c` (commit `0673a68`; app code
identical to `befb6fe`). Previous: `20261130T150344Z-0673a68cb24c`.

| ID | Task | I | R | V | Evidence / notes |
|---|---|---|---|---|---|
| P00-01 | Repo audit | ✅ | ✅ | ✅ | Nuxt 4.7 / Nitro 2.14 node-server; deploy base origin/main |
| P00-02 | Server audit | ✅ | ✅ | ✅ | `SERVER-BASELINE.md` (verified section) |
| P01-01 | App layout and permissions | ✅ | ✅ | ✅ | Code `root:binzomah` 0750/0640 (read-only to the app); data and backups `binzomah` 0700; config `root:binzomah` 0640 |
| P01-02 | Identities | ✅ | ✅ | ✅ | Runtime `binzomah` (no shell). Deploy `binzdeploy`: password locked, key restricted to a forced command; gate refuses everything but deploy, rollback and status |
| P01-03 | FileProtect / SymlinkProtect | ✅ | ✅ | ✅ | `public_html` untouched; the `current` symlink is outside any DocumentRoot and is never served by Apache |
| P01-04 | Package limits | ✅ | ✅ | ✅ | FTP, POP, SQL and lists set to 0, Passenger apps 0 (package and account); site still 200. Backup: `/root/binzomah-config-backups/20261130T151039Z-package` |
| P02-01..03 | Code audit, SEC-01, SEC-02 | ✅ | ✅ | ✅ | Also verified on the host (cms-smoke) |
| P02-04 | SEC-03 backend only reachable by Apache/root | ✅ | ✅ | ✅ | nftables `inet binz_guard` chain `app_backend` (live and in the persistent file). Test: root 200, nobody 200, binzomah refused, binzops refused |
| P02-05 | SEC-04 MFA compensating control | ⬜ | ⬜ | ⬜ | **Owner decision** |
| P03-01 | Linux build | ✅ | ✅ | ✅ | `almalinux:9` + Node 24.22.1: audit, lint, typecheck, 35/35 and 13/13 tests; release 24.6 MB |
| P04-01 | Production env | ✅ | ✅ | ✅ | `/home/binzomah/app/shared/config/production.env` (no secrets) |
| P05-01 | systemd service | ✅ | ✅ | ✅ | `systemd-analyze security` 1.4 OK; CapEff 0, NoNewPrivs, seccomp; release read-only and other homes hidden in the sandbox |
| P05-02 | Restart and recovery | ✅ | ✅ | ✅ | SIGKILL → restarted automatically; StartLimit hit by repeated planned restarts → fixed with `reset-failed` before planned restarts |
| P06-01 | Apache includes staged | ✅ | ✅ | ⬜ | `/etc/binzomah/apache-staged/*.conf`, `httpd -t` Syntax OK; **not active** |
| P06-02 | Cut-over (activate includes, rebuild, graceful restart) | ⬜ | ⬜ | ⬜ | **Needs approval** |
| P06-03 | ModSecurity behaviour through Apache | ⬜ | ⬜ | ⬜ | After cut-over |
| P07-01 | Deploy, rollback, refusal of broken release | ✅ | ✅ | ✅ | Via the CI key through the gate: deploy ok, 2 rollbacks ok, broken candidate refused with live unchanged |
| P07-02 | GitHub workflow | ✅ | ✅ | ⬜ | Needs repo secrets and variable, plus a push (owner) |
| P08-01 | Daily backup timer, integrity, retention, alert | ✅ | ✅ | ✅ | Timer enabled 02:30 UTC; failure mails sent through exim |
| P08-02 | Restore test | ✅ | ✅ | ✅ | Separate DB/port; published content hash identical |
| P08-03 | Off-site copy | ⬜ | ⬜ | ⬜ | **Owner decision** (destination) |
| P09-01 | Loopback functional/security/perf | ✅ | ✅ | ✅ | `PRODUCTION-TEST-RESULTS.md` |
| P09-02 | Public tests through Apache/TLS/WAF | ⬜ | ⬜ | ⬜ | After cut-over |

## Waiting on the owner

1. **Approve the cut-over** (publishes `origin/main` content on
   binzomahcosmetics.com, replacing Coming Soon). The open content approvals
   in `docs/unresolved-content-approvals.md` still apply.
2. **SEC-04:** admin IP allowlist, an extra Apache auth layer, or accepted risk.
3. **Create the CMS owner account** (owner email needed). The command
   writes a generated password to a root-only file; an agent must not read it.
4. **Off-site backup destination.**
5. **GitHub:** add secrets `PRODUCTION_DEPLOY_KEY` (private key
   `%USERPROFILE%\.ssh\binzomah_deploy_ci_ed25519`) and
   `PRODUCTION_KNOWN_HOSTS`, the variable `PRODUCTION_HOST=92.205.109.37`,
   and a `production` environment with a required reviewer. Then push the
   branch.
