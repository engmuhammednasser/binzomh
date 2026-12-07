import type { AdminUsersView } from '~~/types/cms'

/**
 * Dashboard accounts and the sign-in log (owners only). Every change goes to
 * the server, which validates it and returns the whole view.
 */
export function useAdminUsers() {
  const view = useState<AdminUsersView | null>('cms-users', () => null)
  const busy = useState('cms-users-busy', () => false)
  const error = useState('cms-users-error', () => '')
  const notice = useState('cms-users-notice', () => '')
  const { session, base } = useAdminSession()
  const request = useRequestFetch()
  const { t } = useI18n()

  async function refresh() {
    try {
      view.value = await request<AdminUsersView>(`${base}/api/admin/users`)
      error.value = ''
    }
    catch (cause) {
      const status = (cause as { data?: { statusCode?: number } }).data?.statusCode
      error.value = status === 403 ? t('admin.users.errors.ownersOnly') : t('admin.users.errors.load')
    }
  }

  function describe(cause: unknown) {
    const { statusCode, statusMessage } = (cause as { data?: { statusCode?: number, statusMessage?: string } }).data ?? {}
    const known: Record<string, string> = {
      'Email taken': 'emailTaken',
      'Username taken': 'usernameTaken',
      'Invalid email': 'invalidEmail',
      'Invalid username': 'invalidUsername',
      'Password too short': 'passwordShort',
      'Account limit reached': 'limit',
      'Cannot remove yourself': 'self',
    }
    if (statusMessage && known[statusMessage]) return t(`admin.users.errors.${known[statusMessage]}`)
    if (statusCode === 403) return t('admin.users.errors.ownersOnly')
    return t('admin.users.errors.generic')
  }

  async function post(body: Record<string, unknown>, success: string) {
    if (busy.value) return false
    busy.value = true
    error.value = ''
    notice.value = ''
    try {
      view.value = await $fetch<AdminUsersView>(`${base}/api/admin/users`, { method: 'POST', headers: { 'x-csrf-token': session.value?.csrf || '' }, body })
      notice.value = success
      return true
    }
    catch (cause) {
      error.value = describe(cause)
      return false
    }
    finally { busy.value = false }
  }

  return {
    view, busy, error, notice, refresh,
    add: (account: { email: string, username: string, password: string, role: 'owner' | 'editor' }) =>
      post({ action: 'add', ...account }, t('admin.users.notices.added', { name: account.username })),
    rename: (email: string, username: string) => post({ action: 'username', email, username }, t('admin.users.notices.renamed', { name: username })),
    unlock: (email: string) => post({ action: 'unlock', email }, t('admin.users.notices.unlocked', { email })),
    remove: (email: string) => post({ action: 'remove', email }, t('admin.users.notices.removed', { email })),
  }
}
