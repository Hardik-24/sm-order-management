// Auth middleware - protects /dashboard and /driver routes
export default defineNuxtRouteMiddleware(async (to) => {
  const { user, fetchUser } = useAuth()
  const config = useRuntimeConfig()
  const isCapacitorLocal = import.meta.client && Boolean(config.public.capacitorApiBase)

  // In local APK bundle mode, render immediately from cached session and verify in background
  if (isCapacitorLocal) {
    if (user.value) {
      void fetchUser()
    } else {
      let hasToken = false
      try {
        hasToken = Boolean(localStorage.getItem('sm_flow_auth_token'))
      } catch {}
      if (hasToken) {
        await fetchUser()
      }
    }
  } else {
    // Always verify live session from server on protected routes
    if (to.path.startsWith('/dashboard') || to.path.startsWith('/driver')) {
      await fetchUser()
      if (!user.value) {
        return navigateTo(`/login?redirect=${encodeURIComponent(to.fullPath)}`)
      }
    }

    // If we don't have user data yet, try to fetch from server
    if (!user.value) {
      await fetchUser()
    }
  }

  if ((to.path.startsWith('/dashboard') || to.path.startsWith('/driver')) && !user.value) {
    return navigateTo(`/login?redirect=${encodeURIComponent(to.fullPath)}`)
  }

  // If already logged in and visiting login, redirect to appropriate portal
  if (to.path === '/login' && user.value) {
    if (user.value.role === 'DELIVERY') {
      return navigateTo('/driver')
    }
    return navigateTo('/dashboard')
  }

  // Root path '/' handling: bypass old landing page, go directly to dashboard if logged in or login screen
  if (to.path === '/') {
    if (user.value) {
      if (user.value.role === 'DELIVERY') {
        return navigateTo('/driver', { replace: true })
      }
      return navigateTo('/dashboard', { replace: true })
    }
    return navigateTo('/login', { replace: true })
  }

  // Only protect dashboard and driver routes
  if (!to.path.startsWith('/dashboard') && !to.path.startsWith('/driver')) return

  // If still no user, redirect to login
  if (!user.value) {
    return navigateTo(`/login?redirect=${encodeURIComponent(to.fullPath)}`)
  }

  // Delivery drivers trying to access office dashboard are routed directly to mobile driver portal
  if (to.path.startsWith('/dashboard') && user.value.role === 'DELIVERY') {
    return navigateTo('/driver')
  }
})
