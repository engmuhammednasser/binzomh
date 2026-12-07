import { randomBytes } from 'node:crypto'
import { writeFileSync, unlinkSync } from 'node:fs'
import { resolve } from 'node:path'
import { openDatabase } from '../../server/cms/database.ts'
import { hashPassword } from '../../server/cms/password.ts'

const path = resolve('.data/admin-browser-tests.sqlite')
for (const file of [path, `${path}-wal`, `${path}-shm`]) {
  try {
    unlinkSync(file)
  }
  catch (error) { if (error.code !== 'ENOENT') throw error }
}
const db = openDatabase(path)
const password = randomBytes(24).toString('base64url')
db.prepare('INSERT INTO users(email,password) VALUES(?,?)').run('browser@example.com', await hashPassword(password))
// The public form is wired below and switched on here, as an editor would.
db.prepare('UPDATE enquiry_settings SET form_enabled=1 WHERE id=1').run()
db.close()
writeFileSync('.data/admin-browser-credentials.json', JSON.stringify({ email: 'browser@example.com', password }), { mode: 0o600 })
process.env.NUXT_ADMIN_DB_PATH = path
process.env.NUXT_ADMIN_ENABLED = 'true'
process.env.NUXT_ADMIN_ORIGIN ??= `http://127.0.0.1:${process.env.NITRO_PORT}`
process.env.NUXT_ADMIN_SECURE_COOKIES = 'false'
// The real same-origin endpoint, so the public form is tested end to end.
process.env.NUXT_PUBLIC_CONTACT_FORM_ENDPOINT = '/api/contact'
await import('../../.output/server/index.mjs')
