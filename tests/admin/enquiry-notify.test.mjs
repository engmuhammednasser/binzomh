import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, chmodSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { openDatabase } from '../../server/cms/database.ts'

const notifier = resolve('deploy/server/enquiry-notify.mjs')

// The fake sendmail is a shell script, so this runs on Linux (CI build
// container and the server), not on Windows.
test('per-recipient email outbox: separate messages, independent states, retries, caps, no redirection', { skip: process.platform === 'win32' && 'needs a POSIX fake sendmail' }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'notify-'))
  const db = join(dir, 'admin.sqlite')
  const outbox = join(dir, 'mail')
  const fake = join(dir, 'sendmail')
  // Fails for any recipient listed in $dir/fail, hangs for any listed in
  // $dir/hang; otherwise records the message.
  writeFileSync(fake, `#!/bin/sh\nfor a; do last="$a"; done\n[ -f "${dir}/hang" ] && grep -qx "$last" "${dir}/hang" && exec sleep 60\n[ -f "${dir}/fail" ] && grep -qx "$last" "${dir}/fail" && exit 75\nmkdir -p "${outbox}"\nf="${outbox}/$(date +%s%N)"\nprintf '%s\\n' "$*" > "$f.args"\ncat > "$f.eml"\n`)
  chmodSync(fake, 0o755)
  const conf = (extra = '') => writeFileSync(join(dir, 'notify.conf'), `NOTIFY_FROM=website@binzomahcosmetics.com\nENVELOPE_FROM=binzomah@server01.binzomahcosmetics.com\nSENDMAIL=${fake}\nDB_PATH=${db}\nAPP_ENV=${join(dir, 'app.env')}\n${extra}`)
  writeFileSync(join(dir, 'app.env'), 'NUXT_PUBLIC_SITE_URL=https://binzomahcosmetics.com\n')
  conf()
  const run = () => spawnSync(process.execPath, [notifier], { env: { ...process.env, BINZ_NOTIFY_CONF: join(dir, 'notify.conf') }, encoding: 'utf8' })
  const sql = (fn) => {
    const c = openDatabase(db)
    try {
      return fn(c)
    }
    finally {
      c.close()
    }
  }
  const recipient = (email, enabled = true) => sql((c) => {
    const id = randomUUID()
    c.prepare('INSERT INTO notification_recipients VALUES(?,?,?,?,?)').run(id, email, enabled ? 1 : 0, Date.now(), Date.now())
    return id
  })
  const settings = notify => sql(c => c.prepare('UPDATE enquiry_settings SET notify_enabled=? WHERE id=1').run(notify ? 1 : 0))
  // An enquiry plus one queued delivery per given recipient (as /api/contact does).
  const enquiry = (data, recipients, created = Date.now()) => sql((c) => {
    const id = randomUUID()
    c.prepare('INSERT INTO enquiries VALUES(?,?)').run(id, JSON.stringify({ id, status: 'new', source: 'website', receivedAt: new Date(created).toISOString(), locale: 'en', company: 'Co', mobile: '+966500000000', message: 'Hello', ...data }))
    for (const [rid, email] of recipients) {
      c.prepare('INSERT INTO notification_deliveries(id, kind, enquiry_id, recipient_id, recipient, state, next_attempt, created, updated) VALUES(?, \'enquiry\', ?, ?, ?, \'pending\', ?, ?, ?)').run(randomUUID(), id, rid, email, created, created, created)
    }
    return id
  })
  const states = id => sql(c => c.prepare('SELECT recipient, state, attempts, error FROM notification_deliveries WHERE enquiry_id=? ORDER BY recipient').all(id).map(r => ({ ...r })))
  const due = () => sql(c => c.prepare('UPDATE notification_deliveries SET next_attempt=0 WHERE state IN (\'pending\',\'retrying\')').run())
  const mails = () => readdirSync(outbox).filter(f => f.endsWith('.eml')).sort().map(f => ({
    raw: readFileSync(join(outbox, f), 'utf8'), args: readFileSync(join(outbox, f.replace('.eml', '.args')), 'utf8').trim(),
  }))
  settings(true)
  const sales = recipient('sales@example.test')
  const ops = recipient('ops@example.test')
  try {
    await t.test('one separate message per recipient; neither sees the other; visitor only as Reply-To', () => {
      const id = enquiry({ name: 'سارة', email: 'sara@example.test', message: 'Hi\nBcc: injected@example.test' }, [[sales, 'sales@example.test'], [ops, 'ops@example.test']])
      const result = run()
      assert.equal(result.status, 0, result.stderr)
      assert.deepEqual(states(id).map(s => s.state), ['accepted', 'accepted'])
      const sent = mails()
      assert.equal(sent.length, 2)
      assert.deepEqual(sent.map(m => m.args.split(' -- ')[1]).sort(), ['ops@example.test', 'sales@example.test'])
      for (const mail of sent) {
        const to = mail.args.split(' -- ')[1]
        assert.equal(mail.args, `-odb -i -f binzomah@server01.binzomahcosmetics.com -- ${to}`, 'recipient fixed as an argument; no -t')
        const [head, body] = mail.raw.split('\r\n\r\n')
        assert.match(head, new RegExp(`^To: <${to}>$`, 'm'))
        assert.doesNotMatch(head, new RegExp(to === 'sales@example.test' ? 'ops@example' : 'sales@example'), 'recipients never see each other')
        assert.match(head, /^Reply-To: <sara@example\.test>$/m)
        assert.match(head, /^From: =\?UTF-8\?B\?[A-Za-z0-9+/=]+\?= <website@binzomahcosmetics\.com>$/m)
        assert.doesNotMatch(head, /^Bcc:/im)
        assert.match(Buffer.from(body.replace(/\r\n/g, ''), 'base64').toString(), /Bcc: injected@example\.test/, 'injection stays in the encoded body')
      }
      assert.doesNotMatch(result.stdout + result.stderr, /sara|سارة|sales@|ops@/, 'log has ids and counts only')
    })
    await t.test('one recipient failing does not block the other; backoff, then failed after 5 attempts; accepted never re-sent', () => {
      writeFileSync(join(dir, 'fail'), 'ops@example.test\n')
      const before = mails().length
      const id = enquiry({ name: 'Mixed', email: 'mixed@example.test' }, [[sales, 'sales@example.test'], [ops, 'ops@example.test']])
      assert.equal(run().status, 0)
      assert.deepEqual(states(id).map(s => [s.recipient, s.state, s.attempts]), [['ops@example.test', 'retrying', 1], ['sales@example.test', 'accepted', 1]])
      const next = sql(c => c.prepare('SELECT next_attempt FROM notification_deliveries WHERE enquiry_id=? AND state=\'retrying\'').get(id).next_attempt)
      assert.ok(next > Date.now() + 30 * 1000, 'backoff before the next attempt')
      assert.equal(run().status, 0)
      assert.equal(states(id)[0].attempts, 1, 'not retried before its backoff')
      for (let n = 2; n <= 4; n++) {
        due()
        assert.equal(run().status, 0)
      }
      due()
      assert.equal(run().status, 1, 'a permanent failure exits non-zero (operator alert)')
      const [opsRow, salesRow] = states(id)
      assert.deepEqual([opsRow.state, opsRow.attempts, salesRow.state, salesRow.attempts], ['failed', 5, 'accepted', 1])
      assert.match(opsRow.error, /did not accept the message after 5 attempts/)
      assert.equal(mails().length, before + 1, 'sales received exactly one message')
      // Manual retry (as the API does) re-queues only the failed row.
      rmSync(join(dir, 'fail'))
      sql(c => c.prepare('UPDATE notification_deliveries SET state=\'retrying\', round_attempts=0, manual_retries=manual_retries+1, next_attempt=0 WHERE enquiry_id=? AND state=\'failed\'').run(id))
      assert.equal(run().status, 0)
      assert.deepEqual(states(id).map(s => s.state), ['accepted', 'accepted'])
      assert.equal(mails().length, before + 2, 'only the failed recipient was sent again')
      assert.ok(sql(c => c.prepare('SELECT 1 FROM enquiries WHERE id=?').get(id)), 'the enquiry itself is never lost')
    })
    await t.test('a hung transport is bounded by the timeout and does not block other recipients', () => {
      writeFileSync(join(dir, 'hang'), 'ops@example.test\n')
      const before = mails().length
      const id = enquiry({ name: 'Hang', email: 'hang@example.test' }, [[ops, 'ops@example.test'], [sales, 'sales@example.test']])
      const started = Date.now()
      assert.equal(run().status, 0)
      const took = Date.now() - started
      assert.ok(took < 30 * 1000, `run finished in ${took} ms despite a hanging sendmail`)
      const rows = Object.fromEntries(states(id).map(s => [s.recipient, s]))
      assert.equal(rows['ops@example.test'].state, 'retrying', 'timed-out submission is retried later, with backoff')
      assert.equal(rows['sales@example.test'].state, 'accepted', 'the other recipient was not blocked')
      assert.equal(mails().length, before + 1)
      rmSync(join(dir, 'hang'))
    })
    await t.test('queued notifications are never redirected: changed, disabled or removed recipients fail visibly', () => {
      const temp = recipient('temp@example.test')
      const off = recipient('later-off@example.test')
      const gone = recipient('gone@example.test')
      const id = enquiry({ name: 'Snap', email: 'snap@example.test' }, [[temp, 'temp@example.test'], [off, 'later-off@example.test'], [gone, 'gone@example.test']])
      sql((c) => {
        c.prepare('UPDATE notification_recipients SET email=\'temp-new@example.test\' WHERE id=?').run(temp)
        c.prepare('UPDATE notification_recipients SET enabled=0 WHERE id=?').run(off)
        c.prepare('DELETE FROM notification_recipients WHERE id=?').run(gone)
      })
      const before = mails().length
      run()
      const rows = Object.fromEntries(states(id).map(s => [s.recipient, s]))
      assert.equal(rows['temp@example.test'].state, 'failed')
      assert.match(rows['temp@example.test'].error, /changed .* not redirected/)
      assert.match(rows['later-off@example.test'].error, /disabled/)
      assert.match(rows['gone@example.test'].error, /removed/)
      assert.equal(mails().length, before, 'nothing sent, nothing redirected to temp-new@')
    })
    await t.test('notifications off: enquiry messages wait (then expire after a day); test messages still go out', () => {
      settings(false)
      const id = enquiry({ name: 'Paused', email: 'paused@example.test' }, [[sales, 'sales@example.test']])
      const old = enquiry({ name: 'Old', email: 'old@example.test' }, [[sales, 'sales@example.test']], Date.now() - 25 * 3600 * 1000)
      const testId = randomUUID()
      sql(c => c.prepare('INSERT INTO notification_deliveries(id, kind, enquiry_id, recipient_id, recipient, state, next_attempt, created, updated) VALUES(?, \'test\', NULL, ?, ?, \'pending\', 0, ?, ?)').run(testId, sales, 'sales@example.test', Date.now(), Date.now()))
      const before = mails().length
      const result = run()
      assert.match(result.stdout, /notifications=off/)
      assert.equal(states(id)[0].state, 'pending')
      assert.match(states(old)[0].error, /within 24 hours/)
      const sent = mails().slice(before)
      assert.equal(sent.length, 1)
      const body = Buffer.from(sent[0].raw.split('\r\n\r\n')[1].replace(/\r\n/g, ''), 'base64').toString()
      assert.match(body, /test notification/)
      assert.doesNotMatch(sent[0].raw, /Reply-To/, 'test messages carry no customer data')
      settings(true)
    })
    await t.test('site-wide and per-recipient hourly caps defer the rest instead of dropping them', () => {
      conf('MAX_PER_HOUR=1000\nMAX_PER_RECIPIENT_PER_HOUR=1\n')
      const id = enquiry({ name: 'Capped', email: 'capped@example.test' }, [[sales, 'sales@example.test']])
      run()
      assert.equal(states(id)[0].state, 'pending', 'sales already had messages this hour')
      const deferred = sql(c => c.prepare('SELECT next_attempt FROM notification_deliveries WHERE enquiry_id=?').get(id).next_attempt)
      assert.ok(deferred > Date.now(), 'deferred, not dropped')
      conf('MAX_PER_HOUR=1\n')
      const id2 = enquiry({ name: 'Global', email: 'global@example.test' }, [[ops, 'ops@example.test']])
      run()
      assert.equal(states(id2)[0].state, 'pending', 'site-wide cap already used this hour')
      conf()
    })
  }
  finally { rmSync(dir, { recursive: true, force: true }) }
})
