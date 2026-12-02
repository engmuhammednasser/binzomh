> **2026-12-01 10:39 UTC: public cut-over done.** binzomahcosmetics.com is live (release `69c4146`, content identical to origin/main `a3395bb`). Pre-launch backup `pre-launch-20261201T103923Z.sqlite`. Revert to Coming Soon: `apache-site.sh preview`.

# Production readiness report

Date: 2026-11-30 16:30 UTC. Branch `deploy/production-cms` (not pushed).
Live release `20261130T161625Z-69c4146dbaa6`; Apache in **preview** mode;
Coming Soon still public.

## Verdicts

| Readiness | Verdict | Basis |
|---|---|---|
| **Internal deployment** | **Ready** | Service, deploy/rollback, sandboxed candidates, backups and restore drill verified; 116/116 end-to-end checks through the real TLS/Apache/WAF path |
| **Security** | **Ready for the restricted preview; conditionally ready for launch** | No open Critical or High. Open Medium items: no native MFA (mitigated by Basic Auth, which is not MFA), cPanel-user 2FA not enrolled, and no off-site backups or recovery console (see below) |
| **Public launch** | **Not approved** | Needs business approval of content (`docs/unresolved-content-approvals.md`), owner account and Basic Auth users created, then `apache-site.sh live` |
| **Operational** | **Partially ready** | Local backups, alerts, runbook and rollback are done. Confirmation that alerts reach the inbox, off-site backups, GitHub environment setup and recovery-console access are still open |

## Outstanding items

| # | Class | Item | Implemented | Reviewed | Verified | Owner |
|---|---|---|---|---|---|---|
| 1 | Critical | — none open | | | | |
| 2 | High | — none open | | | | |
| 3 | Medium | Native TOTP MFA for the CMS (Basic Auth is a temporary second password, not MFA) | ⬜ plan only (`MFA-PLAN.md`) | ✅ | ⬜ | Dev (approval to build) |
| 4 | Medium | Off-site encrypted backups | ✅ script + selftest | ✅ | ⬜ (no provider) | You: provider, bucket, PGP key |
| 5 | Medium | WHM/cPanel 2FA for cPanel user `binzomah` (root is enrolled) | ⬜ | ✅ | ⬜ | You |
| 6 | Medium | GoDaddy recovery console access + one server-level restore test | ⬜ | ✅ | ⬜ | You / GoDaddy |
| 7 | Low | `/etc/sudoers.d/48-wp-toolkit` 0644 → **0440** (2026-12-01; backup in `/root/binzomah-config-backups/20261201T101820Z-wp-toolkit-sudoers/`; `visudo -c` exit 0; wp-toolkit sudo works). A WP Toolkit update rewrites it to 0644, so re-check after updates | ✅ | ✅ | ✅ | You: re-check after WP Toolkit updates |
| 8 | Low | Kernel isolation (deferred by owner decision 2026-12-01): `ptrace_scope=1`, `dmesg_restrict=1`, hidepid review; no CageFS | ⬜ | ✅ | ⬜ | You: approve host change |
| 9 | Low | Monitoring check that the `app_backend` nftables chain exists | ⬜ | ✅ | ⬜ | Dev (small) |
| 10 | Low | Basic Auth has no brute-force throttle of its own | ⬜ | ✅ | ⬜ | Accept until MFA ships; long random passwords |
| 11 | Low | Pin actions in the existing `deploy-pages.yml` | ⬜ | ✅ | ⬜ | Dev (small) |
| 12 | Operational | Confirm the test alert arrived in the contact inbox (subject `[server01…] manual-delivery-test failed`, 15:45 UTC; relay accepted 15:49) | ✅ | ✅ | ⬜ | You |
| 13 | Operational | GitHub `production` environment, secrets, variable, settings (`GITHUB-SETUP.md`) | ✅ workflow | ✅ | ⬜ | You |
| 14 | Operational | Store/delete the local CI private key after adding the secret | — | — | ⬜ | You |
| 15 | Operational | Investigate SMTP AUTH guessing from 20.91.241.65 (cPHulk) | ⬜ | ✅ observed | ⬜ | You |
| 16 | Business approval | Content approval and public cut-over | ✅ | ✅ | ✅ live since 2026-12-01 10:39 UTC (56/56 checks) | Done |
| 19 | Operational | Create the CMS owner account | ✅ | ✅ | ✅ (1 owner, 2026-12-01) | Done |
| 20 | Operational | Contact form open (2026-12-01); add and verify notification recipients in Dashboard → Enquiry settings, then switch notifications on (`CONTACT-FORM.md`) | ✅ | ✅ | ⬜ recipients (you) | You |
| 21 | Business approval | SPF and DKIM for binzomahcosmetics.com (DNS) for reliable notification delivery | — | ✅ | ⬜ | You |
| 17 | Business approval | Push branch, PR, merge (`deploy/production-cms`) | — | — | ⬜ | You |
| 18 | Business approval | `info@binzomah.net` in content vs the new domain | — | — | ⬜ | You (unchanged) |

## Closed in this phase (all three gates passed)

Restricted preview through the real stack · Basic Auth on all CMS routes ·
error documents keep 401/403 · narrow WAF exclusions for observed blocks ·
deploy artifact hardening (20/20) · sandboxed candidate and backup ·
Apache-path smoke test in deploys · alert recipient fix · backup timer
started · retention, integrity and permissions verified · owner-account
command tested · backend isolation review · deploy privilege audit · CI
pinning and least privilege · performance through Apache.

## 2026-12-02 update

| Class | Item | I | R | V | Owner |
|---|---|---|---|---|---|
| Business approval | Publish SPF + DKIM records (`MAINTENANCE-2026-12-02.md`), then switch ENVELOPE_FROM | ✅ prepared | ✅ | ⬜ | You |
| Business approval | Reboot into kernel 741.28.1 (readiness: READY) | ✅ checklist | ✅ | ⬜ | You |
| Low | logrotate postrotate for the MariaDB slow log fails (ERROR 1045) | ⬜ | ✅ | ⬜ | You (approve fix) |
| Done | AutoSSL exclusions | ✅ | ✅ | ✅ | — |
| Done | Alert subjects distinguish tests from real failures | ✅ | ✅ | ✅ | — |
