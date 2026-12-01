import { requireSession } from '../../cms/auth'
import { settingsView } from '../../cms/enquiry-settings'

export default defineEventHandler((event) => {
  const { db } = requireSession(event)
  return settingsView(db, event)
})
