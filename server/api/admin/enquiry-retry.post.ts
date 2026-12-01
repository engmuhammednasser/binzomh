import { requireSession } from '../../cms/auth'
import { limitedJson, stringValue } from '../../cms/http'
import { allowHit } from '../../cms/throttle'
import { audit, DELIVERY_COLUMNS, deliveryView, MAX_MANUAL_RETRIES } from '../../cms/enquiry-settings'

/**
 * Re-queue ONE failed notification to its original (snapshot) recipient.
 * Only failed rows qualify, so an accepted message is never re-sent; each row
 * allows a bounded number of manual retries; rate limited per editor.
 */
export default defineEventHandler(async (event) => {
  const { db, session } = requireSession(event, true)
  const body = await limitedJson(event, 512)
  const id = stringValue(body.deliveryId, 'deliveryId', 100)
  const now = Date.now()
  if (!allowHit(db, `notify-retry:user:${session.email}`, 10, 60 * 60 * 1000, now)) {
    setHeader(event, 'Retry-After', 600)
    throw createError({ statusCode: 429, statusMessage: 'Too many retries. Try again later.' })
  }
  const result = db.prepare('UPDATE notification_deliveries SET state=\'retrying\', round_attempts=0, manual_retries=manual_retries+1, next_attempt=?, error=NULL, updated=? WHERE id=? AND state=\'failed\' AND manual_retries<?')
    .run(now, now, id, MAX_MANUAL_RETRIES)
  if (!result.changes) throw createError({ statusCode: 409, statusMessage: 'Only failed notifications can be retried' })
  audit(db, session.email, 'delivery.retry', { delivery: id })
  return deliveryView(db.prepare(`SELECT ${DELIVERY_COLUMNS} FROM notification_deliveries WHERE id=?`).get(id) as never)
})
