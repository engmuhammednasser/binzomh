import { randomUUID } from 'node:crypto'
import { requireSession } from '../../cms/auth'
import { limitedJson, invalid, stringValue } from '../../cms/http'
import { audit, readSettings, recipientEmail, settingsView } from '../../cms/enquiry-settings'

interface RecipientRow { id: string, email: string, enabled: number }

/**
 * Add, edit, enable/disable or remove a notification recipient. POST only
 * (the WAF allows it everywhere). Addresses are normalised to lower case and
 * unique; the list is capped by enquiry_settings.max_recipients.
 */
export default defineEventHandler(async (event) => {
  const { db, session } = requireSession(event, true)
  const body = await limitedJson(event, 2048)
  const now = Date.now()
  const find = (id: unknown): RecipientRow => {
    const row = db.prepare('SELECT id, email, enabled FROM notification_recipients WHERE id=?').get(stringValue(id, 'id', 100)) as RecipientRow | undefined
    if (!row) throw createError({ statusCode: 404, statusMessage: 'Recipient not found' })
    return row
  }
  const rejectDuplicate = (email: string, except = '') => {
    if (db.prepare('SELECT 1 FROM notification_recipients WHERE email=? COLLATE NOCASE AND id<>?').get(email, except)) {
      throw createError({ statusCode: 409, statusMessage: 'This address is already a recipient' })
    }
  }
  if (body.action === 'add') {
    const email = recipientEmail(body.email)
    rejectDuplicate(email)
    const { n } = db.prepare('SELECT count(*) AS n FROM notification_recipients').get() as { n: number }
    if (n >= readSettings(db).max_recipients) invalid('Recipient limit reached')
    const id = randomUUID()
    db.prepare('INSERT INTO notification_recipients VALUES(?,?,1,?,?)').run(id, email, now, now)
    audit(db, session.email, 'recipient.add', { id, email })
  }
  else if (body.action === 'update') {
    const row = find(body.id)
    const email = body.email === undefined ? row.email : recipientEmail(body.email)
    if (body.enabled !== undefined && typeof body.enabled !== 'boolean') invalid('Invalid enabled')
    const enabled = body.enabled === undefined ? row.enabled : (body.enabled ? 1 : 0)
    rejectDuplicate(email, row.id)
    db.prepare('UPDATE notification_recipients SET email=?, enabled=?, updated=? WHERE id=?').run(email, enabled, now, row.id)
    audit(db, session.email, 'recipient.update', {
      id: row.id,
      ...(email !== row.email ? { email: { from: row.email, to: email } } : {}),
      ...(enabled !== row.enabled ? { enabled: Boolean(enabled) } : {}),
    })
  }
  else if (body.action === 'remove') {
    const row = find(body.id)
    db.prepare('DELETE FROM notification_recipients WHERE id=?').run(row.id)
    audit(db, session.email, 'recipient.remove', { id: row.id, email: row.email })
  }
  else {
    invalid('Unknown action')
  }
  return settingsView(db, event)
})
