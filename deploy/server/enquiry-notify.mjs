// Website-enquiry email notifier (outbox worker). Installed root-owned as
// /usr/local/lib/binzomah/enquiry-notify.mjs and run every minute as the app
// user by binzomah-enquiry-notify.timer. It never touches enquiry content in
// the database: it only moves rows of enquiry_notifications between states.
//
// Config: /home/binzomah/app/shared/config/enquiry-notify.conf (root:binzomah 0640):
//   NOTIFY_TO=        company address that receives enquiries (empty = disabled)
//   NOTIFY_FROM=      visible sender, on a domain this server may send for
//   ENVELOPE_FROM=    SMTP envelope sender (SPF-aligned with the relay)
//   MAX_PER_HOUR=     flood cap for notifications (default 30)
//   SENDMAIL=         default /usr/sbin/sendmail (tests point this elsewhere)
//
// Safety: values from the visitor only ever reach the message as base64
// (subject, body) or as a re-validated bare address (Reply-To). sendmail gets
// the recipient as an argument (no -t), so headers cannot add recipients. The
// log records ids and counts only, never names, addresses or messages.
import { DatabaseSync } from 'node:sqlite'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'

const ADDRESS = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/
const HOUR = 3600 * 1000
const STALE = 24 * HOUR
const MAX_ATTEMPTS = 5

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

export function composeMessage(enquiry, { from, to, siteUrl, brandName }) {
  const reply = ADDRESS.test(enquiry.email) ? enquiry.email : ''
  const subject = `New website enquiry: ${enquiry.name}${enquiry.company ? ` (${enquiry.company})` : ''}`
  const lines = [
    'A new enquiry was submitted on the website.',
    '',
    `Name:      ${enquiry.name}`,
    `Email:     ${enquiry.email}`,
    `Company:   ${enquiry.company || '-'}`,
    `Mobile:    ${enquiry.mobile || '-'}`,
    `Brand:     ${brandName || enquiry.brand || '-'}`,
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
    `Message-ID: <${randomUUID()}@${from.split('@')[1]}>`,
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
  const dbPath = conf.DB_PATH || appEnv.NUXT_ADMIN_DB_PATH
  const siteUrl = (appEnv.NUXT_PUBLIC_SITE_URL || 'https://binzomahcosmetics.com').replace(/\/$/, '')
  const db = new DatabaseSync(dbPath)
  db.exec('PRAGMA busy_timeout=5000')
  if (!db.prepare('SELECT 1 FROM sqlite_master WHERE type=\'table\' AND name=\'enquiry_notifications\'').get()) return 0
  const now = Date.now()
  // Enquiries older than a day are not emailed late (they are in the dashboard).
  const skipped = db.prepare('UPDATE enquiry_notifications SET state=\'skipped\', updated=? WHERE state=\'pending\' AND created<?').run(now, now - STALE).changes
  const to = conf.NOTIFY_TO || ''
  if (!to) {
    console.log(`notifications disabled (no NOTIFY_TO); skipped-stale=${skipped}`)
    return 0
  }
  const from = conf.NOTIFY_FROM || 'website@binzomahcosmetics.com'
  const envelope = conf.ENVELOPE_FROM || 'binzomah@server01.binzomahcosmetics.com'
  for (const [key, value] of Object.entries({ NOTIFY_TO: to, NOTIFY_FROM: from, ENVELOPE_FROM: envelope })) {
    if (!ADDRESS.test(value)) {
      console.error(`invalid ${key} in config`)
      return 1
    }
  }
  const cap = Number(conf.MAX_PER_HOUR) > 0 ? Number(conf.MAX_PER_HOUR) : 30
  const sentLastHour = db.prepare('SELECT count(*) AS n FROM enquiry_notifications WHERE state=\'sent\' AND updated>?').get(now - HOUR).n
  const budget = Math.max(0, cap - sentLastHour)
  const rows = db.prepare('SELECT n.id, n.attempts, e.data FROM enquiry_notifications n JOIN enquiries e ON e.id=n.id WHERE n.state=\'pending\' ORDER BY n.created LIMIT ?').all(budget)
  const sendmail = conf.SENDMAIL || '/usr/sbin/sendmail'
  let sent = 0, failed = 0, retry = 0
  for (const row of rows) {
    const enquiry = JSON.parse(row.data)
    const message = composeMessage(enquiry, { from, to, siteUrl })
    const result = spawnSync(sendmail, ['-i', '-f', envelope, '--', to], { input: message, timeout: 30000, stdio: ['pipe', 'ignore', 'pipe'] })
    if (result.status === 0) {
      db.prepare('UPDATE enquiry_notifications SET state=\'sent\', attempts=attempts+1, updated=? WHERE id=?').run(Date.now(), row.id)
      sent++
      console.log(`sent ${row.id}`)
    }
    else {
      const attempts = row.attempts + 1
      const state = attempts >= MAX_ATTEMPTS ? 'failed' : 'pending'
      db.prepare('UPDATE enquiry_notifications SET state=?, attempts=?, updated=? WHERE id=?').run(state, attempts, Date.now(), row.id)
      if (state === 'failed') failed++
      else retry++
      console.error(`send ${state === 'failed' ? 'FAILED permanently' : 'failed, will retry'} ${row.id} (attempt ${attempts}, sendmail exit ${result.status ?? result.signal})`)
    }
  }
  const waiting = db.prepare('SELECT count(*) AS n FROM enquiry_notifications WHERE state=\'pending\'').get().n
  console.log(`sent=${sent} retry=${retry} failed=${failed} waiting=${waiting} cap=${cap}/h used=${sentLastHour + sent} skipped-stale=${skipped}`)
  db.close()
  // Non-zero lets OnFailure= alert the operator about permanent failures.
  return failed > 0 ? 1 : 0
}

if (import.meta.url === `file://${process.argv[1]}`) process.exitCode = main()
