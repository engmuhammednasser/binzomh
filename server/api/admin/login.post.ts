import { adminContext, startSession } from '../../cms/auth'
import { clientAddress, limitedJson, sameOrigin, stringValue } from '../../cms/http'
import { tokenHash, verifyPassword } from '../../cms/password'
import { findUser, recordLogin } from '../../cms/admins'

export default defineEventHandler(async (event) => {
  const { db, config } = adminContext(event)
  sameOrigin(event, config.admin.origin)
  const trustProxy = Boolean(config.admin.trustProxy)
  const key = tokenHash(clientAddress(event, trustProxy))
  const now = Date.now()
  db.prepare('DELETE FROM attempts WHERE until<?').run(now)
  const attempt = db.prepare('SELECT count FROM attempts WHERE key=?').get(key) as { count: number } | undefined
  if ((attempt?.count ?? 0) >= 8) {
    setHeader(event, 'Retry-After', 900)
    throw createError({ statusCode: 429, statusMessage: 'Too many attempts. Try again later.' })
  }
  db.prepare('INSERT INTO attempts VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1').run(key, now + 15 * 60 * 1000)
  const body = await limitedJson(event, 4096)
  // The field takes an email address or a username.
  const identifier = stringValue(body.email, 'email', 254).trim().toLowerCase()
  const password = stringValue(body.password, 'password', 1024)
  const user = identifier ? findUser(db, identifier) : undefined
  if (!await verifyPassword(password, user?.password)) {
    recordLogin(event, db, trustProxy, false, user?.email ?? null)
    throw createError({ statusCode: 401, statusMessage: 'Email or password is incorrect' })
  }
  db.prepare('DELETE FROM attempts WHERE key=?').run(key)
  recordLogin(event, db, trustProxy, true, user!.email)
  return { ...startSession(event, user!.email), username: user!.username, role: user!.role }
})
