import { randomUUID } from 'node:crypto'
import { requireSession } from '../../cms/auth'
import { limitedJson, stringValue } from '../../cms/http'
import { allowHit } from '../../cms/throttle'
import { audit, settingsView } from '../../cms/enquiry-settings'

/**
 * Queue a test notification to ONE configured recipient, chosen by id: an
 * address cannot be supplied. Works while notifications are off, so a
 * recipient can be verified before switching them on. Rate limited per editor
 * and per site.
 */
export default defineEventHandler(async (event) => {
  const { db, session } = requireSession(event, true)
  const body = await limitedJson(event, 512)
  const recipient = db.prepare('SELECT id, email FROM notification_recipients WHERE id=?').get(stringValue(body.recipientId, 'recipientId', 100)) as { id: string, email: string } | undefined
  if (!recipient) throw createError({ statusCode: 404, statusMessage: 'Recipient not found' })
  const now = Date.now()
  if (!allowHit(db, `notify-test:user:${session.email}`, 3, 10 * 60 * 1000, now) || !allowHit(db, 'notify-test:site', 10, 24 * 3600 * 1000, now)) {
    setHeader(event, 'Retry-After', 600)
    throw createError({ statusCode: 429, statusMessage: 'Too many test emails. Try again later.' })
  }
  const id = randomUUID()
  db.prepare('INSERT INTO notification_deliveries(id, kind, enquiry_id, recipient_id, recipient, state, next_attempt, created, updated) VALUES(?, \'test\', NULL, ?, ?, \'pending\', ?, ?, ?)')
    .run(id, recipient.id, recipient.email, now, now, now)
  audit(db, session.email, 'recipient.test', { id: recipient.id, delivery: id })
  return settingsView(db, event)
})
