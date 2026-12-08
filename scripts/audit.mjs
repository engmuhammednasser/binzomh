import { spawnSync } from 'node:child_process'

// `npm audit --audit-level=high`, except for the advisories listed here.
// Each entry names why it cannot ship a fix yet; remove it once one does.
const allowed = {
  // vue-i18n 10.0.8 is pinned by @intlify/vue-i18n-extensions@8, the range
  // @intlify/unplugin-vue-i18n 11.2.5 requires for its build-time SFC
  // transform. Upgrading it is a breaking change left for later. The shipped
  // runtime is vue-i18n 11.4.24 (patched); verified in .output/server on
  // 2026-11-30. The project uses neither escapeParameter nor srcdoc.
  'GHSA-83rm-6c8r-g728': 'vue-i18n 10.0.8, build-time only; runtime is patched 11.x',
  // Same pinned 10.0.8 build-time copy (and its @intlify deps). Affects
  // =10.0.8 / <=11.4.13; .output ships only vue-i18n/@intlify 11.4.24.
  // Checked 2026-12-06.
  'GHSA-9qc3-h48f-7h96': 'vue-i18n/@intlify 10.0.8, build-time only; shipped runtime is 11.4.24',
  'GHSA-mp7h-j8pr-w35w': 'vue-i18n 10.0.8, build-time only; shipped runtime 11.4.24 is past the affected <=11.4.13',
  // node-tar < 8 (advisories published 2026-12): reached only through
  // nuxt > nitropack > @vercel/nft > @mapbox/node-pre-gyp@2.0.3 (latest),
  // which requires tar ^7; tar 8 is ESM-only and cannot be forced in. nft
  // uses node-pre-gyp only to *locate* native binaries while tracing our own
  // source at build time: no archive is ever extracted, and no untrusted
  // input reaches tar. tar is not in .output/server
  // (tests/server-bundle.test.mjs fails if it ever is). Checked 2026-12-02.
  ...Object.fromEntries([
    'GHSA-25mm-r35j-6hgm', 'GHSA-3wwj-8j6r-q339', 'GHSA-4pf9-5fpx-xmr6', 'GHSA-6wwr-g865-f46r',
    'GHSA-72fp-85cc-g945', 'GHSA-7c32-79xj-j3jp', 'GHSA-98v3-7xjr-fg83', 'GHSA-ffhw-4r4q-5cwv',
    'GHSA-gvrf-jx37-rjv5', 'GHSA-hqgx-p3r3-2cfg', 'GHSA-jmj2-9c5q-vw73', 'GHSA-5qxq-cgm8-6j7r', 'GHSA-343g-5v7x-x325', 'GHSA-mhqm-9wj8-w7r4',
    'GHSA-mpg7-vg3p-wc3m', 'GHSA-p96f-8xj2-g85p', 'GHSA-qv2w-fc3h-pm27', 'GHSA-rgjp-p5j7-w36x',
    'GHSA-wpwg-r92p-fjjh',
    // Published after 2026-12-02; same path, same reasoning (checked 2026-12-06).
    'GHSA-xm6h-2993-3ch9', 'GHSA-9hmx-4f52-v64x', 'GHSA-9239-v992-p74f',
  ].map(id => [id, 'node-tar < 8, build-time tracing only (nft > node-pre-gyp locate); not shipped; no fixed release in range'])),
}

const result = spawnSync('npm audit --json', { shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
let report
try {
  report = JSON.parse(result.stdout)
}
catch {
  console.error(result.stdout, result.stderr)
  throw new Error('npm audit did not return a report.')
}
if (report.error) throw new Error(`npm audit failed: ${report.error.summary ?? JSON.stringify(report.error)}`)

// Every vulnerable path starts at an advisory object; plain strings in
// `via` only point at another vulnerable package.
const advisories = new Map()
for (const vulnerability of Object.values(report.vulnerabilities ?? {})) {
  for (const via of vulnerability.via) {
    if (typeof via === 'object') advisories.set(via.url.split('/').pop(), via)
  }
}

const serious = [...advisories].filter(([, advisory]) => advisory.severity === 'high' || advisory.severity === 'critical')
const blocking = serious.filter(([id]) => !allowed[id])
for (const [id] of serious.filter(([id]) => allowed[id])) console.log(`Allowed ${id}: ${allowed[id]}`)
for (const id of Object.keys(allowed).filter(id => !advisories.has(id))) console.log(`${id} no longer reported; remove it from scripts/audit.mjs.`)

if (blocking.length) {
  for (const [id, advisory] of blocking) console.error(`${advisory.severity}: ${advisory.name} ${advisory.range}: ${advisory.title} (${id})`)
  process.exitCode = 1
}
else {
  console.log('No high or critical advisories outside the allowlist.')
}
