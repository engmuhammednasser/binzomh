# Deployment progress

Gates: **I** = IMPLEMENTED, **R** = REVIEWED, **V** = VERIFIED. A task is
COMPLETE only when all three pass. Final classification of open items:
`READINESS.md`.

Branch `deploy/production-cms` (worktree `C:\Projects\binzomh-web-deploy`),
based on `a3395bb` = `origin/main`. Not pushed. The operator's
uncommitted work on `design-system/step-1` is untouched.

## Stopping point (2026-11-30 16:30 UTC)

- Live release `20261130T161625Z-69c4146dbaa6`; previous
  `20261130T161026Z-69c4146dbaa6`.
- Apache includes active in **preview mode**. Public visitors get Coming
  Soon; the app is reachable only with the preview cookie (after Basic
  Auth); the CMS needs the CMS-gate Basic Auth plus the CMS login.
- Both htpasswd files are **empty**, and the CMS has **no owner**, so
  nobody can use the preview or the CMS until you create those credentials
  (`OPERATIONS-RUNBOOK.md`).
- Next action for an agent: none without approval. For you: the list in
  `READINESS.md`.

| ID | Task | I | R | V | Evidence |
|---|---|---|---|---|---|
| P00 | Repo + server audit | ✅ | ✅ | ✅ | `SERVER-BASELINE.md` |
| P01 | Layout, identities, package limits | ✅ | ✅ | ✅ | |
| P02-01..04 | Code audit, SEC-01/02/03 | ✅ | ✅ | ✅ | `SECURITY-AUDIT.md` |
| P02-05 | SEC-04 compensating control (Basic Auth, not MFA) | ✅ | ✅ | ✅ | 28 admin routes 401 |
| P02-06 | Native TOTP MFA | ⬜ | ✅ plan | ⬜ | `MFA-PLAN.md` |
| P02-07 | Backend isolation review | ✅ | ✅ | ✅ | UID/IPv6/candidate/persistence; Unix socket evaluated, not adopted |
| P02-08 | Deploy privilege audit + unsafe artifacts | ✅ | ✅ | ✅ | 20/20 fixtures, gate injection, sudo boundary, sandboxed candidate |
| P03 | Linux build (pinned AlmaLinux digest) | ✅ | ✅ | ✅ | release `69c4146` |
| P04 | Production env | ✅ | ✅ | ✅ | |
| P05 | systemd service, restart, recovery | ✅ | ✅ | ✅ | |
| P06-01 | Apache includes (preview mode) | ✅ | ✅ | ✅ | Coming Soon hash unchanged |
| P06-02 | Public cut-over | ✅ procedure | ✅ | ⬜ | **Business approval** |
| P06-03 | ModSecurity behaviour | ✅ | ✅ | ✅ | 2 narrow exclusions; attacks still 403 |
| P07-01 | Server deploy/rollback | ✅ | ✅ | ✅ | |
| P07-02 | GitHub workflow | ✅ | ✅ | ⬜ | Needs your settings (`GITHUB-SETUP.md`) |
| P08-01 | Daily backups, retention, integrity, timer | ✅ | ✅ | ✅ | Timer started (was only enabled) |
| P08-02 | Restore | ✅ | ✅ | ✅ | Drill on the production DB with a pre-test backup |
| P08-03 | Alerts | ✅ | ✅ | ⬜ | Relay accepted; inbox confirmation from you |
| P08-04 | Off-site encrypted copy | ✅ | ✅ | ⬜ | selftest ok; provider pending |
| P09 | Integration + performance through Apache | ✅ | ✅ | ✅ | `PRODUCTION-TEST-RESULTS.md` §3–4 |
