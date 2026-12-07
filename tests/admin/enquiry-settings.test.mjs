import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { unlink } from 'node:fs/promises'
import { resolve } from 'node:path'
import { openDatabase } from '../../server/cms/database.ts'
import { hashPassword } from '../../server/cms/password.ts'
import { startServer } from '../helpers/server.mjs'

test('enquiry settings: recipients, switches, test email, retry, authorization and audit', { timeout: 120000 }, async (t) => {
  const path = resolve(`.data/enquiry-settings-${randomUUID()}.sqlite`)
  const db = openDatabase(path)
  const password = randomUUID() + randomUUID()
  db.prepare('INSERT INTO users(email,password) VALUES(?,?)').run('owner@example.com', await hashPassword(password))
  db.close()
  const env = { NUXT_ADMIN_ENABLED: 'true', NUXT_ADMIN_DB_PATH: path, NUXT_ADMIN_SECURE_COOKIES: 'false', NUXT_ADMIN_TRUST_PROXY: 'true', NUXT_PUBLIC_CONTACT_FORM_ENDPOINT: '/api/contact' }
  let server = await startServer(undefined, env)
  let cookie = ''
  let csrf = ''
  const sql = (fn) => {
    const c = openDatabase(path)
    try {
      return fn(c)
    }
    finally {
      c.close()
    }
  }
  const call = (route, body, { method = body === undefined ? 'GET' : 'POST', headers = {} } = {}) => fetch(`${server.base}${route}`, {
    method,
    headers: { 'origin': server.base, 'x-csrf-token': csrf, 'x-forwarded-for': '192.0.2.10', ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
  const json = async response => ({ status: response.status, body: await response.json().catch(() => null) })
  const recipients = async () => (await (await call('/api/admin/enquiry-settings')).json()).recipients
  try {
    await t.test('every settings endpoint refuses anonymous requests, and mutations need CSRF and Origin', async () => {
      for (const [route, body] of [['/api/admin/enquiry-settings'], ['/api/admin/enquiry-settings', { formEnabled: true }], ['/api/admin/enquiry-recipients', { action: 'add', email: 'a@example.test' }], ['/api/admin/enquiry-test', { recipientId: 'x' }], ['/api/admin/enquiry-retry', { deliveryId: 'x' }], ['/api/admin/enquiry-deliveries?enquiry=x']]) {
        assert.equal((await call(route, body)).status, 401, route)
      }
      const login = await call('/api/admin/login', { email: 'owner@example.com', password })
      assert.equal(login.status, 200)
      cookie = login.headers.get('set-cookie').split(';')[0]
      csrf = (await login.json()).csrf
      assert.equal((await call('/api/admin/enquiry-recipients', { action: 'add', email: 'a@example.test' }, { headers: { 'x-csrf-token': 'wrong' } })).status, 403)
      assert.equal((await call('/api/admin/enquiry-settings', { notifyEnabled: true }, { headers: { origin: 'https://evil.example' } })).status, 403)
      assert.equal((await recipients()).length, 0, 'nothing changed')
    })
    await t.test('defaults: form and notifications off, limit 10, no recipients', async () => {
      const { body } = await json(await call('/api/admin/enquiry-settings'))
      assert.equal(body.formWired, true)
      assert.equal(body.formEnabled, false)
      assert.equal(body.notifyEnabled, false)
      assert.equal(body.maxRecipients, 10)
      assert.deepEqual(body.recipients, [])
    })
    await t.test('switches accept booleans only and take effect without a restart', async () => {
      assert.equal((await call('/api/admin/enquiry-settings', { formEnabled: 'yes' })).status, 422)
      assert.equal((await call('/api/admin/enquiry-settings', {})).status, 422)
      const on = await json(await call('/api/admin/enquiry-settings', { formEnabled: true, notifyEnabled: true, maxRecipients: 999, unknown: 1 }))
      assert.equal(on.status, 200)
      assert.equal(on.body.formEnabled, true)
      assert.equal(on.body.notifyEnabled, true)
      assert.equal(on.body.maxRecipients, 10, 'only the two switches can be changed')
      assert.deepEqual(await (await fetch(`${server.base}/api/contact-status`)).json(), { enabled: true })
    })
    await t.test('add, normalise, reject invalid and duplicate addresses, enforce the limit', async () => {
      const added = await json(await call('/api/admin/enquiry-recipients', { action: 'add', email: '  Sales@Example.Test ', id: 'chosen', enabled: false }))
      assert.equal(added.status, 200)
      assert.equal(added.body.recipients[0].email, 'sales@example.test')
      assert.notEqual(added.body.recipients[0].id, 'chosen')
      assert.equal(added.body.recipients[0].enabled, true)
      assert.equal((await call('/api/admin/enquiry-recipients', { action: 'add', email: 'SALES@example.test' })).status, 409)
      for (const email of ['not-an-email', 'a@b', 'x@example.test\r\nBcc: victim@example.test', 'x@example.test, y@example.test', '<script>@example.test', 'a'.repeat(250) + '@example.test', 42]) {
        assert.equal((await call('/api/admin/enquiry-recipients', { action: 'add', email })).status, 422, String(email))
      }
      assert.equal((await call('/api/admin/enquiry-recipients', { action: 'drop-table' })).status, 422)
      for (let n = 2; n <= 10; n++) assert.equal((await call('/api/admin/enquiry-recipients', { action: 'add', email: `r${n}@example.test` })).status, 200)
      const over = await json(await call('/api/admin/enquiry-recipients', { action: 'add', email: 'eleven@example.test' }))
      assert.equal(over.status, 422)
      assert.equal(over.body.statusMessage, 'Recipient limit reached')
    })
    await t.test('edit, disable and remove by id; edits cannot collide with another recipient', async () => {
      const list = await recipients()
      const [first, second] = list
      assert.equal((await call('/api/admin/enquiry-recipients', { action: 'update', id: first.id, email: second.email })).status, 409)
      assert.equal((await call('/api/admin/enquiry-recipients', { action: 'update', id: first.id, enabled: 'no' })).status, 422)
      const edited = await json(await call('/api/admin/enquiry-recipients', { action: 'update', id: first.id, email: 'Orders@Example.test', enabled: false }))
      assert.equal(edited.status, 200)
      const row = edited.body.recipients.find(item => item.id === first.id)
      assert.deepEqual([row.email, row.enabled], ['orders@example.test', false])
      assert.equal((await call('/api/admin/enquiry-recipients', { action: 'update', id: 'missing', enabled: true })).status, 404)
      for (const item of list.slice(2)) assert.equal((await call('/api/admin/enquiry-recipients', { action: 'remove', id: item.id })).status, 200)
      assert.equal((await recipients()).length, 2)
    })
    await t.test('test email: only to a configured recipient (by id), rate limited, no customer data', async () => {
      const [first] = await recipients()
      assert.equal((await call('/api/admin/enquiry-test', { email: 'attacker@example.test' })).status, 422, 'an address cannot be supplied')
      assert.equal((await call('/api/admin/enquiry-test', { recipientId: 'not-a-recipient' })).status, 404)
      for (let n = 0; n < 3; n++) assert.equal((await call('/api/admin/enquiry-test', { recipientId: first.id, recipient: 'attacker@example.test' })).status, 200)
      const limited = await call('/api/admin/enquiry-test', { recipientId: first.id })
      assert.equal(limited.status, 429)
      const tests = sql(c => c.prepare('SELECT recipient, kind, enquiry_id FROM notification_deliveries WHERE kind=\'test\'').all())
      assert.equal(tests.length, 3)
      assert.ok(tests.every(row => row.recipient === 'orders@example.test' && row.enquiry_id === null))
    })
    await t.test('manual retry: failed only, bounded, never an accepted message; history shows safe fields only', async () => {
      const id = randomUUID()
      sql((c) => {
        c.prepare('INSERT INTO enquiries VALUES(?,?)').run(id, JSON.stringify({ id, name: 'R', email: 'r@example.test', message: 'm', receivedAt: new Date().toISOString(), status: 'new', source: 'website' }))
        const add = c.prepare('INSERT INTO notification_deliveries(id, kind, enquiry_id, recipient, state, attempts, next_attempt, created, updated, error) VALUES(?, \'enquiry\', ?, ?, ?, ?, 0, ?, ?, ?)')
        add.run('d-accepted', id, 'a@example.test', 'accepted', 1, Date.now(), Date.now(), null)
        add.run('d-failed', id, 'b@example.test', 'failed', 5, Date.now(), Date.now(), 'The mail transport did not accept the message after 5 attempts.')
      })
      const history = await json(await call(`/api/admin/enquiry-deliveries?enquiry=${id}`))
      assert.equal(history.status, 200)
      assert.deepEqual(Object.keys(history.body[0]).sort(), ['acceptedAt', 'attempts', 'created', 'error', 'id', 'kind', 'lastAttempt', 'recipient', 'retryable', 'state'])
      assert.deepEqual(history.body.map(d => [d.id, d.retryable]), [['d-accepted', false], ['d-failed', true]])
      assert.equal((await call('/api/admin/enquiry-retry', { deliveryId: 'd-accepted' })).status, 409, 'accepted messages are never re-sent')
      const retried = await json(await call('/api/admin/enquiry-retry', { deliveryId: 'd-failed' }))
      assert.equal(retried.status, 200)
      assert.equal(retried.body.state, 'retrying')
      assert.equal((await call('/api/admin/enquiry-retry', { deliveryId: 'd-failed' })).status, 409, 'only while failed')
      // Bounded: after 3 manual retries the row stays failed.
      sql(c => c.prepare('UPDATE notification_deliveries SET state=\'failed\', manual_retries=3 WHERE id=\'d-failed\'').run())
      assert.equal((await call('/api/admin/enquiry-retry', { deliveryId: 'd-failed' })).status, 409)
    })
    await t.test('settings persist across a restart; every change is audited without customer data', async () => {
      await server.stop()
      server = await startServer(undefined, env)
      const login = await call('/api/admin/login', { email: 'owner@example.com', password })
      cookie = login.headers.get('set-cookie').split(';')[0]
      csrf = (await login.json()).csrf
      const { body } = await json(await call('/api/admin/enquiry-settings'))
      assert.equal(body.formEnabled, true)
      assert.equal(body.notifyEnabled, true)
      assert.deepEqual(body.recipients.map(item => item.email).sort(), ['orders@example.test', 'r2@example.test'])
      const auditRows = sql(c => c.prepare('SELECT actor, action, detail FROM settings_audit ORDER BY id').all())
      assert.ok(auditRows.length >= 15)
      assert.ok(auditRows.every(row => row.actor === 'owner@example.com'))
      assert.deepEqual([...new Set(auditRows.map(row => row.action))].sort(), ['delivery.retry', 'recipient.add', 'recipient.remove', 'recipient.test', 'recipient.update', 'settings'])
      assert.ok(auditRows.every(row => !row.detail.includes('r@example.test')), 'no customer addresses in the audit')
    })
  }
  finally {
    await server.stop()
    for (const file of [path, `${path}-wal`, `${path}-shm`]) await unlink(file).catch(() => {})
  }
})
