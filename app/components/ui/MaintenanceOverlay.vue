<script setup lang="ts">
import { computed, ref } from 'vue'
import { Wrench, ShieldAlert, Loader2, Power } from 'lucide-vue-next'

const route = useRoute()
const { user } = useAuth()
const {
  maintenanceEnabled,
  maintenanceMessage,
  isUpdatingMaintenance,
  setMaintenanceState
} = useMaintenanceMode()

const errorMsg = ref('')

const isVisible = computed(() => {
  if (!maintenanceEnabled.value) return false
  // Allow login page so an Admin who is signed out can still sign in to turn maintenance off
  if (route.path === '/login') return false
  return true
})

const isAdmin = computed(() => user.value?.role === 'ADMIN')

const handleTurnOff = async () => {
  errorMsg.value = ''
  try {
    await setMaintenanceState(false)
  } catch (err: any) {
    errorMsg.value = err?.data?.statusMessage || err?.message || 'Failed to turn off maintenance mode'
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="isVisible"
      class="fixed inset-0 z-[9999] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4 select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Application Maintenance"
    >
      <div class="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 p-6 sm:p-8 text-center space-y-5">
        <div class="w-16 h-16 mx-auto rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shadow-xs">
          <Wrench class="w-8 h-8" />
        </div>

        <div class="space-y-2">
          <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-300">
            <ShieldAlert class="w-3.5 h-3.5 text-amber-700" />
            <span>Maintenance Mode</span>
          </span>
          <h2 class="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
            App Under Maintenance
          </h2>
          <p class="text-sm text-slate-600 leading-relaxed">
            {{ maintenanceMessage }}
          </p>
        </div>

        <div class="text-xs text-slate-400 bg-slate-50 border border-slate-200/80 rounded-xl px-4 py-3">
          This screen will automatically resume as soon as maintenance is complete. No refresh needed.
        </div>

        <div v-if="isAdmin" class="pt-2 border-t border-slate-100 space-y-2.5">
          <p v-if="errorMsg" class="text-xs font-semibold text-rose-600">
            {{ errorMsg }}
          </p>
          <button
            type="button"
            @click="handleTurnOff"
            :disabled="isUpdatingMaintenance"
            class="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-bold shadow-md flex items-center justify-center gap-2 transition-all active:scale-[0.99] cursor-pointer"
          >
            <Loader2 v-if="isUpdatingMaintenance" class="w-4 h-4 animate-spin" />
            <Power v-else class="w-4 h-4" />
            <span>{{ isUpdatingMaintenance ? 'Resuming App...' : 'Turn Off Maintenance Mode' }}</span>
          </button>
          <p class="text-[11px] text-slate-400">
            Visible only to Admin — unlocks the app for all users immediately.
          </p>
        </div>
      </div>
    </div>
  </Teleport>
</template>
