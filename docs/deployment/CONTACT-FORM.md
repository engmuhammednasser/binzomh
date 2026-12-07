# Website contact form and enquiry notifications

Status 2026-12-01 15:30 UTC: **form OPEN, email notifications OFF.**
Live release `20261201T152739Z-03443ea3dc3e` (commit `03443ea`). No
recipient is configured: you add and verify recipients yourself in the
dashboard, then switch notifications on.

## How it works

1. A visitor submits the form → `POST /api/contact` validates the
   submission and **always** stores it in the existing `enquiries` table.
   It appears in **Dashboard → Enquiries**.
2. Only if notifications are on: one row per enabled recipient is queued
   in `notification_deliveries`, holding a snapshot of the address at that
   moment. This happens in the same transaction as the enquiry.
3. Every minute the mailer (`binzomah-enquiry-notify.timer`) sends one
   separate email per queued row through the server's mail transport.
   States:
   - `pending`
   - `accepted` (the mail server accepted the message; this is **not**
     proof of inbox delivery)
   - `retrying` (backoff 1, 5, 15, then 60 minutes)
   - `failed` (after 5 attempts; an operator alert is sent)
4. Email failure or switching notifications off never affects storage.

## Dashboard: managing recipients

URL: **https://binzomahcosmetics.com/en/admin/enquiry-settings** (Arabic:
`/ar/admin/enquiry-settings`). Sign in with your dashboard account (email
or username); there is no separate Basic Auth prompt since 2026-12-07.

1. **Add:** type the address under *Recipients* and choose **Add
   recipient**. It is lower-cased and must be unique; at most 10.
2. **Verify:** choose **Send test** on that recipient. The message is
   queued and sent within about a minute. Check that inbox, including spam.
   *Latest message* shows `Queued` and then `Accepted by mail server` (or
   `Failed`, with a reason).
3. **Turn on:** tick **Send email notifications**. From then on each new
   website enquiry emails every enabled recipient separately.
4. **Edit:** **Edit** → change the address → **Save**. **Disable or
   enable:** the *Enabled* tick box. **Remove:** **Remove** → **Yes,
   remove**.
5. **Close the form** (for example during maintenance): untick *Accept
   enquiries from the website*.
6. In **Enquiries**, each website enquiry has an *Email notifications*
   section: recipient, status, attempts, last attempt, acceptance time and a
   safe error. **Retry** appears only for failed messages (at most 3 manual
   retries per message).

Changes take effect immediately: no restart, no redeployment, no file
edits. Queued messages are never redirected. If an address is changed,
disabled or removed after an enquiry was queued, that message is marked
failed with an explanation, and nothing goes to the new address.

## Where configuration lives

| What | Where | Who changes it |
|---|---|---|
| Form open/closed, notifications on/off, recipients | SQLite (`enquiry_settings`, `notification_recipients`) | Dashboard |
| Endpoint wiring `NUXT_PUBLIC_CONTACT_FORM_ENDPOINT=/api/contact` | `production.env` (one-time, done) | Operator |
| Sender, envelope, rate caps | `/home/binzomah/app/shared/config/enquiry-notify.conf` (root:binzomah 0640) | Operator |
| Transport | Local exim (`sendmail`) → GoDaddy relay; no credentials stored | cPanel |

## Limits

| Limit | Value |
|---|---|
| Submissions per client address | 5 per 10 min, 20 per day; site-wide 300 per hour |
| Notifications | 40 per hour site-wide, 20 per hour per recipient (exim caps the account at 50); excess waits |
| Test emails | 3 per 10 min per editor, 10 per day site-wide; only to a configured recipient chosen by id |
| Manual retries | Failed messages only; 3 per message; 10 per hour per editor |
| Recipients | 10 (`max_recipients`, not changeable from the API) |
| Late messages | Enquiry notifications not sent within 24 h are marked failed (not sent late) |

## Email delivery (unchanged assessment)

`binzomahcosmetics.com` has no SPF, DKIM or MX record; DMARC is
`p=quarantine` (relaxed). The envelope sender
`binzomah@server01.binzomahcosmetics.com` has SPF through the relay, and the
visible sender is `website@binzomahcosmetics.com`, with the visitor only ever
as `Reply-To`. Inbox placement must be confirmed with the first test email.
SPF and DKIM for the apex domain are recommended but need DNS approval.

## Task tracking

| Task | IMPLEMENTED | REVIEWED | VERIFIED |
|---|---|---|---|
| Storage always first; existing table and inbox | ✅ | ✅ | ✅ API, browser, host |
| Settings page (form switch, notification switch, recipients CRUD, test, latest status), EN/AR, RTL, mobile | ✅ | ✅ | ✅ browser + screenshots (EN/AR × desktop/mobile) |
| SQLite-backed recipients; validation, duplicates, limit 10, audit | ✅ | ✅ | ✅ |
| Per-recipient outbox: snapshot, independent states, backoff, bounded retries, no redirection, caps | ✅ | ✅ | ✅ mailer tests (Linux) |
| Notification history and manual retry in the enquiry detail | ✅ | ✅ | ✅ |
| Security: authorization, CSRF/Origin, injection, XSS, mass assignment, test and retry abuse | ✅ | ✅ | ✅ API tests + Apache checks |
| Additive migration, rollback compatibility, pre-deploy backup | ✅ | ✅ | ✅ host |
| Public form activation | ✅ | ✅ | ✅ 2026-12-01 15:29 UTC (audited as `deployment`) |
| Real inbox delivery of notifications | ✅ | ✅ | ⬜ you: add a recipient, send a test |
| SPF/DKIM for binzomahcosmetics.com | — | ✅ | ⬜ DNS approval |
