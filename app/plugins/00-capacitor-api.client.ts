// Routes relative /api/* requests to Vercel when running inside a local Capacitor bundle
export default defineNuxtPlugin(() => {
  if (typeof window === 'undefined') return

  const config = useRuntimeConfig()
  const apiBase = String(config.public.capacitorApiBase || '').replace(/\/+$/, '')
  if (!apiBase) return

  const isLocalOrigin =
    window.location.hostname === 'localhost' ||
    window.location.protocol === 'capacitor:' ||
    window.location.protocol === 'ionic:'

  if (!isLocalOrigin) return

  const originalFetch = window.fetch.bind(window)
  const localOrigin = window.location.origin

  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    let urlStr = ''
    if (typeof input === 'string') {
      urlStr = input
    } else if (input instanceof URL) {
      urlStr = input.toString()
    } else if (input instanceof Request) {
      urlStr = input.url
    }

    let rewrittenUrl = urlStr
    if (urlStr.startsWith('/api/')) {
      rewrittenUrl = `${apiBase}${urlStr}`
    } else if (urlStr.startsWith(`${localOrigin}/api/`)) {
      rewrittenUrl = `${apiBase}${urlStr.slice(localOrigin.length)}`
    }

    if (rewrittenUrl !== urlStr) {
      const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined))
      try {
        const token = localStorage.getItem('sm_flow_auth_token')
        if (token && !headers.has('Authorization')) {
          headers.set('Authorization', `Bearer ${token}`)
        }
        const deviceId = localStorage.getItem('sm_flow_hw_device_id')
        if (deviceId && !headers.has('x-device-id')) {
          headers.set('x-device-id', deviceId)
        }
      } catch {
        // Ignore storage errors
      }

      const nextInit: RequestInit = {
        ...init,
        headers,
        credentials: init?.credentials || 'include',
      }

      if (input instanceof Request) {
        return originalFetch(new Request(rewrittenUrl, input), nextInit)
      }
      return originalFetch(rewrittenUrl, nextInit)
    }

    return originalFetch(input, init)
  }
})
