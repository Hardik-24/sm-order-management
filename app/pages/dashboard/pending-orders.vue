<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import {
  ChevronDown,
  ChevronUp,
  Loader2,
  RefreshCw
} from 'lucide-vue-next'
import SearchCombobox, { type ComboboxOption } from '~/components/ui/SearchCombobox.vue'
import { useSnackbar } from '~/composables/useSnackbar'
import { useRealtimeSync } from '~/composables/useRealtimeSync'

definePageMeta({ layout: 'dashboard' })

const { user } = useAuth()
const { showSaved, showError } = useSnackbar()
const { notifyChange, onOrderSync } = useRealtimeSync()

const isLoading = ref(false)
const rows = ref<any[]>([])
const selectedPartyId = ref('')
const activeTab = ref<'ALL' | 'PENDING' | 'FULFILLED' | 'SHORT_CLOSED'>('PENDING')
const expandedRowIds = ref<Set<string>>(new Set())
const savingItemIds = ref<Set<string>>(new Set())

const formatDateDMY = (dateInput?: string | Date | null): string => {
  if (!dateInput) return '—'
  const d = new Date(dateInput)
  if (Number.isNaN(d.getTime())) return '—'
  const day = String(d.getDate()).padStart(2, '0')
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const year = d.getFullYear()
  return `${day}-${month}-${year}`
}

const loadReport = async () => {
  isLoading.value = true
  try {
    const res = await $fetch<any>('/api/reports/pending-orders')
    rows.value = Array.isArray(res?.rows) ? res.rows : []
  } catch (err: any) {
    showError(err?.data?.statusMessage || 'Failed to load pending orders')
  } finally {
    isLoading.value = false
  }
}

onMounted(() => {
  loadReport()
})

let rtSyncTimer: any = null
onOrderSync((event) => {
  const t = event?.type
  if (
    t === 'ORDER_CHANGE' ||
    t === 'DB_ORDER_CHANGE' ||
    t === 'DB_ORDER_ITEM_CHANGE' ||
    t === 'DB_BILLING_CHANGE' ||
    t === 'DB_PACKING_CHANGE' ||
    t === 'DB_DELIVERY_CHANGE' ||
    t === 'WAKEUP_SYNC'
  ) {
    if (rtSyncTimer) clearTimeout(rtSyncTimer)
    rtSyncTimer = setTimeout(() => {
      if (!isLoading.value && savingItemIds.value.size === 0) {
        loadReport()
      }
    }, 300)
  }
})

const partyOptions = computed<ComboboxOption[]>(() => {
  const map = new Map<string, { name: string; count: number }>()
  for (const r of rows.value) {
    if (!r.partyId) continue
    const existing = map.get(r.partyId)
    if (existing) {
      existing.count++
    } else {
      map.set(r.partyId, { name: r.partyName, count: 1 })
    }
  }
  const list: ComboboxOption[] = Array.from(map.entries())
    .sort((a, b) => a[1].name.localeCompare(b[1].name))
    .map(([id, info]) => ({
      value: id,
      label: info.name,
      subtitle: `${info.count} ${info.count === 1 ? 'item' : 'items'}`
    }))
  return [
    { value: '', label: 'All Parties', subtitle: `Show all (${rows.value.length} items)` },
    ...list
  ]
})

const searchFilteredRows = computed(() => {
  if (!selectedPartyId.value) return rows.value
  return rows.value.filter((r) => r.partyId === selectedPartyId.value)
})

const pendingCount = computed(
  () => searchFilteredRows.value.filter((r) => !r.isShortClosed && Number(r.pendingQty) > 0).length
)
const fulfilledCount = computed(
  () => searchFilteredRows.value.filter((r) => !r.isShortClosed && Number(r.pendingQty) <= 0).length
)
const shortClosedCount = computed(
  () => searchFilteredRows.value.filter((r) => Boolean(r.isShortClosed)).length
)

const visibleRows = computed(() => {
  if (activeTab.value === 'PENDING') {
    return searchFilteredRows.value.filter((r) => !r.isShortClosed && Number(r.pendingQty) > 0)
  }
  if (activeTab.value === 'FULFILLED') {
    return searchFilteredRows.value.filter((r) => !r.isShortClosed && Number(r.pendingQty) <= 0)
  }
  if (activeTab.value === 'SHORT_CLOSED') {
    return searchFilteredRows.value.filter((r) => Boolean(r.isShortClosed))
  }
  return searchFilteredRows.value
})

const summaryTotals = computed(() => {
  let ordered = 0
  let supplied = 0
  let pending = 0
  for (const r of visibleRows.value) {
    ordered += Number(r.orderQty || 0)
    supplied += Number(r.suppliedQty || 0)
    pending += Number(r.pendingQty || 0)
  }
  return { ordered, supplied, pending }
})

const toggleExpand = (rowId: string) => {
  const next = new Set(expandedRowIds.value)
  if (next.has(rowId)) next.delete(rowId)
  else next.add(rowId)
  expandedRowIds.value = next
}

const confirmAction = ref<{ row: any; nextClosed: boolean } | null>(null)

const openShortCloseConfirm = (row: any, nextClosed: boolean) => {
  confirmAction.value = { row, nextClosed }
}

const confirmShortCloseAction = async () => {
  if (!confirmAction.value) return
  const { row, nextClosed } = confirmAction.value
  try {
    await toggleShortClosed(row, nextClosed)
  } finally {
    confirmAction.value = null
  }
}

const toggleShortClosed = async (row: any, nextClosed: boolean) => {
  const nextSet = new Set(savingItemIds.value)
  nextSet.add(row.id)
  savingItemIds.value = nextSet

  try {
    await $fetch(`/api/reports/pending-orders/items/${row.id}`, {
      method: 'PATCH',
      body: { isShortClosed: nextClosed }
    })
    row.isShortClosed = nextClosed
    row.pendingQty = nextClosed ? 0 : Number(row.rawPendingQty ?? Math.max(0, row.orderQty - row.suppliedQty))
    showSaved(nextClosed ? 'Item marked as short closed' : 'Item reopened as pending')
    notifyChange({ type: 'ORDER_CHANGE', action: 'PENDING_ITEM_SHORT_CLOSE' })
  } catch (err: any) {
    showError(err?.data?.statusMessage || 'Failed to update item status')
  } finally {
    const doneSet = new Set(savingItemIds.value)
    doneSet.delete(row.id)
    savingItemIds.value = doneSet
  }
}
</script>

<template>
  <div class="space-y-5 sm:space-y-6 max-w-7xl mx-auto pb-16">
    <!-- Top Header (Matching other dashboard pages) -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <div class="flex items-center gap-2.5 flex-wrap">
          <h1 class="text-2xl font-bold text-gray-900 tracking-tight">Pending Orders</h1>
          <span
            v-if="user?.role === 'SALES'"
            class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-[#1b3b5f] border border-blue-200"
          >
            My Orders Only
          </span>
        </div>
        <p class="text-xs sm:text-sm text-gray-500 mt-1">
          Track item-level Order Qty, Supplied Qty, Pending Qty, batch fulfillments, PO #, and Required Delivery Dates.
        </p>
      </div>

      <div class="flex items-center gap-3 shrink-0">
        <button
          type="button"
          @click="loadReport"
          :disabled="isLoading"
          class="inline-flex items-center gap-2 px-3 py-2 text-xs sm:text-sm font-semibold text-gray-700 bg-white hover:bg-gray-50 border border-gray-200 rounded-lg shadow-xs transition-colors cursor-pointer disabled:opacity-50"
        >
          <RefreshCw class="w-4 h-4" :class="{ 'animate-spin': isLoading }" />
          <span>Refresh</span>
        </button>
      </div>
    </div>

    <!-- Party Search Bar + Totals + 4 Tabs -->
    <div class="p-4 sm:px-5 bg-white rounded-xl border border-[#e5e2dc] shadow-xs space-y-3">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <!-- Party Name Search Dropdown -->
        <div class="flex-1 max-w-xl">
          <SearchCombobox
            v-model="selectedPartyId"
            :options="partyOptions"
            placeholder="All Parties — Search customer by name..."
            class="w-full"
          />
        </div>

        <!-- Summary Totals -->
        <div class="flex items-center gap-2 flex-wrap text-xs">
          <div class="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200">
            <span class="text-gray-500">Order Qty:</span>
            <strong class="text-gray-900 ml-1 tabular-nums">{{ summaryTotals.ordered.toLocaleString('en-IN') }}</strong>
          </div>
          <div class="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200">
            <span class="text-emerald-700">Supplied:</span>
            <strong class="text-emerald-900 ml-1 tabular-nums">{{ summaryTotals.supplied.toLocaleString('en-IN') }}</strong>
          </div>
          <div class="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-300">
            <span class="text-amber-800">Pending:</span>
            <strong class="text-amber-950 ml-1 tabular-nums">{{ summaryTotals.pending.toLocaleString('en-IN') }}</strong>
          </div>
        </div>
      </div>

      <!-- 4 Tabs Below Search Bar: All | Pending | Fulfilled | Short Closed -->
      <div class="flex items-center gap-2 border-t border-gray-100 pt-3 flex-wrap">
        <button
          type="button"
          @click="activeTab = 'ALL'"
          class="px-4 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer"
          :class="activeTab === 'ALL'
            ? 'bg-[#1b3b5f] text-white shadow-xs'
            : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-50'"
        >
          All
          <span class="ml-1 px-1.5 py-0.2 rounded-full text-[10px]" :class="activeTab === 'ALL' ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-700'">
            {{ searchFilteredRows.length }}
          </span>
        </button>
        <button
          type="button"
          @click="activeTab = 'PENDING'"
          class="px-4 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer"
          :class="activeTab === 'PENDING'
            ? 'bg-[#1b3b5f] text-white shadow-xs'
            : 'bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100'"
        >
          Pending
          <span class="ml-1 px-1.5 py-0.2 rounded-full text-[10px]" :class="activeTab === 'PENDING' ? 'bg-white/20 text-white' : 'bg-amber-200/80 text-amber-950'">
            {{ pendingCount }}
          </span>
        </button>
        <button
          type="button"
          @click="activeTab = 'FULFILLED'"
          class="px-4 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer"
          :class="activeTab === 'FULFILLED'
            ? 'bg-[#1b3b5f] text-white shadow-xs'
            : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'"
        >
          Fulfilled
          <span class="ml-1 px-1.5 py-0.2 rounded-full text-[10px]" :class="activeTab === 'FULFILLED' ? 'bg-white/20 text-white' : 'bg-emerald-200/80 text-emerald-950'">
            {{ fulfilledCount }}
          </span>
        </button>
        <button
          type="button"
          @click="activeTab = 'SHORT_CLOSED'"
          class="px-4 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer"
          :class="activeTab === 'SHORT_CLOSED'
            ? 'bg-[#1b3b5f] text-white shadow-xs'
            : 'bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200/80'"
        >
          Short Closed
          <span class="ml-1 px-1.5 py-0.2 rounded-full text-[10px]" :class="activeTab === 'SHORT_CLOSED' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-800'">
            {{ shortClosedCount }}
          </span>
        </button>
      </div>
    </div>

    <!-- Table Body -->
    <div v-if="isLoading && rows.length === 0" class="py-16 flex flex-col items-center justify-center text-gray-500 gap-2 bg-white rounded-xl border border-[#e5e2dc]">
      <Loader2 class="w-6 h-6 animate-spin text-[#1b3b5f]" />
      <span class="text-xs font-medium">Loading pending orders...</span>
    </div>

    <div v-else-if="visibleRows.length === 0" class="py-16 text-center bg-white rounded-xl border border-[#e5e2dc]">
      <p class="text-sm font-bold text-gray-800">No matching order items found</p>
      <p class="text-xs text-gray-500 mt-1">Try clearing the party filter or switching tabs.</p>
    </div>

    <div v-else class="bg-white rounded-xl border border-[#e5e2dc] shadow-xs overflow-x-auto lg:overflow-x-visible">
      <table class="w-full text-left border-collapse">
        <thead>
          <tr class="bg-slate-50 border-b border-gray-200 text-[10px] font-bold uppercase tracking-wider text-gray-600">
            <th class="px-3 py-2.5 whitespace-nowrap">Order # &amp; Date</th>
            <th class="px-2 py-2.5 whitespace-nowrap">PO #</th>
            <th class="px-3 py-2.5">Party &amp; Description</th>
            <th class="px-2 py-2.5 text-right whitespace-nowrap">Order</th>
            <th class="px-2 py-2.5 text-right whitespace-nowrap">Supplied</th>
            <th class="px-2 py-2.5 text-center whitespace-nowrap">Pending</th>
            <th class="px-2 py-2.5 text-center whitespace-nowrap">Stock</th>
            <th class="px-2 py-2.5 whitespace-nowrap">Req. Date</th>
            <th class="px-3 py-2.5 text-right whitespace-nowrap">Action</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100 text-xs">
          <template v-for="r in visibleRows" :key="r.id">
            <tr class="hover:bg-slate-50/70 transition-colors align-top">
              <td class="px-3 py-2.5 whitespace-nowrap">
                <div class="font-bold text-gray-900">{{ r.orderNumber }}</div>
                <div class="text-[10.5px] text-gray-500 font-medium tabular-nums mt-0.5">
                  {{ formatDateDMY(r.confirmDate) }}
                </div>
                <button
                  v-if="r.batches?.length"
                  type="button"
                  @click="toggleExpand(r.id)"
                  class="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer transition"
                  :class="expandedRowIds.has(r.id)
                    ? 'bg-[#1b3b5f] text-white border-[#1b3b5f]'
                    : 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'"
                >
                  <span>⚡ {{ r.batches.length }} Batches</span>
                  <ChevronUp v-if="expandedRowIds.has(r.id)" class="w-3 h-3" />
                  <ChevronDown v-else class="w-3 h-3" />
                </button>
              </td>
              <td class="px-2 py-2.5 whitespace-nowrap text-xs font-medium text-gray-800">
                {{ r.poNumber || '—' }}
              </td>
              <td class="px-3 py-2.5 text-gray-800 leading-snug min-w-[150px]">
                <div class="text-[11px] font-bold text-[#1b3b5f] mb-0.5">{{ r.partyName }}</div>
                <div class="font-medium break-words">{{ r.description }}</div>
                <div v-if="r.sku && r.sku.trim().toLowerCase() !== (r.description || '').trim().toLowerCase()" class="text-[10px] text-gray-400 font-mono mt-0.5">{{ r.sku }}</div>
                <div v-if="r.itemNotes" class="text-[10.5px] text-amber-800 italic mt-0.5">Note: {{ r.itemNotes }}</div>
              </td>
              <td class="px-2 py-2.5 text-right font-bold text-gray-900 tabular-nums whitespace-nowrap">
                {{ r.orderQty }}
              </td>
              <td class="px-2 py-2.5 text-right font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                {{ r.suppliedQty }}
              </td>
              <td class="px-2 py-2 text-center whitespace-nowrap">
                <span
                  class="inline-block min-w-[40px] px-2 py-1 rounded-md text-xs tabular-nums border"
                  :class="r.pendingQty > 0
                    ? 'font-extrabold bg-amber-300/80 text-amber-950 border-amber-400'
                    : 'font-bold bg-emerald-50 text-emerald-700 border-emerald-200'"
                >
                  {{ r.pendingQty }}
                </span>
              </td>
              <td class="px-2 py-2 text-center whitespace-nowrap">
                <span
                  v-if="r.currentStock === null || r.currentStock === undefined"
                  class="text-xs text-gray-400 font-medium"
                >
                  —
                </span>
                <span
                  v-else
                  class="inline-block min-w-[36px] px-2 py-1 rounded-md text-xs font-bold tabular-nums border"
                  :class="r.currentStock > 0
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-rose-50 text-rose-700 border-rose-200'"
                  :title="`Current SKU stock: ${r.currentStock}`"
                >
                  {{ r.currentStock > 0 ? r.currentStock : 0 }}
                </span>
              </td>
              <td class="px-2 py-2.5 whitespace-nowrap text-xs font-medium text-gray-700 tabular-nums">
                {{ formatDateDMY(r.requiredDeliveryDate) }}
              </td>
              <td class="px-3 py-2 whitespace-nowrap text-right">
                <div v-if="r.isShortClosed" class="inline-flex items-center gap-1">
                  <span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-300">
                    Closed
                  </span>
                  <button
                    type="button"
                    @click="openShortCloseConfirm(r, false)"
                    :disabled="savingItemIds.has(r.id)"
                    class="px-2 py-1 rounded-lg text-[11px] font-semibold text-[#1b3b5f] hover:bg-[#eff6ff] border border-[#1b3b5f]/30 transition cursor-pointer disabled:opacity-50"
                  >
                    Reopen
                  </button>
                </div>
                <button
                  v-else-if="r.pendingQty > 0"
                  type="button"
                  @click="openShortCloseConfirm(r, true)"
                  :disabled="savingItemIds.has(r.id)"
                  class="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 transition cursor-pointer disabled:opacity-50"
                >
                  Mark Closed
                </button>
                <span v-else class="text-[11px] font-semibold text-emerald-700">✓ Fulfilled</span>
              </td>
            </tr>

            <!-- Expandable Batch Breakdown Row -->
            <tr v-if="r.batches?.length && expandedRowIds.has(r.id)" class="bg-slate-50/90">
              <td colspan="9" class="px-5 py-3">
                <div class="rounded-xl border border-slate-200 bg-white overflow-hidden">
                  <div class="px-3.5 py-2 bg-slate-100/80 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                    Batch Fulfillment Breakdown — {{ r.orderNumber }} ({{ r.partyName }})
                  </div>
                  <div class="divide-y divide-gray-100">
                    <div
                      v-for="b in r.batches"
                      :key="b.id"
                      class="px-3.5 py-2 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div class="flex items-center gap-2.5">
                        <span class="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 font-bold text-[10px]">
                          {{ b.batchLabel }}
                        </span>
                        <span class="font-bold text-gray-900">{{ b.orderNumber }}</span>
                        <span class="text-gray-400">•</span>
                        <span class="text-gray-600">
                          Date: <strong>{{ b.date ? formatDateDMY(b.date) : 'Pending' }}</strong>
                        </span>
                      </div>
                      <div class="flex items-center gap-3 flex-wrap">
                        <span class="text-gray-600">Qty: <strong class="text-gray-900 tabular-nums">{{ b.qty }}</strong></span>
                        <span class="text-gray-600">Inv: <strong>{{ b.invoiceNumber || '—' }}</strong></span>
                        <span class="text-gray-600">Driver: <strong>{{ b.driverName || 'Unassigned' }}</strong></span>
                        <span
                          class="px-2 py-0.5 rounded-full text-[10px] font-bold border"
                          :class="b.status === 'DELIVERED'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : b.status === 'BILLED'
                              ? 'bg-blue-50 text-blue-700 border-blue-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'"
                        >
                          {{ b.status }}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>

    <!-- Confirmation Modal for Mark Closed / Reopen -->
    <Teleport to="body">
      <div
        v-if="confirmAction"
        class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 md:backdrop-blur-xs p-4"
        @click.self="!savingItemIds.has(confirmAction.row.id) && (confirmAction = null)"
      >
        <div class="bg-white border border-[#e5e2dc] rounded-2xl shadow-2xl max-w-md w-full p-5 sm:p-6 space-y-4">
          <div class="space-y-1">
            <h3 class="text-base font-bold text-gray-900">
              {{ confirmAction.nextClosed ? 'Mark Item as Short Closed?' : 'Reopen Item as Pending?' }}
            </h3>
            <p class="text-xs text-gray-500 leading-relaxed">
              {{
                confirmAction.nextClosed
                  ? 'This will close the remaining pending quantity and move this item to the Short Closed tab. This action will be recorded in the order timeline.'
                  : 'This will reopen the remaining pending quantity and move this item back to the Pending tab. This action will be recorded in the order timeline.'
              }}
            </p>
          </div>

          <div class="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1 text-xs">
            <div class="flex items-center justify-between gap-2">
              <span class="font-bold text-gray-900">{{ confirmAction.row.orderNumber }}</span>
              <span class="font-semibold text-[#1b3b5f] truncate">{{ confirmAction.row.partyName }}</span>
            </div>
            <div class="text-gray-700 font-medium break-words">
              {{ confirmAction.row.description }}
            </div>
            <div class="text-[11px] text-gray-500 pt-0.5 tabular-nums">
              Ordered: <strong class="text-gray-800">{{ confirmAction.row.orderQty }}</strong>
              • Supplied: <strong class="text-emerald-700">{{ confirmAction.row.suppliedQty }}</strong>
              • Remaining: <strong class="text-amber-700">{{ confirmAction.row.rawPendingQty ?? Math.max(0, confirmAction.row.orderQty - confirmAction.row.suppliedQty) }}</strong>
            </div>
          </div>

          <div class="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              @click="confirmAction = null"
              :disabled="savingItemIds.has(confirmAction.row.id)"
              class="px-4 py-2 rounded-lg text-xs font-semibold text-gray-700 bg-white border border-gray-300 hover:bg-gray-50 transition cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              @click="confirmShortCloseAction"
              :disabled="savingItemIds.has(confirmAction.row.id)"
              class="px-4 py-2 rounded-lg text-xs font-bold text-white transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              :class="confirmAction.nextClosed ? 'bg-[#1b3b5f] hover:bg-[#132c49]' : 'bg-amber-600 hover:bg-amber-700'"
            >
              <Loader2 v-if="savingItemIds.has(confirmAction.row.id)" class="w-3.5 h-3.5 animate-spin" />
              <span>{{ confirmAction.nextClosed ? 'Confirm Short Close' : 'Confirm Reopen' }}</span>
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
