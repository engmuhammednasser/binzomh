import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

// Regression guard for incident 2026-12-02 (notifications waited for exim's
// 15-minute queue run). Both halves of the fix live in deploy tooling that
// install-host.sh installs; if either is reverted, this test fails CI.
test('mailer hands messages to exim for background delivery that outlives the unit', () => {
  const mailer = readFileSync('deploy/server/enquiry-notify.mjs', 'utf8')
  const unit = readFileSync('deploy/server/systemd/binzomah-enquiry-notify.service', 'utf8')
  assert.match(mailer, /spawnSync\(sendmail, \['-odb', '-i', '-f', envelope, '--', delivery\.recipient\]/)
  assert.doesNotMatch(mailer, /'-odi'|'-t'/)
  assert.match(mailer, /timeout: SENDMAIL_TIMEOUT/)
  assert.match(mailer, /Date\.now\(\) - started > RUN_BUDGET/)
  assert.match(unit, /^KillMode=process$/m)
  const budget = Number(/RUN_BUDGET = (\d+) \* 1000/.exec(mailer)[1])
  const perMessage = Number(/SENDMAIL_TIMEOUT = (\d+) \* 1000/.exec(mailer)[1])
  const unitTimeout = Number(/^TimeoutStartSec=(\d+)$/m.exec(unit)[1])
  assert.ok(budget + perMessage < unitTimeout, 'a run always ends before systemd would kill it')
})
