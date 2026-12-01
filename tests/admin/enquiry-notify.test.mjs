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
test('enquiry email outbox: delivery, safe headers, retries, failure, cap and disabled mode', { skip: process.platform === 'win32' && 'needs a POSIX fake sendmail' }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'notify-'))
  const db = join(dir, 'admin.sqlite')
  const outbox = join(dir, 'mail')
  const fake = join(dir, 'sendmail')
  writeFileSync(fake, `#!/bin/sh\n[ -f "${dir}/fail" ] && exit 75\nmkdir -p "${outbox}"\nf="${outbox}/$(date +%s%N)"\nprintf '%s\\n' "$*" > "$f.args"\ncat > "$f.eml"\n`)
  chmodSync(fake, 0o755)
  const conf = (extra = '') => {
    writeFileSync(join(dir, 'notify.conf'), `NOTIFY_TO=sales@example.test\nNOTIFY_FROM=website@binzomahcosmetics.com\nENVELOPE_FROM=binzomah@server01.binzomahcosmetics.com\nSENDMAIL=${fake}\nDB_PATH=${db}\nAPP_ENV=${join(dir, 'app.env')}\n${extra}`)
  }
  writeFileSync(join(dir, 'app.env'), 'NUXT_PUBLIC_SITE_URL=https://binzomahcosmetics.com\n')
  conf()
  const run = () => spawnSync(process.execPath, [notifier], { env: { ...process.env, BINZ_NOTIFY_CONF: join(dir, 'notify.conf') }, encoding: 'utf8' })
  const add = (enquiry, created = Date.now()) => {
    const c = openDatabase(db)
    const id = randomUUID()
    c.prepare('INSERT INTO enquiries VALUES(?,?)').run(id, JSON.stringify({ id, status: 'new', source: 'website', receivedAt: new Date(created).toISOString(), locale: 'en', company: 'Co', mobile: '+966500000000', message: 'Hello', ...enquiry }))
    c.prepare('INSERT INTO enquiry_notifications VALUES(?,\'pending\',0,?,?)').run(id, created, created)
    c.close()
    return id
  }
  const state = (id) => {
    const c = openDatabase(db)
    // node:sqlite rows have a null prototype; spread into a plain object.
    try {
      return { ...c.prepare('SELECT state, attempts FROM enquiry_notifications WHERE id=?').get(id) }
    }
    finally {
      c.close()
    }
  }
  const mails = () => readdirSync(outbox).filter(f => f.endsWith('.eml')).sort().map(f => ({
    raw: readFileSync(join(outbox, f), 'utf8'), args: readFileSync(join(outbox, f.replace('.eml', '.args')), 'utf8').trim(),
  }))
  try {
    await t.test('sends one message per enquiry with a fixed recipient, verified sender and the visitor as Reply-To', () => {
      const id = add({ name: 'سارة', email: 'sara@example.test', message: 'سطر أول\n.\nBcc: injected@example.test' })
      const result = run()
      assert.equal(result.status, 0, result.stderr)
      assert.deepEqual(state(id), { state: 'sent', attempts: 1 })
      const [mail] = mails()
      assert.equal(mail.args, '-i -f binzomah@server01.binzomahcosmetics.com -- sales@example.test', 'recipient is an argument; no -t')
      const [head, body] = mail.raw.split('\r\n\r\n')
      assert.match(head, /^From: =\?UTF-8\?B\?[A-Za-z0-9+/=]+\?= <website@binzomahcosmetics\.com>$/m)
      assert.match(head, /^Reply-To: <sara@example\.test>$/m)
      assert.match(head, /^To: <sales@example\.test>$/m)
      assert.doesNotMatch(head, /^Bcc:/im)
      assert.doesNotMatch(head, /سارة/, 'visitor text only appears encoded')
      const subject = /^Subject: =\?UTF-8\?B\?([A-Za-z0-9+/=]+)\?=$/m.exec(head)
      assert.equal(Buffer.from(subject[1], 'base64').toString(), 'New website enquiry: سارة (Co)')
      const decoded = Buffer.from(body.replace(/\r\n/g, ''), 'base64').toString()
      assert.match(decoded, /Bcc: injected@example\.test/, 'injection attempt stays inside the encoded body')
      assert.match(decoded, new RegExp(`/en/admin/enquiries\\?id=${id}`))
      assert.doesNotMatch(result.stdout + result.stderr, /sara|سارة|example\.test/, 'log has no personal data')
    })
    await t.test('a delivery failure keeps the enquiry and retries; after 5 attempts it is failed and the run exits non-zero', () => {
      writeFileSync(join(dir, 'fail'), '')
      const id = add({ name: 'Retry', email: 'retry@example.test' })
      for (let attempt = 1; attempt <= 4; attempt++) {
        assert.equal(run().status, 0)
        assert.deepEqual(state(id), { state: 'pending', attempts: attempt })
      }
      assert.equal(run().status, 1)
      assert.deepEqual(state(id), { state: 'failed', attempts: 5 })
      rmSync(join(dir, 'fail'))
      const c = openDatabase(db)
      assert.ok(c.prepare('SELECT 1 FROM enquiries WHERE id=?').get(id), 'enquiry itself is never lost')
      c.close()
    })
    await t.test('hourly cap defers the rest; stale enquiries are skipped, not emailed late', () => {
      conf('MAX_PER_HOUR=2\n')
      const ids = [add({ name: 'A', email: 'a@example.test' }), add({ name: 'B', email: 'b@example.test' })]
      const old = add({ name: 'Old', email: 'old@example.test' }, Date.now() - 25 * 3600 * 1000)
      assert.equal(run().status, 0)
      assert.equal(state(old).state, 'skipped')
      // One message already went out this hour (first test), so a cap of 2
      // leaves room for exactly one more; the other waits for the next hour.
      assert.deepEqual(ids.map(id => state(id).state), ['sent', 'pending'])
    })
    await t.test('empty NOTIFY_TO disables sending entirely', () => {
      writeFileSync(join(dir, 'notify.conf'), `NOTIFY_TO=\nSENDMAIL=${fake}\nDB_PATH=${db}\nAPP_ENV=${join(dir, 'app.env')}\n`)
      const before = mails().length
      const id = add({ name: 'Off', email: 'off@example.test' })
      const result = run()
      assert.equal(result.status, 0)
      assert.match(result.stdout, /disabled/)
      assert.equal(state(id).state, 'pending')
      assert.equal(mails().length, before)
    })
  }
  finally { rmSync(dir, { recursive: true, force: true }) }
})
