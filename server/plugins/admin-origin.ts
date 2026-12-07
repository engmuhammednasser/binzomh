/**
 * In production the dashboard's Origin check must compare against a fixed
 * origin, never the request's own Host header: refuse to start without one.
 */
export default defineNitroPlugin(() => {
  const { admin } = useRuntimeConfig()
  if (process.env.NODE_ENV === 'production' && admin.enabled && !admin.origin)
    throw new Error('NUXT_ADMIN_ORIGIN must be set when the dashboard is enabled in production')
})
