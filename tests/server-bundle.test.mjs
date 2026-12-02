import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, readdirSync } from 'node:fs'

// scripts/audit.mjs allowlists build-time-only packages on the grounds that
// they never ship. This makes that claim checkable: npm test runs after
// `nuxt build`, so .output/server is the bundle that would be deployed.
const BUILD_ONLY = ['tar', '@mapbox/node-pre-gyp', '@vercel/nft']

test('build-time-only packages allowlisted in the audit are not in the server bundle', () => {
  const modules = '.output/server/node_modules'
  assert.ok(existsSync(modules), 'run `npm run build` first')
  for (const name of BUILD_ONLY) assert.ok(!existsSync(`${modules}/${name}`), `${name} must not ship`)
  const hoisted = existsSync(`${modules}/.nitro`) ? readdirSync(`${modules}/.nitro`) : []
  for (const name of BUILD_ONLY) {
    assert.ok(!hoisted.some(entry => entry.startsWith(`${name.replace('/', '+')}@`)), `${name} must not ship`)
  }
})
