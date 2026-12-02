import { requireSession } from '../../cms/auth'
import { limitedJson, invalid } from '../../cms/http'
import { audit, readSettings, settingsView } from '../../cms/enquiry-settings'

/** Turn the public form and/or email notifications on or off. Booleans only. */
export default defineEventHandler(async (event) => {
  const { db, session } = requireSession(event, true)
  const body = await limitedJson(event, 1024)
  const changes: Record<string, number> = {}
  for (const [key, column] of [['formEnabled', 'form_enabled'], ['notifyEnabled', 'notify_enabled']] as const) {
    if (body[key] === undefined) continue
    if (typeof body[key] !== 'boolean') invalid(`Invalid ${key}`)
    changes[column] = body[key] ? 1 : 0
  }
  if (!Object.keys(changes).length) invalid('Nothing to change')
  const before = readSettings(db) as unknown as Record<string, number>
  // Column names come from the fixed list above, never from the request.
  const assignments = Object.keys(changes).map(column => `${column}=?`).join(', ')
  db.prepare(`UPDATE enquiry_settings SET ${assignments}, updated=? WHERE id=1`).run(...Object.values(changes), Date.now())
  audit(db, session.email, 'settings', Object.fromEntries(Object.entries(changes).map(([column, to]) => [column, { from: before[column], to }])))
  return settingsView(db, event)
})
