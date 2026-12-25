import { defineEventHandler, createError } from 'h3'
import { getMaintenanceState } from '~~/server/utils/maintenance'

const EXEMPT_PREFIXES = [
  '/api/auth/',
  '/api/system/maintenance',
  '/api/admin/maintenance'
]

export default defineEventHandler(async (event) => {
  const path = event.path || ''
  if (!path.startsWith('/api/')) return

  if (EXEMPT_PREFIXES.some((prefix) => path.startsWith(prefix))) {
    return
  }

  const state = await getMaintenanceState()
  if (state.enabled) {
    throw createError({
      statusCode: 503,
      statusMessage: state.message,
      data: {
        code: 'MAINTENANCE_MODE',
        message: state.message
      }
    })
  }
})
