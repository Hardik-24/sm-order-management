<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-[900] flex items-center justify-center bg-black/50 md:backdrop-blur-xs p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:p-4"
      @click.self="$emit('close')"
    >
      <div class="w-full max-w-2xl bg-white border border-gray-200 rounded-xl shadow-2xl text-gray-900 flex flex-col max-h-[90dvh] sm:max-h-[85vh] overflow-hidden">
        <!-- Header -->
        <div class="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-gray-200 bg-white shrink-0">
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="p-1.5 rounded-lg bg-sky-50 text-sky-600 border border-sky-100 shrink-0">
              <Info class="w-4 h-4" />
            </div>
            <div class="min-w-0">
              <h2 class="text-sm sm:text-base font-semibold text-gray-900 truncate">Suggestions &amp; Changes</h2>
              <p class="text-[11px] sm:text-xs text-gray-500 truncate">Post ideas or required changes for the OMS</p>
            </div>
          </div>
          <button
            @click="$emit('close')"
            class="p-1.5 rounded-md text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors shrink-0 cursor-pointer"
            title="Close"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <!-- Tabs -->
        <div class="flex items-center gap-1.5 sm:gap-2 px-4 sm:px-6 pt-3 pb-2.5 border-b border-gray-200 bg-gray-50/70 shrink-0 flex-wrap">
          <button
            v-for="tab in tabs"
            :key="tab.key"
            @click="activeTab = tab.key"
            class="px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5"
            :class="activeTab === tab.key
              ? 'bg-[#182d47] text-white shadow-sm'
              : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200/70'"
          >
            <span>{{ tab.label }}</span>
            <span
              class="px-1.5 py-0.5 rounded-full text-[10px] leading-none"
              :class="activeTab === tab.key ? 'bg-white/20 text-white' : 'bg-gray-200 text-gray-600'"
            >
              {{ tab.count }}
            </span>
          </button>
        </div>

        <!-- Add New Suggestion Form -->
        <form @submit.prevent="submitSuggestion" class="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-gray-200 bg-gray-50 shrink-0">
          <div class="flex flex-col gap-2.5">
            <textarea
              v-model="newContent"
              rows="2"
              placeholder="Describe a change or suggestion for the OMS..."
              class="w-full rounded-lg bg-white border border-gray-300 px-3.5 py-2.5 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 resize-none"
              :disabled="submitting"
            />
            <div class="flex items-center justify-between">
              <span v-if="errorMsg" class="text-xs text-red-600">{{ errorMsg }}</span>
              <span v-else class="text-[11px] text-gray-500">Posting as {{ userName }}</span>
              <button
                type="submit"
                :disabled="submitting || !newContent.trim()"
                class="px-3.5 py-1.5 rounded-md text-xs font-medium bg-[#182d47] hover:bg-[#1e3a5f] disabled:opacity-40 disabled:cursor-not-allowed text-white transition-colors flex items-center gap-1.5"
              >
                <Plus class="w-3.5 h-3.5" />
                <span>{{ submitting ? 'Posting...' : 'Add Suggestion' }}</span>
              </button>
            </div>
          </div>
        </form>

        <!-- Suggestions List -->
        <div class="flex-1 overflow-y-auto px-4 sm:px-6 py-3.5 sm:py-4 space-y-3 bg-white">
          <div v-if="loading" class="py-10 text-center text-sm text-gray-500">
            Loading suggestions...
          </div>

          <div v-else-if="filteredSuggestions.length === 0" class="py-10 text-center text-sm text-gray-400">
            No {{ activeTab === 'ALL' ? '' : activeTab.toLowerCase() + ' ' }}suggestions yet.
          </div>

          <div
            v-else
            v-for="item in filteredSuggestions"
            :key="item.id"
            class="rounded-lg bg-gray-50 border border-gray-200 p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4 transition-colors hover:border-gray-300"
          >
            <div class="flex-1 min-w-0">
              <p class="text-sm text-gray-800 whitespace-pre-wrap break-words leading-relaxed">
                {{ item.content }}
              </p>
              <div class="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-gray-500">
                <span class="font-medium text-gray-700">{{ item.createdByName || 'Team Member' }}</span>
                <span>•</span>
                <span>{{ formatDate(item.createdAt) }}</span>
                <span>•</span>
                <span
                  class="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide"
                  :class="item.status === 'IMPLEMENTED'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-amber-50 text-amber-700 border border-amber-200'"
                >
                  {{ item.status === 'IMPLEMENTED' ? 'Implemented' : 'Pending' }}
                </span>
              </div>
            </div>

            <div class="flex items-center justify-end gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-gray-200/70">
              <button
                @click="toggleStatus(item)"
                :disabled="updatingId === item.id || deletingId === item.id"
                class="px-3 py-1.5 rounded-md text-xs font-medium border transition-colors disabled:opacity-50"
                :class="item.status === 'IMPLEMENTED'
                  ? 'bg-white hover:bg-gray-100 text-gray-700 border-gray-300'
                  : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'"
              >
                {{ item.status === 'IMPLEMENTED' ? 'Mark as pending' : 'Mark as implemented' }}
              </button>

              <button
                @click="deleteSuggestion(item)"
                :disabled="deletingId === item.id || updatingId === item.id"
                class="p-1.5 rounded-md text-gray-400 hover:text-red-600 hover:bg-red-50 border border-transparent hover:border-red-200 transition-colors disabled:opacity-50"
                title="Delete suggestion"
              >
                <Trash2 class="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { Info, X, Plus, Trash2 } from 'lucide-vue-next'

interface OmsSuggestion {
  id: string
  content: string
  status: 'PENDING' | 'IMPLEMENTED'
  createdById: string | null
  createdByName: string | null
  createdAt: string
  updatedAt: string
}

const props = defineProps<{
  open: boolean
  userId?: string | null
  userName?: string | null
}>()

defineEmits<{
  (e: 'close'): void
}>()

const suggestions = ref<OmsSuggestion[]>([])
const loading = ref(false)
const submitting = ref(false)
const updatingId = ref<string | null>(null)
const deletingId = ref<string | null>(null)
const newContent = ref('')
const errorMsg = ref('')
const activeTab = ref<'ALL' | 'PENDING' | 'IMPLEMENTED'>('ALL')

const userName = computed(() => props.userName || 'Team Member')

const tabs = computed(() => [
  { key: 'ALL' as const, label: 'All', count: suggestions.value.length },
  { key: 'PENDING' as const, label: 'Pending', count: suggestions.value.filter(s => s.status === 'PENDING').length },
  { key: 'IMPLEMENTED' as const, label: 'Implemented', count: suggestions.value.filter(s => s.status === 'IMPLEMENTED').length },
])

const filteredSuggestions = computed(() => {
  if (activeTab.value === 'ALL') return suggestions.value
  return suggestions.value.filter(s => s.status === activeTab.value)
})

const fetchSuggestions = async () => {
  loading.value = true
  errorMsg.value = ''
  try {
    const data = await $fetch<OmsSuggestion[]>('/api/suggestions')
    suggestions.value = data || []
  } catch (err: any) {
    errorMsg.value = err?.data?.statusMessage || 'Failed to load suggestions'
  } finally {
    loading.value = false
  }
}

const submitSuggestion = async () => {
  const content = newContent.value.trim()
  if (!content || submitting.value) return
  submitting.value = true
  errorMsg.value = ''
  try {
    const created = await $fetch<OmsSuggestion>('/api/suggestions', {
      method: 'POST',
      body: {
        content,
        createdById: props.userId ?? null,
        createdByName: props.userName ?? null,
      },
    })
    suggestions.value.unshift(created)
    newContent.value = ''
  } catch (err: any) {
    errorMsg.value = err?.data?.statusMessage || 'Failed to add suggestion'
  } finally {
    submitting.value = false
  }
}

const toggleStatus = async (item: OmsSuggestion) => {
  if (updatingId.value === item.id) return
  const nextStatus = item.status === 'IMPLEMENTED' ? 'PENDING' : 'IMPLEMENTED'
  updatingId.value = item.id
  try {
    const updated = await $fetch<OmsSuggestion>(`/api/suggestions/${item.id}`, {
      method: 'PATCH',
      body: { status: nextStatus },
    })
    const idx = suggestions.value.findIndex(s => s.id === item.id)
    if (idx !== -1) {
      suggestions.value[idx] = updated
    }
  } catch (err: any) {
    errorMsg.value = err?.data?.statusMessage || 'Failed to update status'
  } finally {
    updatingId.value = null
  }
}

const deleteSuggestion = async (item: OmsSuggestion) => {
  if (deletingId.value === item.id) return
  deletingId.value = item.id
  errorMsg.value = ''
  try {
    await $fetch(`/api/suggestions/${item.id}`, {
      method: 'DELETE',
    })
    suggestions.value = suggestions.value.filter(s => s.id !== item.id)
  } catch (err: any) {
    errorMsg.value = err?.data?.statusMessage || 'Failed to delete suggestion'
  } finally {
    deletingId.value = null
  }
}

const formatDate = (iso: string) => {
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return iso
  }
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      fetchSuggestions()
    }
  },
  { immediate: true }
)
</script>
