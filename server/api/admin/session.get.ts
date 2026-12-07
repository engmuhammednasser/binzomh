import { requireSession } from '../../cms/auth'
import { userByEmail } from '../../cms/admins'

export default defineEventHandler((event) => {
  const { db, session } = requireSession(event)
  const user = userByEmail(db, session.email)
  return { email: session.email, csrf: session.csrf, username: user?.username ?? null, role: user?.role ?? 'editor' }
})
