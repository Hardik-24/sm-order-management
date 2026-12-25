export const DEFAULT_MAINTENANCE_MESSAGE = 'App is under maintenance. Will resume shortly.'

export function useMaintenanceMode() {
  const maintenanceEnabled = useState<boolean>('app_maintenance_enabled', () => false)
  const maintenanceMessage = useState<string>('app_maintenance_message', () => DEFAULT_MAINTENANCE_MESSAGE)
  const isUpdatingMaintenance = useState<boolean>('app_maintenance_updating', () => false)

  const applyMaintenanceState = (enabled: boolean, message?: string) => {
    maintenanceEnabled.value = Boolean(enabled)
    if (message !== undefined) {
      maintenanceMessage.value = (message || '').trim() || DEFAULT_MAINTENANCE_MESSAGE
    }
  }

  const fetchMaintenanceState = async () => {
    try {
      const res = await $fetch<{ enabled: boolean; message: string }>('/api/system/maintenance', {
        query: { _t: Date.now() }
      })
      if (res && typeof res.enabled === 'boolean') {
        applyMaintenanceState(res.enabled, res.message)
      }
    } catch {
      // Non-blocking: keep current state if network/DB is momentarily unreachable
    }
  }

  const setMaintenanceState = async (enabled: boolean, message?: string) => {
    isUpdatingMaintenance.value = true
    try {
      const res = await $fetch<{ enabled: boolean; message: string }>('/api/admin/maintenance', {
        method: 'POST',
        body: {
          enabled,
          message: message !== undefined ? message : maintenanceMessage.value
        }
      })
      applyMaintenanceState(res.enabled, res.message)

      if (typeof window !== 'undefined') {
        const { notifyChange } = useRealtimeSync()
        notifyChange({
          type: 'MAINTENANCE_CHANGE',
          enabled: res.enabled,
          message: res.message
        })
      }
      return res
    } finally {
      isUpdatingMaintenance.value = false
    }
  }

  return {
    maintenanceEnabled,
    maintenanceMessage,
    isUpdatingMaintenance,
    applyMaintenanceState,
    fetchMaintenanceState,
    setMaintenanceState
  }
}
