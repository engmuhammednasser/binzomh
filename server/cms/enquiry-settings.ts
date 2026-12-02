import type { DatabaseSync } from 'node:sqlite'
import type { H3Event } from 'h3'
import { validateEmail } from '#shared/utils/contact-validation'
import { invalid } from './http'
import type { DeliveryView, EnquirySettingsView, RecipientView } from '../../types/cms'

/** Strict address syntax for anything that may end up in a mail header. */
export const MAIL_ADDRESS = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/

export interface SettingsRow { form_enabled: number, notify_enabled: number, max_recipients: number, updated: number }

export function readSettings(db: DatabaseSync): SettingsRow {
  return db.prepare('SELECT form_enabled, notify_enabled, max_recipients, updated FROM enquiry_settings WHERE id=1').get() as unknown as SettingsRow
}

/** The public endpoint works only when the server is wired to it AND an editor enabled it. */
export function formWired(event: H3Event): boolean {
  const config = useRuntimeConfig(event)
  return config.public.contactFormEndpoint.trim() === `${config.app.baseURL.replace(/\/$/, '')}/api/contact`
}

export function recipientEmail(value: unknown): string {
  if (typeof value !== 'string') invalid('Invalid email')
  const email = (value as string).trim().toLowerCase()
  if (email.length > 254 || validateEmail(email) || !MAIL_ADDRESS.test(email)) invalid('Invalid email')
  return email
}

export function audit(db: DatabaseSync, actor: string, action: string, detail: Record<string, unknown>) {
  db.prepare('INSERT INTO settings_audit(at, actor, action, detail) VALUES(?,?,?,?)').run(Date.now(), actor, action, JSON.stringify(detail))
}

interface DeliveryRow {
  id: string
  kind: 'enquiry' | 'test'
  recipient: string
  state: DeliveryView['state']
  attempts: number
  manual_retries: number
  last_attempt: number | null
  accepted_at: number | null
  error: string | null
  created: number
}
const MAX_MANUAL_RETRIES = 3
const iso = (ms: number | null) => (ms ? new Date(ms).toISOString() : null)

export function deliveryView(row: DeliveryRow): DeliveryView {
  return {
    id: row.id, kind: row.kind, recipient: row.recipient, state: row.state, attempts: row.attempts,
    lastAttempt: iso(row.last_attempt), acceptedAt: iso(row.accepted_at), created: iso(row.created)!,
    error: row.error, retryable: row.state === 'failed' && row.manual_retries < MAX_MANUAL_RETRIES,
  }
}
export const DELIVERY_COLUMNS = 'id, kind, recipient, state, attempts, manual_retries, last_attempt, accepted_at, error, created'
export { MAX_MANUAL_RETRIES }

export function settingsView(db: DatabaseSync, event: H3Event): EnquirySettingsView {
  const settings = readSettings(db)
  const recipients = db.prepare('SELECT id, email, enabled FROM notification_recipients ORDER BY created').all() as unknown as { id: string, email: string, enabled: number }[]
  const latest = db.prepare(`SELECT ${DELIVERY_COLUMNS} FROM notification_deliveries WHERE recipient_id=? ORDER BY created DESC LIMIT 1`)
  const views: RecipientView[] = recipients.map((row) => {
    const last = latest.get(row.id) as unknown as DeliveryRow | undefined
    return { id: row.id, email: row.email, enabled: Boolean(row.enabled), last: last ? deliveryView(last) : null }
  })
  const lastAny = db.prepare(`SELECT ${DELIVERY_COLUMNS} FROM notification_deliveries ORDER BY created DESC LIMIT 1`).get() as unknown as DeliveryRow | undefined
  const counts = db.prepare('SELECT state, count(*) AS n FROM notification_deliveries WHERE created > ? GROUP BY state').all(Date.now() - 7 * 24 * 3600 * 1000) as unknown as { state: DeliveryView['state'], n: number }[]
  return {
    formWired: formWired(event),
    formEnabled: Boolean(settings.form_enabled),
    notifyEnabled: Boolean(settings.notify_enabled),
    maxRecipients: settings.max_recipients,
    recipients: views,
    latest: lastAny ? deliveryView(lastAny) : null,
    lastWeek: Object.fromEntries(counts.map(c => [c.state, c.n])),
  }
}
