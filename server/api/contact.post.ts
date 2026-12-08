import { createHash, randomUUID } from 'node:crypto'
import { adminContext } from '../cms/auth'
import { clientAddress, limitedJson, sameOrigin, invalid } from '../cms/http'
import { allowHit, seenRecently } from '../cms/throttle'
import { formWired, MAIL_ADDRESS, readSettings } from '../cms/enquiry-settings'
import { validateEmail, validatePhone } from '#shared/utils/contact-validation'
import { findBrand } from '../../content/brands'
import type { Enquiry } from '../../types/cms'

/**
 * Public website enquiry. Stores the enquiry in the same table the dashboard's
 * Enquiries inbox reads, and queues an email notification in the outbox; the
 * mailer (binzomah-enquiry-notify) sends it separately, so an email failure
 * never loses an enquiry. Replies { ok: true }, the contract the form expects.
 *
 * Layers: exact Origin (same-site form only) → per-client, per-day and
 * site-wide (hourly and daily) rate limits → 16 KiB JSON → honeypot → strict validation →
 * duplicate suppression. Only fields listed here are stored.
 */
const MINUTE = 60 * 1000
const LIMITS = {
  clientBurst: { limit: 5, window: 10 * MINUTE },
  clientDaily: { limit: 20, window: 24 * 60 * MINUTE },
  site: { limit: 300, window: 60 * MINUTE },
  // Total per day across all clients: bounds database and backup growth
  // under a distributed flood (normal traffic is a handful a day).
  siteDaily: { limit: 500, window: 24 * 60 * MINUTE },
}
const LENGTHS = { name: 150, email: 254, company: 200, mobile: 32, message: 5000 }

function text(value: unknown, field: keyof typeof LENGTHS, { multiline = false, required = true } = {}): string {
  if (value === undefined || value === null) value = ''
  if (typeof value !== 'string') invalid(`Invalid ${field}`)
  const trimmed = (value as string).trim()
  if (required && !trimmed) invalid(`Missing ${field}`)
  if ([...trimmed].length > LENGTHS[field]) invalid(`${field} is too long`)
  // Single-line fields can end up in email headers: no CR/LF/tab, no other
  // control characters anywhere (including Unicode line/paragraph separators).
  const allowedInText = new Set([0x09, 0x0A, 0x0D])
  for (const char of trimmed) {
    const code = char.codePointAt(0)!
    const control = code < 0x20 || code === 0x7F || code === 0x2028 || code === 0x2029
    if (control && !(multiline && allowedInText.has(code))) invalid(`Invalid characters in ${field}`)
  }
  return trimmed
}

export default defineEventHandler(async (event) => {
  const { db, config } = adminContext(event)
  // Open only when the server is wired to this endpoint
  // (NUXT_PUBLIC_CONTACT_FORM_ENDPOINT=/api/contact, one-time deployment
  // setting) AND an editor has switched the form on in the dashboard.
  if (!formWired(event) || !readSettings(db).form_enabled) throw createError({ statusCode: 404 })
  sameOrigin(event, config.admin.origin)
  const client = clientAddress(event, Boolean(config.admin.trustProxy))
  const now = Date.now()
  const limited = !allowHit(db, `contact:client:${client}`, LIMITS.clientBurst.limit, LIMITS.clientBurst.window, now)
    || !allowHit(db, `contact:client-day:${client}`, LIMITS.clientDaily.limit, LIMITS.clientDaily.window, now)
    || !allowHit(db, 'contact:site', LIMITS.site.limit, LIMITS.site.window, now)
    || !allowHit(db, 'contact:site-day', LIMITS.siteDaily.limit, LIMITS.siteDaily.window, now)
  if (limited) {
    setHeader(event, 'Retry-After', 600)
    throw createError({ statusCode: 429, statusMessage: 'Too many enquiries. Please try again later.' })
  }

  const body = await limitedJson(event, 16 * 1024)
  // Honeypot: invisible to people, filled by form-filling bots. Answer as if
  // accepted so the bot learns nothing, but store nothing.
  if (typeof body._gotcha === 'string' && body._gotcha.trim()) return { ok: true }

  const name = text(body.name, 'name')
  const email = text(body.email, 'email')
  if (validateEmail(email) || !MAIL_ADDRESS.test(email)) invalid('Invalid email')
  const company = text(body.company, 'company')
  const mobile = text(body.mobile, 'mobile')
  if (validatePhone(mobile)) invalid('Invalid mobile number')
  const message = text(body.message, 'message', { multiline: true, required: false })
  const brandSlug = typeof body.brand === 'string' ? body.brand.trim() : ''
  if (brandSlug && !findBrand(brandSlug)) invalid('Unknown brand')
  const locale = body.locale === 'ar' ? 'ar' : 'en'

  // A double click, a retried request or a resubmitted page should not create
  // a second enquiry or a second email: same sender + content within 10 min.
  const fingerprint = createHash('sha256').update(JSON.stringify([email.toLowerCase(), name, company, mobile, brandSlug, message])).digest('hex')
  if (seenRecently(db, `contact:dup:${fingerprint}`, 10 * MINUTE, now)) return { ok: true }

  const enquiry: Enquiry = {
    id: randomUUID(), name, email, company, mobile, message, locale, source: 'website',
    receivedAt: new Date(now).toISOString(), status: 'new',
    ...(brandSlug ? { brand: brandSlug } : {}),
  }
  db.exec('BEGIN IMMEDIATE')
  try {
    db.prepare('INSERT INTO enquiries VALUES(?,?)').run(enquiry.id, JSON.stringify(enquiry))
    // Email is secondary: one queued message per enabled recipient, with the
    // address captured now. No recipients or notifications off = none queued;
    // the enquiry is stored either way. Recipients never come from the request.
    if (readSettings(db).notify_enabled) {
      const recipients = db.prepare('SELECT id, email FROM notification_recipients WHERE enabled=1 ORDER BY created').all() as { id: string, email: string }[]
      const queue = db.prepare('INSERT INTO notification_deliveries(id, kind, enquiry_id, recipient_id, recipient, state, next_attempt, created, updated) VALUES(?, \'enquiry\', ?, ?, ?, \'pending\', ?, ?, ?)')
      for (const recipient of recipients) queue.run(randomUUID(), enquiry.id, recipient.id, recipient.email, now, now, now)
    }
    db.exec('COMMIT')
  }
  catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  return { ok: true }
})
