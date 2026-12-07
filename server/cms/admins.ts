import type { DatabaseSync } from 'node:sqlite'
import { createError, getHeader, type H3Event } from 'h3'
import { requireSession } from './auth'
import { clientAddress, invalid } from './http'

export type AdminRole = 'owner' | 'editor'
export interface AdminUserRow { email: string, username: string | null, role: AdminRole, created: number }

const USERNAME = /^[a-z0-9][a-z0-9._-]{2,31}$/i
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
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

export function recordLogin(event: H3Event, db: DatabaseSync, trustProxy: boolean, ok: boolean, email: string | null) {
  const now = Date.now()
  const agent = (getHeader(event, 'user-agent') || '').slice(0, 300)
  db.prepare('INSERT INTO logins(at, ok, email, ip, agent) VALUES(?,?,?,?,?)').run(now, ok ? 1 : 0, email, clientAddress(event, trustProxy).slice(0, 64), agent)
  db.prepare('DELETE FROM logins WHERE at<?').run(now - LOGIN_RETENTION)
}
