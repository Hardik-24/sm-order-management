import { defineEventHandler } from 'h3'
import { getMaintenanceState } from '~~/server/utils/maintenance'

export default defineEventHandler(async () => {
  return await getMaintenanceState()
})
