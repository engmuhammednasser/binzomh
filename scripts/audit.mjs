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
