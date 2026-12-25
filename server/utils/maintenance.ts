import { getPrisma } from '~~/server/utils/prisma'

export const DEFAULT_MAINTENANCE_MESSAGE = 'App is under maintenance. Will resume shortly.'
const CACHE_TTL_MS = 15_000

export interface MaintenanceState {
  enabled: boolean
  message: string
}

let cachedState: (MaintenanceState & { expiresAt: number }) | null = null

export function setMaintenanceStateCache(enabled: boolean, message?: string) {
  cachedState = {
    enabled,
    message: (message || '').trim() || DEFAULT_MAINTENANCE_MESSAGE,
    expiresAt: Date.now() + CACHE_TTL_MS
  }
}

export function invalidateMaintenanceCache() {
  cachedState = null
}

export async function getMaintenanceState(): Promise<MaintenanceState> {
  const now = Date.now()
  if (cachedState && now < cachedState.expiresAt) {
    return {
      enabled: cachedState.enabled,
      message: cachedState.message
    }
  }

  try {
    const p = getPrisma()
    const rows = await p.systemSetting.findMany({
      where: {
        key: { in: ['app_maintenance_enabled', 'app_maintenance_message'] }
      }
    })
    const map = new Map(rows.map((r) => [r.key, r.value]))
    const enabled = map.get('app_maintenance_enabled') === 'true'
    const message = (map.get('app_maintenance_message') || '').trim() || DEFAULT_MAINTENANCE_MESSAGE

    cachedState = {
      enabled,
      message,
      expiresAt: now + CACHE_TTL_MS
    }

    return { enabled, message }
  } catch {
    // If DB is temporarily unreachable (e.g., during pg_restore), preserve last known state
    if (cachedState) {
      return {
        enabled: cachedState.enabled,
        message: cachedState.message
      }
    }
    return {
      enabled: false,
      message: DEFAULT_MAINTENANCE_MESSAGE
    }
  }
}
