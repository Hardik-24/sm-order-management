<template>
  <NuxtLoadingIndicator color="#1b3b5f" :height="3" />
  <NetworkStatusBanner />
  <MaintenanceOverlay />
  <Snackbar />
  <OtaUpdateModal />
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
  <SpeedInsights />
</template>

<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { SpeedInsights } from '@vercel/speed-insights/vue'
import Snackbar from '~/components/ui/Snackbar.vue'
import OtaUpdateModal from '~/components/ui/OtaUpdateModal.vue'
import NetworkStatusBanner from '~/components/ui/NetworkStatusBanner.vue'
import MaintenanceOverlay from '~/components/ui/MaintenanceOverlay.vue'
import { useNetworkDiagnostics } from '~/composables/useNetworkDiagnostics'

const { initGlobalListeners, reportRequestStart, reportRequestEnd } = useNetworkDiagnostics()
const { fetchMaintenanceState, applyMaintenanceState } = useMaintenanceMode()
const { onOrderSync } = useRealtimeSync()
let unsubscribeMaintenanceSync: (() => void) | null = null

onMounted(() => {
  // Initialize global online/offline and reachability listeners
  initGlobalListeners()

  // Initialize and subscribe to live Maintenance Mode updates
  fetchMaintenanceState()
  unsubscribeMaintenanceSync = onOrderSync((event) => {
    if (event?.type === 'MAINTENANCE_CHANGE' || event?.event === 'MAINTENANCE_CHANGE') {
      applyMaintenanceState(Boolean(event.enabled), event.message)
    } else if (event?.type === 'WAKEUP_SYNC') {
      fetchMaintenanceState()
    }
  })

  const nuxtApp = useNuxtApp()
  nuxtApp.hook('page:start', () => reportRequestStart())
  nuxtApp.hook('page:finish', () => reportRequestEnd())
  nuxtApp.hook('page:loading:start', () => reportRequestStart())
  nuxtApp.hook('page:loading:end', () => reportRequestEnd())

  // Graceful scroll indicator that only reveals when tab bar is touched or actively scrolled
  let timer: any = null
  window.addEventListener('scroll', (e) => {
    const target = e.target as HTMLElement
    if (target && target.classList && target.classList.contains('tab-scroll-container')) {
      target.classList.add('is-scrolling')
      clearTimeout(timer)
      timer = setTimeout(() => {
        target.classList.remove('is-scrolling')
      }, 700)
    }
  }, true)
})

onUnmounted(() => {
  if (unsubscribeMaintenanceSync) {
    unsubscribeMaintenanceSync()
    unsubscribeMaintenanceSync = null
  }
})
</script>
