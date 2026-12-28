export default defineNuxtPlugin(() => {
  if (typeof window === 'undefined') return

  const { reportRequestStart, reportRequestEnd, runDiagnostics, initGlobalListeners } = useNetworkDiagnostics()

  // Initialize online / offline browser window listeners
  initGlobalListeners()

  // Global fetch interceptor to monitor our own /api/ requests across the app
  const originalFetch = window.fetch
  const config = useRuntimeConfig()
  const apiBase = String(config.public.capacitorApiBase || '').replace(/\/+$/, '')

  window.fetch = async function (...args) {
    const url = typeof args[0] === 'string' ? args[0] : (args[0] as Request)?.url || ''
    const isOurApi =
      url.startsWith('/api/') ||
      url.startsWith(`${window.location.origin}/api/`) ||
      (apiBase ? url.startsWith(`${apiBase}/api/`) : false)

    // Ignore external URLs and internal health probes to prevent false alerts or recursion
    const shouldMonitor =
      isOurApi &&
      !url.includes('/api/health')

    if (shouldMonitor) {
      reportRequestStart()
    }

    try {
      const response = await originalFetch.apply(this, args)

      // If server returned 502 Bad Gateway, 503 Service Unavailable, or 504 Gateway Timeout
      if (shouldMonitor && [502, 503, 504].includes(response.status)) {
        runDiagnostics()
      }

      return response
    } catch (err: any) {
      // Ignore intentionally aborted/cancelled requests (e.g. fast typing or navigation)
      if (shouldMonitor && err?.name !== 'AbortError') {
        runDiagnostics()
      }
      throw err
    } finally {
      if (shouldMonitor) {
        reportRequestEnd()
      }
    }
  }
})
