<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, nextTick, watch } from 'vue'
import { refDebounced } from '@vueuse/core'
import DeliveryTable from '~/components/dashboard/DeliveryTable.vue'
import OrderDetailPanel from '~/components/dashboard/OrderDetailPanel.vue'
import CreateTripModal from '~/components/dashboard/CreateTripModal.vue'
import TripSheetModal from '~/components/dashboard/TripSheetModal.vue'
import {
  Truck, Clock, MapPin, PackageCheck, CheckCircle2, RefreshCw,
  Plus, ArrowUp, ArrowDown, ChevronRight, User, ExternalLink, Calendar, AlertTriangle,
  Trash2, X, Loader2, Zap, FileText, Pencil
} from 'lucide-vue-next'
import { useGsapAnimation } from '~/composables/useGsapAnimation'
import { useRealtimeSync } from '~/composables/useRealtimeSync'
import { useSnackbar } from '~/composables/useSnackbar'

definePageMeta({ layout: 'dashboard' })

const viewMode = ref<'TRIPS' | 'ORDERS' | 'ACKNOWLEDGEMENT'>('TRIPS')
const ackSubTab = ref<'PENDING' | 'RECEIVED'>('PENDING')
const ackSearch = ref('')
const savingAckId = ref<string | null>(null)

const { data: ackData, refresh: refreshAck, pending: pendingAck } = useFetch<any>('/api/orders', {
  query: {
    deliveryStatus: 'DELIVERED',
    limit: 200
  }
})

const ackAllOrders = computed<any[]>(() => ackData.value?.orders || [])
const ackPendingOrders = computed(() => ackAllOrders.value.filter(o => !o.deliveryStatus?.ackReceived))
const ackReceivedOrders = computed(() => ackAllOrders.value.filter(o => Boolean(o.deliveryStatus?.ackReceived)))

const filteredAckOrders = computed(() => {
  const base = ackSubTab.value === 'PENDING' ? ackPendingOrders.value : ackReceivedOrders.value
  const q = ackSearch.value.trim().toLowerCase()
  if (!q) return base
  return base.filter(o =>
    String(o.orderNumber || '').toLowerCase().includes(q) ||
    String(o.customer?.company || o.customer?.name || '').toLowerCase().includes(q) ||
    String(o.deliveryStatus?.driverName || '').toLowerCase().includes(q) ||
    String(o.billingStatus?.invoiceNumber || '').toLowerCase().includes(q)
  )
})

const toggleAcknowledgement = async (ord: any, nextVal: boolean) => {
  if (!ord?.id || savingAckId.value) return
  savingAckId.value = ord.id
  try {
    await $fetch(`/api/orders/${ord.id}/acknowledgement`, {
      method: 'PATCH',
      body: { ackReceived: nextVal }
    })
    showSaved(nextVal ? `Acknowledgement marked received for ${ord.orderNumber}` : `Acknowledgement marked pending for ${ord.orderNumber}`)
    await Promise.all([refreshAck(), refresh()])
  } catch (err: any) {
    showError(err?.data?.message || err?.data?.statusMessage || 'Failed to update acknowledgement')
  } finally {
    savingAckId.value = null
  }
}
const isCreateTripModalOpen = ref(false)
const selectedEditTrip = ref<any | null>(null)
const isTripSheetModalOpen = ref(false)
const selectedSheetTrip = ref<any | null>(null)

const openCreateTripModal = () => {
  selectedEditTrip.value = null
  isCreateTripModalOpen.value = true
}

const openEditTripModal = (trip: any) => {
  selectedEditTrip.value = trip
  isCreateTripModalOpen.value = true
}

const closeTripModal = () => {
  isCreateTripModalOpen.value = false
  selectedEditTrip.value = null
}

const onTripUpdated = async () => {
  await refreshTrips()
  if (typeof refreshOrders === 'function') {
    refreshOrders()
  }
}

const openTripSheet = (trip: any) => {
  selectedSheetTrip.value = trip
  isTripSheetModalOpen.value = true
}

const onTripSheetSaved = async (updatedTrip: any) => {
  await refreshTrips()
  if (updatedTrip?.id && tripsData.value?.trips) {
    const fresh = tripsData.value.trips.find((t: any) => t.id === updatedTrip.id)
    if (fresh) selectedSheetTrip.value = fresh
  }
}

// Trips Fetching
const { data: tripsData, refresh: refreshTrips, pending: pendingTrips } = useFetch<any>('/api/trips')
const tripCounts = computed(() => ({
  total: tripsData.value?.counts?.total ?? 0,
  planned: tripsData.value?.counts?.planned ?? 0,
  inTransit: tripsData.value?.counts?.inTransit ?? 0,
  completed: tripsData.value?.counts?.completed ?? 0,
}))
const isInitialTripsLoading = computed(() => {
  return pendingTrips.value && (!tripsData.value?.trips || tripsData.value.trips.length === 0)
})

const isReorderingStop = ref(false)
const handleReorderStop = async (trip: any, stopIndex: number, direction: number) => {
  const targetIndex = stopIndex + direction
  if (targetIndex < 0 || targetIndex >= trip.stops.length) return

  isReorderingStop.value = true
  try {
    const newStops = [...trip.stops]
    const temp = newStops[stopIndex]
    newStops[stopIndex] = newStops[targetIndex]
    newStops[targetIndex] = temp

    const stopOrder = newStops.map((s, idx) => ({
      stopId: s.id,
      stopSequence: idx + 1
    }))

    await $fetch(`/api/trips/${trip.id}/reorder`, {
      method: 'PATCH',
      body: { stopOrder }
    })
    try {
      notifyChange({ type: 'TRIP_CHANGE', action: 'REORDER_STOPS', tripId: trip.id, stopOrder })
    } catch (e) {}
    await refreshTrips()
  } catch (e: any) {
    console.error('Failed to reorder stop', e)
    alert(e.data?.message || 'Failed to reorder stop sequence')
  } finally {
    isReorderingStop.value = false
  }
}

const { showSaving, showSaved } = useSnackbar()
const isCompletingTrip = ref<string | null>(null)
const handleCompleteTrip = async (trip: any) => {
  if (!confirm(`End Trip ${trip.tripNumber}?\n\nThis will mark the trip as Completed and all its orders as Delivered.`)) {
    return
  }

  isCompletingTrip.value = trip.id
  try {
    await $fetch(`/api/trips/${trip.id}/complete`, { method: 'POST' })
    showSnackbar(`Trip ${trip.tripNumber} completed and orders marked Delivered`, 'success')
    await refreshTrips()
    if (typeof refreshOrders === 'function') {
      refreshOrders()
    }
  } catch (e: any) {
    showSnackbar(e.data?.message || 'Failed to complete trip', 'error')
  } finally {
    isCompletingTrip.value = null
  }
}

const isDeletingTrip = ref<string | null>(null)
const isRemovingStop = ref<string | null>(null)

const handleDeleteTrip = async (trip: any) => {
  const stopCount = trip.stops?.length || 0
  const confirmed = confirm(
    `Are you sure you want to delete Trip ${trip.tripNumber}? All ${stopCount} order(s) will be unassigned and returned to "Waiting for Delivery".`
  )
  if (!confirmed) return

  isDeletingTrip.value = trip.id
  showSaving('Deleting trip...')
  try {
    const res = await $fetch<any>(`/api/trips/${trip.id}`, {
      method: 'DELETE'
    })
    showSaved(res.message || 'Trip deleted successfully')
    try {
      notifyChange({ type: 'TRIP_DELETED', action: 'TRIP_DELETED', tripId: trip.id })
    } catch (e) {}
    await Promise.all([refreshTrips(), refresh(), refreshStats()])
  } catch (err: any) {
    console.error('Failed to delete trip', err)
    alert(err.data?.message || 'Failed to delete trip')
  } finally {
    isDeletingTrip.value = null
  }
}

const handleRemoveStop = async (trip: any, stop: any) => {
  const orderLabel = stop.order?.orderNumber || stop.customerName || 'this order'
  const confirmed = confirm(
    `Remove ${orderLabel} from Trip ${trip.tripNumber}? The order will be unassigned and returned to "Waiting for Delivery".`
  )
  if (!confirmed) return

  isRemovingStop.value = stop.id
  showSaving('Removing order from trip...')
  try {
    const res = await $fetch<any>(`/api/trips/${trip.id}/stops/${stop.id}`, {
      method: 'DELETE'
    })
    showSaved(res.message || 'Order removed from trip')
    try {
      notifyChange({ type: 'TRIP_CHANGE', action: 'REMOVE_STOP', tripId: trip.id, stopId: stop.id })
    } catch (e) {}
    await Promise.all([refreshTrips(), refresh(), refreshStats()])
  } catch (err: any) {
    console.error('Failed to remove stop', err)
    alert(err.data?.message || 'Failed to remove order from trip')
  } finally {
    isRemovingStop.value = null
  }
}

const selectedTripOrderIds = ref<string[]>([])

const handleToggleTripOrder = (orderId: string) => {
  const ord = data.value?.orders?.find((o: any) => o.id === orderId)
  if (ord && (ord.vehicleMode === 'PARTY_VEHICLE' || ord.vehicleMode === 'THIRD_PARTY')) {
    return
  }
  if (ord && (!ord.isApproved || ord.packingStatus?.status !== 'PACKED' || ord.billingStatus?.status !== 'GENERATED')) {
    return
  }
  const idx = selectedTripOrderIds.value.indexOf(orderId)
  if (idx > -1) {
    selectedTripOrderIds.value.splice(idx, 1)
  } else {
    selectedTripOrderIds.value.push(orderId)
  }
}

const handleClearTripSelection = () => {
  selectedTripOrderIds.value = []
}

const onTripCreated = (createdTrip?: any) => {
  selectedTripOrderIds.value = []
  refresh()
  refreshStats()
  refreshTrips()
  try {
    notifyChange({ type: 'TRIP_CREATED', action: 'TRIP_CREATED', trip: createdTrip })
  } catch (e) {}
}

const page = ref(1)
const limit = ref(10)
const search = ref('')
const debouncedSearch = refDebounced(search, 300)
const startDate = ref(getTodayYMD())
const endDate = ref(getTodayYMD())
const status = ref('')
const billingStatus = ref('')
const packingStatus = ref('')
const deliveryStatus = ref('')
const salesPersonId = ref('')
const selectedOrderId = ref<string | null>(null)
const isPanelOpen = ref(false)

const activeTab = ref<'ALL' | 'WAITING' | 'DISPATCHED' | 'DELIVERED' | 'ON_HOLD' | 'URGENT'>('WAITING')

const queryObj = computed(() => {
  const q: any = { 
    page: page.value, 
    limit: limit.value,
    isApproved: 'true',
    packingStatus: 'PACKED',
    billingStatus: 'GENERATED'
  }
  
  if (deliveryStatus.value) {
    q.deliveryStatus = deliveryStatus.value
  } else if (activeTab.value === 'URGENT') {
    q.isUrgent = 'true'
    q.deliveryStatus = '!DELIVERED'
  } else if (activeTab.value !== 'ALL') {
    q.deliveryStatus = activeTab.value
  }

  if (debouncedSearch.value) q.search = debouncedSearch.value.trim()
  if (startDate.value) q.startDate = startDate.value
  if (endDate.value) q.endDate = endDate.value
  if (status.value) q.status = status.value
  if (billingStatus.value) q.billingStatus = billingStatus.value
  if (packingStatus.value) q.packingStatus = packingStatus.value
  if (salesPersonId.value) q.salesPersonId = salesPersonId.value
  return q
})

const statsQuery = computed(() => {
  const q: any = {}
  if (startDate.value) q.startDate = startDate.value
  if (endDate.value) q.endDate = endDate.value
  return q
})

const isInitialLoading = ref(true)
const isSwitchingTab = ref(false)

const handleTabChange = (tab: any) => {
  if (activeTab.value === tab) return
  isSwitchingTab.value = true
  activeTab.value = tab
  page.value = 1
}

const handleCardClick = (tab: 'WAITING' | 'DISPATCHED' | 'DELIVERED' | 'ALL' | 'URGENT') => {
  viewMode.value = 'ORDERS'
  if (activeTab.value === tab && tab !== 'ALL') {
    handleTabChange('ALL')
  } else {
    handleTabChange(tab)
  }
}

watch(queryObj, () => {
  isSwitchingTab.value = true
})

const { data: statsData, refresh: refreshStats } = useFetch('/api/orders/delivery-stats', {
  query: statsQuery,
  watch: [statsQuery]
})

const counts = computed(() => ({
  waiting: statsData.value?.waiting ?? 0,
  urgent: statsData.value?.urgent ?? 0,
  dispatched: statsData.value?.dispatched ?? 0,
  delivered: statsData.value?.delivered ?? 0,
  onHold: statsData.value?.onHold ?? 0,
  total: statsData.value?.total ?? 0
}))

const nuxtApp = useNuxtApp()
const { data, refresh, pending } = useFetch('/api/orders', {
  query: queryObj,
  watch: [queryObj]
})

watch(data, (newVal) => {
  if (newVal) {
    isInitialLoading.value = false
    isSwitchingTab.value = false
  }
}, { immediate: true })

let syncChannel: BroadcastChannel | null = null
let silentSyncTimer: any = null
let syncDebounceTimer: ReturnType<typeof setTimeout> | null = null

const applyOrderUpdate = (updatedOrder: any) => {
  if (!updatedOrder || !updatedOrder.id) return
  if (data.value && Array.isArray(data.value.orders)) {
    const idx = data.value.orders.findIndex((o: any) => o.id === updatedOrder.id)
    if (idx !== -1) {
      data.value.orders[idx] = { 
        ...data.value.orders[idx], 
        ...updatedOrder,
        items: updatedOrder.items ? updatedOrder.items.map((i: any) => ({ ...i })) : data.value.orders[idx].items
      }
    }
  }
}

function triggerSilentSync(updatedOrder?: any) {
  if (updatedOrder) applyOrderUpdate(updatedOrder)
  
  if (syncDebounceTimer) clearTimeout(syncDebounceTimer)
  syncDebounceTimer = setTimeout(() => {
    performSilentSync()
  }, 400)
}

function performSilentSync(updatedOrder?: any) {
  if (updatedOrder) applyOrderUpdate(updatedOrder)
  
  if (typeof document !== 'undefined') {
    // Only sync if tab is currently visible
    if (document.visibilityState !== 'visible') return
    // Don't interrupt if typing in search or dropdown
    const activeEl = document.activeElement
    if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'SELECT')) return
  }
  refresh()
  refreshStats()
  refreshTrips()
}

// Realtime instant synchronization across all devices
const { onOrderSync, notifyChange } = useRealtimeSync()
onOrderSync((event) => {
  if (event?.order) applyOrderUpdate(event.order)
  if (event?.type === 'TRIP_CHANGE' || event?.action === 'REORDER_STOPS' || event?.type === 'REORDER_STOPS') {
    refreshTrips()
  }
  triggerSilentSync()
})

const handleSelect = (id: string) => {
  selectedOrderId.value = id
  isPanelOpen.value = true
}

const handlePanelClose = () => {
  isPanelOpen.value = false
  selectedOrderId.value = null
}

// GSAP Animations & Focus / Visibility Sync
const { animateStagger, initContext } = useGsapAnimation()
const statsContainer = ref<HTMLElement | null>(null)

onMounted(() => {
  if (typeof document !== 'undefined') {
    const handleVis = () => {
      if (document.visibilityState === 'visible') {
        refresh()
        refreshStats()
        refreshTrips()
      }
    }
    document.addEventListener('visibilitychange', handleVis)
    window.addEventListener('focus', handleVis)
  }

  initContext(statsContainer.value || undefined)
  if (statsContainer.value) {
    animateStagger(statsContainer.value.children, { duration: 0.35, stagger: 0.06, y: 12 })
  }

  // 1. Cross-tab instant 0ms broadcast sync from Driver portal
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      syncChannel = new BroadcastChannel('sm_delivery_channel')
      syncChannel.onmessage = (event) => {
        if (event.data?.type === 'DELIVERY_STATUS_CHANGED') {
          triggerSilentSync()
        }
      }
    } catch (e) {}
  }

  // 2. Gentle silent background poll fallback (every 2 minutes, only when tab is visible; Realtime updates instantly)
  silentSyncTimer = setInterval(() => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      triggerSilentSync()
    }
  }, 120000)
})

onUnmounted(() => {
  if (syncDebounceTimer) clearTimeout(syncDebounceTimer)
  if (silentSyncTimer) clearInterval(silentSyncTimer)
  if (syncChannel) syncChannel.close()
})
</script>

<template>
  <div class="space-y-5 sm:space-y-6 md:space-y-8 max-w-7xl mx-auto">
    <!-- Top Header -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <div class="flex items-center gap-2.5">
          <div class="p-2.5 rounded-xl bg-[#1b3b5f]/10 border border-[#1b3b5f]/20 text-[#1b3b5f]">
            <Truck class="w-5 h-5" />
          </div>
          <h1 class="text-2xl font-bold tracking-tight text-gray-900">Delivery & Dispatch</h1>
        </div>
        <p class="text-xs sm:text-sm text-gray-500 mt-1">
          Assign drivers, monitor live GPS transit, verify destination pins, and manage fulfillment.
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2 sm:gap-2.5">
        <button 
          @click="() => { refresh(); refreshStats(); refreshTrips(); }" 
          :disabled="pending"
          class="inline-flex items-center gap-2 px-3 py-2 text-xs sm:text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 shadow-xs transition-colors cursor-pointer"
        >
          <RefreshCw class="w-4 h-4" :class="{ 'animate-spin': pending || pendingTrips }" />
          <span>Refresh</span>
        </button>

        <button 
          @click="openCreateTripModal()"
          class="inline-flex items-center gap-2 px-3 sm:px-3.5 py-2 bg-[#1b3b5f] hover:bg-[#132c49] text-white rounded-lg text-xs sm:text-sm font-bold shadow-sm transition-colors cursor-pointer"
        >
          <Plus class="w-4 h-4" />
          <span>Create Trip</span>
        </button>

        <a 
          href="/driver" 
          target="_blank"
          class="inline-flex items-center gap-2 px-3 sm:px-3.5 py-2 bg-gray-900 text-white rounded-lg text-xs font-bold shadow-sm hover:bg-black transition-colors"
        >
          <Truck class="w-4 h-4" />
          <span>Driver App ↗</span>
        </a>
      </div>
    </div>

    <!-- Quick Stats Cards (Matching Approve Orders & Billing Design) -->
    <div ref="statsContainer" class="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-4 select-none">
      <!-- 1. Awaiting Dispatch -->
      <div 
        @click="handleCardClick('WAITING')"
        class="rounded-xl border p-3.5 sm:p-5 shadow-sm cursor-pointer hover:shadow-md transition-all duration-200 active:scale-[0.98]"
        :class="viewMode === 'ORDERS' && activeTab === 'WAITING' 
          ? '!bg-amber-100/90 !border-amber-500 ring-2 ring-amber-500/30 shadow-md' 
          : 'bg-white border-[#e5e2dc] hover:border-amber-300 hover:bg-amber-50/20'"
        title="Click to view and filter orders Awaiting Dispatch"
      >
        <div class="flex gap-2.5 sm:gap-4">
          <div class="flex flex-col justify-between shrink-0">
            <div class="p-2 sm:p-2.5 rounded-lg border transition-colors" :class="viewMode === 'ORDERS' && activeTab === 'WAITING' ? 'bg-amber-500 text-white border-amber-600 shadow-xs' : 'bg-amber-50 text-amber-600 border-amber-100/50'">
              <Clock class="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div class="w-6 sm:w-8 h-1 bg-amber-500 rounded-full mt-4 sm:mt-6"></div>
          </div>
          <div class="flex flex-col justify-center min-w-0">
            <p class="text-[10px] font-bold uppercase tracking-widest mb-0.5 truncate" :class="viewMode === 'ORDERS' && activeTab === 'WAITING' ? 'text-amber-900' : 'text-gray-500'">Awaiting Dispatch</p>
            <h3 class="text-xl sm:text-2xl font-bold mb-0.5 tabular-nums truncate" :class="viewMode === 'ORDERS' && activeTab === 'WAITING' ? 'text-amber-950' : 'text-gray-900'">
              <OdometerNumber :value="counts.waiting" :loading="pending" />
            </h3>
            <p class="text-[11px] sm:text-xs font-medium truncate" :class="viewMode === 'ORDERS' && activeTab === 'WAITING' ? 'text-amber-800' : 'text-amber-600'">Ready for driver</p>
          </div>
        </div>
      </div>

      <!-- 2. In Transit -->
      <div 
        @click="handleCardClick('DISPATCHED')"
        class="rounded-xl border p-3.5 sm:p-5 shadow-sm cursor-pointer hover:shadow-md transition-all duration-200 active:scale-[0.98]"
        :class="viewMode === 'ORDERS' && activeTab === 'DISPATCHED' 
          ? '!bg-blue-100/90 !border-blue-500 ring-2 ring-blue-500/30 shadow-md' 
          : 'bg-white border-[#e5e2dc] hover:border-blue-300 hover:bg-blue-50/20'"
        title="Click to view and filter orders In Transit"
      >
        <div class="flex gap-2.5 sm:gap-4">
          <div class="flex flex-col justify-between shrink-0">
            <div class="p-2 sm:p-2.5 rounded-lg border transition-colors" :class="viewMode === 'ORDERS' && activeTab === 'DISPATCHED' ? 'bg-blue-600 text-white border-blue-700 shadow-xs' : 'bg-blue-50 text-blue-600 border-blue-100/50'">
              <Truck class="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div class="w-6 sm:w-8 h-1 bg-blue-500 rounded-full mt-4 sm:mt-6"></div>
          </div>
          <div class="flex flex-col justify-center min-w-0">
            <p class="text-[10px] font-bold uppercase tracking-widest mb-0.5 truncate" :class="viewMode === 'ORDERS' && activeTab === 'DISPATCHED' ? 'text-blue-900' : 'text-gray-500'">In Transit</p>
            <h3 class="text-xl sm:text-2xl font-bold mb-0.5 tabular-nums truncate" :class="viewMode === 'ORDERS' && activeTab === 'DISPATCHED' ? 'text-blue-950' : 'text-gray-900'">
              <OdometerNumber :value="counts.dispatched" :loading="pending" />
            </h3>
            <p class="text-[11px] sm:text-xs font-medium truncate" :class="viewMode === 'ORDERS' && activeTab === 'DISPATCHED' ? 'text-blue-800' : 'text-blue-600'">Live on GPS</p>
          </div>
        </div>
      </div>

      <!-- 3. Delivered Today -->
      <div 
        @click="handleCardClick('DELIVERED')"
        class="rounded-xl border p-3.5 sm:p-5 shadow-sm cursor-pointer hover:shadow-md transition-all duration-200 active:scale-[0.98]"
        :class="viewMode === 'ORDERS' && activeTab === 'DELIVERED' 
          ? '!bg-emerald-100/90 !border-emerald-500 ring-2 ring-emerald-500/30 shadow-md' 
          : 'bg-white border-[#e5e2dc] hover:border-emerald-300 hover:bg-emerald-50/20'"
        title="Click to view and filter Delivered orders"
      >
        <div class="flex gap-2.5 sm:gap-4">
          <div class="flex flex-col justify-between shrink-0">
            <div class="p-2 sm:p-2.5 rounded-lg border transition-colors" :class="viewMode === 'ORDERS' && activeTab === 'DELIVERED' ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs' : 'bg-emerald-50 text-emerald-600 border-emerald-100/50'">
              <CheckCircle2 class="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div class="w-6 sm:w-8 h-1 bg-emerald-500 rounded-full mt-4 sm:mt-6"></div>
          </div>
          <div class="flex flex-col justify-center min-w-0">
            <p class="text-[10px] font-bold uppercase tracking-widest mb-0.5 truncate" :class="viewMode === 'ORDERS' && activeTab === 'DELIVERED' ? 'text-emerald-900' : 'text-gray-500'">Delivered</p>
            <h3 class="text-xl sm:text-2xl font-bold mb-0.5 tabular-nums truncate" :class="viewMode === 'ORDERS' && activeTab === 'DELIVERED' ? 'text-emerald-950' : 'text-gray-900'">
              <OdometerNumber :value="counts.delivered" :loading="pending" />
            </h3>
            <p class="text-[11px] sm:text-xs font-medium truncate" :class="viewMode === 'ORDERS' && activeTab === 'DELIVERED' ? 'text-emerald-800' : 'text-emerald-600'">Completed orders</p>
          </div>
        </div>
      </div>

      <!-- 4. Urgent Orders (Not Delivered) -->
      <div 
        @click="handleCardClick('URGENT')"
        class="rounded-xl border p-3.5 sm:p-5 shadow-sm cursor-pointer hover:shadow-md transition-all duration-200 active:scale-[0.98]"
        :class="viewMode === 'ORDERS' && activeTab === 'URGENT' 
          ? '!bg-rose-100/90 !border-rose-500 ring-2 ring-rose-500/30 shadow-md' 
          : 'bg-white border-rose-200/80 hover:border-rose-400 hover:bg-rose-50/20'"
        title="Click to view and filter Urgent orders awaiting delivery"
      >
        <div class="flex gap-2.5 sm:gap-4">
          <div class="flex flex-col justify-between shrink-0">
            <div class="p-2 sm:p-2.5 rounded-lg border transition-colors" :class="viewMode === 'ORDERS' && activeTab === 'URGENT' ? 'bg-rose-500 text-white border-rose-600 shadow-xs' : 'bg-rose-50 text-rose-600 border-rose-100/50'">
              <Zap class="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div class="w-6 sm:w-8 h-1 bg-rose-500 rounded-full mt-4 sm:mt-6"></div>
          </div>
          <div class="flex flex-col justify-center min-w-0">
            <p class="text-[10px] font-bold uppercase tracking-widest mb-0.5 truncate" :class="viewMode === 'ORDERS' && activeTab === 'URGENT' ? 'text-rose-900' : 'text-rose-600'">Urgent (Not Delivered)</p>
            <h3 class="text-xl sm:text-2xl font-bold mb-0.5 tabular-nums truncate" :class="viewMode === 'ORDERS' && activeTab === 'URGENT' ? 'text-rose-950' : 'text-gray-900'">
              <OdometerNumber :value="counts.urgent" :loading="pending" />
            </h3>
            <p class="text-[11px] sm:text-xs font-medium truncate" :class="viewMode === 'ORDERS' && activeTab === 'URGENT' ? 'text-rose-800' : 'text-rose-500'">Priority dispatch</p>
          </div>
        </div>
      </div>
    </div>

    <!-- Primary Mode Switcher: Trips & Fleet Manifests vs Individual Orders -->
    <div class="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-gray-200 pb-3">
      <div class="flex items-center gap-2 bg-gray-100 p-1 rounded-xl">
        <button
          type="button"
          @click="viewMode = 'TRIPS'"
          class="px-4 py-2 rounded-lg text-xs font-bold transition flex items-center gap-2 cursor-pointer"
          :class="viewMode === 'TRIPS' ? 'bg-white text-[#1b3b5f] shadow-xs' : 'text-gray-600 hover:text-gray-900'"
        >
          <Truck class="w-4 h-4" />
          <span>Trips & Fleet Manifests</span>
          <span class="px-2 py-0.5 rounded-full text-[10px] bg-[#1b3b5f]/10 text-[#1b3b5f] font-extrabold">
            {{ tripCounts.total }}
          </span>
        </button>

        <button
          type="button"
          @click="viewMode = 'ORDERS'"
          class="px-4 py-2 rounded-lg text-xs font-bold transition flex items-center gap-2 cursor-pointer"
          :class="viewMode === 'ORDERS' ? 'bg-white text-[#1b3b5f] shadow-xs' : 'text-gray-600 hover:text-gray-900'"
        >
          <PackageCheck class="w-4 h-4" />
          <span>Individual Orders</span>
          <span class="px-2 py-0.5 rounded-full text-[10px] bg-gray-200 text-gray-700 font-extrabold">
            {{ counts.total }}
          </span>
        </button>

        <button
          type="button"
          @click="viewMode = 'ACKNOWLEDGEMENT'"
          class="px-4 py-2 rounded-lg text-xs font-bold transition flex items-center gap-2 cursor-pointer"
          :class="viewMode === 'ACKNOWLEDGEMENT' ? 'bg-white text-[#1b3b5f] shadow-xs' : 'text-gray-600 hover:text-gray-900'"
        >
          <FileText class="w-4 h-4" />
          <span>Acknowledgement</span>
          <span
            class="px-2 py-0.5 rounded-full text-[10px] font-extrabold"
            :class="ackPendingOrders.length > 0 ? 'bg-amber-100 text-amber-800' : 'bg-gray-200 text-gray-700'"
          >
            {{ ackPendingOrders.length }}
          </span>
        </button>
      </div>

      <div v-if="viewMode === 'TRIPS'" class="text-xs text-gray-500 flex items-center gap-2">
        <span v-if="pendingTrips && !isInitialTripsLoading" class="inline-flex items-center gap-1 text-[11px] text-[#1b3b5f] font-semibold">
          <RefreshCw class="w-3 h-3 animate-spin" /> Syncing...
        </span>
        <span>
          <span class="font-bold text-gray-900">{{ tripCounts.inTransit }}</span> active trips • 
          <span class="font-bold text-gray-900">{{ tripCounts.planned }}</span> planned • 
          <span class="font-bold text-gray-900">{{ tripCounts.completed }}</span> completed
        </span>
      </div>
    </div>

    <!-- VIEW 1: TRIPS & FLEET MANIFESTS -->
    <div v-if="viewMode === 'TRIPS'" class="space-y-4">
      <!-- Initial Loading (only when trips have never loaded yet) -->
      <div v-if="isInitialTripsLoading" class="py-12 text-center text-gray-500 bg-white rounded-xl border border-gray-200">
        <RefreshCw class="w-6 h-6 animate-spin mx-auto text-gray-400 mb-2" />
        <p class="text-xs font-semibold">Loading fleet trips...</p>
      </div>

      <div v-else-if="!tripsData?.trips || tripsData.trips.length === 0" class="py-16 text-center bg-white rounded-xl border border-dashed border-gray-300 space-y-3">
        <Truck class="w-10 h-10 text-gray-300 mx-auto" />
        <h3 class="text-base font-bold text-gray-800">No Trips Created Yet</h3>
        <p class="text-xs text-gray-500 max-w-sm mx-auto">
          Bundle multiple orders into a single trip, assign driver, choose specific customer delivery addresses, set pins, and sequence driver stops.
        </p>
        <button
          type="button"
          @click="openCreateTripModal()"
          class="mt-2 inline-flex items-center gap-2 px-4 py-2 bg-[#1b3b5f] hover:bg-[#132c49] text-white rounded-lg text-xs font-bold shadow-sm transition cursor-pointer"
        >
          <Plus class="w-4 h-4" />
          <span>Create First Trip Manifest</span>
        </button>
      </div>

      <!-- Trips List -->
      <div v-else class="space-y-4">
        <div
          v-for="trip in tripsData.trips"
          :key="trip.id"
          class="bg-white rounded-xl border border-[#e5e2dc] shadow-xs overflow-hidden transition hover:shadow-sm"
        >
          <!-- Trip Card Header -->
          <div class="p-4 sm:p-5 bg-gray-50/70 border-b border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div class="flex items-center gap-3">
              <div
                class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                :class="trip.status === 'IN_TRANSIT' ? 'bg-emerald-500 text-white animate-pulse' : trip.status === 'COMPLETED' ? 'bg-gray-100 text-gray-600' : 'bg-[#1b3b5f]/10 text-[#1b3b5f]'"
              >
                <Truck class="w-5 h-5" />
              </div>
              <div>
                <div class="flex items-center gap-2.5 flex-wrap">
                  <h3 class="font-extrabold text-sm text-gray-900 tracking-tight font-mono">{{ trip.tripNumber }}</h3>
                  <span
                    class="px-2.5 py-0.5 rounded-full text-[10px] font-bold"
                    :class="trip.status === 'IN_TRANSIT'
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                      : trip.status === 'COMPLETED'
                      ? 'bg-gray-100 text-gray-700 border border-gray-200'
                      : 'bg-blue-50 text-blue-800 border border-blue-200'"
                  >
                    {{ trip.status === 'IN_TRANSIT' ? '🟢 In Transit (Live GPS)' : trip.status === 'COMPLETED' ? '✓ Completed' : 'Planned' }}
                  </span>
                </div>
                <div class="text-xs text-gray-500 mt-0.5 flex items-center gap-3 flex-wrap">
                  <span class="font-medium text-gray-700">Driver: <strong>{{ trip.driverName }}</strong></span>
                  <span v-if="trip.vehicleNumber">• Vehicle: {{ trip.vehicleNumber }}</span>
                  <span>• {{ trip.stops?.length || 0 }} Stops Manifest</span>
                </div>
              </div>
            </div>

            <!-- Progress Bar, Summary & Delete Action -->
            <div class="flex items-center gap-3 shrink-0 self-end sm:self-center">
              <div class="text-right">
                <span class="text-[11px] font-bold text-gray-600 block">
                  {{ trip.stops?.filter((s: any) => s.status === 'DELIVERED').length || 0 }} of {{ trip.stops?.length || 0 }} Delivered
                </span>
                <div class="w-28 h-1.5 bg-gray-200 rounded-full mt-1 overflow-hidden">
                  <div
                    class="h-full bg-emerald-500 rounded-full transition-all duration-300"
                    :style="{ width: `${((trip.stops?.filter((s: any) => s.status === 'DELIVERED').length || 0) / Math.max(1, trip.stops?.length || 1)) * 100}%` }"
                  ></div>
                </div>
              </div>

              <!-- Trip Sheet Button -->
              <button
                type="button"
                @click.stop="openTripSheet(trip)"
                class="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-[#1b3b5f] hover:text-[#132c49] bg-white hover:bg-[#eff6ff] border border-gray-200 hover:border-[#1b3b5f]/40 rounded-lg shadow-2xs transition-all cursor-pointer"
                title="Open & Print A5 Trip Sheet"
              >
                <FileText class="w-3.5 h-3.5 text-[#1b3b5f]" />
                <span class="hidden sm:inline">Trip Sheet</span>
              </button>

              <!-- End Trip Button -->
              <button
                v-if="trip.status !== 'COMPLETED'"
                type="button"
                @click.stop="handleCompleteTrip(trip)"
                :disabled="isCompletingTrip === trip.id"
                class="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-800 bg-white hover:bg-emerald-50 border border-gray-200 hover:border-emerald-300 rounded-lg shadow-2xs transition-all cursor-pointer disabled:opacity-50"
                title="Mark Trip Completed & All Orders Delivered"
              >
                <Loader2 v-if="isCompletingTrip === trip.id" class="w-3.5 h-3.5 animate-spin text-emerald-600" />
                <CheckCircle2 v-else class="w-3.5 h-3.5 text-emerald-600" />
                <span class="hidden sm:inline">End Trip</span>
              </button>

              <!-- Edit Trip Button -->
              <button
                type="button"
                @click.stop="openEditTripModal(trip)"
                class="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:text-[#1b3b5f] bg-white hover:bg-gray-50 border border-gray-200 hover:border-[#1b3b5f]/40 rounded-lg shadow-2xs transition-all cursor-pointer"
                title="Edit Trip Details & Stops"
              >
                <Pencil class="w-3.5 h-3.5 text-gray-600" />
                <span class="hidden sm:inline">Edit Trip</span>
              </button>

              <!-- Delete Entire Trip Button (Icon Only) -->
              <button
                type="button"
                @click.stop="handleDeleteTrip(trip)"
                :disabled="isDeletingTrip === trip.id"
                class="inline-flex items-center justify-center p-1.5 text-rose-600 hover:text-rose-700 bg-white hover:bg-rose-50 border border-gray-200 hover:border-rose-300 rounded-lg shadow-2xs transition-all cursor-pointer disabled:opacity-50"
                title="Delete this entire trip (orders return to Waiting)"
              >
                <Loader2 v-if="isDeletingTrip === trip.id" class="w-3.5 h-3.5 animate-spin text-rose-500" />
                <Trash2 v-else class="w-3.5 h-3.5 text-rose-500" />
              </button>
            </div>
          </div>

          <!-- Stops Table / Manifest Breakdown -->
          <div class="p-4 sm:p-5 space-y-3">
            <div class="text-[11px] font-bold text-gray-400 uppercase tracking-wider flex items-center justify-between">
              <span>Delivery Sequence & Stops Manifest</span>
              <span class="text-gray-400 text-[10px] font-normal">Use arrows (▲ / ▼) to reorder sequence</span>
            </div>

            <div class="space-y-2">
              <div
                v-for="(stop, sIdx) in trip.stops"
                :key="stop.id"
                class="p-3 bg-white rounded-lg border border-gray-100 hover:border-gray-300 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <!-- Stop Number + Reorder Arrows + Customer Info -->
                <div class="flex items-center gap-3 min-w-0 flex-1">
                  <!-- Sequence Number -->
                  <div class="w-7 h-7 rounded-full bg-gray-100 text-gray-700 font-extrabold text-xs flex items-center justify-center shrink-0 border border-gray-200">
                    {{ stop.stopSequence }}
                  </div>

                  <!-- Reorder Sequence Controls -->
                  <div class="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      @click="handleReorderStop(trip, sIdx, -1)"
                      :disabled="sIdx === 0 || trip.status === 'COMPLETED' || isReorderingStop"
                      class="p-1 rounded hover:bg-gray-100 text-gray-500 disabled:opacity-20 transition cursor-pointer"
                      title="Move stop earlier in sequence"
                    >
                      <ArrowUp class="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      @click="handleReorderStop(trip, sIdx, 1)"
                      :disabled="sIdx === trip.stops.length - 1 || trip.status === 'COMPLETED' || isReorderingStop"
                      class="p-1 rounded hover:bg-gray-100 text-gray-500 disabled:opacity-20 transition cursor-pointer"
                      title="Move stop later in sequence"
                    >
                      <ArrowDown class="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <!-- Customer / Address Info -->
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        @click="handleSelect(stop.orderId)"
                        class="font-bold text-gray-900 hover:text-[#1b3b5f] underline cursor-pointer"
                      >
                        {{ stop.order?.orderNumber || 'Order' }}
                      </button>
                      <span class="font-semibold text-gray-800">{{ stop.customerName }}</span>
                      <span v-if="stop.order?.customer?.company" class="text-gray-400">({{ stop.order.customer.company }})</span>
                    </div>
                    <div class="text-[11px] text-gray-500 truncate mt-0.5">
                      📍 {{ stop.addressLine }} {{ stop.city ? `• ${stop.city}` : '' }}
                      <span v-if="stop.landmark" class="text-gray-400">({{ stop.landmark }})</span>
                    </div>
                  </div>
                </div>

                <!-- Stop Status & Track Button -->
                <div class="flex items-center gap-2.5 shrink-0 justify-end">
                  <!-- Status Badge -->
                  <span
                    class="px-2.5 py-1 rounded-md text-[11px] font-bold"
                    :class="stop.status === 'DELIVERED'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : stop.status === 'IN_TRANSIT'
                      ? 'bg-blue-50 text-blue-800 border border-blue-200'
                      : 'bg-gray-50 text-gray-600 border border-gray-200'"
                  >
                    {{ stop.status === 'DELIVERED' ? '✓ Delivered' : stop.status === 'IN_TRANSIT' ? '🚚 Next Delivery' : '⏳ Pending' }}
                  </span>

                  <!-- Live Tracking Link -->
                  <a
                    v-if="stop.order?.orderNumber"
                    :href="`/track/${stop.order.orderNumber}`"
                    target="_blank"
                    class="p-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-600 hover:text-[#1b3b5f] transition"
                    title="Open Customer Live GPS Tracking Page"
                  >
                    <ExternalLink class="w-3.5 h-3.5" />
                  </a>

                  <!-- Remove Stop from Trip Button -->
                  <button
                    type="button"
                    @click.stop="handleRemoveStop(trip, stop)"
                    :disabled="isRemovingStop === stop.id || stop.status === 'DELIVERED'"
                    class="p-1.5 rounded-lg border border-gray-200 hover:border-rose-300 hover:bg-rose-50 text-gray-400 hover:text-rose-600 transition cursor-pointer disabled:opacity-20 disabled:cursor-not-allowed"
                    title="Remove this order from trip (returns to Waiting)"
                  >
                    <Loader2 v-if="isRemovingStop === stop.id" class="w-3.5 h-3.5 animate-spin text-rose-500" />
                    <X v-else class="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- VIEW 2: INDIVIDUAL ORDERS QUEUE -->
    <div v-else-if="viewMode === 'ORDERS'" class="space-y-4">
      <!-- Underline Tabs with Badges (Matching Billing & Packing) -->
      <div class="border-b border-gray-200">
        <nav class="-mb-px flex gap-6 sm:gap-8 overflow-x-auto no-scrollbar">
          <button 
            v-for="tab in (['WAITING', 'URGENT', 'DISPATCHED', 'DELIVERED', 'ON_HOLD', 'ALL'] as const)" :key="tab"
            @click="handleTabChange(tab)"
            class="whitespace-nowrap py-3 px-1 border-b-2 font-medium text-sm transition-colors flex items-center gap-2 cursor-pointer"
            :class="activeTab === tab ? 'border-[#1b3b5f] text-[#1b3b5f]' : 'border-transparent text-gray-500 hover:text-gray-900 hover:border-gray-300'"
          >
            <span v-if="tab === 'URGENT'">⚡</span>
            <span>
              {{ 
                tab === 'WAITING' ? 'Awaiting Dispatch' : 
                tab === 'URGENT' ? 'Urgent (Not Delivered)' : 
                tab === 'DISPATCHED' ? 'In Transit' : 
                tab === 'DELIVERED' ? 'Delivered' : 
                tab === 'ON_HOLD' ? 'On Hold' : 'All Orders' 
              }}
            </span>
            <span 
              class="px-2 py-0.5 rounded-full text-[10px] font-bold transition-colors"
              :class="[
                activeTab === tab
                  ? (tab === 'URGENT' ? 'bg-rose-100 text-rose-700' : 'bg-[#1b3b5f]/10 text-[#1b3b5f]')
                  : 'bg-gray-100 text-gray-600'
              ]"
            >
              {{ 
                tab === 'WAITING' ? counts.waiting : 
                tab === 'URGENT' ? counts.urgent : 
                tab === 'DISPATCHED' ? counts.dispatched : 
                tab === 'DELIVERED' ? counts.delivered : 
                tab === 'ON_HOLD' ? counts.onHold : counts.total 
              }}
            </span>
          </button>
        </nav>
      </div>

      <!-- Orders Table -->
      <div class="relative">
        <DeliveryTable 
          :isLoading="isSwitchingTab || isInitialLoading"
          :orders="data?.orders || []"
          :total="data?.total || 0"
          :selectedTripOrderIds="selectedTripOrderIds"
          v-model:page="page"
          v-model:limit="limit"
          v-model:search="search"
          v-model:startDate="startDate"
          v-model:endDate="endDate"
          v-model:status="status"
          v-model:billingStatus="billingStatus"
          v-model:packingStatus="packingStatus"
          v-model:deliveryStatus="deliveryStatus"
          v-model:salesPersonId="salesPersonId"
          @select="handleSelect"
          @toggleTripOrder="handleToggleTripOrder"
          @refresh="() => { refresh(); refreshStats(); refreshTrips(); }"
        />
      </div>
    </div>

    <!-- VIEW 3: ACKNOWLEDGEMENT RECEIPT -->
    <div v-else-if="viewMode === 'ACKNOWLEDGEMENT'" class="space-y-4">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-200 pb-3">
        <div class="flex items-center gap-2">
          <button
            type="button"
            @click="ackSubTab = 'PENDING'"
            class="px-3.5 py-2 rounded-lg text-xs font-bold transition flex items-center gap-2 cursor-pointer border"
            :class="ackSubTab === 'PENDING' ? 'bg-amber-50 text-amber-900 border-amber-300 shadow-2xs' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'"
          >
            <span>Pending</span>
            <span class="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-800">
              {{ ackPendingOrders.length }}
            </span>
          </button>
          <button
            type="button"
            @click="ackSubTab = 'RECEIVED'"
            class="px-3.5 py-2 rounded-lg text-xs font-bold transition flex items-center gap-2 cursor-pointer border"
            :class="ackSubTab === 'RECEIVED' ? 'bg-emerald-50 text-emerald-900 border-emerald-300 shadow-2xs' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'"
          >
            <span>Received</span>
            <span class="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800">
              {{ ackReceivedOrders.length }}
            </span>
          </button>
        </div>

        <div class="flex items-center gap-2 w-full sm:w-auto">
          <input
            v-model="ackSearch"
            type="text"
            placeholder="Search order, customer, driver, bill..."
            class="w-full sm:w-72 px-3 py-2 text-xs bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1b3b5f]/20 focus:border-[#1b3b5f]"
          />
          <button
            type="button"
            @click="refreshAck()"
            class="p-2 bg-white border border-gray-200 rounded-lg text-gray-600 hover:bg-gray-50 cursor-pointer shrink-0"
            title="Refresh"
          >
            <RefreshCw class="w-4 h-4" :class="{ 'animate-spin': pendingAck }" />
          </button>
        </div>
      </div>

      <div v-if="pendingAck && filteredAckOrders.length === 0" class="py-12 text-center text-xs text-gray-500">
        Loading delivered orders...
      </div>

      <div v-else-if="filteredAckOrders.length === 0" class="bg-white border border-dashed border-gray-300 rounded-xl p-10 text-center">
        <p class="text-sm font-bold text-gray-800">
          {{ ackSubTab === 'PENDING' ? 'No pending acknowledgements' : 'No received acknowledgements yet' }}
        </p>
        <p class="text-xs text-gray-500 mt-1">
          {{ ackSubTab === 'PENDING' ? 'All delivered orders have their acknowledgement receipt marked.' : 'Mark delivered orders as Ack Received from the Pending tab.' }}
        </p>
      </div>

      <template v-else>
        <!-- Desktop Table -->
        <div class="hidden md:block bg-white border border-gray-200 rounded-xl overflow-hidden shadow-2xs">
          <table class="w-full text-left text-xs">
            <thead class="bg-gray-50 border-b border-gray-200 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
              <tr>
                <th class="px-4 py-3">Order</th>
                <th class="px-4 py-3">Customer</th>
                <th class="px-4 py-3">Driver / Delivered</th>
                <th class="px-4 py-3">Ack Status</th>
                <th class="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr v-for="ord in filteredAckOrders" :key="ord.id" class="hover:bg-gray-50/70 transition-colors">
                <td class="px-4 py-3">
                  <button
                    type="button"
                    @click="handleSelect(ord)"
                    class="font-mono font-bold text-[#1b3b5f] hover:underline cursor-pointer"
                  >
                    {{ ord.orderNumber }}
                  </button>
                  <div v-if="ord.billingStatus?.invoiceNumber" class="text-[11px] text-gray-500 font-mono mt-0.5">
                    Inv #{{ ord.billingStatus.invoiceNumber }}
                  </div>
                </td>
                <td class="px-4 py-3">
                  <div class="font-semibold text-gray-900">{{ ord.customer?.company || ord.customer?.name || 'Customer' }}</div>
                  <div v-if="ord.customer?.city" class="text-[11px] text-gray-500">{{ ord.customer.city }}</div>
                </td>
                <td class="px-4 py-3 text-gray-600">
                  <div class="font-medium text-gray-800">{{ ord.deliveryStatus?.driverName || '—' }}</div>
                  <div v-if="ord.deliveryStatus?.deliveredAt" class="text-[11px] text-gray-500">
                    {{ new Date(ord.deliveryStatus.deliveredAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) }}
                  </div>
                </td>
                <td class="px-4 py-3">
                  <span
                    v-if="ord.deliveryStatus?.ackReceived"
                    class="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200"
                  >
                    Ack Received
                  </span>
                  <span
                    v-else
                    class="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200"
                  >
                    Ack Pending
                  </span>
                  <div v-if="ord.deliveryStatus?.ackReceived && ord.deliveryStatus?.ackReceivedAt" class="text-[10px] text-gray-500 mt-1">
                    {{ new Date(ord.deliveryStatus.ackReceivedAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) }}
                    <span v-if="ord.deliveryStatus?.ackReceivedBy">• {{ ord.deliveryStatus.ackReceivedBy }}</span>
                  </div>
                </td>
                <td class="px-4 py-3 text-right">
                  <button
                    type="button"
                    :disabled="savingAckId === ord.id"
                    @click="toggleAcknowledgement(ord, !ord.deliveryStatus?.ackReceived)"
                    class="px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer disabled:opacity-50"
                    :class="ord.deliveryStatus?.ackReceived
                      ? 'bg-white border border-gray-300 text-gray-700 hover:bg-gray-50'
                      : 'bg-[#1b3b5f] text-white hover:bg-[#132c49]'"
                  >
                    {{ savingAckId === ord.id ? 'Saving...' : (ord.deliveryStatus?.ackReceived ? 'Mark Pending' : 'Mark Ack Received') }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Mobile Cards -->
        <div class="md:hidden space-y-2.5">
          <div v-for="ord in filteredAckOrders" :key="'m-' + ord.id" class="bg-white border border-gray-200 rounded-xl p-3.5 space-y-2.5 shadow-2xs">
            <div class="flex items-start justify-between gap-2">
              <div>
                <button
                  type="button"
                  @click="handleSelect(ord)"
                  class="font-mono text-sm font-bold text-[#1b3b5f] hover:underline cursor-pointer"
                >
                  {{ ord.orderNumber }}
                </button>
                <div class="text-xs font-semibold text-gray-900 mt-0.5">
                  {{ ord.customer?.company || ord.customer?.name || 'Customer' }}
                </div>
              </div>
              <span
                class="px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0"
                :class="ord.deliveryStatus?.ackReceived
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'"
              >
                {{ ord.deliveryStatus?.ackReceived ? 'Ack Received' : 'Ack Pending' }}
              </span>
            </div>
            <div class="flex items-center justify-between text-[11px] text-gray-500">
              <span>Driver: {{ ord.deliveryStatus?.driverName || '—' }}</span>
              <span v-if="ord.billingStatus?.invoiceNumber" class="font-mono">Inv #{{ ord.billingStatus.invoiceNumber }}</span>
            </div>
            <button
              type="button"
              :disabled="savingAckId === ord.id"
              @click="toggleAcknowledgement(ord, !ord.deliveryStatus?.ackReceived)"
              class="w-full py-2 rounded-lg text-xs font-bold transition cursor-pointer disabled:opacity-50"
              :class="ord.deliveryStatus?.ackReceived
                ? 'bg-white border border-gray-300 text-gray-700 hover:bg-gray-50'
                : 'bg-[#1b3b5f] text-white hover:bg-[#132c49]'"
            >
              {{ savingAckId === ord.id ? 'Saving...' : (ord.deliveryStatus?.ackReceived ? 'Mark Pending' : 'Mark Ack Received') }}
            </button>
          </div>
        </div>
      </template>
    </div>

    <!-- Detail Panel -->
    <OrderDetailPanel 
      v-model:orderId="selectedOrderId"
      :isOpen="isPanelOpen"
      context="delivery"
      @close="handlePanelClose"
      @updated="(updatedOrder) => { performSilentSync(updatedOrder); }"
    />

    <!-- Create / Edit Trip Manifest Modal -->
    <CreateTripModal
      :isOpen="isCreateTripModalOpen"
      :preselectedOrderIds="selectedTripOrderIds"
      :editTrip="selectedEditTrip"
      @close="closeTripModal"
      @created="onTripCreated"
      @updated="onTripUpdated"
    />

    <!-- Trip Sheet Modal -->
    <TripSheetModal
      :isOpen="isTripSheetModalOpen"
      :trip="selectedSheetTrip"
      @close="isTripSheetModalOpen = false"
      @saved="onTripSheetSaved"
    />

    <!-- Floating Bottom Trip Draft Confirmation Bar -->
    <Transition
      enter-active-class="transition duration-300 ease-out transform"
      enter-from-class="translate-y-20 opacity-0"
      enter-to-class="translate-y-0 opacity-100"
      leave-active-class="transition duration-200 ease-in transform"
      leave-from-class="translate-y-0 opacity-100"
      leave-to-class="translate-y-20 opacity-0"
    >
      <div 
        v-if="selectedTripOrderIds.length > 0"
        class="fixed top-4 sm:top-auto sm:bottom-6 left-1/2 -translate-x-1/2 z-40 w-full max-w-xl px-3 sm:px-4 pointer-events-auto"
      >
        <div class="bg-gray-900/95 backdrop-blur-md text-white rounded-2xl shadow-2xl border border-gray-700/60 p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4">
          <!-- Row 1 on mobile, Left side on desktop -->
          <div class="flex items-center justify-between sm:justify-start gap-3 min-w-0">
            <div class="flex items-center gap-2.5 min-w-0">
              <div class="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-[#1b3b5f] flex items-center justify-center shrink-0 shadow-sm text-white">
                <Truck class="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <span class="text-xs sm:text-sm font-bold text-white tracking-tight">Trip Draft</span>
                  <span class="inline-flex items-center justify-center text-center px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full text-[10px] sm:text-xs font-black bg-emerald-400 text-gray-950 leading-none select-none tracking-normal shrink-0">
                    {{ selectedTripOrderIds.length }} {{ selectedTripOrderIds.length === 1 ? 'order' : 'orders' }}
                  </span>
                </div>
                <p class="text-[11px] text-gray-300 truncate hidden sm:block">
                  Select more orders from table or proceed to assign driver & manifest.
                </p>
              </div>
            </div>

            <!-- Clear button on mobile (top right) -->
            <button
              type="button"
              @click="handleClearTripSelection"
              class="sm:hidden px-2.5 py-1 text-xs font-semibold text-gray-400 hover:text-white transition cursor-pointer shrink-0"
            >
              Clear
            </button>
          </div>

          <!-- Row 2 on mobile (Full-width action button), Right side on desktop -->
          <div class="flex items-center gap-2 shrink-0 w-full sm:w-auto">
            <!-- Clear button on desktop -->
            <button
              type="button"
              @click="handleClearTripSelection"
              class="hidden sm:block px-3 py-2 text-xs font-semibold text-gray-400 hover:text-white transition cursor-pointer"
            >
              Clear
            </button>
            <button
              type="button"
              @click="openCreateTripModal()"
              class="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#1b3b5f] hover:bg-[#132c49] text-white rounded-xl text-xs sm:text-sm font-bold shadow-md transition-all active:scale-95 cursor-pointer"
            >
              <span>Confirm & Create Trip</span>
              <ChevronRight class="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>
