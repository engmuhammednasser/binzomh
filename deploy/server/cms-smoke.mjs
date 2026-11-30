// On-host CMS functional + memory check against a DISPOSABLE database.
// Started by cms-smoke.sh, which runs a candidate server on 127.0.0.1:3101
// with a throwaway owner. Credentials arrive in the environment and are never printed.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const base = 'http://127.0.0.1:3101'
const origin = process.env.SMOKE_ORIGIN
const email = process.env.SMOKE_EMAIL
const password = process.env.SMOKE_PASSWORD
const pid = Number(process.env.SMOKE_PID)
const { default: sharp } = await import(process.env.SMOKE_SHARP)
const results = []
let cookie = ''
let csrf = ''

const peakKiB = () => Number(/VmHWM:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, 'utf8'))[1])
const request = (path, method = 'GET', body, headers = {}) => fetch(base + path, {
  method,
  redirect: 'manual',
  headers: { origin, ...(cookie ? { cookie } : {}), ...(csrf ? { 'x-csrf-token': csrf } : {}), ...(body !== undefined && !Buffer.isBuffer(body) ? { 'content-type': 'application/json' } : {}), ...headers },
  ...(body !== undefined ? { body: Buffer.isBuffer(body) ? body : JSON.stringify(body) } : {}),
})
async function check(name, fn) {
  const started = performance.now()
  try {
    await fn()
    results.push({ name, ok: true, ms: Math.round(performance.now() - started) })
  }
  catch (error) {
    results.push({ name, ok: false, error: error.message.split('\n')[0] })
  }
}

await check('anonymous admin API and dashboard are refused', async () => {
  for (const path of ['/api/admin/workspace', '/api/admin/enquiries', '/api/admin/media', '/api/admin/preview']) assert.equal((await request(path)).status, 401, path)
  assert.equal((await request('/en/admin')).status, 302)
})
await check('login rejects a foreign Origin and a wrong password generically', async () => {
  assert.equal((await request('/api/admin/login', 'POST', { email, password }, { origin: 'https://evil.example' })).status, 403)
  const wrong = await request('/api/admin/login', 'POST', { email, password: 'wrong-password' }, { 'x-forwarded-for': '198.51.100.20' })
  assert.equal(wrong.status, 401)
  const unknown = await request('/api/admin/login', 'POST', { email: 'nobody@example.com', password: 'x' }, { 'x-forwarded-for': '198.51.100.20' })
  assert.equal(unknown.status, 401)
  assert.equal((await wrong.json()).message, (await unknown.json()).message)
})
await check('login sets a Secure, HttpOnly, SameSite=Strict session cookie', async () => {
  const response = await request('/api/admin/login', 'POST', { email, password }, { 'x-forwarded-for': '198.51.100.21' })
  assert.equal(response.status, 200, `status ${response.status}: ${await response.clone().text()}`)
  const header = response.headers.get('set-cookie')
  for (const flag of [/HttpOnly/i, /Secure/i, /SameSite=Strict/i]) assert.match(header, flag)
  cookie = header.split(';')[0]
  csrf = (await response.json()).csrf
})
let workspace
await check('mutations need the CSRF token and the exact Origin', async () => {
  workspace = await (await request('/api/admin/workspace')).json()
  assert.equal((await request('/api/admin/workspace', 'PUT', {}, { 'x-csrf-token': 'x' })).status, 403)
  assert.equal((await request('/api/admin/workspace', 'PUT', {}, { origin: 'https://binzomahcosmetics.com.evil.example' })).status, 403)
})
const marker = `Smoke ${Date.now()}`
await check('save is private until published; publish updates the public site', async () => {
  workspace.draft.copy.home.find(row => row.path === 'hero.headline').en = marker
  const saved = await request('/api/admin/workspace', 'PUT', { revision: workspace.revision, draft: workspace.draft })
  assert.equal(saved.status, 200)
  workspace = await saved.json()
  assert.ok(!(await (await request('/api/content')).text()).includes(marker))
  assert.ok((await (await request('/api/admin/preview')).text()).includes(marker))
  const published = await request('/api/admin/publish', 'POST', { revision: workspace.revision })
  assert.equal(published.status, 200)
  assert.ok((await (await fetch(`${base}/api/content`)).text()).includes(marker))
  assert.ok((await (await fetch(`${base}/en`)).text()).includes(marker))
})
await check('uploads reject SVG and non-images', async () => {
  assert.equal((await request('/api/admin/media', 'POST', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'))).status, 422)
  assert.equal((await request('/api/admin/media', 'POST', Buffer.from('#!/bin/sh\nid\n'))).status, 422)
})
let memory = {}
await check('large photo (24 MP JPEG) is decoded, resized and re-encoded within budget', async () => {
  const input = await sharp({ create: { width: 6000, height: 4000, channels: 3, noise: { type: 'gaussian', mean: 128, sigma: 12 } } }).jpeg({ quality: 70 }).toBuffer()
  assert.ok(input.length < 10 * 1024 * 1024, `test image is ${input.length} bytes`)
  const before = peakKiB()
  const started = performance.now()
  const response = await request('/api/admin/media', 'POST', input)
  const ms = Math.round(performance.now() - started)
  assert.equal(response.status, 200, `status ${response.status}: ${await response.clone().text()}`)
  const image = await response.json()
  assert.ok(image.width <= 2400 && image.height <= 2400)
  assert.equal((await fetch(base + image.src)).status, 401, 'unpublished media must need a session')
  memory = { inputBytes: input.length, uploadMs: ms, peakRssMiBBefore: Math.round(before / 1024), peakRssMiBAfter: Math.round(peakKiB() / 1024) }
})
await check('logout revokes the session server-side', async () => {
  assert.equal((await request('/api/admin/logout', 'POST', {})).status, 200)
  assert.equal((await request('/api/admin/workspace')).status, 401)
})
await check('throttle: 8 failures lock that client, not others; forged left-hand XFF entries are ignored', async () => {
  for (let n = 0; n < 8; n++) assert.equal((await request('/api/admin/login', 'POST', { email, password: 'bad' }, { 'x-forwarded-for': `10.9.9.${n}, 203.0.113.50` })).status, 401)
  assert.equal((await request('/api/admin/login', 'POST', { email, password }, { 'x-forwarded-for': '203.0.113.50' })).status, 429)
  assert.equal((await request('/api/admin/login', 'POST', { email, password }, { 'x-forwarded-for': '203.0.113.51' })).status, 200)
})

console.log(JSON.stringify({ results, memory, marker }, null, 1))
process.exitCode = results.every(r => r.ok) ? 0 : 1
