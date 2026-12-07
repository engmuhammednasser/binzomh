import type { DatabaseSync } from 'node:sqlite'
import { createError, getHeader, type H3Event } from 'h3'
import { requireSession } from './auth'
import { clientAddress, invalid } from './http'

export type AdminRole = 'owner' | 'editor'
export interface AdminUserRow { email: string, username: string | null, role: AdminRole, created: number }

const USERNAME = /^[a-z0-9][a-z0-9._-]{2,31}$/i
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
/** Wrong passwords for one account from one address within LOCK_WINDOW that lock it there for LOCK_TIME. */
export const LOCK_AFTER = 5
export const LOCK_WINDOW = 15 * 60 * 1000
export const LOCK_TIME = 15 * 60 * 1000
export type LoginOutcome = 'ok' | 'password' | 'ip-limit' | 'locked'
/** Sign-in records older than this are dropped. */
const LOGIN_RETENTION = 180 * 24 * 3600 * 1000

export function usernameValue(value: unknown) {
  const username = typeof value === 'string' ? value.trim() : ''
  if (!USERNAME.test(username)) invalid('Invalid username')
  return username
}
export function emailValue(value: unknown) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (email.length > 254 || !EMAIL.test(email)) invalid('Invalid email')
  return email
}

/** The account behind an email or a username, as typed on the sign-in form. */
export function findUser(db: DatabaseSync, identifier: string) {
  const column = identifier.includes('@') ? 'email' : 'username'
  return db.prepare(`SELECT email, username, role, password FROM users WHERE ${column}=? COLLATE NOCASE`).get(identifier) as (AdminUserRow & { password: string }) | undefined
}
export function userByEmail(db: DatabaseSync, email: string) {
  return db.prepare('SELECT email, username, role, created FROM users WHERE email=?').get(email) as AdminUserRow | undefined
}

/** Managing accounts and reading the sign-in log is for owners only. */
export function requireOwner(event: H3Event, mutation = false) {
  const context = requireSession(event, mutation)
  if (userByEmail(context.db, context.session.email)?.role !== 'owner') throw createError({ statusCode: 403, statusMessage: 'Owners only' })
  return context
}

export const loginAddress = (event: H3Event, trustProxy: boolean) => clientAddress(event, trustProxy).slice(0, 64)

export function recordLogin(event: H3Event, db: DatabaseSync, trustProxy: boolean, outcome: LoginOutcome, email: string | null) {
  const now = Date.now()
  const ip = loginAddress(event, trustProxy)
  // A blocked address is logged once per window, so a flood cannot fill the log.
  if (outcome === 'ip-limit' && db.prepare(`SELECT 1 FROM logins WHERE ip=? AND reason='ip-limit' AND at>?`).get(ip, now - LOCK_WINDOW)) return
  const agent = (getHeader(event, 'user-agent') || '').slice(0, 300)
  db.prepare('INSERT INTO logins(at, ok, email, ip, agent, reason) VALUES(?,?,?,?,?,?)').run(now, outcome === 'ok' ? 1 : 0, email, ip, agent, outcome === 'ok' ? '' : outcome)
  db.prepare('DELETE FROM logins WHERE at<?').run(now - LOGIN_RETENTION)
}

/** Whether this account is locked for this client address. */
export function isLocked(db: DatabaseSync, email: string, ip: string, now = Date.now()) {
  db.prepare('DELETE FROM account_locks WHERE until<=?').run(now)
  return Boolean(db.prepare('SELECT 1 FROM account_locks WHERE email=? AND ip=?').get(email, ip))
}

/**
 * After a wrong password: lock the account for this address once it has
 * LOCK_AFTER wrong passwords from it in LOCK_WINDOW. Locking per account AND
 * address means a stranger who knows a username cannot lock the real admin
 * out. Failures before the last success or the last owner unlock (stored in
 * users.locked_until) do not count.
 */
export function lockIfRepeated(db: DatabaseSync, email: string, ip: string) {
  const now = Date.now()
  const row = db.prepare(`SELECT u.locked_until AS unlockedAt, (SELECT max(at) FROM logins WHERE email=u.email AND ok=1) AS lastOk FROM users u WHERE u.email=?`).get(email) as { unlockedAt: number, lastOk: number | null } | undefined
  if (!row) return
  const since = Math.max(now - LOCK_WINDOW, row.unlockedAt, row.lastOk ?? 0)
  const { n } = db.prepare(`SELECT count(*) AS n FROM logins WHERE email=? AND ip=? AND reason='password' AND at>?`).get(email, ip, since) as { n: number }
  if (n >= LOCK_AFTER) db.prepare('INSERT INTO account_locks VALUES(?,?,?) ON CONFLICT(email, ip) DO UPDATE SET until=excluded.until').run(email, ip, now + LOCK_TIME)
}
