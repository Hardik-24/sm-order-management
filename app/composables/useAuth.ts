// Auth composable for client-side auth state management
import type { SessionUser, UserRole } from '~/types'

export const useAuth = () => {
  const config = useRuntimeConfig()
  const isCapacitorLocal = import.meta.client && Boolean(config.public.capacitorApiBase)

  const getPreferences = (): any | null => {
    if (typeof window === 'undefined') return null
    return (window as any).Capacitor?.Plugins?.Preferences || null
  }

  const persistSessionCache = (token: string, sessionUser: SessionUser) => {
    if (!import.meta.client) return
    const serialized = JSON.stringify(sessionUser)
    try {
      localStorage.setItem('sm_flow_auth_token', token)
      localStorage.setItem('sm_flow_auth_user', serialized)
    } catch {}
    const prefs = getPreferences()
    if (prefs?.set) {
      void prefs.set({ key: 'sm_flow_auth_token', value: token }).catch(() => {})
      void prefs.set({ key: 'sm_flow_auth_user', value: serialized }).catch(() => {})
    }
  }

  const clearSessionCache = () => {
    if (!import.meta.client) return
    try {
      localStorage.removeItem('sm_flow_auth_token')
      localStorage.removeItem('sm_flow_auth_user')
    } catch {}
    const prefs = getPreferences()
    if (prefs?.remove) {
      void prefs.remove({ key: 'sm_flow_auth_token' }).catch(() => {})
      void prefs.remove({ key: 'sm_flow_auth_user' }).catch(() => {})
    }
  }

  const user = useState<SessionUser | null>('auth_user', () => {
    if (isCapacitorLocal) {
      try {
        const hasToken = Boolean(localStorage.getItem('sm_flow_auth_token'))
        const cached = localStorage.getItem('sm_flow_auth_user')
        if (hasToken && cached) {
          return JSON.parse(cached) as SessionUser
        }
      } catch {}
    }
    return null
  })
  const isLoggedIn = computed(() => !!user.value)

  /** Login with email, password, and hardware device payload */
  async function login(email: string, password: string, device?: any): Promise<{ success: boolean; error?: string; code?: string; deviceId?: string; statusCode?: number }> {
    try {
      const data = await $fetch<{ user: SessionUser; token?: string }>('/api/auth/login', {
        method: 'POST',
        body: { email, password, device },
      })
      if (import.meta.client && data.token) {
        persistSessionCache(data.token, data.user)
      }
      user.value = data.user
      if (import.meta.client) {
        try {
          localStorage.setItem('sm_flow_auth_user', JSON.stringify(data.user))
        } catch {}
      }
      return { success: true }
    } catch (err: any) {
      const errData = err.data || {}
      const nested = errData.data || {}
      const isForbidden = err.statusCode === 403 || errData.statusCode === 403
      const code = nested.code || errData.code || (isForbidden ? 'DEVICE_NOT_APPROVED' : undefined)
      const deviceId = nested.deviceId || errData.deviceId || device?.id
      const message = nested.message || errData.message || errData.statusMessage || err.statusMessage || (typeof err.message === 'string' && !err.message.startsWith('[POST]') ? err.message : null) || 'Device authorization required to sign in.'

      return {
        success: false,
        error: message,
        code,
        deviceId,
        statusCode: err.statusCode || errData.statusCode
      }
    }
  }

  /** Logout and clear session */
  async function logout() {
    try {
      await $fetch('/api/auth/logout', { method: 'POST' })
    } catch {
      // ignore
    }
    clearSessionCache()
    user.value = null
    navigateTo('/login')
  }

  /** Fetch current session from server */
  async function fetchUser() {
    if (isCapacitorLocal && import.meta.client) {
      try {
        if (!localStorage.getItem('sm_flow_auth_token')) {
          const prefs = getPreferences()
          if (prefs?.get) {
            const [tokRes, usrRes] = await Promise.all([
              prefs.get({ key: 'sm_flow_auth_token' }).catch(() => null),
              prefs.get({ key: 'sm_flow_auth_user' }).catch(() => null),
            ])
            if (tokRes?.value) {
              localStorage.setItem('sm_flow_auth_token', tokRes.value)
              if (usrRes?.value) {
                localStorage.setItem('sm_flow_auth_user', usrRes.value)
                if (!user.value) user.value = JSON.parse(usrRes.value) as SessionUser
              }
            }
          }
        }
      } catch {}
    }
    try {
      const reqHeaders = useRequestHeaders(['cookie'])
      const data = await $fetch<{ user: SessionUser }>('/api/auth/me', {
        headers: reqHeaders.cookie ? { cookie: reqHeaders.cookie } : undefined
      })
      user.value = data.user
      if (import.meta.client) {
        try {
          localStorage.setItem('sm_flow_auth_user', JSON.stringify(data.user))
        } catch {}
      }
    } catch (err: any) {
      const status = err?.statusCode || err?.status || err?.response?.status
      // Only clear session on explicit 401/403 authorization rejections.
      // Temporary network drops or offline transitions preserve in-memory user to prevent breaking UI.
      if (status === 401 || status === 403) {
        clearSessionCache()
        user.value = null
        if (import.meta.client) {
          try {
            const route = useRoute()
            if (route.path.startsWith('/dashboard') || route.path.startsWith('/driver')) {
              navigateTo(`/login?redirect=${encodeURIComponent(route.fullPath)}`)
            }
          } catch {}
        }
      } else if (!user.value) {
        if (import.meta.client) {
      try {
        localStorage.removeItem('sm_flow_auth_token')
        localStorage.removeItem('sm_flow_auth_user')
      } catch {}
    }
    user.value = null
      }
    }
  }

  /** Check if user has one of the allowed roles */
  function hasRole(...roles: UserRole[]): boolean {
    if (!user.value) return false
    return roles.includes(user.value.role)
  }

  /** Check if current user can access a specific page key */
  function canAccessPage(pageKey: string): boolean {
    return userCanAccessPage(user.value, pageKey)
  }

  /** Check if current user can access a route path */
  function canAccessRoute(path: string): boolean {
    return userCanAccessRoute(user.value, path)
  }

  /** Reactive action permissions for buttons and operations */
  const actionPermissions = computed(() => getEffectiveActionPermissions(user.value))
  const canEditOrders = computed(() => user.value?.role === 'ADMIN' || actionPermissions.value.canEditOrders)
  const canEditOrderStatus = computed(() => user.value?.role === 'ADMIN' || actionPermissions.value.canEditOrderStatus)
  const canCancelOrders = computed(() => user.value?.role === 'ADMIN' || actionPermissions.value.canCancelOrders)
  const canEditCustomers = computed(() => user.value?.role === 'ADMIN' || actionPermissions.value.canEditCustomers)
  const canEditProducts = computed(() => user.value?.role === 'ADMIN' || actionPermissions.value.canEditProducts)
  const canLinkBusyData = computed(() => user.value?.role === 'ADMIN' || actionPermissions.value.canLinkBusyData)
  const canEditConvertedQuotationOrders = computed(() => user.value?.role === 'ADMIN' || Boolean(actionPermissions.value.canEditConvertedQuotationOrders))
  const canManageBatches = computed(() => user.value?.role === 'ADMIN' || Boolean(actionPermissions.value.canManageBatches))
  const canDownloadPartyLedger = computed(() => user.value?.role === 'ADMIN' || Boolean(actionPermissions.value.canDownloadPartyLedger))
  const canPostBusyToTally = computed(() => user.value?.role === 'ADMIN' || Boolean(actionPermissions.value.canPostBusyToTally))
  const canViewAdminCustomers = computed(() => user.value?.role === 'ADMIN' || Boolean(actionPermissions.value.canViewAdminCustomers))

  return {
    user,
    isLoggedIn,
    login,
    logout,
    fetchUser,
    hasRole,
    canAccessPage,
    canAccessRoute,
    actionPermissions,
    canEditOrders,
    canEditOrderStatus,
    canCancelOrders,
    canEditCustomers,
    canEditProducts,
    canLinkBusyData,
    canEditConvertedQuotationOrders,
    canManageBatches,
    canDownloadPartyLedger,
    canPostBusyToTally,
    canViewAdminCustomers,
  }
}

