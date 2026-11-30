# Plan: native TOTP multi-factor authentication for the CMS

Status: **plan only, not implemented.** Today the CMS has one factor (the
owner's password) plus a temporary extra layer: Apache Basic Auth with
separate credentials. Basic Auth is a second *password*, not a second
*factor*: it is something-you-know twice, can be phished or reused in the
same way, and has no brute-force throttle of its own. It is **not MFA** and
must not be described as such.

## Goal

The owner signs in with password + a 6-digit TOTP code (RFC 6238) from an
authenticator app, with single-use recovery codes for a lost device. No SMS
and no email codes.

## Design

| Area | Decision |
|---|---|
| Algorithm | TOTP, HMAC-SHA1, 6 digits, 30 s step, accept ±1 step. Implemented with `node:crypto` only (no new dependency) |
| Secret | 160-bit random, base32. Encrypted at rest with AES-256-GCM using a key from `NUXT_ADMIN_MFA_KEY` (32 random bytes, root:binzomah 0640 env file, not in the DB and not in backups). The DB stores `iv`, `ciphertext`, `tag` |
| Replay | Store the last accepted time-step per user; reject any code at or below it |
| Throttle | Separate counter for second-factor failures: 5 per 15 minutes per account and per client address. Five failures invalidate the pending login |
| Login flow | `POST /api/admin/login` (password OK) → if MFA is enrolled, return `{ mfa: true }` and set a short-lived (5 min) HttpOnly **pending** cookie bound to a server-side row; no session yet. `POST /api/admin/login/mfa` with the code → full session (existing cookie/CSRF model unchanged) |
| Enrollment | Only from a signed-in session, and only after re-entering the password (step-up). Server generates the secret and shows the QR code and text secret **once**; enrollment completes only after one valid code is entered. Until then the old state stays in force |
| Recovery codes | 10 codes, 10 characters each from an unambiguous alphabet, shown once at enrollment. Stored as scrypt hashes; single use; the dashboard shows how many remain; regenerating requires password + TOTP |
| Recovery path | Lost device + codes: an operator on the server runs `admin-account.mjs --reset-mfa` (new CLI flag). It removes MFA, revokes every session and writes an audit row. There is no web-based reset |
| Enforcement | Configurable `NUXT_ADMIN_MFA_REQUIRED=true`: when set, a password-only owner is forced into enrollment right after sign-in, before any other admin API works |
| Audit | New `audit` table: sign-in, failed second factor, enrollment, recovery-code use, MFA reset, with timestamp and throttle key (hashed address) |
| Schema | Additive only (`CREATE TABLE IF NOT EXISTS mfa`, `audit`), so the deploy rollback stays safe. Older releases ignore the new tables |

## Tests to add before shipping

- Unit: TOTP vectors from RFC 6238 Appendix B, step window, replay rejection,
  recovery-code single use, encryption round trip, wrong-key failure.
- API: password-only session cannot reach admin APIs when MFA is required;
  the pending cookie cannot be used as a session; MFA throttle and lockout;
  enrollment needs step-up; secret is never returned after enrollment;
  `--reset-mfa` revokes sessions.
- Browser: enroll, sign out, sign in with a code, sign in with a recovery
  code, lost-device flow via CLI, both locales, keyboard and screen-reader
  labels on the code field (`autocomplete="one-time-code"`, `inputmode="numeric"`).

## Rollout

1. Ship behind `NUXT_ADMIN_MFA_REQUIRED=false`; the owner enrolls; recovery
   codes are stored offline.
2. Set it to `true`, verify sign-in, keep Basic Auth for one release cycle.
3. Decide whether to keep Basic Auth (defence in depth, at the cost of a
   second prompt) or remove it. Removing it is a separate, approved change.

Estimated effort: 2–3 days including tests and review.
