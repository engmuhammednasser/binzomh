import { sendContactEnquiry } from '~/utils/contact-request'

export function useContactSubmission() {
  const config = useRuntimeConfig()
  const { locale } = useI18n()
  const endpoint = computed(() => config.public.contactFormEndpoint.trim())
  const status = ref<'idle' | 'sending' | 'sent' | 'failed'>('idle')
  let controller: AbortController | undefined
  let disposed = false

  // The site's own endpoint can be switched on and off from the dashboard, so
  // ask the server (resolved during SSR, carried in the payload). An external
  // form service, or no endpoint at all, needs no request.
  const sameOrigin = endpoint.value.startsWith('/') && !endpoint.value.startsWith('//')
  const base = config.app.baseURL.replace(/\/$/, '')
  const { data: remote } = useAsyncData('contact-form-status', () => sameOrigin
    ? $fetch<{ enabled: boolean }>(`${base}/api/contact-status`).catch(() => ({ enabled: false }))
    : Promise.resolve({ enabled: Boolean(endpoint.value) }), { default: () => ({ enabled: false }) })
  const available = computed(() => Boolean(endpoint.value) && Boolean(remote.value?.enabled))

  onScopeDispose(() => {
    disposed = true
    controller?.abort()
  })

  async function submit(form: HTMLFormElement): Promise<boolean> {
    if (!available.value || status.value === 'sending') return false
    const data = new FormData(form)
    // The page language, so the team can see which version of the form was used.
    data.set('locale', locale.value)
    status.value = 'sending'
    controller = new AbortController()
    const timeout = setTimeout(() => controller?.abort(), 15000)
    try {
      await sendContactEnquiry(endpoint.value, data, config.public.contactFormSuccessField, controller.signal)
      if (disposed) return false
      status.value = 'sent'
      return true
    }
    catch {
      if (!disposed) status.value = 'failed'
      return false
    }
    finally {
      clearTimeout(timeout)
      controller = undefined
    }
  }

  function clearResult() {
    if (status.value !== 'sending') status.value = 'idle'
  }

  return { endpoint, available, status: readonly(status), submit, clearResult }
}
