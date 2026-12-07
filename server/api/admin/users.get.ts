import { requireOwner } from '../../cms/admins'
import { adminUsersView } from '../../cms/admin-users'

export default defineEventHandler((event) => {
  const { db } = requireOwner(event)
  return adminUsersView(db)
})
