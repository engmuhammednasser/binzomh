import type { EnquirySettingsView } from '~~/types/cms'

/**
 * Enquiry settings: whether the public form is open, whether email
 * notifications are on, and who receives them. Every change goes to the
 * server, which validates it, records it in the audit table and returns the
 * full settings, so the screen always shows what is actually stored.
 */
export function useAdminEnquirySettings() {
  const settings = useState<EnquirySettingsView | null>('cms-enquiry-settings', () => null)
  const busy = useState('cms-enquiry-settings-busy', () => false)
  const error = useState('cms-enquiry-settings-error', () => '')
  const notice = useState('cms-enquiry-settings-notice', () => '')
  const { session, base } = useAdminSession()
  const request = useRequestFetch()
  const { t } = useI18n()

  async function refresh() {
    try {
      settings.value = await request<EnquirySettingsView>(`${base}/api/admin/enquiry-settings`)
      error.value = ''
    }
    catch {
      error.value = t('admin.enquirySettings.errors.load')
    }
  }

  function describe(cause: unknown) {
    const { statusCode, statusMessage } = (cause as { data?: { statusCode?: number, statusMessage?: string } }).data ?? {}
    if (statusCode === 409) return t('admin.enquirySettings.errors.duplicate')
    if (statusCode === 429) return t('admin.enquirySettings.errors.tooMany')
    if (statusCode === 404) return t('admin.enquirySettings.errors.notFound')
    if (statusCode === 422 && statusMessage === 'Recipient limit reached') return t('admin.enquirySettings.errors.limit')
    if (statusCode === 422 && statusMessage === 'Invalid email') return t('admin.enquirySettings.errors.invalidEmail')
    return t('admin.enquirySettings.errors.generic')
  }

  async function post(path: string, body: Record<string, unknown>, success: string) {
    if (busy.value) return false
    busy.value = true
    error.value = ''
    notice.value = ''
    try {
      settings.value = await $fetch<EnquirySettingsView>(`${base}${path}`, { method: 'POST', headers: { 'x-csrf-token': session.value?.csrf || '' }, body })
      notice.value = success
      return true
    }
    catch (cause) {
      error.value = describe(cause)
      if ((cause as { data?: { statusCode?: number } }).data?.statusCode === 404) await refresh()
      return false
    }
    finally { busy.value = false }
  }

  const n = t
  return {
    settings, busy, error, notice, refresh,
    setForm: (value: boolean) => post('/api/admin/enquiry-settings', { formEnabled: value }, n('admin.enquirySettings.notices.saved')),
    setNotify: (value: boolean) => post('/api/admin/enquiry-settings', { notifyEnabled: value }, n('admin.enquirySettings.notices.saved')),
    add: (email: string) => post('/api/admin/enquiry-recipients', { action: 'add', email }, n('admin.enquirySettings.notices.added')),
    update: (id: string, patch: { email?: string, enabled?: boolean }) => post('/api/admin/enquiry-recipients', { action: 'update', id, ...patch }, n('admin.enquirySettings.notices.updated')),
    remove: (id: string) => post('/api/admin/enquiry-recipients', { action: 'remove', id }, n('admin.enquirySettings.notices.removed')),
    test: (id: string, email: string) => post('/api/admin/enquiry-test', { recipientId: id }, n('admin.enquirySettings.notices.testQueued', { email })),
  }
}
