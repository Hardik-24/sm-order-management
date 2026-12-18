// Server-side middleware to enforce DB-backed device & session revocation across serverless instances.
// Uses a short TTL cache so repeated API calls don't hit Postgres on every request.
import { defineEventHandler, getCookie, getHeader } from 'h3'
import { prisma } from '~~/server/utils/prisma'
import { verifyToken } from '~~/server/utils/auth'

const CACHE_TTL_MS = 15_000

interface CachedDeviceState {
  isApproved: boolean
  isBlocked: boolean
  expiresAt: number
}

interface CachedGlobalSettings {
  lockdownOff: boolean
  minValidIat: number | null
  exemptDeviceId: string | null
  expiresAt: number
}

const deviceStateCache = new Map<string, CachedDeviceState>()
let globalSettingsCache: CachedGlobalSettings | null = null

export function invalidateDeviceCache(deviceId: string) {
  if (deviceId) {
    deviceStateCache.delete(deviceId.trim())
  }
}

async function getGlobalSettings(): Promise<CachedGlobalSettings> {
  const now = Date.now()
  if (globalSettingsCache && now < globalSettingsCache.expiresAt) {
    return globalSettingsCache
  }

  const settings = await prisma.systemSetting.findMany({
    where: {
      key: { in: ['hardware_device_lockdown', 'session_min_valid_iat', 'session_exempt_device_id'] }
    }
  })

  const map = new Map(settings.map((s) => [s.key, s.value]))
  const minIatRaw = map.get('session_min_valid_iat')
  const parsedMinIat = minIatRaw ? parseInt(minIatRaw, 10) : NaN

  globalSettingsCache = {
    lockdownOff: map.get('hardware_device_lockdown') === 'OFF',
    minValidIat: Number.isFinite(parsedMinIat) ? parsedMinIat : null,
    exemptDeviceId: map.get('session_exempt_device_id') || null,
    expiresAt: now + CACHE_TTL_MS
  }

  return globalSettingsCache
}

async function getDeviceState(deviceId: string): Promise<CachedDeviceState | null> {
  const now = Date.now()
  const cached = deviceStateCache.get(deviceId)
  if (cached && now < cached.expiresAt) {
    return cached
  }

  const dev = await prisma.trustedDevice.findUnique({
    where: { deviceId },
    select: { isApproved: true, isBlocked: true }
  })

  if (!dev) {
    deviceStateCache.delete(deviceId)
    return null
  }

  const state: CachedDeviceState = {
    isApproved: dev.isApproved,
    isBlocked: dev.isBlocked,
    expiresAt: now + CACHE_TTL_MS
  }
  deviceStateCache.set(deviceId, state)
  return state
}

const SKIP_PATHS = new Set([
  '/api/health',
  '/api/auth/login',
  '/api/auth/logout',
  '/api/auth/sync-device'
])

export default defineEventHandler(async (event) => {
  const path = event.path || ''
  if (!path.startsWith('/api/') || SKIP_PATHS.has(path.split('?')[0])) {
    return
  }

  let token = getCookie(event, 'auth_token')
  if (!token) {
    const authHeader = getHeader(event, 'Authorization')
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.split(' ')[1]
    }
  }
  if (!token) {
    return
  }

  const decoded = verifyToken(token) as (ReturnType<typeof verifyToken> & { iat?: number }) | null
  if (!decoded) {
    return
  }

  const rawDeviceId = getCookie(event, 'sm_flow_hw_device_id') || getHeader(event, 'x-device-id')
  const deviceId = rawDeviceId ? rawDeviceId.trim() : ''

  try {
    const settings = await getGlobalSettings()

    // 1. Check global session invalidation cutoff (force logout all non-exempt devices)
    if (
      settings.minValidIat &&
      decoded.iat &&
      decoded.iat < settings.minValidIat &&
      (!settings.exemptDeviceId || deviceId !== settings.exemptDeviceId)
    ) {
      event.context.authRevoked = true
      return
    }

    // 2. Check DB-backed device revocation / block status
    if (!settings.lockdownOff && deviceId) {
      const devState = await getDeviceState(deviceId)
      if (devState && (devState.isBlocked || !devState.isApproved)) {
        event.context.authRevoked = true
      }
    }
  } catch (err) {
    // Fail open to JWT + in-memory checks on transient DB errors so live traffic isn't disrupted
    console.warn('[auth-revocation] DB check skipped due to error:', err)
  }
})
