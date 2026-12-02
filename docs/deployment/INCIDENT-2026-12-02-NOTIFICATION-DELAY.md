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

## Fix (applied 2026-12-02 10:26 UTC)

`/usr/local/lib/binzomah/enquiry-notify.mjs` now calls `sendmail -odi`, so
exim attempts delivery in the foreground before returning; the sendmail
timeout rose from 30 to 60 s. A temporary failure is still queued by exim
and retried. No change to recipients, Reply-To, rate limits, DNS, DMARC,
the exim configuration or the queue.

- Tests: mailer suite 6/6 on Linux (server, Node 24.22.3).
- Expected latency: at most about 60 s (the timer) plus the relay handshake
  (seconds). Inbox delivery still depends on Microsoft 365.
- Backup of the previous mailer: `/root/binzomah-config-backups/20261202T102657Z-mailer-odi/`.

## Rollback

`sudo install -m 0644 -o root -g root /root/binzomah-config-backups/20261202T102657Z-mailer-odi/enquiry-notify.mjs /usr/local/lib/binzomah/enquiry-notify.mjs`
(no restart needed; the next timer run uses it).

## Still to verify

- A dashboard test to a real recipient: the exim log should show `<=`
  and `=>` within seconds (`grep <message-id> /var/log/exim_mainlog`).
- Two local self-test messages (to the account's own mailbox) wait for the
  next queue run and are removed from the mailbox afterwards.
