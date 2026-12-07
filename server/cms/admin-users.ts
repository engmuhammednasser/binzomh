import type { DatabaseSync } from 'node:sqlite'
import type { AdminUsersView } from '../../types/cms'

interface UserRow { email: string, username: string | null, role: 'owner' | 'editor', created: number, lockedUntil: number | null, lastLogin: number | null, failures: number }
interface LoginRow { id: number, at: number, ok: number, reason: string, email: string | null, username: string | null, ip: string, agent: string }

const DAY = 24 * 3600 * 1000

/**
 * Every account (last successful sign-in, failures in the last 24 hours,
 * lock), the latest sign-in attempts, the latest failed ones, and a summary
 * of failures in the last 24 hours.
 */
export function adminUsersView(db: DatabaseSync): AdminUsersView {
  const now = Date.now()
  const users = db.prepare(`
    SELECT u.email, u.username, u.role, u.created, (SELECT max(until) FROM account_locks k WHERE k.email = u.email) AS lockedUntil,
      (SELECT max(at) FROM logins l WHERE l.email = u.email AND l.ok = 1) AS lastLogin,
      (SELECT count(*) FROM logins l WHERE l.email = u.email AND l.ok = 0 AND l.at > ?) AS failures
    FROM users u ORDER BY u.role = 'owner' DESC, u.created, u.email`).all(now - DAY) as unknown as UserRow[]
  const select = `SELECT l.id, l.at, l.ok, l.reason, l.email, u.username, l.ip, l.agent
    FROM logins l LEFT JOIN users u ON u.email = l.email`
  const logins = db.prepare(`${select} ORDER BY l.at DESC, l.id DESC LIMIT 200`).all() as unknown as LoginRow[]
  const failures = db.prepare(`${select} WHERE l.ok = 0 ORDER BY l.at DESC, l.id DESC LIMIT 200`).all() as unknown as LoginRow[]
  const summary = db.prepare('SELECT count(*) AS failed, count(DISTINCT ip) AS addresses FROM logins WHERE ok = 0 AND at > ?').get(now - DAY) as { failed: number, addresses: number }
  const iso = (ms: number | null) => (ms ? new Date(ms).toISOString() : null)
  const login = (row: LoginRow) => ({ ...row, ok: row.ok === 1, reason: (row.reason || null) as AdminUsersView['logins'][number]['reason'], at: new Date(row.at).toISOString() })
  return {
    users: users.map(({ lockedUntil, ...user }) => ({ ...user, created: iso(user.created), lastLogin: iso(user.lastLogin), lockedUntil: (lockedUntil ?? 0) > now ? iso(lockedUntil) : null })),
    logins: logins.map(login),
    failures: failures.map(login),
    summary: { ...summary, locked: users.filter(user => (user.lockedUntil ?? 0) > now).length },
  }
}
