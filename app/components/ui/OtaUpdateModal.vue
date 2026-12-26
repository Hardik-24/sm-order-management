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
      class="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
    >
      <div class="w-full max-w-sm rounded-2xl bg-[#1c1c1c] border border-white/10 text-white shadow-2xl overflow-hidden">
        <div class="p-6 text-center">
          <div class="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#053d77]/30 border border-[#3b82f6]/30">
            <RefreshCw
              class="h-7 w-7 text-[#60a5fa]"
              :class="isDownloading ? 'animate-spin' : ''"
            />
          </div>

          <h3 class="text-lg font-semibold tracking-tight">
            {{ isDownloading ? 'Updating SM Flow...' : 'App Update Available' }}
          </h3>

          <p class="mt-1.5 text-xs text-white/60">
            Version {{ availableUpdate.version }}
          </p>

          <p v-if="availableUpdate.notes && !isDownloading" class="mt-3 text-sm text-white/80 leading-relaxed">
            {{ availableUpdate.notes }}
          </p>

          <!-- Animated download progress -->
          <div v-if="isDownloading" class="mt-5">
            <div class="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                class="h-full rounded-full bg-gradient-to-r from-[#2563eb] to-[#60a5fa] transition-all duration-300 ease-out"
                :style="{ width: `${downloadProgress}%` }"
              />
            </div>
            <p class="mt-2 text-xs font-medium text-[#93c5fd]">
              Downloading update... {{ downloadProgress }}%
            </p>
          </div>

          <p v-if="updateError" class="mt-3 rounded-lg bg-red-500/15 px-3 py-2 text-xs text-red-300">
            {{ updateError }}
          </p>

          <div v-if="!isDownloading" class="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              class="w-full rounded-xl bg-[#2563eb] px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 active:scale-[0.98] transition"
              @click="applyUpdate"
            >
              {{ updateError ? 'Retry Update' : 'Update Now' }}
            </button>

            <button
              v-if="!availableUpdate.mandatory"
              type="button"
              class="w-full rounded-xl bg-white/5 px-4 py-2.5 text-sm font-medium text-white/75 hover:bg-white/10 active:scale-[0.98] transition"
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
  applyUpdate,
  dismissUpdate,
} = useOtaUpdate()
</script>
