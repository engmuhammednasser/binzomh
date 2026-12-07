import { adminContext, startSession } from '../../cms/auth'
import { limitedJson, sameOrigin, stringValue } from '../../cms/http'
import { tokenHash, verifyPassword } from '../../cms/password'
import { allowHit } from '../../cms/throttle'
import { findUser, isLocked, lockIfRepeated, loginAddress, recordLogin } from '../../cms/admins'

const tooMany = () => createError({ statusCode: 429, statusMessage: 'Too many attempts. Try again later.' })
/** Site-wide sign-in attempts per minute: caps scrypt work under a distributed flood. */
const SITE_LIMIT = 60

/**
 * Limits, and every attempt is logged (see the Admins page):
 * - site-wide: SITE_LIMIT attempts a minute;
 * - per address: 8 tries in 15 minutes, then 15 minutes blocked;
 * - per account and address: 5 wrong passwords in 15 minutes lock the account
 *   for that address for 15 minutes. A locked account answers exactly like a
 *   wrong password (same message and work), so the lock is not revealed.
 */
export default defineEventHandler(async (event) => {
  const { db, config } = adminContext(event)
  sameOrigin(event, config.admin.origin)
  const trustProxy = Boolean(config.admin.trustProxy)
  const ip = loginAddress(event, trustProxy)
  const key = tokenHash(ip)
  const now = Date.now()
  if (!allowHit(db, 'login:site', SITE_LIMIT, 60_000, now)) {
    setHeader(event, 'Retry-After', 60)
    throw tooMany()
  }
  db.prepare('DELETE FROM attempts WHERE until<?').run(now)
  const attempt = db.prepare('SELECT count FROM attempts WHERE key=?').get(key) as { count: number } | undefined
  if ((attempt?.count ?? 0) >= 8) {
    recordLogin(event, db, trustProxy, 'ip-limit', null)
    setHeader(event, 'Retry-After', 900)
    throw tooMany()
  }
  db.prepare('INSERT INTO attempts VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1').run(key, now + 15 * 60 * 1000)
  const body = await limitedJson(event, 4096)
  // The field takes an email address or a username.
  const identifier = stringValue(body.email, 'email', 254).trim().toLowerCase()
  const password = stringValue(body.password, 'password', 1024)
  const user = identifier ? findUser(db, identifier) : undefined
  const locked = Boolean(user && isLocked(db, user.email, ip, now))
  // Always do the scrypt work, so a lock costs the same time as a wrong password.
  const valid = await verifyPassword(password, user?.password)
  if (locked || !valid) {
    recordLogin(event, db, trustProxy, locked ? 'locked' : 'password', user?.email ?? null)
    if (user && !locked) lockIfRepeated(db, user.email, ip)
    throw createError({ statusCode: 401, statusMessage: 'Email or password is incorrect' })
  }
  db.prepare('DELETE FROM attempts WHERE key=?').run(key)
  recordLogin(event, db, trustProxy, 'ok', user!.email)
  return { ...startSession(event, user!.email), username: user!.username, role: user!.role }
})
