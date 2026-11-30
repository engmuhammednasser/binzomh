# Deployment progress

Gates: **I** = IMPLEMENTED, **R** = REVIEWED, **V** = VERIFIED. A task is
COMPLETE only when all three pass.

Working branch: `deploy/production-cms` (worktree `C:\Projects\binzomh-web-deploy`),
based on `a3395bb` = `origin/main`. The operator's 30 uncommitted changes on
`design-system/step-1` were **not** touched and are not part of this
deployment base.

## Stopping point (2026-11-30)

Blocked on server access: the SSH key is passphrase-protected and no agent
is loaded (see `SERVER-BASELINE.md`). Code-side work for Phases 00, 02, 03
and 04 is done and committed on this branch. Every server task is still
pending.

| ID | Task | I | R | V | Notes |
|---|---|---|---|---|---|
| P00-01 | Repo audit: versions, lockfile, git state, workflows | ✅ | ✅ | ✅ | Nuxt 4 / Nitro node-server; Pages workflow is static only; deploy base chosen as origin/main |
| P00-02 | Server read-only audit | ⬜ | ⬜ | ⬜ | Blocked: SSH agent |
| P01-01 | App directory layout and permissions | ⬜ | ⬜ | ⬜ | Drafted in plan |
| P01-02 | Runtime identity `binzomah`, deploy identity `binzdeploy` | ⬜ | ⬜ | ⬜ | Drafted |
| P01-03 | FileProtect / symlink-protection compatibility | ⬜ | ⬜ | ⬜ | `current` symlink is not under `public_html` and not served by Apache |
| P01-04 | Package feature limits (FTP/email/SQL "Unlimited") | ⬜ | ⬜ | ⬜ | Needs WHM inspection |
| P02-01 | Code security audit | ✅ | ✅ | ✅ | `SECURITY-AUDIT.md` |
| P02-02 | SEC-01 proxy-aware login throttle | ✅ | ✅ | ✅ (local) | Host verification in P09 |
| P02-03 | SEC-02 dependency patches | ✅ | ✅ | ✅ | Lockfile only, non-force |
| P02-04 | SEC-03 backend reachable only by Apache | ⬜ | ⬜ | ⬜ | **Blocks CMS go-live** |
| P02-05 | SEC-04 MFA compensating control | ⬜ | ⬜ | ⬜ | Owner decision |
| P03-01 | Build reproducibility on AlmaLinux 9 / Node 24 | ⬜ | ⬜ | ⬜ | Must not ship a Windows build (sharp-win32 confirmed) |
| P04-01 | Production env file | ✅ (draft) | ✅ | ⬜ | Plan §Production environment |
| P05-01..04 | systemd unit, hardening, restart tests, port restriction | ⬜ | ⬜ | ⬜ | Unit drafted |
| P06-01..03 | Apache include, ModSecurity exceptions, canonical host | ⬜ | ⬜ | ⬜ | Drafted |
| P07-01..02 | Production workflow, restricted deploy gate | ⬜ | ⬜ | ⬜ | Design in plan |
| P08-01..03 | Daily backup timer, off-site, restore test | ⬜ | ⬜ | ⬜ | `BACKUP-RESTORE.md` |
| P09 | On-host functional, security, performance tests | ⬜ | ⬜ | ⬜ | |

## Decisions needed from the owner

1. Load the SSH key into an agent so the audit can continue.
2. Off-site backup destination.
3. SEC-04 control: admin IP allowlist, extra Basic Auth, or accepted risk.
4. Production content: deploy `origin/main` as audited, or first commit and
   review the WIP on `design-system/step-1` (it deletes `brands/[slug]` pages
   and edits brand and network content).
5. The `binzomah.net` defaults in `nuxt.config.ts` and docs: production
   overrides them through environment variables, so no code change is
   needed. Changing the defaults is a separate, owner-approved edit.
