// Website-enquiry email notifier (outbox worker). Installed root-owned as
// /usr/local/lib/binzomah/enquiry-notify.mjs and run every minute as the app
// user by binzomah-enquiry-notify.timer.
//
// WHO receives mail is managed in the dashboard (SQLite): enquiry_settings,
// notification_recipients, and one notification_deliveries row per message
// per recipient, with the address captured when the enquiry arrived. This
// worker only moves delivery rows between states; it never edits enquiries.
//
// HOW mail is sent stays outside the database, in
// /home/binzomah/app/shared/config/enquiry-notify.conf (root:binzomah 0640):
//   NOTIFY_FROM=     visible sender (default website@binzomahcosmetics.com)
//   ENVELOPE_FROM=   SMTP envelope sender, SPF-aligned with the relay
//   MAX_PER_HOUR=    all notifications, site-wide (default 40; exim caps the account at 50)
//   MAX_PER_RECIPIENT_PER_HOUR=  default 20
//   SENDMAIL=        default /usr/sbin/sendmail (tests point this elsewhere)
//
// Safety: visitor text only reaches a message as base64 (subject, body) or as
// a re-validated bare address (Reply-To); sendmail gets the recipient as an
// argument (no -t); one message per recipient, so recipients never see each
// other. Errors stored for the dashboard come from a fixed vocabulary; the log
// records ids and counts only.
import { DatabaseSync } from 'node:sqlite'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const ADDRESS = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/
const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const STALE = 24 * HOUR
const BACKOFF = [1, 5, 15, 60].map(m => m * MINUTE)
const MAX_ROUND_ATTEMPTS = BACKOFF.length + 1
// Spooling a message takes well under a second; a slower sendmail means a
// local problem and counts as a failed attempt (retried with backoff).
const SENDMAIL_TIMEOUT = 20 * 1000
// Under TimeoutStartSec=300 in the unit, with room for one more sendmail.
const RUN_BUDGET = 120 * 1000
export const ERRORS = {
  retrying: 'The mail transport did not accept the message; it will be retried automatically.',
  exhausted: `The mail transport did not accept the message after ${MAX_ROUND_ATTEMPTS} attempts.`,
  expired: 'Not sent within 24 hours (notifications were off or delayed).',
  removed: 'The recipient was removed before the message was sent; it was not redirected.',
  disabled: 'The recipient was disabled before the message was sent.',
  changed: 'The recipient address was changed before the message was sent; it was not redirected.',
  missing: 'The enquiry no longer exists.',
}

function parseConf(path) {
  const out = {}
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const match = /^([A-Z_][A-Z0-9_]*)=(.*)$/.exec(line.trim())
    if (match) out[match[1]] = match[2].trim()
  }
  return out
}
const b64 = text => Buffer.from(text, 'utf8').toString('base64')
const encodedWord = text => `=?UTF-8?B?${b64(text.replace(/[\r\n]+/g, ' '))}?=`
const wrap = text => text.replace(/.{1,76}/g, '$&\r\n')

export function composeMessage({ delivery, enquiry, from, siteUrl }) {
  const to = delivery.recipient
  const isTest = delivery.kind === 'test'
  const reply = !isTest && ADDRESS.test(enquiry.email) ? enquiry.email : ''
  const subject = isTest
    ? 'Test notification from the Binzomah website'
    : `New website enquiry: ${enquiry.name}${enquiry.company ? ` (${enquiry.company})` : ''}`
  const lines = isTest
    ? [
        'This is a test notification from the Binzomah website dashboard.',
        '',
        'If you received it, this address can receive website enquiry notifications.',
        'No customer information is included in this message.',
        '',
        `Manage recipients: ${siteUrl}/en/admin/enquiry-settings`,
      ]
    : [
        'A new enquiry was submitted on the website.',
        '',
        `Name:      ${enquiry.name}`,
        `Email:     ${enquiry.email}`,
        `Company:   ${enquiry.company || '-'}`,
        `Mobile:    ${enquiry.mobile || '-'}`,
        `Brand:     ${enquiry.brand || '-'}`,
        `Language:  ${enquiry.locale === 'ar' ? 'Arabic' : 'English'}`,
        `Received:  ${enquiry.receivedAt}`,
        '',
        'Message:',
        enquiry.message || '(no message)',
        '',
        `Open in the dashboard: ${siteUrl}/en/admin/enquiries?id=${enquiry.id}`,
        '',
        'Reply to this email to answer the sender directly.',
      ]
  const headers = [
    `From: ${encodedWord('Binzomah website')} <${from}>`,
    `To: <${to}>`,
    ...(reply ? [`Reply-To: <${reply}>`] : []),
    `Subject: ${encodedWord(subject)}`,
    `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    // Stable per delivery: if a message is ever sent twice, mail clients see one.
    `Message-ID: <${delivery.id}@${from.split('@')[1]}>`,
    'Auto-Submitted: auto-generated',
    'X-Auto-Response-Suppress: All',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
  ]
  return `${headers.join('\r\n')}\r\n\r\n${wrap(b64(lines.join('\r\n')))}`
}

function main() {
  const conf = parseConf(process.env.BINZ_NOTIFY_CONF || '/home/binzomah/app/shared/config/enquiry-notify.conf')
  const appEnv = parseConf(conf.APP_ENV || '/home/binzomah/app/shared/config/production.env')
  const db = new DatabaseSync(conf.DB_PATH || appEnv.NUXT_ADMIN_DB_PATH)
  db.exec('PRAGMA busy_timeout=5000')
  const hasTable = name => db.prepare('SELECT 1 FROM sqlite_master WHERE type=\'table\' AND name=?').get(name)
  if (!hasTable('notification_deliveries') || !hasTable('enquiry_settings')) return 0
  const siteUrl = (appEnv.NUXT_PUBLIC_SITE_URL || 'https://binzomahcosmetics.com').replace(/\/$/, '')
  const from = conf.NOTIFY_FROM || 'website@binzomahcosmetics.com'
  const envelope = conf.ENVELOPE_FROM || 'binzomah@server01.binzomahcosmetics.com'
  if (!ADDRESS.test(from) || !ADDRESS.test(envelope)) {
    console.error('invalid NOTIFY_FROM or ENVELOPE_FROM in config')
    return 1
  }
  const capTotal = Number(conf.MAX_PER_HOUR) > 0 ? Number(conf.MAX_PER_HOUR) : 40
  const capRecipient = Number(conf.MAX_PER_RECIPIENT_PER_HOUR) > 0 ? Number(conf.MAX_PER_RECIPIENT_PER_HOUR) : 20
  const sendmail = conf.SENDMAIL || '/usr/sbin/sendmail'
  const now = Date.now()
  const notifyEnabled = Boolean(db.prepare('SELECT notify_enabled FROM enquiry_settings WHERE id=1').get()?.notify_enabled)

  const fail = db.prepare('UPDATE notification_deliveries SET state=\'failed\', error=?, updated=? WHERE id=?')
  // Enquiry notifications not sent within a day are not sent late.
  const expired = db.prepare('UPDATE notification_deliveries SET state=\'failed\', error=?, updated=? WHERE kind=\'enquiry\' AND state IN (\'pending\',\'retrying\') AND created<?').run(ERRORS.expired, now, now - STALE).changes

  const used = db.prepare('SELECT count(*) AS n FROM notification_deliveries WHERE last_attempt>?').get(now - HOUR).n
  const budget = Math.max(0, capTotal - used)
  const onlyTests = notifyEnabled ? '' : 'AND kind=\'test\''
  const due = db.prepare(`SELECT * FROM notification_deliveries WHERE state IN ('pending','retrying') AND next_attempt<=? ${onlyTests} ORDER BY created, recipient LIMIT ?`).all(now, budget)
  const recipientUse = db.prepare('SELECT count(*) AS n FROM notification_deliveries WHERE recipient=? COLLATE NOCASE AND last_attempt>?')
  const recipientRow = db.prepare('SELECT id, email, enabled FROM notification_recipients WHERE id=?')
  const enquiryRow = db.prepare('SELECT data FROM enquiries WHERE id=?')
  const begin = db.prepare('UPDATE notification_deliveries SET attempts=attempts+1, round_attempts=round_attempts+1, last_attempt=?, updated=? WHERE id=?')
  const accepted = db.prepare('UPDATE notification_deliveries SET state=\'accepted\', accepted_at=?, error=NULL, updated=? WHERE id=?')
  const retry = db.prepare('UPDATE notification_deliveries SET state=\'retrying\', next_attempt=?, error=?, updated=? WHERE id=?')
  const postpone = db.prepare('UPDATE notification_deliveries SET next_attempt=?, updated=? WHERE id=?')

  const counts = { accepted: 0, retrying: 0, failed: 0, notSent: 0, deferred: 0 }
  const started = Date.now()
  for (const delivery of due) {
    // Bounded run: stop taking new rows well inside the unit's start timeout,
    // so the unit is never killed while a row is between "begin" and its result.
    if (Date.now() - started > RUN_BUDGET) break
    // Never redirect: the snapshot address must still be a configured recipient.
    const current = delivery.recipient_id ? recipientRow.get(delivery.recipient_id) : undefined
    let problem = null
    if (!current) problem = ERRORS.removed
    else if (current.email.toLowerCase() !== delivery.recipient.toLowerCase()) problem = ERRORS.changed
    else if (!current.enabled && delivery.kind === 'enquiry') problem = ERRORS.disabled
    let enquiry = null
    if (!problem && delivery.kind === 'enquiry') {
      const row = enquiryRow.get(delivery.enquiry_id)
      if (row) enquiry = JSON.parse(row.data)
      else problem = ERRORS.missing
    }
    if (problem) {
      fail.run(problem, Date.now(), delivery.id)
      counts.notSent++
      console.log(`not sent ${delivery.id}`)
      continue
    }
    if (recipientUse.get(delivery.recipient, now - HOUR).n >= capRecipient) {
      postpone.run(now + 10 * MINUTE, Date.now(), delivery.id)
      counts.deferred++
      continue
    }
    begin.run(Date.now(), Date.now(), delivery.id)
    const message = composeMessage({ delivery, enquiry, from, siteUrl })
    // -odb: sendmail returns as soon as exim has spooled the message (exit 0 =
    // safely in exim's queue, so it is never submitted twice); exim then
    // delivers in a background process and retries on its own. That process
    // must outlive this oneshot unit: binzomah-enquiry-notify.service sets
    // KillMode=process (incident 2026-12-02: with the default control-group
    // kill, messages waited for the 15-minute queue run). -odi (foreground) was
    // rejected: a hung relay would block the queue, and a timeout after
    // spooling would cause a duplicate submission on retry.
    const result = spawnSync(sendmail, ['-odb', '-i', '-f', envelope, '--', delivery.recipient], { input: message, timeout: SENDMAIL_TIMEOUT, stdio: ['pipe', 'ignore', 'ignore'] })
    const round = delivery.round_attempts + 1
    if (result.status === 0) {
      accepted.run(Date.now(), Date.now(), delivery.id)
      counts.accepted++
      console.log(`accepted by transport ${delivery.id}`)
    }
    else if (round >= MAX_ROUND_ATTEMPTS) {
      fail.run(ERRORS.exhausted, Date.now(), delivery.id)
      counts.failed++
      console.error(`FAILED ${delivery.id} after ${round} attempts (sendmail exit ${result.status ?? result.signal})`)
    }
    else {
      retry.run(Date.now() + BACKOFF[round - 1], ERRORS.retrying, Date.now(), delivery.id)
      counts.retrying++
      console.error(`retrying ${delivery.id} (attempt ${round}, sendmail exit ${result.status ?? result.signal})`)
    }
  }
  const waiting = db.prepare('SELECT count(*) AS n FROM notification_deliveries WHERE state IN (\'pending\',\'retrying\')').get().n
  console.log(`notifications=${notifyEnabled ? 'on' : 'off (tests only)'} accepted=${counts.accepted} retrying=${counts.retrying} failed=${counts.failed} not-sent=${counts.notSent} deferred=${counts.deferred} expired=${expired} waiting=${waiting} cap=${capTotal}/h`)
  db.close()
  // Non-zero lets OnFailure= alert the operator about permanent failures.
  return counts.failed > 0 ? 1 : 0
}

if (import.meta.url === `file://${process.argv[1]}`) process.exitCode = main()
