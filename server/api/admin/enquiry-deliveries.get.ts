import { requireSession } from '../../cms/auth'
import { stringValue } from '../../cms/http'
import { DELIVERY_COLUMNS, deliveryView } from '../../cms/enquiry-settings'

/** Notification history of one enquiry (safe fields only). */
export default defineEventHandler((event) => {
  const { db } = requireSession(event)
  const enquiry = stringValue(getQuery(event).enquiry, 'enquiry', 100)
  const rows = db.prepare(`SELECT ${DELIVERY_COLUMNS} FROM notification_deliveries WHERE enquiry_id=? ORDER BY created, recipient`).all(enquiry)
  return rows.map(row => deliveryView(row as never))
})
