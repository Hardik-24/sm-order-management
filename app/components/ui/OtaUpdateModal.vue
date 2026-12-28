<template>
  <Transition
    enter-active-class="transition duration-200 ease-out"
    enter-from-class="opacity-0"
    enter-to-class="opacity-100"
    leave-active-class="transition duration-150 ease-in"
    leave-from-class="opacity-100"
    leave-to-class="opacity-0"
  >
    <div
      v-if="isModalVisible && availableUpdate"
      class="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/45 backdrop-blur-sm p-4"
    >
      <div class="w-full max-w-sm rounded-2xl bg-white border border-slate-200 text-slate-900 shadow-2xl overflow-hidden">
        <div class="p-6 text-center">
          <div class="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#053d77]/10 border border-[#053d77]/20">
            <RefreshCw
              class="h-7 w-7 text-[#053d77]"
              :class="isDownloading ? 'animate-spin' : ''"
            />
          </div>

          <h3 class="text-lg font-semibold tracking-tight text-slate-900">
            {{ isDownloading ? 'Updating SM Flow...' : (requiresApkUpdate ? 'New APK Install Required' : 'App Update Available') }}
          </h3>

          <p class="mt-1 text-xs font-medium text-slate-500">
            Version {{ availableUpdate.version }}
          </p>

          <div v-if="updatesBehindCount > 1 && !isDownloading" class="mt-2 flex justify-center">
            <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
              {{ updatesBehindCount }} updates behind
            </span>
          </div>

          <p v-if="requiresApkUpdate" class="mt-3 text-sm text-slate-600 leading-relaxed">
            This update includes native Android changes and requires installing the latest APK.
          </p>
          <p v-else-if="availableUpdate.notes && !isDownloading" class="mt-3 text-sm text-slate-600 leading-relaxed">
            {{ availableUpdate.notes }}
          </p>

          <!-- Animated download progress -->
          <div v-if="isDownloading" class="mt-5">
            <div class="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 border border-slate-200/80">
              <div
                class="h-full rounded-full bg-gradient-to-r from-[#053d77] to-[#2563eb] transition-all duration-300 ease-out"
                :style="{ width: `${downloadProgress}%` }"
              />
            </div>
            <p class="mt-2 text-xs font-semibold text-[#053d77]">
              Downloading update... {{ downloadProgress }}%
            </p>
          </div>

          <p v-if="updateError" class="mt-3 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
            {{ updateError }}
          </p>

          <div v-if="!isDownloading" class="mt-6 flex flex-col gap-2.5">
            <a
              v-if="requiresApkUpdate"
              :href="availableUpdate.apkUrl || 'https://github.com/Hardik-24/sm-order-management/releases/download/latest-apk/SM-Flow.apk'"
              target="_blank"
              rel="noopener noreferrer"
              class="w-full rounded-xl bg-[#053d77] hover:bg-[#042f5c] px-4 py-3 text-sm font-semibold text-white shadow-md shadow-[#053d77]/20 active:scale-[0.98] transition text-center block"
            >
              Download New APK
            </a>
            <button
              v-else
              type="button"
              class="w-full rounded-xl bg-[#053d77] hover:bg-[#042f5c] px-4 py-3 text-sm font-semibold text-white shadow-md shadow-[#053d77]/20 active:scale-[0.98] transition"
              @click="applyUpdate"
            >
              {{ updateError ? 'Retry Update' : 'Update Now' }}
            </button>

            <button
              v-if="!availableUpdate.mandatory"
              type="button"
              class="w-full rounded-xl bg-slate-100 hover:bg-slate-200/80 px-4 py-2.5 text-sm font-medium text-slate-700 active:scale-[0.98] transition"
              @click="dismissUpdate"
            >
              Later
            </button>
          </div>
        </div>
      </div>
    </div>
  </Transition>
</template>

<script setup lang="ts">
import { RefreshCw } from 'lucide-vue-next'

const {
  availableUpdate,
  isModalVisible,
  isDownloading,
  downloadProgress,
  updateError,
  requiresApkUpdate,
  updatesBehindCount,
  applyUpdate,
  dismissUpdate,
} = useOtaUpdate()
</script>
