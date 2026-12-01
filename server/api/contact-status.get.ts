import { adminContext } from '../cms/auth'
import { formWired, readSettings } from '../cms/enquiry-settings'

/**
 * Whether the public contact form accepts submissions; nothing else is
 * exposed. With the site's own endpoint the dashboard switch decides; any
 * other configured endpoint (a form service) is governed by deployment config.
 */
export default defineEventHandler((event) => {
  setHeader(event, 'Cache-Control', 'no-store')
  const endpoint = useRuntimeConfig(event).public.contactFormEndpoint.trim()
  if (!endpoint) return { enabled: false }
  if (!formWired(event)) return { enabled: true }
  const { db } = adminContext(event)
  return { enabled: Boolean(readSettings(db).form_enabled) }
})
