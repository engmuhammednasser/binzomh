# Incident 2026-12-02: delayed enquiry notifications

## Summary

Notifications were accepted by the outbox and handed to exim within about a
minute, but exim **did not attempt delivery until its next 15-minute queue
run**. Delay: 0–15 minutes, depending on when in the cycle a message arrived.
No notification was lost.

## Evidence (production, 2026-12-02 UTC; customer data withheld)

| Stage | Result |
|---|---|
| Enquiries 10:10:17 and 10:17:27 | One delivery row per enabled recipient, with the snapshot at submission (1, then 2 recipients after the second recipient was added at 10:15:48) |
| Outbox → exim | All 6 rows `accepted`, attempts=1, each within one timer run (10:11:05, 10:13:11, 10:16:18, 10:18:28 ×2); no errors; nothing waiting; caps not reached (5 attempts in the last hour, cap 40) |
| Mailer timer | Every ~60 s (14 runs in 15 min), exit 0, no locking errors |
| Exim | Message logs showed only "Received" + `-deliver_firsttime`: **no immediate delivery attempt** |
| Delivery times | 10:11:05 → delivered 10:11:18 = the **10:11:18 queue run**; 10:13, 10:16 and 10:18 ×2 → delivered **10:26:18–19** = the next queue run; all `250 2.0.0 … mail accepted for delivery` by `n1smtpout.europe.secureserver.net` (TLS 1.3) |
| Load / exim settings | Load 0.00 (queue_only_load 24, deliver_queue_load_max 12); no queue_only; no relay deferrals or rejects |
| Reproduction (sandboxed, local target) | Without `-odi`: accepted, **no attempt**. With `-odi`: attempt in the same second |

## Root cause

By default, cPanel's `sendmail` (exim) accepts the message and forks a
**background** delivery process. The mailer runs as a systemd `oneshot`
unit with `KillMode=control-group`, so when the mailer exits, systemd kills
everything in its cgroup, including that delivery process. The message
stays queued until exim's `-q15m` queue runner picks it up.

Multiple recipients were not a factor: each recipient's message was handed
over independently and on time; all were delayed the same way, in exim.

## Fix

**First attempt, 10:26 UTC: `sendmail -odi` (foreground delivery). Superseded at 10:40 UTC.**
It removed the delay (the 10:38 enquiry was delivered within 1 s), but it
has two flaws. A hung relay blocks the whole queue, one message at a time,
for the full timeout. And a timeout that fires after exim has spooled the
message is recorded as a failure and retried, which submits a duplicate.

**Final fix, 10:40 UTC:**
- `binzomah-enquiry-notify.service`: `KillMode=process`. Only the node
  process is stopped with the unit; exim's background delivery process
  survives.
- `enquiry-notify.mjs`: `sendmail -odb`. It returns as soon as exim has
  spooled the message; exit 0 means it is safely in exim's queue, so it is
  never submitted twice. Exim delivers immediately in the background and
  retries temporary failures itself.
- Each `sendmail` call is capped at 20 s (a timeout counts as a failed
  attempt and is retried with backoff). Each run stops taking new rows after
  120 s, inside `TimeoutStartSec=300`, so a run is never killed between
  submitting a message and recording the result.
- No change to recipients, Reply-To, rate limits, DNS, DMARC, the exim
  configuration or the queue.

## Verification (production, 2026-12-02)

- **Real enquiry 10:38:25** (2 recipients, during the `-odi` stage): exactly
  1 outbox row and 1 exim submission per recipient. Exim accepted it 23 s
  after creation (the next timer run), and the relay answered 250 within
  1 s (`250 2.0.0 YhjcxVfW6gxjl`, `250 2.0.0 Yhjdx6s3cBkjr`). No duplicates,
  no deferrals; 0 rows pending, retrying or failed.
- **Same sandbox, `-odb`:**
  - `KillMode=process`: accepted 10:40:56, delivered 10:40:57.
  - `KillMode=control-group`: accepted 10:41:02, **no attempt** (the
    original fault, reproduced).
- **Mailer tests 7/7 on Linux**, including "a hung transport is bounded by
  the timeout and does not block other recipients": the run took 20.1 s,
  the hung row went to `retrying` and the other recipient was `accepted`.
- **Regression guard:** `tests/deploy-mailer.test.mjs` runs in `npm test`,
  so CI runs it. It fails if `-odb`, `KillMode=process`, the timeout or the
  run budget is removed, or if the budget could outlast the unit timeout.
- **Persistence:** both files live in `deploy/server/` and are installed by
  `install-host.sh`. Release deploys (`binzomah-deploy`) never touch the
  mailer, so a deploy cannot restore the old version.

Expected latency: up to about 60 s (the timer) plus about 1 s to the relay.
Inbox placement is Microsoft 365's decision; SPF, DKIM and DMARC results
need the received headers.

Residual risk: if exim spools a message but `sendmail` is then killed by the
20 s timeout (a local exim hang, not a relay problem), a retry could submit
it again. The stable Message-ID per delivery lets mail clients de-duplicate.

## Rollback

Backups:
- `/root/binzomah-config-backups/20261202T104056Z-mailer-odb/`: the `-odi`
  version and the previous unit.
- `/root/binzomah-config-backups/20261202T102657Z-mailer-odi/`: the original
  mailer.

    sudo install -m 0644 -o root -g root <backup>/enquiry-notify.mjs /usr/local/lib/binzomah/enquiry-notify.mjs
    sudo install -m 0644 -o root -g root <backup>/binzomah-enquiry-notify.service /etc/systemd/system/binzomah-enquiry-notify.service
    sudo systemctl daemon-reload
