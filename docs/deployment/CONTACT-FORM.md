# Website contact form

Status 2026-12-01: **code deployed and dormant**. Live release
`20261201T121317Z-6f6b842ed7ec`. The public form still shows "not connected",
`/api/contact` answers 404, and email notifications are **off**. Enabling
either one needs your approval (see "Activation").

## What existed vs what was added

| Part | Before | Now |
|---|---|---|
| Form (EN/AR) | Fields, honeypot `_gotcha`, client validation, sending state, double-submit guard, EN/AR success/error, `aria-live` | Unchanged design; also sends the page language. JSON to the site's own endpoint, FormData kept for external providers |
| Endpoint | None (`NUXT_PUBLIC_CONTACT_FORM_ENDPOINT` empty) | `POST /api/contact`, dormant until the variable is `/api/contact` |
| Storage | `enquiries` table (manual capture only) | Same table and type: website enquiries with `source`, `mobile`, `brand`, `locale` |
| CMS Enquiries | List, search, filter, status, manual capture | Same module; detail shows mobile, brand, source and language; search by mobile; tag shows whether the form is connected |
| Email | None | Outbox table `enquiry_notifications` + root-owned mailer (timer every minute), off until a recipient is set |

## Security controls (all verified, see test results)

| Control | Implementation |
|---|---|
| Origin | Exact match with `NUXT_ADMIN_ORIGIN`; cross-site fetch rejected |
| Rate limits | Per client (address appended by Apache): 5 per 10 min and 20 per day; site-wide 300 per hour. Counters in the existing `attempts` table, hashed keys (no raw IPs stored) |
| Spam | Honeypot (silently accepted, not stored); duplicate suppression (same content within 10 min stored once) |
| Body | `application/json` only, streamed 16 KiB cap (Apache 1.1 MB cap in front) |
| Fields | name ≤ 150, email ≤ 254 (strict address syntax), company ≤ 200, mobile (dialable 8–15 digits), brand ∈ known roster, message ≤ 5000; no control characters; no CR/LF/tab/U+2028/U+2029 in single-line fields; unknown fields ignored (no mass assignment) |
| SQL | Prepared statements only |
| XSS | Stored as data; the CMS renders with text interpolation (no `v-html`); verified that markup shows as text |
| Email header injection | Recipient passed as a sendmail argument (no `-t`); visitor text only in base64 (subject and body); Reply-To only after re-validating the address |
| Email flooding | Upstream rate limits + 30 notifications per hour + exim's 50 per hour account cap; excess waits, nothing is dropped |
| Privacy | No public read route; CMS behind Basic Auth + session; mailer logs ids and counts only; no enquiry content in application logs |
| Failure handling | Enquiry and outbox row written in one transaction before any email; mailer retries 5 times, then `failed` + operator alert; enquiry never lost |
| WAF | ModSecurity/CRS unchanged and on. JSON bodies are not parsed into arguments by this ModSecurity setup, so the app's validation is the effective control for body content (tested) |

## Email delivery assessment

- Outbound mail goes through GoDaddy's relay `n1smtpout.europe.secureserver.net`
  (exim smarthost, no SMTP AUTH). Unauthenticated SMTP from localhost is refused
  (550), so the mailer uses cPanel's `sendmail` (setgid `mailtrap`), the same
  path as PHP `mail()`, subject to exim's 50 per hour cap.
- DNS (read-only check): `binzomahcosmetics.com` has **no SPF, no DKIM, no MX**,
  and DMARC `p=quarantine` (relaxed). `server01.binzomahcosmetics.com` has
  `v=spf1 include:secureserver.net -all`.
- Sender design: envelope `binzomah@server01.binzomahcosmetics.com` (SPF pass
  through the relay) with `From: website@binzomahcosmetics.com`. Relaxed DMARC
  alignment (same organisational domain) should pass via SPF. **Not yet
  proven against a real inbox**: the first real notification must be checked
  (Authentication-Results, inbox vs spam).
- Recommended (needs your approval; DNS change): add SPF for
  `binzomahcosmetics.com` (`v=spf1 include:secureserver.net -all`, checked
  against any other senders first) and a DKIM key. That makes delivery
  independent of SPF on the hostname. MX/SPF/DKIM/DMARC were not changed.
- The visitor's address is only ever `Reply-To`, never `From`.
- The recipient is **not** assumed: the monitoring address is not used.

## Activation (after your approval)

1. Set the approved recipient (notifications turn on within a minute):
   `sudo sed -i 's/^NOTIFY_TO=.*/NOTIFY_TO=<approved address>/' /home/binzomah/app/shared/config/enquiry-notify.conf`
2. Connect the public form:
   `sudo sed -i 's#^NUXT_PUBLIC_CONTACT_FORM_ENDPOINT=.*#NUXT_PUBLIC_CONTACT_FORM_ENDPOINT=/api/contact#' /home/binzomah/app/shared/config/production.env`
   then `sudo systemctl restart binzomah-corporate`.
3. Smoke test: submit a clearly marked enquiry on `/en/contact` and `/ar/contact`.
   Confirm both appear in the CMS inbox with source "Website form", and that the
   email arrives in the inbox (not spam) with Reply-To = the test address. Then
   archive the test enquiries.

Rollback: empty `NUXT_PUBLIC_CONTACT_FORM_ENDPOINT` and restart (the form goes
back to "not connected"); empty `NOTIFY_TO` stops email. Stored enquiries stay.

## Task tracking

| Task | IMPLEMENTED | REVIEWED | VERIFIED |
|---|---|---|---|
| Audit of existing form, CMS, DB, email | ✅ | ✅ | ✅ |
| Server-side validation and sanitisation | ✅ | ✅ | ✅ API tests + Apache |
| SQLite persistence (existing table) + outbox (additive) | ✅ | ✅ | ✅ restart, rollback compatibility |
| CMS integration (view, detail, search, filter, status) | ✅ | ✅ | ✅ browser E2E (AR, desktop + mobile) |
| Rate limiting behind Apache, honeypot, duplicates, size limits | ✅ | ✅ | ✅ |
| Header injection / SQLi / XSS prevention | ✅ | ✅ | ✅ |
| Email outbox, retries, failure alert, flood cap | ✅ | ✅ | ✅ fake sendmail (Linux) + real exim local delivery |
| Real external email delivery and inbox placement | ✅ | ✅ | ⬜ needs approved recipient |
| Public activation of the form | ✅ procedure | ✅ | ⬜ needs approval |
| SPF/DKIM for binzomahcosmetics.com | — | ✅ recommended | ⬜ DNS change needs approval |
