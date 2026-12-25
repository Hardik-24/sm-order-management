import { defineEventHandler, readBody } from 'h3'
import { requireRole } from '~~/server/utils/auth'
import { getPrisma } from '~~/server/utils/prisma'
import { broadcastRealtimeEvent } from '~~/server/utils/realtimeBroadcast'
import { DEFAULT_MAINTENANCE_MESSAGE, setMaintenanceStateCache } from '~~/server/utils/maintenance'

export default defineEventHandler(async (event) => {
  requireRole(event, ['ADMIN'])

  const body = await readBody<{ enabled?: boolean; message?: string }>(event)
  const enabled = Boolean(body?.enabled)
  const message = (body?.message || '').trim() || DEFAULT_MAINTENANCE_MESSAGE

  const p = getPrisma()
  await Promise.all([
    p.systemSetting.upsert({
      where: { key: 'app_maintenance_enabled' },
      update: { value: enabled ? 'true' : 'false' },
      create: { key: 'app_maintenance_enabled', value: enabled ? 'true' : 'false' }
    }),
    p.systemSetting.upsert({
      where: { key: 'app_maintenance_message' },
      update: { value: message },
      create: { key: 'app_maintenance_message', value: message }
    })
  ])

  setMaintenanceStateCache(enabled, message)

  await broadcastRealtimeEvent('sm_orders_realtime', 'MAINTENANCE_CHANGE', {
    enabled,
    message
  })

  return { enabled, message }
})
