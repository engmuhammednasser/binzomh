import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { unlink } from 'node:fs/promises'
import { resolve } from 'node:path'
import { openDatabase } from '../../server/cms/database.ts'
import { hashPassword, tokenHash } from '../../server/cms/password.ts'
import { startServer } from '../helpers/server.mjs'

const valid = (overrides = {}) => ({
  name: 'Test Buyer', email: 'buyer@example.test', company: 'Example Pharmacy',
  mobile: '+966 50 000 0000', brand: '', message: 'We would like to stock your brands.', locale: 'en', ...overrides,
})

test('public contact endpoint: validation, abuse controls, storage and dashboard visibility', { timeout: 120000 }, async (t) => {
  const path = resolve(`.data/contact-${randomUUID()}.sqlite`)
  const db = openDatabase(path)
  const password = randomUUID() + randomUUID()
  db.prepare('INSERT INTO users(email,password) VALUES(?,?)').run('owner@example.com', await hashPassword(password))
  db.close()
  const env = { NUXT_ADMIN_ENABLED: 'true', NUXT_ADMIN_DB_PATH: path, NUXT_ADMIN_SECURE_COOKIES: 'false', NUXT_ADMIN_TRUST_PROXY: 'true', NUXT_PUBLIC_CONTACT_FORM_ENDPOINT: '/api/contact' }
  let server = await startServer(undefined, env)
  let client = 0
  const nextClient = () => `198.51.100.${++client}`
  const post = (body, { origin = server.base, type = 'application/json', ip = nextClient(), raw } = {}) => fetch(`${server.base}/api/contact`, {
    method: 'POST',
    headers: { ...(origin ? { origin } : {}), ...(type ? { 'content-type': type } : {}), 'x-forwarded-for': ip },
    body: raw ?? JSON.stringify(body),
  })
  const sql = (fn) => {
    const c = openDatabase(path)
    try {
      return fn(c)
    }
    finally {
      c.close()
    }
  }
  const rows = () => sql(c => c.prepare('SELECT data FROM enquiries ORDER BY rowid').all().map(row => JSON.parse(row.data)))
  const deliveries = id => sql(c => c.prepare('SELECT recipient, state, kind FROM notification_deliveries WHERE enquiry_id=? ORDER BY recipient').all(id).map(r => ({ ...r })))
  const setSettings = (form, notify) => sql(c => c.prepare('UPDATE enquiry_settings SET form_enabled=?, notify_enabled=? WHERE id=1').run(form, notify))
  const setRecipients = list => sql((c) => {
    c.exec('DELETE FROM notification_recipients')
    for (const [email, enabled] of list) c.prepare('INSERT INTO notification_recipients VALUES(?,?,?,?,?)').run(randomUUID(), email, enabled ? 1 : 0, Date.now(), Date.now())
  })
  try {
    await t.test('closed until wired on the server AND switched on in the dashboard; status endpoint says so', async () => {
      // Wired (env) but switched off in the dashboard (the default).
      assert.equal((await post(valid())).status, 404)
      assert.deepEqual(await (await fetch(`${server.base}/api/contact-status`)).json(), { enabled: false })
      setSettings(1, 0)
      assert.deepEqual(await (await fetch(`${server.base}/api/contact-status`)).json(), { enabled: true })
      assert.equal(rows().length, 0)
    })
    await t.test('the endpoint is dormant (404) until the public form is pointed at it', async () => {
      const dormant = await startServer(undefined, { ...env, NUXT_PUBLIC_CONTACT_FORM_ENDPOINT: '' })
      try {
        const response = await fetch(`${dormant.base}/api/contact`, { method: 'POST', headers: { 'origin': dormant.base, 'content-type': 'application/json' }, body: JSON.stringify(valid()) })
        assert.equal(response.status, 404)
      }
      finally { await dormant.stop() }
      assert.equal(rows().length, 0)
    })
    await t.test('valid English and Arabic submissions are stored; with notifications off nothing is queued', async () => {
      const en = await post(valid())
      assert.equal(en.status, 200)
      assert.match(en.headers.get('content-type'), /application\/json/)
      assert.deepEqual(await en.json(), { ok: true })
      assert.match(en.headers.get('cache-control'), /no-store/)
      const ar = await post(valid({ name: 'سارة العتيبي', company: 'صيدلية الاختبار', email: 'sara@example.test', brand: 'zoa', locale: 'ar', message: 'نرغب في التعاون.\nشكرًا لكم.' }))
      assert.equal(ar.status, 200)
      const [first, second] = rows()
      assert.equal(first.source, 'website')
      assert.equal(first.status, 'new')
      assert.equal(first.locale, 'en')
      assert.equal(first.mobile, '+966 50 000 0000')
      assert.deepEqual(deliveries(first.id), [])
      assert.equal(second.name, 'سارة العتيبي')
      assert.equal(second.brand, 'zoa')
      assert.equal(second.locale, 'ar')
      assert.equal(second.message, 'نرغب في التعاون.\nشكرًا لكم.')
    })
    await t.test('notifications: none without enabled recipients; one snapshot per enabled recipient; never from the request', async () => {
      setSettings(1, 1)
      setRecipients([])
      assert.equal((await post(valid({ email: 'none@example.test' }))).status, 200)
      assert.deepEqual(deliveries(rows().at(-1).id), [], 'no recipients: enquiry stored, nothing queued')
      setRecipients([['sales@example.test', true], ['off@example.test', false], ['ops@example.test', true]])
      assert.equal((await post(valid({ email: 'multi@example.test', recipients: ['attacker@example.test'], notify: 'attacker@example.test' }))).status, 200)
      const id = rows().at(-1).id
      assert.deepEqual(deliveries(id), [
        { recipient: 'ops@example.test', state: 'pending', kind: 'enquiry' },
        { recipient: 'sales@example.test', state: 'pending', kind: 'enquiry' },
      ])
      // Editing the recipients afterwards does not redirect what was queued.
      sql(c => c.prepare('UPDATE notification_recipients SET email=? WHERE email=?').run('new-sales@example.test', 'sales@example.test'))
      assert.ok(deliveries(id).some(d => d.recipient === 'sales@example.test'))
      setSettings(1, 0)
      assert.equal((await post(valid({ email: 'off-again@example.test' }))).status, 200)
      assert.deepEqual(deliveries(rows().at(-1).id), [], 'notifications off: stored, nothing queued')
    })
    await t.test('required fields, formats, lengths and unknown brands are rejected with 422', async () => {
      const before = rows().length
      for (const field of ['name', 'email', 'company', 'mobile']) assert.equal((await post(valid({ [field]: '  ' }))).status, 422, field)
      for (const email of ['not-an-email', 'a@b', 'a b@example.test', 'x@example.test\nBcc: victim@example.test', 'x@example.test>, <y@example.test']) {
        assert.equal((await post(valid({ email }))).status, 422, email)
      }
      assert.equal((await post(valid({ mobile: 'call me' }))).status, 422)
      assert.equal((await post(valid({ name: 'Eve\r\nBcc: victim@example.test' }))).status, 422, 'CRLF in a header-bound field')
      assert.equal((await post(valid({ company: 'Tab\tCo' }))).status, 422)
      assert.equal((await post(valid({ name: 'Line break' }))).status, 422)
      assert.equal((await post(valid({ message: 'nul\u0000byte' }))).status, 422)
      assert.equal((await post(valid({ name: 'n'.repeat(151) }))).status, 422)
      assert.equal((await post(valid({ message: 'm'.repeat(5001) }))).status, 422)
      assert.equal((await post(valid({ brand: 'not-a-brand' }))).status, 422)
      assert.equal((await post(valid({ name: ['array'] }))).status, 422)
      assert.equal(rows().length, before)
    })
    await t.test('transport rules: JSON only, 16 KiB body cap, exact Origin', async () => {
      const before = rows().length
      assert.equal((await post(null, { type: 'application/x-www-form-urlencoded', raw: 'name=a' })).status, 415)
      assert.equal((await post(null, { raw: '{not json' })).status, 400)
      assert.equal((await post(null, { raw: JSON.stringify(valid({ message: 'm'.repeat(17000) })) })).status, 413)
      assert.equal((await post(valid(), { origin: 'https://evil.example' })).status, 403)
      assert.equal((await post(valid(), { origin: '' })).status, 403)
      assert.equal(rows().length, before)
    })
    await t.test('honeypot submissions look accepted but are not stored', async () => {
      const before = rows().length
      const response = await post(valid({ _gotcha: 'https://spam.example', email: 'bot@example.test' }))
      assert.equal(response.status, 200)
      assert.deepEqual(await response.json(), { ok: true })
      assert.equal(rows().length, before)
    })
    await t.test('an identical resubmission within 10 minutes is accepted once', async () => {
      const before = rows().length
      const body = valid({ email: 'double@example.test', message: 'Double click test' })
      assert.equal((await post(body)).status, 200)
      assert.equal((await post(body)).status, 200)
      assert.equal(rows().length, before + 1)
    })
    await t.test('malicious input is stored as inert data; extra fields cannot set status or id', async () => {
      const payload = valid({
        name: '<script>alert(1)</script>', company: 'Robert\'); DROP TABLE enquiries;--',
        message: '<img src=x onerror=alert(1)> {{ 7*7 }} ${7*7}', status: 'replied', id: 'chosen-id', receivedAt: '1999-01-01', source: 'manual',
        email: 'xss@example.test',
      })
      assert.equal((await post(payload)).status, 200)
      const stored = rows().at(-1)
      assert.equal(stored.name, '<script>alert(1)</script>')
      assert.equal(stored.company, 'Robert\'); DROP TABLE enquiries;--')
      assert.equal(stored.status, 'new')
      assert.notEqual(stored.id, 'chosen-id')
      assert.equal(stored.source, 'website')
      assert.notEqual(stored.receivedAt, '1999-01-01')
      assert.ok(rows().length > 3, 'table still intact')
    })
    await t.test('per-client rate limit: 5 per 10 minutes; another client is unaffected', async () => {
      const ip = '203.0.113.9'
      for (let n = 0; n < 5; n++) assert.equal((await post(valid({ email: `burst${n}@example.test` }), { ip })).status, 200)
      const limited = await post(valid({ email: 'burst6@example.test' }), { ip })
      assert.equal(limited.status, 429)
      assert.ok(Number(limited.headers.get('retry-after')) > 0)
      assert.equal((await post(valid({ email: 'burst6@example.test' }), { ip: `10.0.0.1, ${ip}` })).status, 429, 'forged left-hand XFF is ignored')
      assert.equal((await post(valid({ email: 'other@example.test' }), { ip: '203.0.113.10' })).status, 200)
    })
    await t.test('site-wide daily cap: 500 enquiries a day, whatever the client; expired windows are pruned', async () => {
      const key = tokenHash('contact:site-day')
      sql((c) => {
        c.prepare('INSERT INTO attempts VALUES(?, 500, ?) ON CONFLICT(key) DO UPDATE SET count=500, until=excluded.until').run(key, Date.now() + 3600000)
        c.prepare('INSERT INTO attempts VALUES(?, 1, 1)').run('stale-' + randomUUID())
      })
      assert.equal((await post(valid({ email: 'daily@example.test' }))).status, 429)
      assert.equal(sql(c => c.prepare('SELECT count(*) AS n FROM attempts WHERE until<=?').get(Date.now()).n), 0, 'expired rows removed')
      sql(c => c.prepare('DELETE FROM attempts WHERE key=?').run(key))
      assert.equal((await post(valid({ email: 'daily2@example.test' }))).status, 200)
    })
    await t.test('submitted enquiries are private: no public read route; the dashboard lists and updates them', async () => {
      assert.ok([404, 405].includes((await fetch(`${server.base}/api/contact`)).status))
      assert.equal((await fetch(`${server.base}/api/admin/enquiries`)).status, 401)
      const login = await fetch(`${server.base}/api/admin/login`, { method: 'POST', headers: { 'origin': server.base, 'content-type': 'application/json', 'x-forwarded-for': '192.0.2.200' }, body: JSON.stringify({ email: 'owner@example.com', password }) })
      assert.equal(login.status, 200)
      const cookie = login.headers.get('set-cookie').split(';')[0]
      const { csrf } = await login.json()
      const inbox = await (await fetch(`${server.base}/api/admin/enquiries`, { headers: { cookie } })).json()
      const arabic = inbox.find(item => item.email === 'sara@example.test')
      assert.equal(arabic.source, 'website')
      assert.equal(arabic.mobile, '+966 50 000 0000')
      const patched = await fetch(`${server.base}/api/admin/enquiries`, { method: 'PATCH', headers: { cookie, 'origin': server.base, 'x-csrf-token': csrf, 'content-type': 'application/json' }, body: JSON.stringify({ id: arabic.id, status: 'replied', previous: 'new' }) })
      assert.equal(patched.status, 200)
    })
    await t.test('enquiries survive a restart', async () => {
      const count = rows().length
      await server.stop()
      server = await startServer(undefined, env)
      assert.equal(rows().length, count)
      assert.equal((await post(valid({ email: 'after-restart@example.test' }))).status, 200)
    })
  }
  finally {
    await server.stop()
    for (const file of [path, `${path}-wal`, `${path}-shm`]) await unlink(file).catch(() => {})
  }
})
