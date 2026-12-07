import type { DatabaseSync } from 'node:sqlite'
import type { AdminUsersView } from '../../types/cms'

interface UserRow { email: string, username: string | null, role: 'owner' | 'editor', created: number, lastLogin: number | null }
interface LoginRow { id: number, at: number, ok: number, email: string | null, username: string | null, ip: string, agent: string }

/** Every account with its last successful sign-in, and the latest sign-in attempts. */
export function adminUsersView(db: DatabaseSync): AdminUsersView {
  const users = db.prepare(`
    SELECT u.email, u.username, u.role, u.created,
      (SELECT max(at) FROM logins l WHERE l.email = u.email AND l.ok = 1) AS lastLogin
    FROM users u ORDER BY u.role = 'owner' DESC, u.created, u.email`).all() as unknown as UserRow[]
  const logins = db.prepare(`
    SELECT l.id, l.at, l.ok, l.email, u.username, l.ip, l.agent
    FROM logins l LEFT JOIN users u ON u.email = l.email
    ORDER BY l.at DESC, l.id DESC LIMIT 200`).all() as unknown as LoginRow[]
  const iso = (ms: number | null) => (ms ? new Date(ms).toISOString() : null)
  return {
    users: users.map(user => ({ ...user, created: iso(user.created), lastLogin: iso(user.lastLogin) })),
    logins: logins.map(login => ({ ...login, ok: login.ok === 1, at: new Date(login.at).toISOString() })),
  }
}
