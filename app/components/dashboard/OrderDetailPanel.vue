<script setup lang="ts">
import { ref, watch, computed, nextTick, onMounted, onUnmounted } from 'vue'
import { X, MoreHorizontal, Lock, Edit, Package, PackageCheck, PackageX, Truck, Check, Box, Plus, Trash2, MapPin, AlertCircle, AlertTriangle, Ban, CheckCheck, CheckCircle2, Zap, User, IndianRupee, Clock, Building2, Phone, FileText, Calendar, Copy, Share2, ChevronRight, Car, GitFork, SlidersHorizontal, Loader2, Save, Link2, UserCheck, Calculator, LayoutList, ChevronUp, ChevronDown, Tag, PackageSearch, Layers, ArrowLeft, ArrowRight, TrendingUp, Download } from 'lucide-vue-next'
import StatusBadge from '~/components/ui/StatusBadge.vue'
import GenerateBillModal from '~/components/dashboard/GenerateBillModal.vue'
import SetDeliveryPinModal from '~/components/dashboard/SetDeliveryPinModal.vue'
import PartyVehicleHandoverModal from '~/components/dashboard/PartyVehicleHandoverModal.vue'
import AdminOrderStatusModal from '~/components/dashboard/AdminOrderStatusModal.vue'
import LinkCustomerModal from '~/components/dashboard/LinkCustomerModal.vue'
import LinkItemModal from '~/components/dashboard/LinkItemModal.vue'
import CreateBatchModal from '~/components/dashboard/CreateBatchModal.vue'
import LoadingTopBar from '~/components/ui/LoadingTopBar.vue'
import CustomSelect from '~/components/ui/CustomSelect.vue'
import SearchCombobox from '~/components/ui/SearchCombobox.vue'
import ConfirmDiscardModal from '~/components/ui/ConfirmDiscardModal.vue'
import { formatCurrency, formatPriceExact, formatDateTime, formatDate, formatTime, getDisplayStatus, getOverallColor, getStatusColor } from '~~/app/lib/utils'
import type { Order } from '~/types'
import { useSnackbar } from '~/composables/useSnackbar'
import { useRealtimeSync } from '~/composables/useRealtimeSync'
import { generateOrderSlipImage } from '~/utils/orderSlipImage'

const isPinModalOpen = ref(false)
const isHandoverModalOpen = ref(false)
const isAdminStatusModalOpen = ref(false)
const isBatchModalOpen = ref(false)
const batchModalMode = ref<'create' | 'edit'>('create')
const batchModalOrderId = ref<string | null>(null)
const batchModalData = ref<any | null>(null)
const batchModalParentOrderId = ref<string | null>(null)
const isLinkModalOpen = ref(false)
const isLinkItemModalOpen = ref(false)
const isHeaderMenuOpen = ref(false)
const isSilentRefreshing = ref(false)
const selectedItemForLinking = ref<any>(null)

const handleCustomerLinked = (updatedOrder: any) => {
  if (updatedOrder) {
    order.value = { ...order.value, ...updatedOrder }
  }
  emit('updated', updatedOrder)
}

const openLinkItemModal = (item: any) => {
  selectedItemForLinking.value = item
  isLinkItemModalOpen.value = true
}

const handleItemLinked = (updatedOrder: any) => {
  if (updatedOrder) {
    order.value = { ...order.value, ...updatedOrder }
  }
  emit('updated', updatedOrder)
  showSaved('Item linked to Busy product successfully!')
  notifyChange({ orderId: order.value?.id, action: 'ORDER_UPDATED' })
}

const isMasterWithBatches = computed(() => {
  return Boolean(!order.value?.parentOrderId && Array.isArray(order.value?.batches) && order.value.batches.length > 0)
})

const openAdminStatusModal = () => {
  if (isMasterWithBatches.value) {
    showError("This order is split into batches - can't edit master order status directly.")
    return
  }
  isAdminStatusModalOpen.value = true
}

const onAdminStatusUpdated = (updatedOrder: any) => {
  if (updatedOrder) {
    order.value = { ...order.value, ...updatedOrder }
  }
  emit('updated', updatedOrder)
}

const { showEditing, showSaving, showSaved, showError, hide } = useSnackbar()
const { paymentTermsOptions, sheetSizesOptions } = useMasters()
const { notifyChange, onOrderSync } = useRealtimeSync()
const { animateStagger, animateModalOpen, initContext } = useGsapAnimation()
const itemsTbodyRef = ref<HTMLElement | null>(null)
const cancelModalCardRef = ref<HTMLElement | null>(null)
const mismatchModalCardRef = ref<HTMLElement | null>(null)
const editModalCardRef = ref<HTMLElement | null>(null)

const props = withDefaults(defineProps<{
  orderId: string | null
  isOpen: boolean
  context?: 'billing' | 'packing' | 'delivery' | 'overview' | 'approval' | 'orders'
}>(), {
  context: 'orders'
})

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'updated', updatedOrder?: any): void
  (e: 'reviewApprove', order: Order): void
  (e: 'create-batch', id: string): void
  (e: 'split-order', id: string): void
  (e: 'update:orderId', id: string): void
}>()

const { user, hasRole, canEditOrders, canCancelOrders, canEditOrderStatus, canLinkBusyData, canEditConvertedQuotationOrders, canManageBatches, canAccessPage } = useAuth()
const order = ref<Order | null>(null)
const isLoading = ref(false)

// Admin-only Margin & Profitability Summary (Strictly Admin only, collapsed by default)
const isMarginExpanded = ref(false)
const marginData = ref<any>(null)
const isLoadingMargin = ref(false)

const fetchOrderMargin = async (orderId: string) => {
  if (user.value?.role !== 'ADMIN' || !orderId) {
    marginData.value = null
    return
  }
  isLoadingMargin.value = true
  try {
    const res: any = await $fetch(`/api/orders/${orderId}/margin`)
    if (res?.success) {
      marginData.value = res
    }
  } catch (err) {
    console.error('Failed to fetch order margin details:', err)
  } finally {
    isLoadingMargin.value = false
  }
}
const activeTab = ref<'DETAILS' | 'MASTER_ORDER' | 'BATCHES' | 'TIMELINE' | 'NOTES'>('DETAILS')

// Master Order & Batch Pools
const isMasterOrder = computed(() => Boolean(order.value && !order.value.parentOrderId))
const isChildBatch = computed(() => Boolean(order.value?.parentOrderId))

const poolMetrics = computed(() => {
  if (!order.value) return { totalOrdered: 0, totalBatched: 0, totalPending: 0, batchedPercent: 0 }
  const masterItems = order.value.items || []
  const batches = (order.value as any)?.batches || []

  let totalOrdered = 0
  for (const itm of masterItems) {
    totalOrdered += Number(itm.approvedQuantity ?? itm.quantity ?? 0)
  }

  let totalBatched = 0
  for (const b of batches) {
    if (b.overallStatus === 'CANCELLED') continue
    for (const bi of (b.items || [])) {
      totalBatched += Number(bi.quantity || 0)
    }
  }

  const totalPending = Math.max(0, totalOrdered - totalBatched)
  const batchedPercent = totalOrdered > 0 ? Math.min(100, Math.round((totalBatched / totalOrdered) * 100)) : 0

  return {
    totalOrdered,
    totalBatched,
    totalPending,
    batchedPercent
  }
})

const getItemPoolAllocated = (item: any) => {
  if (!order.value) return 0
  const batches = (order.value as any)?.batches || []
  let allocated = 0
  for (const b of batches) {
    if (b.overallStatus === 'CANCELLED') continue
    for (const bi of (b.items || [])) {
      if (bi.productId && item.productId && bi.productId === item.productId) {
        allocated += Number(bi.quantity || 0)
      } else if (bi.productName && (item.productName || item.product?.name) && bi.productName.trim().toLowerCase() === (item.productName || item.product?.name || '').trim().toLowerCase()) {
        allocated += Number(bi.quantity || 0)
      }
    }
  }
  return allocated
}

const getItemPoolPending = (item: any) => {
  const ordered = Number(item.approvedQuantity ?? item.quantity ?? 0)
  const allocated = getItemPoolAllocated(item)
  return Math.max(0, ordered - allocated)
}

const canCreateBatch = computed(() => {
  if (!order.value) return false
  if (isChildBatch.value) return false
  if (order.value.overallStatus === 'CANCELLED') return false
  if (order.value.deliveryStatus?.status === 'DELIVERED') return false
  if (!order.value.isApproved) return false
  if (isBillGenerated.value && (!order.value?.batches || order.value.batches.length === 0)) return false
  // If master order and has pending pool
  if (poolMetrics.value.totalPending <= 0 && ((order.value as any)?.batches?.length || 0) > 0) return false
  return canManageBatches.value
})

const canSplitCurrentOrder = computed(() => canCreateBatch.value)

const openCreateBatchModal = () => {
  if (!order.value) return
  batchModalMode.value = 'create'
  batchModalOrderId.value = order.value.parentOrderId || order.value.id
  batchModalData.value = null
  batchModalParentOrderId.value = null
  isBatchModalOpen.value = true
}

const onBatchSuccess = async (result?: any) => {
  isBatchModalOpen.value = false
  await fetchOrder(order.value?.id || '', true)
  emit('updated')
}

const isTogglingHold = ref<string | null>(null)
const toggleBatchHold = async (batchId: string) => {
  if (isTogglingHold.value) return
  isTogglingHold.value = batchId
  try {
    const res = await $fetch<any>(`/api/orders/${batchId}/toggle-batch-hold`, { method: 'POST' })
    showSaved(res.message || 'Batch status updated!')
    notifyChange({ action: res.isBatchOnHold ? 'BATCH_HELD' : 'BATCH_RELEASED', orderId: batchId })
    await fetchOrder(order.value?.id || '', true)
    emit('updated')
  } catch (err: any) {
    showError(err.data?.message || 'Failed to toggle batch hold status')
  } finally {
    isTogglingHold.value = null
  }
}

// Expandable batch product details in Batches Tab
const expandedBatchIds = ref<Record<string, boolean>>({})
const toggleBatchExpanded = (batchId: string) => {
  expandedBatchIds.value[batchId] = !expandedBatchIds.value[batchId]
}

const getBatchTotalQty = (batch: any) => {
  return (batch.items || []).reduce((sum: number, itm: any) => sum + (Number(itm.quantity) || 0), 0)
}

const editBatchById = (batch: any) => {
  if (!batch) return
  batchModalMode.value = 'edit'
  batchModalOrderId.value = batch.id
  batchModalData.value = batch
  batchModalParentOrderId.value = isChildBatch.value ? order.value?.parentOrderId : order.value?.id
  isBatchModalOpen.value = true
}

const getBatchPipeline = (batch: any) => {
  // 1. Packing
  const packStat = batch.packingStatus?.status
  let packStatus: 'completed' | 'in_progress' | 'paused' | 'waiting' = 'waiting'
  let packText = 'Pending'
  if (packStat === 'PACKED' || packStat === 'COMPLETED') {
    packStatus = 'completed'
    packText = 'Packed'
  } else if (batch.isBatchOnHold) {
    packStatus = 'paused'
    packText = 'Paused'
  } else {
    packStatus = 'in_progress'
    packText = 'Queue'
  }

  // 2. Billing
  const billStat = batch.billingStatus?.status
  let billStatus: 'completed' | 'in_progress' | 'waiting' = 'waiting'
  let billText = 'Awaiting'
  if (billStat === 'GENERATED' || Boolean(batch.billingStatus?.invoiceNumber)) {
    billStatus = 'completed'
    billText = 'Invoiced'
  } else if (packStatus === 'completed') {
    billStatus = 'in_progress'
    billText = 'Ready'
  }

  // 3. Delivery
  const delvStat = batch.deliveryStatus?.status
  let delvStatus: 'completed' | 'in_progress' | 'ack_pending' | 'waiting' = 'waiting'
  let delvText = 'Pending'
  if (delvStat === 'DELIVERED') {
    if ((batch.deliveryStatus as any)?.ackReceived) {
      delvStatus = 'completed'
      delvText = 'Ack Received'
    } else {
      delvStatus = 'ack_pending'
      delvText = 'Ack Pending'
    }
  } else if (delvStat === 'OUT_FOR_DELIVERY' || delvStat === 'DISPATCHED') {
    delvStatus = 'in_progress'
    delvText = 'On Road'
  }

  return [
    { key: 'P', label: 'Packing', status: packStatus, statusText: packText },
    { key: 'B', label: 'Billing', status: billStatus, statusText: billText },
    { key: 'D', label: 'Delivery', status: delvStatus, statusText: delvText }
  ]
}

// Per-tab scroll position persistence
const drawerBodyRef = ref<HTMLElement | null>(null)
const tabScrollPositions = ref<Record<string, number>>({})

const switchTab = async (newTab: 'DETAILS' | 'MASTER_ORDER' | 'BATCHES' | 'TIMELINE' | 'NOTES') => {
  if (activeTab.value === newTab) return
  if (drawerBodyRef.value) {
    tabScrollPositions.value[activeTab.value] = drawerBodyRef.value.scrollTop
  }
  activeTab.value = newTab
  await nextTick()
  if (drawerBodyRef.value) {
    const savedPos = tabScrollPositions.value[newTab] ?? 0
    drawerBodyRef.value.scrollTop = savedPos
  }
}

const navigationTabs = computed(() => {
  const tabs: Array<{ id: 'DETAILS' | 'MASTER_ORDER' | 'BATCHES' | 'TIMELINE' | 'NOTES', label: string, badge?: any }> = []

  if (isChildBatch.value) {
    tabs.push({ id: 'DETAILS', label: 'Batch Details', badge: order.value?.items?.length })
    const masterItemsCount = (order.value as any)?.parentOrder?.items?.length
    tabs.push({ id: 'MASTER_ORDER', label: 'Master Order Details', badge: masterItemsCount || undefined })
    tabs.push({ id: 'TIMELINE', label: 'Timeline', badge: order.value?.timeline?.length })
    tabs.push({ id: 'NOTES', label: 'Notes', badge: order.value?.notes ? '•' : null })
  } else {
    tabs.push({ id: 'DETAILS', label: 'Details', badge: order.value?.items?.length })
    const batchesCount = (order.value as any)?.batches?.length || 0
    tabs.push({ id: 'BATCHES', label: 'Batches', badge: batchesCount > 0 ? String(batchesCount) : undefined })
    tabs.push({ id: 'TIMELINE', label: 'Timeline', badge: order.value?.timeline?.length })
    tabs.push({ id: 'NOTES', label: 'Notes', badge: order.value?.notes ? '•' : null })
  }

  return tabs
})

watch(() => order.value?.id, () => {
  tabScrollPositions.value = {}
  if (isChildBatch.value && activeTab.value === 'BATCHES') {
    activeTab.value = 'DETAILS'
  } else if (!isChildBatch.value && activeTab.value === 'MASTER_ORDER') {
    activeTab.value = 'DETAILS'
  }
})

const isReleasingBatch = ref(false)
const releaseBatch = async (batchId: string) => {
  if (isReleasingBatch.value) return
  isReleasingBatch.value = true
  try {
    await $fetch(`/api/orders/${batchId}/release-batch`, { method: 'POST' })
    showSaved('Batch released to packing queue!')
    notifyChange({ action: 'BATCH_RELEASED', orderId: batchId })
    await fetchOrder(order.value?.id || '', true)
    emit('updated')
  } catch (err: any) {
    showError(err.data?.message || 'Failed to release batch')
  } finally {
    isReleasingBatch.value = false
  }
}

interface NavigationEntry {
  orderId: string
  activeTab: 'DETAILS' | 'MASTER_ORDER' | 'BATCHES' | 'TIMELINE' | 'NOTES'
  scrollTop?: number
}

const navigationStack = ref<NavigationEntry[]>([])

const getActualCreatorName = (targetOrder: any): string | null => {
  if (!targetOrder) return null
  const createdEntry = targetOrder.timeline?.find((t: any) => t.action?.includes('Created'))
  const performer = createdEntry?.performedBy
  if (!performer?.name) return null
  if (performer.id && targetOrder.salesPersonId && performer.id === targetOrder.salesPersonId) {
    return null
  }
  if (performer.name.trim() === (targetOrder.salesPerson?.name || '').trim()) {
    return null
  }
  return performer.name
}

const canGoBack = computed(() => {
  return navigationStack.value.length > 0 || (isChildBatch.value && Boolean(order.value?.parentOrderId))
})

const backButtonLabel = computed(() => {
  if (navigationStack.value.length > 0) {
    if (isChildBatch.value) {
      const parentNum = (order.value as any)?.parentOrder?.orderNumber
      return parentNum ? `Back to ${parentNum}` : 'Back to Master'
    }
    return 'Back'
  }
  if (isChildBatch.value && order.value?.parentOrderId) {
    const parentNum = (order.value as any)?.parentOrder?.orderNumber
    return parentNum ? `Back to ${parentNum}` : 'Back to Master'
  }
  return 'Back'
})

const switchToOrder = async (orderId: string, pushToStack = true) => {
  if (orderId && orderId !== order.value?.id) {
    if (pushToStack && order.value?.id) {
      navigationStack.value.push({
        orderId: order.value.id,
        activeTab: activeTab.value,
        scrollTop: drawerBodyRef.value ? drawerBodyRef.value.scrollTop : 0
      })
    }
    activeTab.value = 'DETAILS'
    if (drawerBodyRef.value) {
      drawerBodyRef.value.scrollTop = 0
    }
    order.value = null
    await fetchOrder(orderId)
    emit('update:orderId', orderId)
  }
}

const goBack = async () => {
  if (navigationStack.value.length > 0) {
    const prev = navigationStack.value.pop()!
    await fetchOrder(prev.orderId)
    emit('update:orderId', prev.orderId)
    if (prev.activeTab) {
      activeTab.value = prev.activeTab
    }
    nextTick(() => {
      if (drawerBodyRef.value && prev.scrollTop !== undefined) {
        drawerBodyRef.value.scrollTop = prev.scrollTop
      }
    })
  } else if (order.value?.parentOrderId) {
    const parentId = order.value.parentOrderId
    await fetchOrder(parentId)
    emit('update:orderId', parentId)
    activeTab.value = 'BATCHES'
  }
}

const isConvertedFromQuotation = computed(() => {
  return Boolean(order.value?.isConvertedFromQuotation)
})

const isBillGenerated = computed(() => {
  return order.value?.billingStatus?.status === 'GENERATED' || Boolean(order.value?.billingStatus?.invoiceNumber)
})

const isFreightChargeItem = (item: any): boolean => {
  if (!item) return false
  const n = (item.product?.name || item.name || item.productName || '').toLowerCase()
  const s = (item.product?.sku || item.sku || '').toLowerCase()
  const c = (item.product?.category?.name || '').toLowerCase()
  const h = (item.product?.hsnCode || item.hsnCode || '').trim()
  return (
    n.includes('freight') ||
    n.includes('transport') ||
    n.includes('cartage') ||
    n.includes('shipping') ||
    s.includes('freight') ||
    s.includes('transport') ||
    c.includes('freight') ||
    c.includes('transport') ||
    c === 'services' ||
    c === 'service' ||
    h === '996511' ||
    h.startsWith('99')
  )
}

const isItemOutOfStock = (item: any): boolean => {
  if (!item || isFreightChargeItem(item)) return false
  const stock = item.product?.stock !== undefined && item.product?.stock !== null
    ? Number(item.product.stock)
    : (item.stock !== undefined && item.stock !== null ? Number(item.stock) : null)

  if (stock === null) return false
  const qty = Number(item.approvedQuantity ?? item.quantity ?? 1)
  return stock <= 0 || stock < qty
}

const outOfStockItems = computed(() => {
  if (!order.value?.items) return []
  return order.value.items.filter((i: any) => isItemOutOfStock(i))
})

const hasOutOfStockItems = computed(() => outOfStockItems.value.length > 0)

const canCancelOrder = computed(() => {
  if (!order.value) return false
  if (order.value.overallStatus === 'CANCELLED' || order.value.overallStatus === 'DELIVERED') return false
  if (isBillGenerated.value) return false

  return canCancelOrders.value
})

const canEditCurrentOrder = computed(() => {
  if (!order.value) return false
  if (order.value.overallStatus === 'CANCELLED') return false
  if (isBillGenerated.value) return false
  if (isConvertedFromQuotation.value && !canEditConvertedQuotationOrders.value) return false

  return canEditOrders.value
})

const canGenerateBill = computed(() => {
  if (props.context !== 'billing') return false
  if (!order.value) return false
  if (order.value.overallStatus === 'CANCELLED') return false
  if (order.value.billingStatus?.status === 'GENERATED') return false
  if (!order.value.isApproved) return false
  if (order.value.packingStatus?.status !== 'PACKED') return false
  return hasRole('ADMIN', 'BILLING')
})

const hasFooterActionButtons = computed(() => {
  if (props.context === 'packing') {
    return Boolean(
      hasRole('ADMIN', 'PACKING') && 
      order.value?.overallStatus !== 'CANCELLED' &&
      order.value?.isApproved
    )
  }
  if (props.context === 'billing') {
    return Boolean(
      (hasRole('ADMIN', 'BILLING') && order.value?.billingStatus?.status !== 'GENERATED' && order.value?.overallStatus !== 'CANCELLED' && order.value?.deliveryStatus?.status !== 'DISPATCHED' && order.value?.deliveryStatus?.status !== 'DELIVERED') ||
      canGenerateBill.value ||
      order.value?.billingStatus?.status === 'GENERATED'
    )
  }
  if (props.context === 'approval') {
    return Boolean(
      (!order.value?.isApproved && order.value?.overallStatus !== 'CANCELLED') ||
      order.value?.isApproved
    )
  }
  return false
})

const customerPhones = computed(() => {
  if (!order.value?.customer) return []
  const list: { display: string; number: string }[] = []
  const rawPhones = [order.value.customer.phone, (order.value.customer as any).alternatePhone].filter(Boolean)
  
  for (const raw of rawPhones) {
    const parts = String(raw).split(/[,;/|\n]+/).map(p => p.trim()).filter(Boolean)
    for (const p of parts) {
      const cleanDigits = p.replace(/[^\d+]/g, '')
      if (cleanDigits.length >= 5 && !list.some(item => item.number === cleanDigits)) {
        list.push({
          display: p,
          number: cleanDigits
        })
      }
    }
  }
  return list
})

const formatInrAmount = (val: number) => {
  return Number(val || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
}

const isSharingSlip = ref(false)
const isShareSlipModalOpen = ref(false)
const shareSlipDataUrl = ref('')
const shareSlipBlob = ref<Blob | null>(null)
const shareSlipOrderNumber = ref('')
const sharingBatchId = ref<string | null>(null)

const isMobileDeviceOrViewport = () => {
  if (typeof window === 'undefined') return false
  return window.innerWidth < 768 || window.matchMedia?.('(pointer: coarse)').matches
}

const shareSlipImageForOrder = async (o: any, targetApp: 'whatsapp' | '' = 'whatsapp') => {
  if (!o) return
  const { blob, dataUrl } = await generateOrderSlipImage(o, formatDateTime)
  shareSlipBlob.value = blob
  shareSlipDataUrl.value = dataUrl
  shareSlipOrderNumber.value = o.orderNumber || 'order-slip'

  const fileName = `${o.orderNumber || 'order-slip'}.png`
  const custName = String(o.customer?.company || o.customer?.name || o.customerName || '').trim()
  const urgentPrefix = o.isUrgent && o.overallStatus !== 'CANCELLED' ? '⚡ *URGENT*\n' : ''
  const caption = custName
    ? `${urgentPrefix}*Order #${o.orderNumber}* — *${custName}*\nOrder Summary Slip`
    : `${urgentPrefix}*Order #${o.orderNumber}*\nOrder Summary Slip`

  // 1. Android Capacitor Native Share Bridge
  const isAndroidApp =
    typeof window !== 'undefined' && (
      (window as any).isSiliconOMSApp === true ||
      !!(window as any).AndroidBridge ||
      !!(window as any).Capacitor?.Plugins?.OMSBridge ||
      navigator.userAgent.includes('SiliconOMSApp')
    )

  if (isAndroidApp) {
    if ((window as any).Capacitor?.Plugins?.OMSBridge?.shareImage) {
      await (window as any).Capacitor.Plugins.OMSBridge.shareImage({
        base64Data: dataUrl,
        fileName,
        message: caption,
        targetApp,
        phoneNumber: '',
      })
      showSaved(targetApp === 'whatsapp' ? 'Opening WhatsApp with order slip...' : 'Opening share sheet with batch slip...')
      return
    }

    if ((window as any).AndroidBridge?.shareImage) {
      ;(window as any).AndroidBridge.shareImage(dataUrl, fileName, caption, targetApp, '')
      showSaved(targetApp === 'whatsapp' ? 'Opening WhatsApp with order slip...' : 'Opening share sheet with batch slip...')
      return
    }
  }

  const file = new File([blob], fileName, { type: 'image/png' })

  // 2. Standard Web Browser (Web Share API for PNG image)
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        files: [file],
        title: `Order #${o.orderNumber}`,
      })
      return
    } catch (err: any) {
      if (err?.name === 'AbortError') return
    }
  }

  // 3. Mobile fallback: open slip preview modal
  if (isMobileDeviceOrViewport()) {
    isShareSlipModalOpen.value = true
    return
  }

  // 4. Desktop: copy PNG directly to clipboard for instant Ctrl+V paste
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof ClipboardItem !== 'undefined') {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      showSaved(targetApp === 'whatsapp' ? 'Order slip image copied — paste in WhatsApp (Ctrl+V)!' : 'Batch order slip image copied to clipboard!')
      return
    } catch {
      // Fall through to simple share modal
    }
  }

  // 5. Final fallback: open simple share modal
  isShareSlipModalOpen.value = true
}

const shareOrderOnWhatsApp = async () => {
  const o = order.value
  if (!o || isSharingSlip.value) return

  isSharingSlip.value = true
  try {
    await shareSlipImageForOrder(o, 'whatsapp')
  } catch (err: any) {
    console.error('Failed to share order slip:', err)
    showError('Could not generate order slip image')
  } finally {
    isSharingSlip.value = false
  }
}

const shareBatchSlip = async (batch: any) => {
  if (!batch?.id || sharingBatchId.value) return
  sharingBatchId.value = batch.id
  try {
    let targetOrder: any = batch.id === order.value?.id ? order.value : null
    if (!targetOrder) {
      const fetched = await $fetch<Order>(`/api/orders/${batch.id}`)
      targetOrder = {
        ...fetched,
        customer: fetched?.customer || order.value?.customer,
        salesPerson: fetched?.salesPerson || order.value?.salesPerson,
        paymentTerms: fetched?.paymentTerms || order.value?.paymentTerms,
        deliveryAddress: fetched?.deliveryAddress || order.value?.deliveryAddress,
      }
    }
    await shareSlipImageForOrder(targetOrder, '')
  } catch (err: any) {
    console.error('Failed to share batch order slip:', err)
    showError('Could not generate batch order slip')
  } finally {
    sharingBatchId.value = null
  }
}

const downloadSlipImage = () => {
  if (!shareSlipDataUrl.value || (!order.value && !shareSlipOrderNumber.value)) return
  const link = document.createElement('a')
  link.download = `${shareSlipOrderNumber.value || order.value?.orderNumber || 'order-slip'}.png`
  link.href = shareSlipDataUrl.value
  link.click()
  showSaved(`Saved ${link.download}`)
}

const copySlipImageFromModal = async () => {
  if (!shareSlipBlob.value) return
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': shareSlipBlob.value })])
    showSaved('Order slip image copied!')
  } catch {
    showError('Copy not supported here — use Download Image')
  }
}

const shareOrderAsText = () => {
  const o = order.value
  if (!o) return

  const lines: string[] = []
  lines.push(`*ORDER #${o.orderNumber}*`)

  const rawDate = o.orderDate || o.createdAt
  if (rawDate) {
    lines.push(`📅 Date: ${formatDate(rawDate)}`)
  }

  const cust = o.customer
  const custName = cust?.company || cust?.name || (o as any).customerName
  const rawAddr = o.deliveryAddress || [cust?.address, cust?.city, cust?.state, cust?.pincode].filter(Boolean).join(', ')
  const custAddr = rawAddr ? String(rawAddr).replace(/,\s*,+/g, ',').replace(/\s+/g, ' ').trim() : ''

  if (custName || custAddr) {
    lines.push('')
    lines.push('*Customer Details:*')
    if (custName) lines.push(`👤 ${custName}`)
    if (custAddr) lines.push(`📍 ${custAddr}`)
  }

  const items = Array.isArray(o.items) ? o.items : []
  if (items.length > 0) {
    lines.push('')
    lines.push(`*Order Items (${items.length}):*`)
    items.forEach((item: any, idx: number) => {
      const name = item.product?.name || item.productName || item.name || 'Unnamed Item'
      const qty = Number(item.approvedQuantity ?? item.quantity ?? 0)
      const unitPrice = Number(item.unitPrice ?? 0)
      const lineTotal = Number(item.totalPrice ?? (qty * unitPrice))
      const taxRate = Number(item.taxRate ?? 0)
      const taxTag = item.isTaxInclusive === false
        ? (taxRate > 0 ? ` (+${taxRate}% GST)` : ' (Excl. GST)')
        : ' (Incl. GST)'
      const lastRateTag = item.applyLastPrice ? ' • _Last Rate_' : ''

      lines.push(`*${idx + 1}. ${name}*`)
      lines.push(`• ${qty} × ₹${formatInrAmount(unitPrice)}${taxTag}${lastRateTag} = *₹${formatInrAmount(lineTotal)}*`)
      if (idx < items.length - 1) lines.push('')
    })
  }

  lines.push('')
  lines.push(`*Total Amount (Incl. GST): ₹${formatInrAmount(Number(o.totalAmount || 0))}*`)

  if (o.notes && String(o.notes).trim()) {
    lines.push(`_Notes: ${String(o.notes).trim()}_`)
  }

  const text = encodeURIComponent(lines.join('\n'))
  if (typeof window !== 'undefined') {
    window.open(`https://wa.me/?text=${text}`, '_blank', 'noopener,noreferrer')
  }
}

// Automatically refresh drawer if another user/tab updates this order
onOrderSync((event) => {
  if (event?.type === 'HEARTBEAT_SYNC') return

  if (!props.isOpen) return

  const affectedId = event?.orderId 
    || event?.payload?.orderId 
    || event?.order?.id 
    || event?.record?.order_id 
    || event?.record?.orderId 
    || (event?.table === 'orders' ? event?.record?.id : null)

  const activeId = order.value?.id || props.orderId
  if (!activeId) return

  // Handle deletion of the open order across devices
  const isDeletedAction = event?.action === 'ORDER_DELETED' || event?.eventType === 'DELETE'
  if (isDeletedAction && affectedId && (affectedId === activeId || affectedId === props.orderId)) {
    // If the currently open drawer was viewing a batch that got deleted, return to master order
    if (isChildBatch.value && (event?.parentOrderId || order.value?.parentOrderId)) {
      const parentId = event?.parentOrderId || order.value?.parentOrderId
      showSaved(`Batch #${order.value?.batchNumber || ''} was deleted. Returning to master order.`)
      fetchOrder(parentId)
      return
    }

    // Master order was deleted: close any open action modal and close the drawer with a notice
    isEditModalOpen.value = false
    isAdminStatusModalOpen.value = false
    isCancelModalOpen.value = false
    isBatchModalOpen.value = false
    isPinModalOpen.value = false
    isHandoverModalOpen.value = false
    isLinkModalOpen.value = false
    isLinkItemModalOpen.value = false
    showError(`Order ${order.value?.orderNumber || ''} was deleted`)
    emit('close')
    return
  }

  // Do not clobber order data while the user has an action modal open for edits/status changes
  if (
    isEditModalOpen.value ||
    isAdminStatusModalOpen.value || 
    isCancelModalOpen.value || 
    isPinModalOpen.value || 
    isHandoverModalOpen.value || 
    isLinkModalOpen.value || 
    isLinkItemModalOpen.value
  ) {
    return
  }

  // Refresh if this specific order, its parent master order, or any of its child batches was modified
  const isRelated = 
    !affectedId ||
    affectedId === activeId ||
    affectedId === props.orderId ||
    (order.value as any)?.batches?.some((b: any) => b.id === affectedId) ||
    event?.order?.parentOrderId === activeId ||
    event?.parentOrderId === activeId ||
    order.value?.parentOrderId === affectedId

  if (isRelated) {
    fetchOrder(activeId, true)
  }
})

const unsyncedBusyItems = computed(() => {
  if (!order.value?.items) return []
  return order.value.items.filter((i: any) => (i as any).isBusySynced === false)
})

const hasUnsyncedBusyItems = computed(() => {
  if (!order.value) return false
  if (unsyncedBusyItems.value.length > 0) return true
  if (order.value.hasUnsyncedBusyItems !== undefined) {
    return Boolean(order.value.hasUnsyncedBusyItems)
  }
  return false
})

const copyItemForBusy = (item: any) => {
  const sku = item.product?.sku || item.sku || ''
  const name = item.product?.name || item.productName || ''
  const rate = item.unitPrice || 0
  const text = `${sku} - ${name} (Rate: ₹${rate})`
  if (navigator?.clipboard?.writeText) {
    navigator.clipboard.writeText(text)
  }
  showSaved(`Copied ${sku} details for Busy!`)
}

// Inline form states
const showBillingForm = ref(false)
const billingForm = ref({ status: '', invoiceNumber: '', holdReason: '' })
const isGenerateModalOpen = ref(false)

const showPackingForm = ref(false)
const packingForm = ref({ status: '', items: [] as any[], holdReason: '' })
const hasPackingChanges = ref(false)
const isSavingPacking = ref(false)

const isSlideReady = ref(false)
let slideReadyTimer: ReturnType<typeof setTimeout> | null = null

const onDrawerAfterEnter = () => {
  if (slideReadyTimer) {
    clearTimeout(slideReadyTimer)
    slideReadyTimer = null
  }
  isSlideReady.value = true
}

const onDrawerAfterLeave = () => {
  if (slideReadyTimer) {
    clearTimeout(slideReadyTimer)
    slideReadyTimer = null
  }
  isSlideReady.value = false
}

watch(() => props.isOpen, async (open) => {
  isHeaderMenuOpen.value = false
  isMarginExpanded.value = false
  if (open) {
    isSlideReady.value = false
    if (slideReadyTimer) clearTimeout(slideReadyTimer)
    slideReadyTimer = setTimeout(() => {
      isSlideReady.value = true
    }, 260)
    navigationStack.value = []
    activeTab.value = 'DETAILS'
    tabScrollPositions.value = {}
    if (drawerBodyRef.value) drawerBodyRef.value.scrollTop = 0
    if (props.orderId) {
      if (order.value?.id !== props.orderId) {
        order.value = null
      }
      await fetchOrder(props.orderId)
    }
  } else {
    navigationStack.value = []
    marginData.value = null
  }
})

watch(() => props.orderId, async (newId) => {
  isHeaderMenuOpen.value = false
  isMarginExpanded.value = false
  if (newId && props.isOpen && newId !== order.value?.id) {
    const isInternalNavigation = navigationStack.value.some(entry => entry.orderId === newId)
    if (!isInternalNavigation) {
      navigationStack.value = []
      activeTab.value = 'DETAILS'
      tabScrollPositions.value = {}
      if (drawerBodyRef.value) drawerBodyRef.value.scrollTop = 0
    }
    order.value = null
    await fetchOrder(newId)
  }
})

const isDeleting = ref(false)

const deleteOrder = async () => {
  if (!order.value) return
  if (isBillGenerated.value) {
    alert(`This ${isChildBatch.value ? 'batch' : 'order'} cannot be deleted because its bill/invoice has already been generated.`)
    return
  }

  const confirmMsg = isChildBatch.value
    ? `Are you sure you want to completely delete Batch #${order.value.batchNumber} (${order.value.orderNumber})?\n\n• This will ONLY delete this single fulfillment batch.\n• All allocated units will immediately return to the master order's pending pool.\n• Master order and any sister batches will NOT be affected.\n\nProceed with deleting this batch?`
    : `Are you sure you want to completely delete Order ${order.value.orderNumber}? This action cannot be undone.`

  if (!confirm(confirmMsg)) return
  isDeleting.value = true
  try {
    const deletedId = order.value.id
    const parentId = order.value.parentOrderId
    const res = await $fetch<any>(`/api/orders/${deletedId}`, { method: 'DELETE' })
    showSaved(res.message || (isChildBatch.value ? 'Batch deleted! Units returned to pending pool.' : 'Order deleted successfully.'))
    notifyChange({ orderId: deletedId, action: 'ORDER_DELETED' })
    emit('updated')
    if (parentId) {
      navigationStack.value = []
      await switchToOrder(parentId, false)
    } else {
      closePanel(true)
    }
  } catch (err: any) {
    console.error(err)
    alert(err.data?.message || 'Failed to delete')
  } finally {
    isDeleting.value = false
  }
}

// Delete a specific batch directly from the Batches tab
const isDeletingBatchId = ref<string | null>(null)
const deleteBatchById = async (batch: any) => {
  if (batch.billingStatus?.status === 'GENERATED' || batch.billingStatus?.invoiceNumber) {
    alert('This batch cannot be deleted because its bill/invoice has already been generated.')
    return
  }
  const confirmMsg = `Are you sure you want to completely delete Batch #${batch.batchNumber} (${batch.orderNumber})?\n\n` +
    `• This will ONLY delete this single fulfillment batch.\n` +
    `• All allocated items in this batch will immediately return to the pending pool.\n` +
    `• Master order and any sister batches will NOT be deleted.\n\n` +
    `Proceed with deleting this batch?`
  if (!confirm(confirmMsg)) return

  isDeletingBatchId.value = batch.id
  try {
    const res = await $fetch<any>(`/api/orders/${batch.id}`, { method: 'DELETE' })
    showSaved(res.message || `Batch #${batch.batchNumber} deleted! Units returned to pending pool.`)
    notifyChange({ orderId: batch.id, action: 'ORDER_DELETED' })
    if (order.value?.id) {
      await fetchOrder(order.value.id, true)
    }
    emit('updated')
  } catch (err: any) {
    showError(err.data?.message || 'Failed to delete batch')
  } finally {
    isDeletingBatchId.value = null
  }
}

const isCancelModalOpen = ref(false)
const cancelReason = ref('')
const isCancelling = ref(false)

const openCancelModal = () => {
  if (isBillGenerated.value) {
    alert(`This ${isChildBatch.value ? 'batch' : 'order'} cannot be cancelled because its bill/invoice has already been generated.`)
    return
  }
  cancelReason.value = ''
  isCancelModalOpen.value = true
  nextTick(() => {
    if (cancelModalCardRef.value) animateModalOpen(cancelModalCardRef.value)
  })
}

const confirmCancelOrder = async () => {
  if (!order.value) return
  if (!cancelReason.value.trim()) {
    alert(`Please enter a cancellation reason for this ${isChildBatch.value ? 'batch' : 'order'}`)
    return
  }
  isCancelling.value = true
  try {
    await $fetch(`/api/orders/${order.value.id}/cancel`, {
      method: 'POST',
      body: { reason: cancelReason.value.trim() }
    })
    showSaved(isChildBatch.value ? 'Batch cancelled! Units returned to pending pool.' : 'Order cancelled and permanently logged in timeline')
    isCancelModalOpen.value = false
    notifyChange({ orderId: order.value.id, action: 'ORDER_CANCELLED' })
    emit('updated')
    await fetchOrder(order.value.id)
  } catch (err: any) {
    console.error(err)
    alert(err.data?.message || 'Failed to cancel')
  } finally {
    isCancelling.value = false
  }
}

const fetchOrder = async (id: string, silent = false) => {
  if (silent) {
    isSilentRefreshing.value = true
  } else {
    isLoading.value = true
  }
  if (user.value?.role === 'ADMIN' && id) {
    void fetchOrderMargin(id)
  }
  try {
    const data = await $fetch<Order>(`/api/orders/${id}`)
    order.value = data
    hasPackingChanges.value = false
    packingForm.value = {
      status: data.packingStatus?.status || 'PENDING',
      items: data.items?.map(i => {
        const approvedQty = i.approvedQuantity ?? i.quantity
        const isOrderAlreadyPacked = data.packingStatus?.status === 'PACKED'
        const dbPackedQty = i.packedQuantity !== undefined && i.packedQuantity !== null ? Number(i.packedQuantity) : null
        const isItemPacked = Boolean((i as any).isPacked) || (dbPackedQty !== null && dbPackedQty > 0) || isOrderAlreadyPacked

        const packedQty = dbPackedQty !== null ? dbPackedQty : 0
        const isPacked = isItemPacked

        return {
          id: i.id,
          packedQuantity: packedQty,
          isPacked,
          quantity: approvedQty,
          sku: i.product?.sku || i.product?.name
        }
      }) || [],
      holdReason: data.packingStatus?.holdReason || ''
    }
  } catch (error: any) {
    console.error('Failed to fetch order:', error)
    const status = error?.statusCode || error?.status || error?.response?.status || error?.data?.statusCode
    if (status === 404) {
      showError('This order has been deleted')
      emit('close')
    }
  } finally {
    isLoading.value = false
    isSilentRefreshing.value = false
  }
}

const initBillingForm = () => {
  showBillingForm.value = !showBillingForm.value
  if (!showBillingForm.value) {
    hide()
    return
  }
  if (order.value) {
    billingForm.value = {
      status: order.value.billingStatus?.status || 'PENDING',
      invoiceNumber: order.value.invoiceNumber || '',
      holdReason: order.value.billingStatus?.holdReason || ''
    }
    showEditing()
  }
}

const initPackingForm = () => {
  showPackingForm.value = !showPackingForm.value
  if (!showPackingForm.value) {
    hide()
    return
  }
  if (order.value) {
    packingForm.value = {
      status: order.value.packingStatus?.status || 'PENDING',
      items: order.value.items?.map(i => {
        const approvedQty = i.approvedQuantity ?? i.quantity
        const isOrderAlreadyPacked = order.value?.packingStatus?.status === 'PACKED'
        const dbPackedQty = i.packedQuantity !== undefined && i.packedQuantity !== null ? Number(i.packedQuantity) : null
        const isItemPacked = Boolean((i as any).isPacked) || (dbPackedQty !== null && dbPackedQty > 0) || isOrderAlreadyPacked
        const packedQty = dbPackedQty !== null ? dbPackedQty : 0
        const isPacked = isItemPacked
        return {
          id: i.id,
          packedQuantity: packedQty,
          isPacked,
          quantity: approvedQty,
          sku: i.product?.sku || i.product?.name
        }
      }) || [],
      holdReason: order.value.packingStatus?.holdReason || ''
    }
    showEditing()
  }
}

const billingStatusOptions = [
  { label: 'PENDING', value: 'PENDING' },
  { label: 'GENERATED', value: 'GENERATED' },
  { label: 'ON HOLD', value: 'ON_HOLD' }
]

const packingStatusOptions = [
  { label: 'PENDING', value: 'PENDING' },
  { label: 'IN PROGRESS', value: 'IN_PROGRESS' },
  { label: 'PACKED', value: 'PACKED' },
  { label: 'ON HOLD', value: 'ON_HOLD' }
]

const customerOptions = computed(() => {
  return (customersList.value || []).map(c => {
    const hasDistinctCompany = c.company && c.company.trim().toLowerCase() !== c.name?.trim().toLowerCase()
    const label = hasDistinctCompany ? `${c.name} (${c.company.trim()})` : (c.name || c.company || '')
    return {
      label,
      value: c.id,
      subtitle: c.company && c.company !== c.name ? c.company : '',
      city: c.city ? c.city.trim() : '',
      phone: c.phone || '',
      badge: c.privilegeTier,
      badgeClass: c.privilegeTier === 'PLATINUM' ? 'bg-purple-100 text-purple-900 border-purple-300' : (c.privilegeTier === 'GOLD' ? 'bg-amber-100 text-amber-900 border-amber-300' : 'bg-slate-100 text-slate-800 border-slate-300'),
      isBusySynced: c.isBusySynced
    }
  })
})

const nonTradeCategoryNames = new Set(['GENERAL', 'Services', 'DISPLAY SHOWROOM', 'MACHINE'])

const isServiceProduct = (p: any) =>
  (p?.category?.name || '').trim().toLowerCase() === 'services'

const productOptions = computed(() => {
  return (productsList.value || [])
    .filter(p => p.isBusySynced !== false && !nonTradeCategoryNames.has(p?.category?.name || ''))
    .map(p => ({
    label: p.name,
    sku: p.sku,
    value: p.id,
    stock: p.stock ?? 0,
    unit: p.unit || '',
    hsnCode: p.hsnCode || '',
    subtitle: p.category?.name || '',
    isBusySynced: p.isBusySynced
  }))
})

const serviceProductOptions = computed(() => {
  return (productsList.value || [])
    .filter(p => p.isBusySynced !== false && isServiceProduct(p))
    .map(p => ({
      label: p.name,
      sku: p.sku,
      value: p.id,
      stock: p.stock ?? 0,
      unit: p.unit || '',
      hsnCode: p.hsnCode || '',
      subtitle: p.category?.name || 'Services',
      isBusySynced: p.isBusySynced
    }))
})

const closePanel = (forceClose = false) => {
  isHeaderMenuOpen.value = false
  if (hasPackingChanges.value) {
    const discard = confirm('You have unsaved packing changes. Are you sure you want to discard them?')
    if (!discard) return
    hasPackingChanges.value = false
  }
  if (!forceClose && navigationStack.value.length > 0) {
    goBack()
    return
  }
  navigationStack.value = []
  hide()
  showBillingForm.value = false
  emit('close')
}

watch(billingForm, () => { if (showBillingForm.value) showEditing() }, { deep: true })


const markBillGenerated = () => {
  if (!order.value) return
  isGenerateModalOpen.value = true
}

const handleBillGenerated = async () => {
  showSaved('Bill generated successfully')
  notifyChange({ orderId: order.value?.id, action: 'BILL_GENERATED' })
  emit('updated')
  if (order.value?.id) {
    await fetchOrder(order.value.id)
  }
}

const updateBilling = async () => {
  if (!order.value) return
  
  if (billingForm.value.status === 'GENERATED') {
    isGenerateModalOpen.value = true
    showBillingForm.value = false
    hide()
    return
  }

  // Optimistic UI update (0ms local response)
  if (order.value && billingForm.value.status) {
    if (!order.value.billingStatus) order.value.billingStatus = {} as any
    order.value.billingStatus.status = billingForm.value.status as any
    if (billingForm.value.invoiceNumber) order.value.billingStatus.invoiceNumber = billingForm.value.invoiceNumber
  }

  showSaving()
  try {
    await $fetch(`/api/orders/${order.value.id}/billing`, {
      method: 'PATCH',
      body: billingForm.value
    })
    showBillingForm.value = false
    showSaved('Billing updated successfully')
    notifyChange({ orderId: order.value.id, action: 'BILLING_UPDATED', status: billingForm.value.status })
    emit('updated')
    await fetchOrder(order.value.id)
  } catch (err) {
    console.error(err)
    hide()
  }
}

const recalculatePackingStatus = () => {
  if (!packingForm.value.items || !packingForm.value.items.length) return
  // An order is considered fully packed when all line items have been confirmed/packed by the packer
  const allPacked = packingForm.value.items.length > 0 && packingForm.value.items.every(i => i.isPacked)
  const anyPacked = packingForm.value.items.some(i => i.isPacked || Number(i.packedQuantity || 0) > 0)

  if (allPacked) {
    packingForm.value.status = 'PACKED'
  } else if (anyPacked) {
    packingForm.value.status = 'IN_PROGRESS'
  } else {
    packingForm.value.status = 'PENDING'
  }
}

const savePackingChanges = async () => {
  if (!order.value || isSavingPacking.value) return
  isSavingPacking.value = true
  showSaving('Saving packing changes...')
  try {
    const itemsData = (packingForm.value.items || []).map(i => ({
      id: i.id,
      packedQuantity: Math.max(0, Number(i.packedQuantity !== undefined ? i.packedQuantity : (i.isPacked ? i.quantity : 0))),
      isPacked: Boolean(i.isPacked)
    }))

    const res = await $fetch<any>(`/api/orders/${order.value.id}/packing`, {
      method: 'PATCH',
      body: {
        status: packingForm.value.status,
        items: itemsData,
        holdReason: packingForm.value.status === 'ON_HOLD' ? packingForm.value.holdReason : undefined
      }
    })

    if (order.value && order.value.packingStatus) {
      order.value.packingStatus.status = packingForm.value.status as any
    }

    hasPackingChanges.value = false
    showSaved('Packing updated successfully')

    // Broadcast verified backend update to everyone via WebSockets
    notifyChange({
      orderId: order.value.id,
      action: 'PACKING_UPDATED',
      status: packingForm.value.status,
      order: res
    })

    emit('updated', res)
    await fetchOrder(order.value.id)
  } catch (err: any) {
    console.error('Failed to update packing:', err)
    showError(err?.data?.message || 'Failed to update packing')
  } finally {
    isSavingPacking.value = false
  }
}

const isMismatchModalOpen = ref(false)
const mismatchModalItem = ref<{
  idx: number
  sku: string
  name: string
  approvedQty: number
  packedQty: number
} | null>(null)

const decrementPackedQty = (idx: number) => {
  const item = packingForm.value.items[idx]
  if (!item) return
  const current = Number(item.packedQuantity || 0)
  if (current <= 0) return
  item.packedQuantity = current - 1
  const target = Number(item.quantity || 0)
  if (item.packedQuantity === 0) {
    item.isPacked = false
  } else if (item.isPacked && item.packedQuantity !== target) {
    // If quantity was altered while checked to something not matching target, require explicit re-confirmation
    item.isPacked = false
  }
  recalculatePackingStatus()
  hasPackingChanges.value = true
}

const incrementPackedQty = (idx: number) => {
  const item = packingForm.value.items[idx]
  if (!item) return
  const target = Number(item.quantity || 0)
  const current = Number(item.packedQuantity || 0)
  if (current >= target) return
  item.packedQuantity = current + 1
  if (item.packedQuantity === target) {
    // Reached 100% full match -> mark as packed
    item.isPacked = true
  } else if (item.isPacked) {
    // If adjusted to a count less than target while checked, require explicit re-confirmation
    item.isPacked = false
  }
  recalculatePackingStatus()
  hasPackingChanges.value = true
}

const handlePackedQtyInput = (idx: number) => {
  const item = packingForm.value.items[idx]
  if (!item) return
  const target = Number(item.quantity || 0)
  let val = Number(item.packedQuantity)
  if (isNaN(val) || val < 0) val = 0
  if (val > target) val = target
  item.packedQuantity = val
  if (val === target) {
    item.isPacked = true
  } else {
    // Mismatch / partial: requires explicit confirmation via the checkbox
    item.isPacked = false
  }
  recalculatePackingStatus()
  hasPackingChanges.value = true
}

const handlePackingCheckboxToggle = (idx: number, event: Event) => {
  const isChecked = (event.target as HTMLInputElement).checked
  const item = packingForm.value.items[idx]
  if (!item) return
  const target = Number(item.quantity || 0)
  const currentPacked = Number(item.packedQuantity || 0)

  if (!isChecked) {
    // Unchecking an already-checked item
    item.isPacked = false
    item.packedQuantity = 0
    recalculatePackingStatus()
    hasPackingChanges.value = true
    return
  }

  // User is ticking the checkbox
  if (currentPacked === target && target > 0) {
    // Quantities match full approved quantity exactly
    item.isPacked = true
    recalculatePackingStatus()
    hasPackingChanges.value = true
    return
  }

  // Quantity mismatch detected (either currentPacked === 0 or currentPacked < target)!
  // Revert the visual checkbox state until explicitly confirmed by the packer
  item.isPacked = false
  if (event.target) {
    (event.target as HTMLInputElement).checked = false
  }

  mismatchModalItem.value = {
    idx,
    sku: item.sku || order.value?.items?.[idx]?.product?.sku || 'Line Item',
    name: order.value?.items?.[idx]?.product?.name || item.sku || '',
    approvedQty: target,
    packedQty: currentPacked
  }
  isMismatchModalOpen.value = true
  nextTick(() => {
    if (mismatchModalCardRef.value) animateModalOpen(mismatchModalCardRef.value)
  })
}

const confirmMismatchPacked = () => {
  if (!mismatchModalItem.value) return
  const idx = mismatchModalItem.value.idx
  const item = packingForm.value.items[idx]
  if (item) {
    item.isPacked = true
    item.packedQuantity = mismatchModalItem.value.packedQty
    recalculatePackingStatus()
    hasPackingChanges.value = true
  }
  isMismatchModalOpen.value = false
  mismatchModalItem.value = null
}

const confirmFullPacked = () => {
  if (!mismatchModalItem.value) return
  const idx = mismatchModalItem.value.idx
  const item = packingForm.value.items[idx]
  if (item) {
    item.isPacked = true
    item.packedQuantity = mismatchModalItem.value.approvedQty
    recalculatePackingStatus()
    hasPackingChanges.value = true
  }
  isMismatchModalOpen.value = false
  mismatchModalItem.value = null
}

const cancelMismatchModal = () => {
  isMismatchModalOpen.value = false
  mismatchModalItem.value = null
}

const markAsPacked = async () => {
  const hasMismatched = packingForm.value.items.some(i => (i.packedQuantity || 0) > 0 && (i.packedQuantity || 0) < i.quantity)
  if (hasMismatched) {
    const confirmShortages = confirm("Some items have packed quantities less than approved. Mark all items as packed with these quantities?")
    if (!confirmShortages) return
  }
  packingForm.value.status = 'PACKED'
  packingForm.value.items.forEach(i => {
    i.isPacked = true
    // If an item already has a custom packed quantity (e.g. 7 due to stock shortage), keep it!
    // Only default to full approved quantity if untouched (0)
    if (!i.packedQuantity || i.packedQuantity <= 0) {
      i.packedQuantity = i.quantity
    }
  })
  recalculatePackingStatus()
  hasPackingChanges.value = true
}

const getItemTotal = (item: any) => {
  if (item.total) return Number(item.total)
  const price = Number(item.unitPrice || 0)
  const approvedQty = Number(item.approvedQuantity ?? item.quantity ?? 0)
  const taxRate = Number(item.taxRate || 0)
  const isInc = Boolean(item.isTaxInclusive)

  let qty = approvedQty
  if (props.context === 'billing') {
    if (item.billedQuantity !== undefined && item.billedQuantity !== null) {
      qty = Number(item.billedQuantity)
    } else if (order.value?.packingStatus?.status === 'PACKED' && item.packedQuantity !== undefined && item.packedQuantity !== null) {
      qty = Number(item.packedQuantity)
    }
  }

  if (item.totalPrice && Number(item.totalPrice) > 0 && qty === approvedQty) {
    return Number(item.totalPrice)
  }

  if (isInc) {
    return qty * price
  } else {
    return qty * price * (1 + (taxRate / 100))
  }
}

const getStepStatus = (step: string) => {
  if (!order.value) return 'PENDING'
  switch(step) {
    case 'SALES': return 'COMPLETED'
    case 'APPROVAL': return (order.value as any).isApproved ? 'APPROVED' : 'PENDING'
    case 'PACKING': return order.value.packingStatus?.status || 'NOT_STARTED'
    case 'BILLING': return order.value.billingStatus?.status || 'PENDING'
    case 'DELIVERY': return order.value.deliveryStatus?.status || 'NOT_STARTED'
    default: return 'PENDING'
  }
}

const getStepColor = (step: string) => {
  const status = getStepStatus(step)
  if (step === 'DELIVERY' && status === 'DELIVERED') {
    if ((order.value?.deliveryStatus as any)?.ackReceived) {
      return 'text-emerald-700 border-emerald-500 bg-emerald-50'
    }
    return 'text-purple-700 border-purple-500 bg-purple-50'
  }
  if (['COMPLETED', 'APPROVED', 'GENERATED', 'PACKED', 'DELIVERED'].includes(status)) {
    return 'text-emerald-700 border-emerald-500 bg-emerald-50'
  }
  if (status === 'IN_PROGRESS' || status === 'DISPATCHED' || status === 'ASSIGNED' || (status === 'PENDING' && step === 'APPROVAL')) {
    return 'text-blue-700 border-blue-500 bg-blue-50 animate-pulse ring-2 ring-blue-400/20'
  }
  if (status === 'ON_HOLD' || status === 'HOLD') {
    return 'text-amber-700 border-amber-500 bg-amber-50'
  }
  if (status === 'SHORTAGE' || status === 'ERROR') {
    return 'text-rose-700 border-rose-500 bg-rose-50'
  }
  return 'text-gray-400 border-gray-200 bg-gray-50/60 opacity-60'
}

const isEditModalOpen = ref(false)
const isEditLoading = ref(false)
const editingOriginOrderId = ref<string | null>(null)

// UI Mode State for Edit Order Modal: 'modern' (Combobox + cards + item sheet) vs 'classic' (Traditional full inline rows)
// Defaults to 'classic'. If user switches to 'modern', preference is saved to localStorage.
const editUiMode = ref<'modern' | 'classic'>('classic')

// Auto-Collapsing Logistics (Customer, Transport & Address) in Modern Mode for Edit Order Modal
const isEditLogisticsCollapsed = ref(true)

const selectedEditCustomer = computed(() => {
  return customersList.value.find((c: any) => c.id === editForm.value.customerId) || order.value?.customer || null
})

const getCustomerInitials = (name?: string) => {
  if (!name || !name.trim()) return 'CU'
  const clean = name.trim().replace(/[^\w\s]/g, '')
  const words = clean.split(/\s+/)
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return (words[0][0] + words[words.length - 1][0]).toUpperCase()
}

const getPrivilegeBadgeStyle = (tier?: string) => {
  switch (tier) {
    case 'PLATINUM':
      return 'bg-purple-100 text-purple-900 border-purple-300'
    case 'GOLD':
      return 'bg-amber-100 text-amber-900 border-amber-300'
    case 'SILVER':
      return 'bg-slate-200 text-slate-900 border-slate-300'
    case 'BRONZE':
    default:
      return 'bg-orange-100 text-orange-900 border-orange-300'
  }
}

onMounted(() => {
  if (typeof window !== 'undefined') {
    const saved = localStorage.getItem('sm_order_form_layout')
    if (saved === 'classic' || saved === 'modern') {
      editUiMode.value = saved
    }
  }
})

const setEditUiMode = (mode: 'modern' | 'classic') => {
  editUiMode.value = mode
  if (typeof window !== 'undefined') {
    localStorage.setItem('sm_order_form_layout', mode)
  }
}

// ── Edit Item Sub-Modal State (for Modern UI in Edit Order) ──────────────────
const isEditSubItemModalOpen = ref(false)
const editingSubItemIndex = ref<number | null>(null) // null = adding, number = editing
const currentEditSubItem = ref({
  id: undefined as string | undefined,
  productId: '',
  quantity: 1,
  unitPrice: 0,
  taxRate: 18,
  productSku: '',
  isTaxInclusive: false,
  applyLastPrice: false,
  itemNotes: '',
  isService: false
})

const openAddSubItemModal = (isService = false) => {
  editingSubItemIndex.value = null
  currentEditSubItem.value = {
    id: undefined,
    productId: '',
    quantity: 1,
    unitPrice: 0,
    taxRate: 18,
    productSku: '',
    isTaxInclusive: false,
    applyLastPrice: false,
    itemNotes: '',
    isService
  }
  isEditSubItemModalOpen.value = true
}

const openEditSubItemModal = (index: number) => {
  if (index < 0 || index >= editForm.value.items.length) return
  editingSubItemIndex.value = index
  const src = editForm.value.items[index]
  const matchedProd = getEditSelectedProduct(src.productId)
  currentEditSubItem.value = {
    ...src,
    isService: Boolean((src as any).isService) || isServiceProduct(matchedProd)
  }
  if (editForm.value.customerId && src.productId) {
    if (editHistoricalPricesMap.value[src.productId] === undefined) {
      fetchEditHistoricalPrice(editForm.value.customerId, src.productId)
    }
  }
  isEditSubItemModalOpen.value = true
}

const closeEditSubItemModal = () => {
  isEditSubItemModalOpen.value = false
  editingSubItemIndex.value = null
}

const onEditSubItemProductChange = () => {
  const item = currentEditSubItem.value
  item.applyLastPrice = false
  const product = productsList.value.find(p => p.id === item.productId)
  if (product) {
    item.unitPrice = Number(product.price) || 0
    item.productSku = product.sku || ''
    item.taxRate = product.taxRate !== null && product.taxRate !== undefined && !isNaN(Number(product.taxRate))
      ? Number(product.taxRate)
      : 18

    if (editForm.value.customerId && item.productId) {
      fetchEditHistoricalPrice(editForm.value.customerId, item.productId)
    }
  }
}

const applyEditSubItemHistoricalPrice = (hp: any) => {
  if (!hp) return
  if (currentEditSubItem.value.isTaxInclusive) {
    currentEditSubItem.value.unitPrice = Number(hp.unitPrice)
  } else {
    currentEditSubItem.value.unitPrice = Number(hp.basePrice)
  }
  if (hp.taxRate !== undefined && hp.taxRate !== null) {
    currentEditSubItem.value.taxRate = Number(hp.taxRate)
  }
  currentEditSubItem.value.applyLastPrice = true
}

const onEditSubItemTaxInclusiveToggle = () => {
  const hp = editHistoricalPricesMap.value[currentEditSubItem.value.productId]
  if (currentEditSubItem.value.applyLastPrice && hp) {
    if (currentEditSubItem.value.isTaxInclusive) {
      currentEditSubItem.value.unitPrice = Number(hp.unitPrice)
    } else {
      currentEditSubItem.value.unitPrice = Number(hp.basePrice)
    }
  }
}

const saveEditSubItem = (addAnother = false) => {
  const item = currentEditSubItem.value
  if (!item.productId) {
    alert('Please select a product')
    return
  }
  if (!item.quantity || item.quantity <= 0) {
    alert('Quantity must be at least 1')
    return
  }

  const cleanItem = { ...item }
  let addedNewIndex: number | null = null

  if (editingSubItemIndex.value !== null) {
    editForm.value.items[editingSubItemIndex.value] = cleanItem
  } else {
    editForm.value.items.push(cleanItem)
    addedNewIndex = editForm.value.items.length - 1
  }

  if (addAnother) {
    openAddSubItemModal()
  } else {
    closeEditSubItemModal()
    if (addedNewIndex !== null) {
      scrollToEditItem(addedNewIndex)
    }
  }
}

const editForm = ref({ 
  orderNumber: '', 
  customerId: '', 
  salesPersonId: '',
  deliveryAddress: '', 
  paymentTerms: '', 
  notes: '', 
  isUrgent: false,
  vehicleMode: 'OUR_FLEET',
  items: [] as any[] 
})
const customersList = ref<any[]>([])
const productsList = ref<any[]>([])
const editUsersList = ref<any[]>([])
const canEditCreatedBy = computed(() => ['ADMIN', 'SUPERVISOR'].includes(user.value?.role || ''))

const editSalesPersonOptions = computed(() => {
  const list = (editUsersList.value || []).filter(
    (u: any) => u.isActive !== false && ['SALES', 'SUPERVISOR', 'ADMIN'].includes(u.role)
  )
  const sorted = [...list].sort((a: any, b: any) => {
    if (a.role === 'SALES' && b.role !== 'SALES') return -1
    if (a.role !== 'SALES' && b.role === 'SALES') return 1
    return (a.name || '').localeCompare(b.name || '')
  })
  const opts = sorted.map((u: any) => ({
    label: u.name,
    value: u.id,
    subtitle: u.role === 'SALES' ? 'Salesperson' : u.role
  }))
  const curId = editForm.value.salesPersonId
  if (curId && !opts.some(o => o.value === curId)) {
    opts.unshift({
      label: order.value?.salesPerson?.name || 'Unknown',
      value: curId,
      subtitle: 'Current'
    })
  }
  return opts
})

const initialFormState = ref('')
const isDiscardEditModalOpen = ref(false)

const handleAttemptCancelEdit = () => {
  if (isEditModalOpen.value && JSON.stringify(editForm.value) !== initialFormState.value) {
    isDiscardEditModalOpen.value = true
    return
  }
  cancelEdit()
}

const confirmDiscardEdit = () => {
  isDiscardEditModalOpen.value = false
  cancelEdit()
}

const cancelDiscardEdit = () => {
  isDiscardEditModalOpen.value = false
}

const cancelEdit = async () => {
  isEditModalOpen.value = false
  hide()
  if (editingOriginOrderId.value && editingOriginOrderId.value !== order.value?.id) {
    const returnId = editingOriginOrderId.value
    editingOriginOrderId.value = null
    await fetchOrder(returnId)
    activeTab.value = 'BATCHES'
  }
}

const openEditModal = async () => {
  if (!order.value) return
  if (isBillGenerated.value) {
    alert('This order cannot be edited because its bill/invoice has already been generated.')
    return
  }
  if (isConvertedFromQuotation.value && !canEditConvertedQuotationOrders.value) {
    alert('This sales order was converted from a quotation and cannot be edited without Administrator quotation-edit permission.')
    return
  }
  isEditModalOpen.value = true
  isEditLogisticsCollapsed.value = true
  isEditLoading.value = true
  nextTick(() => {
    if (editModalCardRef.value) animateModalOpen(editModalCardRef.value)
  })
  
  try {
    const [custRes, prodRes, usersRes] = await Promise.all([
      !customersList.value.length ? fetchWithVersionCache('customers_full', '/api/customers', user.value?.id) : Promise.resolve(null),
      !productsList.value.length ? fetchWithVersionCache('products_lite_all', '/api/products?lite=1&includeNonTrade=true', user.value?.id) : Promise.resolve(null),
      canEditCreatedBy.value && !editUsersList.value.length ? $fetch<any[]>('/api/users').catch(() => null) : Promise.resolve(null)
    ])
    if (custRes) customersList.value = custRes
    if (prodRes) productsList.value = prodRes
    if (usersRes) editUsersList.value = usersRes
  } catch (err) {
    console.error("Failed to fetch dropdowns", err)
  }

  const newForm = {
    orderNumber: order.value.orderNumber,
    customerId: order.value.customerId,
    salesPersonId: order.value.salesPersonId || (order.value.salesPerson as any)?.id || '',
    deliveryAddress: order.value.deliveryAddress || '',
    paymentTerms: order.value.paymentTerms || '',
    poNumber: (order.value as any).poNumber || '',
    requiredDeliveryDate: (order.value as any).requiredDeliveryDate
      ? new Date((order.value as any).requiredDeliveryDate).toISOString().slice(0, 10)
      : '',
    notes: order.value.notes || '',
    isUrgent: Boolean(order.value.isUrgent),
    vehicleMode: order.value.vehicleMode || 'OUR_FLEET',
    items: order.value.items.map(i => ({
      id: i.id,
      productId: i.productId,
      quantity: i.quantity,
      unitPrice: Number(i.unitPrice),
      taxRate: i.taxRate !== undefined && i.taxRate !== null ? Number(i.taxRate) : Number(i.product?.taxRate || 18),
      productSku: i.product?.sku,
      isTaxInclusive: Boolean(i.isTaxInclusive),
      applyLastPrice: Boolean(i.applyLastPrice),
      itemNotes: i.itemNotes || ''
    }))
  }
  
  editForm.value = newForm
  initialFormState.value = JSON.stringify(newForm)
  isEditLoading.value = false

  // Fetch price history for existing items
  if (newForm.customerId) {
    const pIds = newForm.items.map((it: any) => it.productId).filter(Boolean)
    if (pIds.length > 0) {
      fetchEditHistoricalPricesForList(newForm.customerId, pIds)
    }
  }
}

// ── Historical Prices Lookup in Edit Order Modal ──────────────────────────────
const editHistoricalPricesMap = ref<Record<string, any>>({})
const editLoadingPrices = ref<Record<string, boolean>>({})

const getBilledBreakdown = (hp: any) => {
  if (!hp) return null

  const isIncl = hp.isTaxInclusive !== false
  const taxRate = Number(hp.taxRate ?? 18)

  let withoutTax = 0
  let finalRate = 0

  if (hp.basePrice !== null && hp.basePrice !== undefined && Number(hp.basePrice) > 0) {
    withoutTax = Number(hp.basePrice)
    if (isIncl) {
      finalRate = Number(hp.unitPrice ?? withoutTax)
    } else {
      finalRate = withoutTax * (1 + taxRate / 100)
    }
  } else if (hp.unitPrice !== null && hp.unitPrice !== undefined) {
    const uPrice = Number(hp.unitPrice)
    if (isIncl) {
      finalRate = uPrice
      withoutTax = taxRate > 0 ? (finalRate / (1 + taxRate / 100)) : finalRate
    } else {
      withoutTax = uPrice
      finalRate = withoutTax * (1 + taxRate / 100)
    }
  } else if (hp.rate !== null && hp.rate !== undefined) {
    const r = Number(hp.rate)
    if (isIncl) {
      finalRate = r
      withoutTax = taxRate > 0 ? (finalRate / (1 + taxRate / 100)) : finalRate
    } else {
      withoutTax = r
      finalRate = withoutTax * (1 + taxRate / 100)
    }
  }

  withoutTax = Math.round(withoutTax * 10000) / 10000
  finalRate = Math.round(finalRate * 10000) / 10000
  const gstAmount = Math.round(Math.abs(finalRate - withoutTax) * 10000) / 10000

  return {
    withoutTax,
    withoutTaxFormatted: formatPriceExact(withoutTax),
    gstRate: taxRate,
    gstAmount,
    gstAmountFormatted: formatPriceExact(gstAmount),
    finalRate,
    finalRateFormatted: formatPriceExact(finalRate),
    voucherNo: hp.voucherNo,
    daysAgo: hp.daysAgo
  }
}

const fetchEditHistoricalPrice = async (customerId: string, productId: string) => {
  if (!customerId || !productId) return
  editLoadingPrices.value[productId] = true
  try {
    const res = await $fetch<any>(`/api/customers/${customerId}/last-prices`, {
      method: 'POST',
      body: { productIds: [productId] }
    })
    if (res.prices && res.prices[productId]) {
      editHistoricalPricesMap.value[productId] = res.prices[productId]
    } else {
      editHistoricalPricesMap.value[productId] = null
    }
  } catch (err) {
    console.error('Failed to fetch historical price in edit modal:', err)
  } finally {
    editLoadingPrices.value[productId] = false
  }
}

const fetchEditHistoricalPricesForList = async (customerId: string, productIds: string[]) => {
  const missing = productIds.filter(pId => pId && editHistoricalPricesMap.value[pId] === undefined)
  if (!customerId || missing.length === 0) return
  for (const id of missing) {
    editLoadingPrices.value[id] = true
  }
  try {
    const res = await $fetch<any>(`/api/customers/${customerId}/last-prices`, {
      method: 'POST',
      body: { productIds: missing }
    })
    if (res.prices) {
      for (const pId of missing) {
        editHistoricalPricesMap.value[pId] = res.prices[pId] || null
      }
    }
  } catch (err) {
    console.error('Failed to fetch historical prices list in edit modal:', err)
  } finally {
    for (const id of missing) {
      editLoadingPrices.value[id] = false
    }
  }
}

const applyEditHistoricalPrice = (item: any, hp: any) => {
  if (!hp) return
  if (item.isTaxInclusive) {
    item.unitPrice = Number(hp.unitPrice)
  } else {
    item.unitPrice = Number(hp.basePrice)
  }
  if (hp.taxRate !== undefined && hp.taxRate !== null) {
    item.taxRate = Number(hp.taxRate)
  }
  item.applyLastPrice = true
}

const onEditTaxInclusiveToggle = (item: any) => {
  const hp = editHistoricalPricesMap.value[item.productId]
  if (item.applyLastPrice && hp) {
    if (item.isTaxInclusive) {
      item.unitPrice = Number(hp.unitPrice)
    } else {
      item.unitPrice = Number(hp.basePrice)
    }
  }
}

// ── Rate Calculator State (A × B × Rate per sq.ft) ──────────────────────────
const isEditRateCalcOpen = ref(false)
const editCalcItemIndex = ref<number | null>(null)
const editCalcLength = ref<number>(8)
const editCalcWidth = ref<number>(4)
const editCalcSqftRate = ref<number>(0)

const setEditCalcSize = (l: number, w: number) => {
  editCalcLength.value = l
  editCalcWidth.value = w
}

const editCalcSqftArea = computed(() => {
  const l = Number(editCalcLength.value || 0)
  const w = Number(editCalcWidth.value || 0)
  return Number((l * w).toFixed(3))
})

const editCalcTotalRate = computed(() => {
  const area = editCalcSqftArea.value
  const rate = Number(editCalcSqftRate.value || 0)
  return Number((area * rate).toFixed(2))
})

const openEditRateCalculator = (idx: number | 'submodal') => {
  const defaultSize = (sheetSizesOptions.value || []).find((s: any) => s.isDefault) || (sheetSizesOptions.value || [])[0]
  editCalcLength.value = defaultSize?.length || 8
  editCalcWidth.value = defaultSize?.width || 4
  const currentArea = editCalcLength.value * editCalcWidth.value

  if (idx === 'submodal') {
    editCalcItemIndex.value = -1
    if (currentEditSubItem.value && currentEditSubItem.value.unitPrice > 0) {
      editCalcSqftRate.value = currentArea > 0 ? Number((currentEditSubItem.value.unitPrice / currentArea).toFixed(2)) : 0
    } else {
      editCalcSqftRate.value = 0
    }
  } else {
    editCalcItemIndex.value = idx
    const currentItem = editForm.value.items[idx]
    if (currentItem && currentItem.unitPrice > 0) {
      editCalcSqftRate.value = currentArea > 0 ? Number((currentItem.unitPrice / currentArea).toFixed(2)) : 0
    } else {
      editCalcSqftRate.value = 0
    }
  }
  isEditRateCalcOpen.value = true
}

const applyEditCalculatedRate = () => {
  if (editCalcItemIndex.value === -1) {
    currentEditSubItem.value.unitPrice = editCalcTotalRate.value
    showSaved(`Applied rate ₹${editCalcTotalRate.value.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`)
  } else if (editCalcItemIndex.value !== null && editForm.value.items[editCalcItemIndex.value]) {
    editForm.value.items[editCalcItemIndex.value].unitPrice = editCalcTotalRate.value
    showSaved(`Applied rate ₹${editCalcTotalRate.value.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`)
  }
  isEditRateCalcOpen.value = false
}

// ── Price History Modal State in Edit Order Modal ────────────────────────────
const isEditPriceHistoryOpen = ref(false)
const editPriceHistoryTargetIndex = ref<number | null>(null)
const editPriceHistoryProductId = ref<string | null>(null)
const editPriceHistoryProductName = ref<string>('')
const editPriceHistoryProductSku = ref<string>('')

const openEditPriceHistoryModal = (item: any, idx: number | 'submodal') => {
  if (!item.productId) return
  editPriceHistoryTargetIndex.value = idx === 'submodal' ? -1 : idx
  editPriceHistoryProductId.value = item.productId
  const p = productsList.value.find((prod: any) => prod.id === item.productId)
  editPriceHistoryProductName.value = p?.name || item.name || 'Product'
  editPriceHistoryProductSku.value = p?.sku || ''
  isEditPriceHistoryOpen.value = true
}

const onApplyEditPriceHistory = (data: { rate: number; isTaxInclusive?: boolean; voucherNo?: string }) => {
  if (editPriceHistoryTargetIndex.value === -1) {
    currentEditSubItem.value.unitPrice = data.rate
    if (data.isTaxInclusive !== undefined) {
      currentEditSubItem.value.isTaxInclusive = data.isTaxInclusive
    }
    currentEditSubItem.value.applyLastPrice = true
    showSaved(`Applied historical rate ₹${data.rate.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`)
  } else if (editPriceHistoryTargetIndex.value !== null && editForm.value.items[editPriceHistoryTargetIndex.value]) {
    const item = editForm.value.items[editPriceHistoryTargetIndex.value]
    item.unitPrice = data.rate
    if (data.isTaxInclusive !== undefined) {
      item.isTaxInclusive = data.isTaxInclusive
    }
    item.applyLastPrice = true
    showSaved(`Applied historical rate ₹${data.rate.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`)
  }
}

const selectedEditCustomerName = computed(() => {
  return customersList.value.find((c: any) => c.id === editForm.value.customerId)?.name || order.value?.customer?.name || ''
})

const getEditSelectedProduct = (prodId?: string) => {
  if (!prodId) return null
  return productsList.value.find((p: any) => p.id === prodId)
}

const scrollToEditItem = (idx: number) => {
  nextTick(() => {
    if (!editModalCardRef.value) return
    const el = editModalCardRef.value.querySelector(`[data-edit-item-idx="${idx}"]`) as HTMLElement | null
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  })
}

const addEditItem = (isService = false) => {
  if (editUiMode.value === 'modern') {
    openAddSubItemModal(isService)
  } else {
    editForm.value.items.push({ 
      productId: '', 
      quantity: 1, 
      unitPrice: 0,
      taxRate: 18,
      isTaxInclusive: false,
      applyLastPrice: false,
      itemNotes: '',
      isService
    } as any)
    scrollToEditItem(editForm.value.items.length - 1)
  }
}

const removeEditItem = (idx: number) => {
  editForm.value.items.splice(idx, 1)
}

const onEditCustomerChange = () => {
  const c = customersList.value.find((c: any) => c.id === editForm.value.customerId)
  if (c) {
    const fullAddress = [c.address, c.city, c.state].filter(Boolean).join(', ')
    editForm.value.deliveryAddress = `${fullAddress}${c.pincode ? ' - ' + c.pincode : ''}`
    editForm.value.paymentTerms = c.paymentTerms || 'Net 30'
    editHistoricalPricesMap.value = {}
    const pIds = editForm.value.items.map((it: any) => it.productId).filter(Boolean)
    if (pIds.length > 0) {
      fetchEditHistoricalPricesForList(c.id, pIds)
    }
  }
}

const onEditProductChange = (idx: number) => {
  const item = editForm.value.items[idx]
  item.applyLastPrice = false
  const product = productsList.value.find(p => p.id === item.productId)
  if (product) {
    item.unitPrice = Number(product.price)
    item.productSku = product.sku
    item.taxRate = product.taxRate !== null && product.taxRate !== undefined && !isNaN(Number(product.taxRate))
      ? Number(product.taxRate)
      : 18

    if (editForm.value.customerId && item.productId) {
      fetchEditHistoricalPrice(editForm.value.customerId, item.productId)
    }
  }
}

const calculateEditItemTotal = (item: any) => {
  const qty = Number(item.quantity || 0)
  const price = Number(item.unitPrice || 0)
  const tax = Number(item.taxRate || 0)
  if (item.isTaxInclusive) {
    return qty * price
  } else {
    return qty * price * (1 + tax / 100)
  }
}

const editOrderTotal = computed(() => {
  return editForm.value.items.reduce((sum, item) => sum + calculateEditItemTotal(item), 0)
})

const isSavingEdit = ref(false)

const saveEdit = async () => {
  if (!order.value || isSavingEdit.value) return
  if (!editForm.value.items.length) {
    alert("Order must have at least one item.")
    return
  }
  isSavingEdit.value = true
  showSaving('Saving Changes...')
  try {
    const updatedOrder = await $fetch<any>(`/api/orders/${order.value.id}`, {
      method: 'PATCH',
      body: editForm.value
    })
    showSaved(isChildBatch.value ? 'Batch updated successfully' : 'Order updated successfully')
    isEditModalOpen.value = false
    notifyChange({ orderId: order.value.id, action: 'ORDER_EDITED', order: updatedOrder })
    emit('updated', updatedOrder)

    if (editingOriginOrderId.value && editingOriginOrderId.value !== order.value.id) {
      const returnId = editingOriginOrderId.value
      editingOriginOrderId.value = null
      await fetchOrder(returnId)
      activeTab.value = 'BATCHES'
    } else {
      editingOriginOrderId.value = null
      await fetchOrder(order.value.id)
    }
  } catch (err: any) {
    console.error(err)
    hide()
    const errorMsg = err.data?.message || err.data?.statusMessage || err.message || (isChildBatch.value ? 'Failed to update batch' : 'Failed to update order')
    showError(errorMsg)
    alert(errorMsg)
  } finally {
    isSavingEdit.value = false
  }
}

const cancelOrCloseEditModal = async () => {
  isEditModalOpen.value = false
  if (editingOriginOrderId.value && editingOriginOrderId.value !== order.value?.id) {
    const returnId = editingOriginOrderId.value
    editingOriginOrderId.value = null
    await fetchOrder(returnId)
    activeTab.value = 'BATCHES'
  }
}

const isRemovingFromTrip = ref(false)
const handleRemoveFromAssignedTrip = async () => {
  const trip = (order.value as any)?.assignedTrip
  if (!trip?.id || !trip?.stopId) return

  const confirmed = confirm(
    `Remove order ${order.value?.orderNumber} from Trip ${trip.tripNumber}? The order will be unassigned and returned to "Waiting for Delivery".`
  )
  if (!confirmed) return

  isRemovingFromTrip.value = true
  showSaving('Removing order from trip...')
  try {
    const res = await $fetch<any>(`/api/trips/${trip.id}/stops/${trip.stopId}`, {
      method: 'DELETE'
    })
    showSaved(res.message || 'Order removed from trip')
    notifyChange({ orderId: order.value?.id, action: 'ORDER_UPDATED' })
    if (order.value?.id) {
      await fetchOrder(order.value.id)
    }
    emit('updated', order.value)
  } catch (err: any) {
    console.error('Failed to remove order from trip', err)
    alert(err.data?.message || 'Failed to remove order from trip')
  } finally {
    isRemovingFromTrip.value = false
  }
}

watch(editForm, () => { 
  if (isEditModalOpen.value) {
    if (JSON.stringify(editForm.value) !== initialFormState.value) {
      showEditing('Unsaved changes', saveEdit, cancelEdit)
    } else {
      hide()
    }
  }
}, { deep: true })

const route = useRoute()
watch(() => route.fullPath, () => {
  if (props.isOpen) {
    emit('close')
  }
})

const handleCloseOrderPanel = () => {
  if (props.isOpen) emit('close')
}

onMounted(() => {
  if (typeof window !== 'undefined') {
    window.addEventListener('close-order-panel', handleCloseOrderPanel)
    window.addEventListener('close-all-modals', handleCloseOrderPanel)
  }
})

onUnmounted(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('close-order-panel', handleCloseOrderPanel)
    window.removeEventListener('close-all-modals', handleCloseOrderPanel)
  }
})

</script>



<template>
  <GenerateBillModal 
    :isOpen="isGenerateModalOpen"
    :orderId="order?.id || null"
    @close="isGenerateModalOpen = false"
    @generated="handleBillGenerated"
    @openSplit="orderId => emit('split-order', orderId)"
  />

  <!-- Admin Department Status Override Modal -->
  <AdminOrderStatusModal
    :isOpen="isAdminStatusModalOpen"
    :order="order"
    @close="isAdminStatusModalOpen = false"
    @updated="onAdminStatusUpdated"
  />


  <!-- Mandatory Order Cancellation Modal -->
  <Teleport to="body">
    <div v-if="isCancelModalOpen" class="fixed inset-0 z-[700] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div ref="cancelModalCardRef" class="bg-white rounded-2xl max-w-md w-full shadow-2xl overflow-hidden border border-gray-200">
        <div class="p-6">
          <div class="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mb-4 border border-rose-100">
            <Ban class="w-6 h-6" />
          </div>
          <h3 class="text-lg font-bold text-gray-900 mb-1">
            {{ isChildBatch ? `Cancel Batch #${order?.batchNumber} (${order?.orderNumber})?` : `Cancel Order ${order?.orderNumber}?` }}
          </h3>
          <p class="text-xs text-gray-500 mb-4">
            <template v-if="isChildBatch">
              Cancelling this batch will mark it as Cancelled and return all its allocated units back to the parent order's pending pool. The master order and any other batches will remain active.
            </template>
            <template v-else>
              Under company policy, orders cannot be deleted without audit. This will permanently mark the order as Cancelled and record your audit log in the timeline.
            </template>
          </p>

          <label class="block text-xs font-bold text-gray-700 mb-1">
            {{ isChildBatch ? 'Batch Cancellation Reason *' : 'Mandatory Cancellation Reason *' }}
          </label>
          <textarea 
            v-model="cancelReason" 
            rows="3"
            :placeholder="isChildBatch ? 'e.g. Batch postponed, customer requested regrouping into next batch...' : 'e.g. Client requested cancellation due to site delay, duplicate entry, out of stock...'"
            class="w-full p-2.5 border border-gray-300 rounded-lg text-xs focus:ring-2 focus:ring-rose-500 focus:outline-none"
          ></textarea>
        </div>

        <div class="px-6 py-3 bg-gray-50 border-t border-gray-200 flex justify-end gap-3">
          <button 
            @click="isCancelModalOpen = false"
            data-modal-close="true"
            class="px-4 py-2 text-xs font-semibold text-gray-600 bg-white border border-gray-300 rounded-lg hover:bg-gray-100"
          >
            Go Back
          </button>
          <button 
            @click="confirmCancelOrder" 
            :disabled="isCancelling || !cancelReason.trim()"
            class="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg shadow-sm flex items-center gap-2 disabled:opacity-50"
          >
            <span>Confirm {{ isChildBatch ? 'Batch Cancellation' : 'Cancellation' }}</span>
          </button>
        </div>
      </div>
    </div>
  </Teleport>

  <!-- Explicit Confirmation for Quantity Mismatch Modal -->
  <Teleport to="body">
    <div v-if="isMismatchModalOpen && mismatchModalItem" class="fixed inset-0 z-[700] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div ref="mismatchModalCardRef" class="bg-white rounded-2xl max-w-md w-full shadow-2xl overflow-hidden border border-gray-200">
        <div class="p-6">
          <div 
            class="w-12 h-12 rounded-full flex items-center justify-center mb-4 border"
            :class="mismatchModalItem.packedQty === 0 ? 'bg-rose-50 text-rose-600 border-rose-200' : 'bg-amber-50 text-amber-600 border-amber-200'"
          >
            <AlertCircle v-if="mismatchModalItem.packedQty === 0" class="w-6 h-6" />
            <AlertTriangle v-else class="w-6 h-6" />
          </div>

          <h3 class="text-lg font-bold text-gray-900 mb-1">
            {{ mismatchModalItem.packedQty === 0 ? 'Confirm 0 Packed (Out of Stock)?' : 'Confirm Packing with Shortage?' }}
          </h3>
          <p class="text-xs text-gray-500 mb-4">
            <span v-if="mismatchModalItem.packedQty === 0">
              The packing quantity is 0 of {{ mismatchModalItem.approvedQty }} approved units. If this item is completely unavailable, confirm 0 packed so billing reconciles it. Or pack the full quantity if all {{ mismatchModalItem.approvedQty }} units are available.
            </span>
            <span v-else>
              The packing quantity ({{ mismatchModalItem.packedQty }}) does not match the approved quantity ({{ mismatchModalItem.approvedQty }}). Please confirm if you want to mark this item as packed with the available count.
            </span>
          </p>

          <div 
            class="border rounded-xl p-3.5 space-y-2 mb-4"
            :class="mismatchModalItem.packedQty === 0 ? 'bg-rose-50/60 border-rose-200/80' : 'bg-amber-50/70 border-amber-200/80'"
          >
            <div class="flex items-center justify-between text-xs">
              <span class="font-bold text-gray-700">Item / SKU:</span>
              <span class="font-mono font-bold text-gray-900">{{ mismatchModalItem.sku }}</span>
            </div>
            <div v-if="mismatchModalItem.name" class="text-xs text-gray-600 truncate">
              {{ mismatchModalItem.name }}
            </div>
            <div 
              class="border-t pt-2 flex items-center justify-between text-xs"
              :class="mismatchModalItem.packedQty === 0 ? 'border-rose-200/60' : 'border-amber-200/60'"
            >
              <div>
                <span class="text-gray-500">Approved:</span>
                <span class="font-bold text-gray-900 ml-1">{{ mismatchModalItem.approvedQty }}</span>
              </div>
              <div>
                <span class="text-gray-500">Packed:</span>
                <span 
                  class="font-bold ml-1"
                  :class="mismatchModalItem.packedQty === 0 ? 'text-rose-600' : 'text-amber-700'"
                >
                  {{ mismatchModalItem.packedQty }}
                </span>
              </div>
              <div>
                <span class="text-gray-500">Shortage:</span>
                <span class="font-bold text-rose-600 ml-1">-{{ mismatchModalItem.approvedQty - mismatchModalItem.packedQty }}</span>
              </div>
            </div>
          </div>

          <p class="text-[11px] text-gray-500">
            Billing will be alerted to this difference and will reconcile the invoice to charge for only the {{ mismatchModalItem.packedQty }} packed units.
          </p>
        </div>

        <div class="px-6 py-3 bg-gray-50 border-t border-gray-200 flex flex-wrap justify-end gap-2 sm:gap-3">
          <button 
            type="button"
            @click="cancelMismatchModal"
            class="px-3.5 py-2 text-xs font-semibold text-gray-600 bg-white border border-gray-300 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          
          <!-- When 0 packed: Option to Confirm 0 Packed (Out of stock) -->
          <button 
            v-if="mismatchModalItem.packedQty === 0"
            type="button"
            @click="confirmMismatchPacked" 
            class="px-3.5 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg shadow-sm flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <Ban class="w-3.5 h-3.5" />
            <span>Confirm 0 Packed (Out of Stock)</span>
          </button>

          <!-- When > 0 packed: Confirm that partial quantity -->
          <button 
            v-else
            type="button"
            @click="confirmMismatchPacked" 
            class="px-3.5 py-2 text-xs font-bold text-white bg-[#1b3b5f] hover:bg-[#132c49] rounded-lg shadow-sm flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <Check class="w-3.5 h-3.5" />
            <span>Mark as Packed ({{ mismatchModalItem.packedQty }})</span>
          </button>

          <!-- Always available: Option to Pack Full Quantity -->
          <button 
            type="button"
            @click="confirmFullPacked" 
            class="px-3.5 py-2 text-xs font-bold rounded-lg shadow-sm flex items-center gap-1.5 transition-all cursor-pointer"
            :class="mismatchModalItem.packedQty === 0 ? 'bg-[#1b3b5f] hover:bg-[#132c49] text-white' : 'bg-white border border-gray-300 text-gray-700 hover:bg-gray-100'"
          >
            <CheckCheck class="w-3.5 h-3.5" />
            <span>Pack Full ({{ mismatchModalItem.approvedQty }})</span>
          </button>
        </div>
      </div>
    </div>
  </Teleport>

  <Teleport to="body">
    <Transition name="drawer-slide" :duration="240" @after-enter="onDrawerAfterEnter" @after-leave="onDrawerAfterLeave">
      <div v-if="isOpen" class="fixed inset-x-0 top-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom,0px))] md:bottom-0 md:inset-0 z-[500] overflow-hidden pointer-events-none flex justify-end" data-modal-container="order-detail-panel">
        <div class="drawer-backdrop absolute inset-0 bg-black/35 md:bg-black/30 pointer-events-auto" @click="closePanel" data-modal-backdrop="true"></div>
        
        <div 
          class="drawer-panel relative z-10 max-w-full w-full bg-white shadow-2xl pointer-events-auto flex flex-col h-full overflow-hidden border-l border-gray-200/80 ml-auto"
          :class="context === 'packing' ? 'sm:max-w-[760px] md:max-w-[880px] lg:max-w-[960px] xl:max-w-[1020px]' : 'sm:max-w-[680px] md:max-w-[760px] lg:max-w-[840px] xl:max-w-[880px]'"
        >
          <LoadingTopBar :loading="isLoading || isSilentRefreshing" />
        
        <Transition name="content-fade" mode="out-in">
        <div v-if="order && isSlideReady" key="order" class="flex-1 min-h-0 flex flex-col w-full overflow-hidden relative">
          <!-- Subtle non-blurring overlay during blocking refresh -->
          <div v-if="isLoading && !isSilentRefreshing" class="absolute inset-0 bg-white/35 z-50 pointer-events-none transition-opacity duration-150"></div>

        <!-- 1. Header Bar: Title & Action Controls -->
        <!-- Mobile Header Bar (<sm): 4-Line Structured Stack -->
        <div class="sm:hidden px-3.5 py-2.5 border-b border-gray-150 bg-white flex flex-col gap-2 flex-shrink-0 z-20">
          <!-- Line 1: Order Number + Copy Button on left, Close (✕) Button on right -->
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 min-w-0">
              <!-- Back button when drilled down from master order or child batch -->
              <button 
                v-if="canGoBack"
                type="button"
                @click="goBack"
                class="p-1 -ml-1 text-[#1b3b5f] hover:text-[#132c49] active:bg-gray-100 rounded-lg transition-colors cursor-pointer shrink-0"
                :title="backButtonLabel"
              >
                <ArrowLeft class="w-5 h-5 text-[#1b3b5f]" />
              </button>

              <h2 class="text-base font-bold font-mono tracking-tight text-gray-950 truncate">
                {{ order.orderNumber }}
              </h2>
              <button 
                @click="shareOrderOnWhatsApp" 
                class="p-1 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 rounded transition cursor-pointer shrink-0" 
                title="Share Order on WhatsApp"
              >
                <Share2 class="w-4 h-4" />
              </button>
            </div>

            <button 
              @click="closePanel()" 
              class="p-1.5 text-gray-500 hover:text-gray-800 rounded-lg hover:bg-gray-100 active:bg-gray-200 transition-colors cursor-pointer shrink-0 -mr-1"
              title="Close Panel"
              data-modal-close="true"
            >
              <X class="w-5 h-5" />
            </button>
          </div>

          <!-- Line 2: Action buttons row: Edit Order / Batch, Edit Status, and ... button -->
          <div v-if="canEditCurrentOrder || canEditOrderStatus || canSplitCurrentOrder || canCancelOrder || (hasRole('ADMIN') && !isBillGenerated)" class="flex items-center gap-2 flex-wrap">
            <!-- Edit Order / Batch Button -->
            <button 
              v-if="canEditCurrentOrder"
              @click="isChildBatch ? editBatchById(order) : openEditModal()" 
              :title="isChildBatch ? 'Edit Batch Details' : 'Edit Full Order Details'"
              class="px-2.5 py-1.5 text-xs font-bold text-white bg-[#1b3b5f] hover:bg-[#132c49] active:bg-[#0e2035] rounded-lg transition-all flex items-center gap-1.5 shadow-xs cursor-pointer active:scale-95"
            >
              <Edit class="w-3.5 h-3.5 shrink-0" />
              <span>{{ isChildBatch ? 'Edit Batch' : 'Edit Order' }}</span>
            </button>

            <!-- Edit Status Button -->
            <button 
              v-if="canEditOrderStatus"
              @click="openAdminStatusModal" 
              :title="isMasterWithBatches ? 'This order is split into batches - can\'t edit master order status directly.' : 'Edit Status Across Departments'"
              class="px-2.5 py-1.5 text-xs font-semibold border rounded-lg transition-colors flex items-center gap-1.5"
              :class="isMasterWithBatches ? 'text-gray-400 bg-gray-100 border-gray-200 cursor-not-allowed opacity-75' : 'text-purple-700 bg-purple-50 hover:bg-purple-100 border-purple-200 cursor-pointer'"
            >
              <SlidersHorizontal class="w-3.5 h-3.5 shrink-0" :class="isMasterWithBatches ? 'text-gray-400' : 'text-purple-600'" />
              <span>{{ isChildBatch ? 'Edit Batch Status' : 'Edit Status' }}</span>
            </button>

            <!-- Mobile More Actions Dropdown (•••) -->
            <div 
              v-if="canSplitCurrentOrder || canCancelOrder || (hasRole('ADMIN') && !isBillGenerated)" 
              class="relative"
            >
              <button 
                @click.stop="isHeaderMenuOpen = !isHeaderMenuOpen" 
                title="More Actions"
                class="p-1.5 text-gray-600 hover:text-gray-900 rounded-lg hover:bg-gray-100 border border-gray-200 transition-colors flex items-center justify-center cursor-pointer"
                :class="{ 'bg-gray-100 border-gray-300 text-gray-900': isHeaderMenuOpen }"
              >
                <MoreHorizontal class="w-4 h-4" />
              </button>

              <!-- Transparent click-away backdrop -->
              <div 
                v-if="isHeaderMenuOpen" 
                class="fixed inset-0 z-30" 
                @click="isHeaderMenuOpen = false"
              ></div>

              <!-- Dropdown Content -->
              <div 
                v-if="isHeaderMenuOpen" 
                class="absolute mt-1.5 w-48 bg-white rounded-xl shadow-xl border border-gray-200 py-1 z-40 text-xs divide-y divide-gray-100 animate-in fade-in zoom-in-95 duration-100"
                :class="canEditCurrentOrder || canEditOrderStatus ? 'right-0' : 'left-0'"
              >
                <div v-if="canCreateBatch" class="py-1">
                  <button 
                    @click="openCreateBatchModal(); isHeaderMenuOpen = false"
                    class="w-full text-left px-3.5 py-2 hover:bg-amber-50 text-amber-900 flex items-center gap-2 cursor-pointer font-medium transition-colors"
                  >
                    <Layers class="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span>Create Batch</span>
                  </button>
                </div>
                <div v-if="canCancelOrder" class="py-1">
                  <button 
                    @click="openCancelModal(); isHeaderMenuOpen = false"
                    class="w-full text-left px-3.5 py-2 hover:bg-rose-50 text-rose-700 flex items-center gap-2 cursor-pointer font-medium transition-colors"
                  >
                    <Ban class="w-3.5 h-3.5 text-rose-600 shrink-0" />
                    <span>{{ isChildBatch ? 'Cancel Batch' : 'Cancel Order' }}</span>
                  </button>
                </div>
                <div v-if="hasRole('ADMIN') && !isBillGenerated" class="py-1">
                  <button 
                    @click="deleteOrder(); isHeaderMenuOpen = false"
                    :disabled="isDeleting"
                    class="w-full text-left px-3.5 py-2 hover:bg-red-50 text-red-600 flex items-center gap-2 cursor-pointer font-medium transition-colors disabled:opacity-50"
                  >
                    <Trash2 class="w-3.5 h-3.5 text-red-500 shrink-0" />
                    <span>{{ isChildBatch ? 'Delete Batch' : 'Delete Order' }}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- Line 3: From Quotation (if applicable) -->
          <div v-if="isConvertedFromQuotation" class="flex items-center gap-1.5 flex-wrap pt-0.5">
            <span 
              class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-violet-50 text-violet-700 border border-violet-200"
              :title="`Order converted from quotation ${order.convertedQuotationNumber || ''}`"
            >
              <FileText class="w-3.5 h-3.5 text-violet-500 shrink-0" />
              <span>From Quote{{ order.convertedQuotationNumber ? `: ${order.convertedQuotationNumber}` : '' }}</span>
            </span>
            <span 
              v-if="!canEditConvertedQuotationOrders"
              class="px-2 py-0.5 text-[10px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded flex items-center gap-1"
              title="Sales orders converted from quotations are locked. Only Admins or users with quotation-edit permission can modify them."
            >
              <Lock class="w-3 h-3 text-amber-600 shrink-0" />
              <span>Quotation Locked</span>
            </span>
          </div>
        </div>

        <!-- Desktop Header Bar (sm+): Single Bar -->
        <div class="hidden sm:flex px-6 py-3 border-b border-gray-150 items-center justify-between bg-white flex-shrink-0 z-20">
          <!-- Left: Back Button (if canGoBack), Order Number, Copy & Converted Badge -->
          <div class="flex items-center gap-2 min-w-0 flex-wrap">
            <button 
              v-if="canGoBack"
              type="button" 
              @click="goBack"
              class="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold text-[#1b3b5f] bg-[#1b3b5f]/10 hover:bg-[#1b3b5f]/20 active:bg-[#1b3b5f]/30 rounded-lg transition-colors cursor-pointer mr-1 shrink-0 border border-[#1b3b5f]/20 shadow-2xs active:scale-95"
              :title="backButtonLabel"
            >
              <ArrowLeft class="w-3.5 h-3.5 text-[#1b3b5f]" />
              <span>{{ backButtonLabel }}</span>
            </button>

            <h2 class="text-lg font-bold font-mono tracking-tight text-gray-950 truncate">
              {{ order.orderNumber }}
            </h2>
            <button 
              @click="shareOrderOnWhatsApp" 
              class="p-1 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 rounded transition cursor-pointer shrink-0" 
              title="Share Order on WhatsApp"
            >
              <Share2 class="w-3.5 h-3.5" />
            </button>
            <span 
              v-if="isConvertedFromQuotation" 
              class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-semibold bg-violet-50 text-violet-700 border border-violet-200"
              :title="`Order converted from quotation ${order.convertedQuotationNumber || ''}`"
            >
              <FileText class="w-3 h-3 text-violet-500 shrink-0" />
              <span>From Quote{{ order.convertedQuotationNumber ? `: ${order.convertedQuotationNumber}` : '' }}</span>
            </span>
          </div>

          <!-- Right: Action Controls -->
          <div class="flex items-center gap-2 shrink-0">
            <!-- Converted Quotation Locked Notice (when user lacks permission) -->
            <span 
              v-if="isConvertedFromQuotation && !canEditConvertedQuotationOrders"
              class="px-2.5 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg flex items-center gap-1.5 shrink-0"
              title="Sales orders converted from quotations are locked. Only Admins or users with quotation-edit permission can modify them."
            >
              <Lock class="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>Quotation Locked</span>
            </span>

            <!-- Edit Order / Batch Button (Always visible when editable) -->
            <button 
              v-if="canEditCurrentOrder"
              @click="isChildBatch ? editBatchById(order) : openEditModal()" 
              :title="isChildBatch ? 'Edit Batch Details' : 'Edit Full Order Details'"
              class="px-3 py-1.5 text-xs font-bold text-white bg-[#1b3b5f] hover:bg-[#132c49] active:bg-[#0e2035] rounded-lg transition-all flex items-center gap-1.5 shadow-xs cursor-pointer active:scale-95"
            >
              <Edit class="w-3.5 h-3.5 shrink-0" />
              <span>{{ isChildBatch ? 'Edit Batch' : 'Edit Order' }}</span>
            </button>

            <!-- Edit Status Button (Always visible) -->
            <button 
              v-if="canEditOrderStatus"
              @click="openAdminStatusModal" 
              :title="isMasterWithBatches ? 'This order is split into batches - can\'t edit master order status directly.' : 'Edit Status Across Departments'"
              class="px-3 py-1.5 text-xs font-semibold border rounded-lg transition-colors flex items-center gap-1.5"
              :class="isMasterWithBatches ? 'text-gray-400 bg-gray-100 border-gray-200 cursor-not-allowed opacity-75' : 'text-purple-700 bg-purple-50 hover:bg-purple-100 border-purple-200 cursor-pointer'"
            >
              <SlidersHorizontal class="w-3.5 h-3.5 shrink-0" :class="isMasterWithBatches ? 'text-gray-400' : 'text-purple-600'" />
              <span>{{ isChildBatch ? 'Edit Batch Status' : 'Edit Status' }}</span>
            </button>

            <!-- Create Batch Button -->
            <button 
              v-if="canCreateBatch"
              @click="openCreateBatchModal" 
              title="Create a fulfillment batch from pending order pool"
              class="inline-flex px-3 py-1.5 text-xs font-bold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg transition-all items-center gap-1.5 shadow-xs cursor-pointer active:scale-95"
            >
              <Layers class="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span>Create Batch</span>
            </button>

            <!-- Cancel Button (Direct on PC) -->
            <button 
              v-if="canCancelOrder"
              @click="openCancelModal" 
              :title="isChildBatch ? 'Cancel Batch (Returns allocated units to pending pool)' : 'Cancel Order (Mandatory Reason Required)'"
              class="inline-flex px-3 py-1.5 text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200/80 rounded-lg transition-colors items-center gap-1.5 cursor-pointer"
            >
              <Ban class="w-3.5 h-3.5 text-rose-600 shrink-0" />
              <span>{{ isChildBatch ? 'Cancel Batch' : 'Cancel' }}</span>
            </button>

            <!-- Delete Button (Direct on PC) -->
            <button 
              v-if="hasRole('ADMIN') && !isBillGenerated"
              @click="deleteOrder" 
              :disabled="isDeleting"
              :title="isChildBatch ? 'Delete Batch (Admin Only - Returns units to pool)' : 'Delete Order (Admin Only)'"
              class="inline-flex px-3 py-1.5 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Trash2 class="w-3.5 h-3.5 text-red-500 shrink-0" />
              <span>{{ isChildBatch ? 'Delete Batch' : 'Delete' }}</span>
            </button>

            <!-- Close Drawer Button -->
            <button 
              @click="closePanel" 
              class="p-1.5 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer ml-1"
              title="Close Panel"
              data-modal-close="true"
            >
              <X class="w-5 h-5" />
            </button>
          </div>
        </div>

        <!-- 2. Badges & Status Strip (Dedicated second tier / Line 4 on mobile, never disrupts action buttons) -->
        <div class="px-3.5 sm:px-6 py-2 bg-gray-50/80 border-b border-gray-200/80 flex items-center gap-2 flex-wrap flex-shrink-0">
          <!-- Primary Overall Status -->
          <span v-if="order.overallStatus === 'CANCELLED'" class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-300 uppercase tracking-wider">
            <Ban class="w-3.5 h-3.5 text-rose-600" /> CANCELLED
          </span>
          <StatusBadge 
            v-else
            :status="order.overallStatus" 
            :display="getDisplayStatus(order)" 
            :class="getOverallColor(order)" 
          />

          <!-- Urgent Badge -->
          <span v-if="order.isUrgent && order.overallStatus !== 'CANCELLED'" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 uppercase tracking-wider">
            <Zap class="w-3 h-3 text-rose-600 fill-rose-600" />
            <span>Urgent</span>
          </span>

          <!-- Out of Stock Badge -->
          <span 
            v-if="hasOutOfStockItems && order.overallStatus !== 'CANCELLED'" 
            class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-100 text-orange-900 border border-orange-300 uppercase tracking-wider shadow-2xs" 
            :title="`${outOfStockItems.length} item(s) are not in stock or have insufficient inventory.`"
          >
            <PackageX class="w-3 h-3 text-orange-700 shrink-0" />
            <span>Not in Stock ({{ outOfStockItems.length }})</span>
          </span>

          <!-- Billed / Locked Badge -->
          <span 
            v-if="isBillGenerated"
            class="px-2 py-0.5 text-[10px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-full flex items-center gap-1 shadow-2xs select-none uppercase tracking-wider"
            :title="`Order is locked: Bill generated (${order?.billingStatus?.invoiceNumber ? 'Invoice #' + order.billingStatus.invoiceNumber : 'Generated'}).`"
          >
            <Lock class="w-3 h-3 text-emerald-600" />
            <span>Billed (Locked)</span>
          </span>
        </div>

        <!-- Batch Banner (When viewing a Child Batch) -->
        <div v-if="order.parentOrderId" class="px-4 sm:px-6 py-2 bg-gradient-to-r from-blue-50 to-indigo-50/40 border-b border-blue-200/80 flex items-center justify-between gap-2 flex-shrink-0">
          <div class="flex items-center gap-2 min-w-0">
            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-blue-600 text-white shadow-2xs shrink-0">
              Batch {{ order.batchNumber }} of {{ order.batchCount || (order as any).parentOrder?.batchCount || '2' }}
            </span>
            <span class="text-xs text-blue-950 font-medium truncate">
              Part of Master Order: <strong class="font-bold">{{ (order as any).parentOrder?.orderNumber }}</strong>
            </span>
          </div>
        </div>

        <!-- On Hold Alert Banner (if batch on hold) -->
        <div v-if="order.isBatchOnHold" class="px-4 sm:px-6 py-2.5 bg-amber-50 border-b border-amber-200/90 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-amber-950 flex-shrink-0">
          <div class="flex items-center gap-2">
            <Clock class="w-4 h-4 text-amber-700 shrink-0" />
            <div>
              <strong>Batch is On Hold:</strong> Stock pending. Hidden from warehouse packing queue.
            </div>
          </div>
          <button 
            v-if="hasRole('ADMIN', 'SUPERVISOR') || canAccessPage('approve-orders')"
            type="button" 
            @click="releaseBatch(order.id)"
            :disabled="isReleasingBatch"
            class="px-3 py-1.5 text-xs font-bold text-white bg-amber-700 hover:bg-amber-800 rounded-lg shadow-2xs transition flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50 self-end sm:self-auto"
          >
            <Loader2 v-if="isReleasingBatch" class="w-3.5 h-3.5 animate-spin" />
            <Check v-else class="w-3.5 h-3.5" />
            <span>Release to Packing Queue</span>
          </button>
        </div>

        <!-- 2. Sub-header Quick Snapshot -->
        <div class="px-4 sm:px-6 py-2.5 sm:py-3 bg-gradient-to-b from-gray-50/90 to-gray-50/40 border-b border-gray-200/80 flex-shrink-0">
          <div class="flex items-center justify-between gap-3 sm:gap-4">
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-1.5">
                <Building2 class="w-3.5 h-3.5 text-gray-400 shrink-0" />
                <h3 class="text-sm font-bold text-gray-900 truncate">
                  {{ order.customer?.company || order.customer?.name || 'Customer' }}
                </h3>
                <span v-if="order.customer?.isBusySynced === false" class="text-[9px] font-black uppercase tracking-wider bg-amber-100 text-amber-900 px-1.5 py-0.5 rounded border border-amber-300 shadow-2xs">
                  Not in Busy
                </span>
                <span v-else-if="order.customer?.customerCode" class="hidden sm:inline-flex text-[9px] font-mono font-bold bg-gray-100 text-emerald-800 px-1.5 py-0.2 rounded border border-gray-200">
                  {{ order.customer.customerCode }}
                </span>
              </div>
              <div class="flex items-center gap-1.5 min-w-0 text-xs text-gray-500 mt-0.5">
                <span v-if="order.customer?.company && order.customer?.name && order.customer.company.trim().toLowerCase() !== order.customer.name.trim().toLowerCase()" class="font-medium text-gray-700 truncate max-w-[120px] sm:max-w-none">
                  {{ order.customer.name }}
                </span>
                <span 
                  v-if="order.customer?.company && order.customer?.name && order.customer.company.trim().toLowerCase() !== order.customer.name.trim().toLowerCase()" 
                  class="w-1 h-1 rounded-full bg-gray-400 shrink-0 self-center" 
                  aria-hidden="true" 
                />
                <span class="whitespace-nowrap shrink-0">Placed on {{ formatDate(order.createdAt) }}</span>
              </div>
            </div>
            <div class="text-right shrink-0">
              <div v-if="context !== 'delivery'" class="text-sm sm:text-lg font-black text-[#1b3b5f] tracking-tight tabular-nums">
                {{ formatCurrency(order.totalAmount || 0) }}
              </div>
              <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-gray-200/70 text-gray-700 mt-0.5">
                {{ order.items?.length || 0 }} {{ (order.items?.length === 1) ? 'item' : 'items' }}
              </span>
            </div>
          </div>
        </div>

        <!-- ADMIN ONLY: Collapsible Margin & Profitability Summary -->
        <div v-if="user?.role === 'ADMIN'" class="border-b border-gray-200/80 bg-white flex-shrink-0">
          <!-- Collapsible Header Bar (Collapsed by default) -->
          <button
            type="button"
            @click="isMarginExpanded = !isMarginExpanded"
            class="w-full px-4 sm:px-6 py-2.5 bg-gradient-to-r from-emerald-50/70 via-teal-50/30 to-white hover:bg-emerald-50/80 transition-colors flex items-center justify-between gap-3 text-left cursor-pointer group"
          >
            <div class="flex items-center gap-2.5 min-w-0">
              <div class="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-emerald-600/10 text-emerald-700 flex items-center justify-center shrink-0 border border-emerald-200/50">
                <TrendingUp class="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-700" />
              </div>
              <div class="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 min-w-0">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="text-xs font-bold text-gray-900 group-hover:text-emerald-900 transition-colors whitespace-nowrap shrink-0">
                    Profitability Summary
                  </span>
                  <span class="text-[9px] font-black uppercase px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 border border-amber-300 whitespace-nowrap shrink-0">
                    Admin Only
                  </span>
                </div>
                <!-- Inline Pill Preview (Pre-reserved height on mobile to prevent scroll jump) -->
                <div class="min-h-[24px] flex items-center">
                  <Transition name="pill-fade" mode="out-in">
                    <span 
                      v-if="marginData?.summary?.hasCostData" 
                      key="profit-pill"
                      class="inline-flex items-center gap-1 text-[11px] font-mono font-bold px-2 py-0.5 rounded-full shadow-2xs whitespace-nowrap shrink-0"
                      :class="marginData.summary.grossProfit >= 0 ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-rose-100 text-rose-800 border border-rose-300'"
                    >
                      <span>Est. Profit:</span>
                      <span>{{ marginData.summary.grossProfit >= 0 ? '+' : '' }}{{ formatPriceExact(marginData.summary.grossProfit) }}</span>
                      <span class="text-[10px] opacity-80">({{ marginData.summary.marginPercent >= 0 ? '+' : '' }}{{ Number(marginData.summary.marginPercent).toFixed(1) }}%)</span>
                    </span>
                    <span v-else-if="isLoadingMargin" key="profit-loading" class="inline-flex items-center h-5 w-36 rounded-full skeleton-shimmer shrink-0" aria-label="Calculating profit" />
                  </Transition>
                </div>
              </div>
            </div>

            <div class="flex items-center gap-1.5 shrink-0 text-xs font-semibold text-gray-500 group-hover:text-emerald-900">
              <span class="hidden sm:inline text-[11px] font-bold">{{ isMarginExpanded ? 'Collapse' : 'Expand' }}</span>
              <div class="w-5 h-5 rounded-md bg-gray-100 group-hover:bg-emerald-100 flex items-center justify-center transition-colors">
                <ChevronDown class="w-3.5 h-3.5 text-gray-600 transition-transform duration-200" :class="{ 'rotate-180': isMarginExpanded }" />
              </div>
            </div>
          </button>

          <!-- Expanded Body (Voucher style + item breakdown) -->
          <div v-if="isMarginExpanded" class="border-t border-emerald-100 bg-slate-50/50 max-h-[460px] overflow-y-auto animate-in fade-in duration-150">
            <!-- Loading State -->
            <div v-if="isLoadingMargin && !marginData" class="p-6 flex items-center justify-center gap-2 text-xs text-gray-500">
              <Loader2 class="w-4 h-4 animate-spin text-emerald-700" />
              <span>Calculating order cost & profit breakdown...</span>
            </div>

            <div v-else class="space-y-0">
              <!-- 1. Highlight Banner (Estimated Profit) - exact voucher styling -->
              <div 
                class="p-4 transition-colors"
                :class="[
                  marginData?.summary?.hasCostData
                    ? (marginData.summary.grossProfit >= 0 ? 'bg-gradient-to-r from-emerald-50 via-emerald-50/60 to-teal-50 border-b border-emerald-100' : 'bg-gradient-to-r from-rose-50 via-rose-50/60 to-orange-50 border-b border-rose-100')
                    : 'bg-gray-50 border-b border-gray-100'
                ]"
              >
                <div class="flex items-center justify-between gap-3 flex-wrap sm:flex-nowrap">
                  <div class="flex items-center gap-3">
                    <div 
                      class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-xs"
                      :class="marginData?.summary?.grossProfit >= 0 ? 'bg-emerald-600 text-white' : (marginData?.summary?.hasCostData ? 'bg-rose-600 text-white' : 'bg-gray-200 text-gray-500')"
                    >
                      <TrendingUp class="w-5 h-5" />
                    </div>
                    <div>
                      <span class="text-[10px] uppercase font-bold tracking-wider text-emerald-800/80 block">
                        Estimated Gross Profit (In Hand)
                      </span>
                      <div 
                        v-if="marginData?.summary?.hasCostData" 
                        class="text-xl sm:text-2xl font-black font-mono tracking-tight"
                        :class="marginData.summary.grossProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'"
                      >
                        {{ marginData.summary.grossProfit >= 0 ? '+' : '' }}{{ formatPriceExact(marginData.summary.grossProfit) }}
                      </div>
                      <div v-else class="text-sm font-semibold text-gray-500">
                        Awaiting Cost Data
                      </div>
                    </div>
                  </div>

                  <div v-if="marginData?.summary?.hasCostData" class="text-right shrink-0">
                    <span 
                      class="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold font-mono shadow-2xs"
                      :class="marginData.summary.marginPercent >= 0 ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'"
                    >
                      {{ marginData.summary.marginPercent >= 0 ? '+' : '' }}{{ Number(marginData.summary.marginPercent).toFixed(2) }}% Margin
                    </span>
                    <span class="block text-[10px] text-gray-500 mt-1 font-medium">
                      {{ marginData.summary.resolvedCount }}/{{ marginData.summary.totalCount }} items matched
                    </span>
                  </div>
                </div>
              </div>

              <!-- 2. Simple Financial Breakdown (Taxable Sale, Purchase Cost, GST, and optional Freight) -->
              <div 
                class="grid divide-x divide-gray-100 bg-white p-3 text-center border-b border-gray-200"
                :class="marginData?.summary?.freightPretax > 0 ? 'grid-cols-4' : 'grid-cols-3'"
              >
                <div class="px-1.5 py-1">
                  <span class="text-[10px] font-semibold text-gray-400 uppercase tracking-wider block">Products Sale</span>
                  <span class="text-xs sm:text-sm font-bold font-mono text-gray-900 mt-0.5 block truncate" :title="`Total invoice value with GST: ${formatPriceExact(marginData?.summary?.totalAmount)}`">
                    {{ formatPriceExact(marginData?.summary?.netSalePretax) }}
                  </span>
                </div>

                <div class="px-1.5 py-1">
                  <span class="text-[10px] font-semibold text-gray-400 uppercase tracking-wider block">Purchase Cost</span>
                  <span class="text-xs sm:text-sm font-bold font-mono text-gray-700 mt-0.5 block truncate">
                    {{ marginData?.summary?.hasCostData ? formatPriceExact(marginData.summary.purchaseCost) : '—' }}
                  </span>
                </div>

                <div v-if="marginData?.summary?.freightPretax > 0" class="px-1.5 py-1">
                  <span class="text-[10px] font-semibold text-amber-600 uppercase tracking-wider block" title="Pass-through freight charges excluded from profit margin">Freight (Excl.)</span>
                  <span class="text-xs sm:text-sm font-bold font-mono text-amber-700 mt-0.5 block truncate">
                    {{ formatPriceExact(marginData?.summary?.freightPretax) }}
                  </span>
                </div>

                <div class="px-1.5 py-1">
                  <span class="text-[10px] font-semibold text-gray-400 uppercase tracking-wider block">GST</span>
                  <span class="text-xs sm:text-sm font-bold font-mono text-emerald-800 mt-0.5 block truncate" title="GST amount (excluded from profit)">
                    {{ formatPriceExact(marginData?.summary?.govtGst) }}
                  </span>
                </div>
              </div>

              <!-- 3. Individual Products Breakdown Table -->
              <div class="p-3 sm:p-4 space-y-2 bg-slate-50/60">
                <div class="flex items-center justify-between px-0.5">
                  <span class="text-[11px] font-bold text-gray-600 uppercase tracking-wider flex items-center gap-1.5">
                    <Package class="w-3.5 h-3.5 text-gray-400" />
                    <span>Product Margin Breakdown ({{ marginData?.items?.length || 0 }})</span>
                  </span>
                  <span class="text-[10px] text-gray-500 font-medium">
                    In-hand margins excluding GST
                  </span>
                </div>

                <div class="overflow-x-auto border border-gray-200/90 rounded-xl shadow-2xs bg-white">
                  <table class="w-full text-left text-xs">
                    <thead class="bg-gray-50 text-[10px] sm:text-[11px] font-bold text-gray-500 uppercase tracking-wider border-b border-gray-200">
                      <tr>
                        <th class="px-3 sm:px-3.5 py-2 font-bold min-w-[140px] sm:min-w-[180px]">Product</th>
                        <th class="px-2 sm:px-3 py-2 font-bold text-right whitespace-nowrap">Qty</th>
                        <th class="px-2.5 sm:px-3.5 py-2 font-bold text-right whitespace-nowrap">Taxable Sale</th>
                        <th class="px-2.5 sm:px-3.5 py-2 font-bold text-right whitespace-nowrap">Cost</th>
                        <th class="px-2.5 sm:px-3.5 py-2 font-bold text-right whitespace-nowrap">GST</th>
                        <th class="px-2.5 sm:px-3.5 py-2 font-bold text-right whitespace-nowrap" title="In-hand profit (Taxable Sale minus Purchase Cost, excluding GST)">Profit</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-gray-100 bg-white">
                      <tr 
                        v-for="mItem in (marginData?.items || [])" 
                        :key="'margin-item-' + mItem.id"
                        class="hover:bg-gray-50/70 transition-colors"
                      >
                        <!-- Product Name & Badges -->
                        <td class="px-3 sm:px-3.5 py-2.5">
                          <div class="font-bold text-xs text-gray-900 break-words whitespace-normal leading-snug" :title="mItem.productName">
                            {{ mItem.productName }}
                          </div>
                          <div class="flex items-center gap-1.5 mt-0.5 text-[10px] text-gray-500 flex-wrap">
                            <span v-if="mItem.isFreight" class="font-mono text-amber-700 bg-amber-50 border border-amber-200 px-1 py-0.2 rounded font-semibold text-[9px]">
                              Transport / Freight (Pass-through)
                            </span>
                            <span v-else-if="mItem.sku && mItem.sku.trim().toLowerCase() !== mItem.productName.trim().toLowerCase()" class="font-mono text-gray-600 bg-gray-100 px-1 py-0.1 rounded">
                              {{ mItem.sku }}
                            </span>
                            <span v-if="mItem.taxRate" class="font-mono text-emerald-700">
                              GST {{ mItem.taxRate }}%
                            </span>
                            <span v-if="mItem.costSource && !mItem.isFreight" class="font-mono text-slate-500 text-[9px]">
                              ({{ mItem.costSource }})
                            </span>
                          </div>
                        </td>

                        <!-- Qty -->
                        <td class="px-2 sm:px-3 py-2.5 font-bold tabular-nums whitespace-nowrap text-right text-gray-900 text-xs">
                          {{ mItem.qty }} {{ mItem.unit }}
                        </td>

                        <!-- Taxable Sale -->
                        <td class="px-2.5 sm:px-3.5 py-2.5 text-right font-medium tabular-nums whitespace-nowrap text-xs">
                          <span class="font-bold text-gray-900 block font-mono">
                            {{ formatPriceExact(mItem.netSalePretax) }}
                          </span>
                          <span class="text-[10px] text-gray-400 block font-mono">
                            @ {{ formatPriceExact(mItem.pretaxSellingRate) }}
                          </span>
                        </td>

                        <!-- Purchase Cost -->
                        <td class="px-2.5 sm:px-3.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap text-xs">
                          <template v-if="mItem.isFreight">
                            <span class="text-[10px] text-gray-400 italic font-sans">Pass-through</span>
                          </template>
                          <template v-else-if="mItem.purchaseCost != null">
                            <span class="font-bold text-gray-700 block">
                              {{ formatPriceExact(mItem.purchaseCost) }}
                            </span>
                            <span class="text-[10px] text-gray-400 block">
                              @ {{ formatPriceExact(mItem.purchaseRate) }}
                            </span>
                          </template>
                          <span v-else class="text-gray-300">—</span>
                        </td>

                        <!-- GST -->
                        <td class="px-2.5 sm:px-3 py-2.5 text-right font-mono text-emerald-800 tabular-nums whitespace-nowrap text-xs font-semibold">
                          {{ formatPriceExact(mItem.govtGst) }}
                        </td>

                        <!-- Profit -->
                        <td class="px-2.5 sm:px-3.5 py-2.5 text-right tabular-nums whitespace-nowrap text-xs">
                          <template v-if="mItem.isFreight">
                            <span class="inline-flex items-center gap-1 font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200" title="Pass-through transport charges are excluded from product profit margin">
                              Pass-through
                            </span>
                          </template>
                          <template v-else-if="mItem.grossProfit != null">
                            <span 
                              class="inline-flex items-center gap-1 font-mono font-bold text-[11px] px-1.5 py-0.5 rounded"
                              :class="mItem.grossProfit >= 0 ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'"
                              :title="mItem.marginPercent != null ? `+${formatPriceExact(mItem.grossProfit)} in-hand (${Number(mItem.marginPercent).toFixed(1)}% margin)` : ''"
                            >
                              {{ mItem.grossProfit >= 0 ? '+' : '' }}{{ formatPriceExact(mItem.grossProfit) }}
                            </span>
                            <span class="block text-[10px] font-mono mt-0.5 font-bold" :class="mItem.marginPercent >= 0 ? 'text-emerald-700' : 'text-rose-600'">
                              {{ mItem.marginPercent >= 0 ? '+' : '' }}{{ Number(mItem.marginPercent).toFixed(1) }}%
                            </span>
                          </template>
                          <span v-else class="text-gray-300">—</span>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- 3. Navigation Tabs -->
        <div class="px-5 sm:px-6 border-b border-gray-200/80 bg-white flex gap-6 text-xs sm:text-sm font-semibold text-gray-500 flex-shrink-0">
          <button 
            v-for="tab in navigationTabs" 
            :key="tab.id"
            @click="switchTab(tab.id as any)"
            :class="[
              'py-3 border-b-2 transition-all flex items-center gap-2 cursor-pointer',
              activeTab === tab.id 
                ? 'border-[#1b3b5f] text-[#1b3b5f] font-bold' 
                : 'border-transparent text-gray-500 hover:text-gray-900 hover:border-gray-300'
            ]"
          >
            <span>{{ tab.label }}</span>
            <span 
              v-if="tab.badge" 
              class="text-[10px] px-1.5 py-0.2 rounded-full font-bold"
              :class="activeTab === tab.id ? 'bg-[#1b3b5f]/10 text-[#1b3b5f]' : 'bg-gray-100 text-gray-500'"
            >
              {{ tab.badge }}
            </span>
          </button>
        </div>

        <!-- 4. Scrollable Drawer Body -->
        <div ref="drawerBodyRef" class="flex-grow overflow-y-auto overscroll-contain bg-white p-5 sm:p-6 pb-36 space-y-6">
          
          <!-- DETAILS TAB -->
          <div v-if="activeTab === 'DETAILS'" class="space-y-6 flex flex-col">
            
            <!-- A. Order Flow Visualizer (Top of Details) -->
            <div class="bg-gray-50/80 rounded-xl p-3.5 border border-gray-200/70">
              <div class="flex items-center justify-between mb-3.5">
                <span class="text-[11px] font-bold text-gray-500 uppercase tracking-wider flex items-center gap-1.5">
                  <Clock class="w-3.5 h-3.5 text-gray-400" />
                  <span>{{ isChildBatch ? `Batch #${order.batchNumber} Fulfillment Pipeline` : 'Workflow Pipeline' }}</span>
                </span>
                <span class="text-[11px] font-semibold text-gray-600 bg-white px-2 py-0.5 rounded-md border border-gray-200">
                  {{ getDisplayStatus(order) }}
                </span>
              </div>
              
              <!-- 3-Step Pipeline for Child Fulfillment Batch (Packing -> Billing -> Delivery) -->
              <div v-if="isChildBatch" class="flex items-center justify-between sm:justify-around px-2 sm:px-6">
                <template v-for="(step, sIdx) in getBatchPipeline(order)" :key="'batch-pipe-' + step.key">
                  <div class="flex flex-col items-center min-w-[70px] text-center">
                    <!-- Circle Icon with status styling -->
                    <div 
                      class="relative flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-full text-xs shrink-0 transition-all shadow-2xs"
                      :class="[
                        step.status === 'completed' ? 'bg-emerald-50 text-emerald-700 border-2 border-emerald-500' :
                        step.status === 'ack_pending' ? 'bg-purple-50 text-purple-700 border-2 border-purple-500' :
                        step.status === 'in_progress' ? 'bg-blue-50 text-blue-700 border-2 border-blue-500 animate-pulse ring-2 ring-blue-400/20' :
                        step.status === 'paused' ? 'bg-amber-50 text-amber-700 border-2 border-amber-500' :
                        'bg-gray-50 text-gray-400 border-2 border-gray-200 opacity-60'
                      ]"
                    >
                      <Package v-if="step.key === 'P'" class="w-4 h-4" />
                      <IndianRupee v-else-if="step.key === 'B'" class="w-3.5 h-3.5" />
                      <Truck v-else-if="step.key === 'D'" class="w-4 h-4" />

                      <!-- Completed mini check badge -->
                      <span 
                        v-if="step.status === 'completed'" 
                        class="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[8px] font-black shadow-xs ring-1 ring-white"
                      >
                        ✓
                      </span>
                    </div>

                    <!-- Step Label (Packing, Billing, Delivery) -->
                    <span class="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider mt-1.5 text-gray-800">
                      {{ step.label }}
                    </span>
                    <!-- Status Text (Packed, Invoiced, Delivered, etc.) -->
                    <span 
                      class="text-[9px] uppercase tracking-tight mt-0.5 whitespace-nowrap font-semibold"
                      :class="[
                        step.status === 'completed' ? 'text-emerald-700 font-bold' :
                        step.status === 'ack_pending' ? 'text-purple-700 font-bold' :
                        step.status === 'in_progress' ? 'text-blue-700 font-bold' :
                        step.status === 'paused' ? 'text-amber-700 font-bold' :
                        'text-gray-400'
                      ]"
                    >
                      {{ step.statusText }}
                    </span>
                  </div>

                  <!-- Connector Line between steps -->
                  <div 
                    v-if="sIdx < getBatchPipeline(order).length - 1"
                    class="flex-1 h-0.5 rounded-full min-w-[32px] max-w-[120px] -mt-5 transition-colors mx-2"
                    :class="getBatchPipeline(order)[sIdx + 1].status !== 'waiting' ? 'bg-emerald-400' : 'bg-gray-200'"
                  ></div>
                </template>
              </div>

              <!-- Standard 5-Step Pipeline for Master / Unsplit Orders -->
              <div v-else class="relative flex items-start justify-between px-2">
                <!-- Background Connecting Line -->
                <div class="absolute top-4 left-[10%] right-[10%] h-0.5 bg-gray-200/90 z-0"></div>
                
                <!-- Steps -->
                <div 
                  v-for="step in [
                    { id: 'SALES', label: 'Sales' },
                    { id: 'APPROVAL', label: 'Approval' },
                    { id: 'PACKING', label: 'Packing' },
                    { id: 'BILLING', label: 'Billing' },
                    { id: 'DELIVERY', label: 'Dispatch' }
                  ]" 
                  :key="step.id"
                  class="relative z-10 flex flex-col items-center gap-1.5 bg-transparent"
                >
                  <!-- Icon Circle -->
                  <div 
                    class="w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center border-2 bg-white transition-all shadow-2xs"
                    :class="getStepColor(step.id)"
                  >
                    <Check v-if="step.id === 'SALES'" class="w-3.5 h-3.5" />
                    <CheckCheck v-else-if="step.id === 'APPROVAL'" class="w-3.5 h-3.5" />
                    <Package v-else-if="step.id === 'PACKING'" class="w-3.5 h-3.5" />
                    <IndianRupee v-else-if="step.id === 'BILLING'" class="w-3 h-3" />
                    <Truck v-else-if="step.id === 'DELIVERY'" class="w-3.5 h-3.5" />
                  </div>
                  <!-- Label -->
                  <div class="text-center">
                    <span class="block text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-gray-800">
                      {{ step.label }}
                    </span>
                    <span class="block text-[9px] text-gray-500 uppercase tracking-tight mt-0.5 whitespace-nowrap">
                      {{ getStepStatus(step.id).replace(/_/g, ' ') }}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <!-- Delivery Acknowledgement Status (Below Workflow Pipeline, Above Customer & Order Details) -->
            <div
              v-if="order.overallStatus !== 'CANCELLED' && (order.overallStatus === 'DELIVERED' || order.deliveryStatus?.status === 'DELIVERED')"
              class="rounded-xl border px-4 py-3 flex items-center justify-between gap-3 shadow-2xs"
              :class="(order.deliveryStatus as any)?.ackReceived ? 'bg-emerald-50/70 border-emerald-200' : 'bg-amber-50/70 border-amber-200'"
            >
              <div class="min-w-0">
                <div class="text-[11px] font-bold uppercase tracking-wider text-gray-700">
                  Delivery Acknowledgement
                </div>
                <div class="text-xs text-gray-600 mt-0.5">
                  <template v-if="(order.deliveryStatus as any)?.ackReceived">
                    Signed receipt collected
                    <span v-if="(order.deliveryStatus as any)?.ackReceivedBy"> by <strong class="text-gray-900">{{ (order.deliveryStatus as any).ackReceivedBy }}</strong></span>
                    <span v-if="(order.deliveryStatus as any)?.ackReceivedAt"> on {{ formatDateTime((order.deliveryStatus as any).ackReceivedAt) }}</span>
                  </template>
                  <template v-else>
                    Awaiting signed delivery challan / bill acknowledgement receipt.
                  </template>
                </div>
              </div>
              <span
                class="px-2.5 py-1 text-[11px] font-bold rounded-full border shrink-0 uppercase tracking-wider"
                :class="(order.deliveryStatus as any)?.ackReceived
                  ? 'text-emerald-800 bg-emerald-100 border-emerald-300'
                  : 'text-amber-800 bg-amber-100 border-amber-300'"
              >
                {{ (order.deliveryStatus as any)?.ackReceived ? 'Ack Received' : 'Ack Pending' }}
              </span>
            </div>

            <!-- B. Customer & Order Information Grid -->
            <div class="bg-white rounded-xl border border-gray-200/80 p-4 shadow-2xs">
              <div class="flex justify-between items-center mb-3 pb-2.5 border-b border-gray-100">
                <h3 class="text-xs font-bold text-gray-900 uppercase tracking-wider flex items-center gap-1.5">
                  <User class="w-3.5 h-3.5 text-gray-400" />
                  Customer & Order Details
                </h3>
                <button 
                  v-if="canEditCurrentOrder" 
                  @click="isChildBatch ? editBatchById(order) : openEditModal()" 
                  class="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold text-white bg-[#1b3b5f] hover:bg-[#132c49] active:bg-[#0e2035] rounded-lg transition-all shadow-xs hover:shadow cursor-pointer active:scale-95"
                  :title="isChildBatch ? 'Edit Batch Details' : 'Edit Order Details'"
                >
                  <Edit class="w-3.5 h-3.5" /> 
                  <span>{{ isChildBatch ? 'Edit Batch' : 'Edit Order' }}</span>
                </button>
                <span 
                  v-else-if="isConvertedFromQuotation && !canEditConvertedQuotationOrders"
                  class="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200"
                  title="Order converted from quotation: can only be edited by Admin or with permission"
                >
                  <Lock class="w-3 h-3 text-amber-600" />
                  <span>Locked (Quotation)</span>
                </span>
                <span 
                  v-else-if="isBillGenerated"
                  class="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200"
                  :title="`Order locked: Bill generated (${order?.billingStatus?.invoiceNumber ? 'Invoice #' + order.billingStatus.invoiceNumber : 'Generated'})`"
                >
                  <Lock class="w-3 h-3 text-emerald-600" />
                  <span>Locked (Billed)</span>
                </span>
              </div>
              
              <div class="grid grid-cols-2 gap-y-3.5 gap-x-4 text-xs sm:text-sm">
                <div>
                  <span class="block text-[10px] sm:text-[11px] uppercase font-bold text-gray-400 tracking-wider mb-0.5">Customer</span>
                  <span class="font-semibold text-gray-900">{{ order.customer?.name || '—' }}</span>
                  <span v-if="order.customer?.company && order.customer.company.trim().toLowerCase() !== (order.customer.name || '').trim().toLowerCase()" class="block text-xs text-gray-500">{{ order.customer.company }}</span>
                </div>

                <div>
                  <span class="block text-[10px] sm:text-[11px] uppercase font-bold text-gray-400 tracking-wider mb-0.5">Created By</span>
                  <div class="flex items-center gap-1.5 font-medium text-gray-900">
                    <User class="w-3.5 h-3.5 text-gray-400 shrink-0" />
                    <span class="truncate">{{ order.salesPerson?.name || order.timeline?.find(t => t.action?.includes('Created'))?.performedBy?.name || '—' }}</span>
                  </div>
                  <span v-if="getActualCreatorName(order)" class="block text-[11px] text-gray-500 mt-0.5">
                    Actual Creator: <span class="font-medium text-gray-700">{{ getActualCreatorName(order) }}</span>
                  </span>
                </div>

                <!-- Contact Phone (Full width on mobile so multiple numbers never collide) -->
                <div class="col-span-2 sm:col-span-1">
                  <span class="block text-[10px] sm:text-[11px] uppercase font-bold text-gray-400 tracking-wider mb-1">Contact Phone</span>
                  <div v-if="customerPhones.length > 0" class="flex flex-wrap items-center gap-1.5">
                    <a 
                      v-for="ph in customerPhones" 
                      :key="ph.number"
                      :href="`tel:${ph.number}`" 
                      class="inline-flex items-center gap-1 font-medium text-gray-900 hover:text-[#1b3b5f] bg-gray-50 hover:bg-[#1b3b5f]/5 px-2 py-0.5 rounded border border-gray-200/80 transition-colors text-xs"
                      :title="`Call ${ph.display}`"
                    >
                      <Phone class="w-3 h-3 text-gray-400 shrink-0" />
                      <span class="font-mono">{{ ph.display }}</span>
                    </a>
                  </div>
                  <span v-else class="text-gray-400">—</span>
                </div>

                <!-- Payment Terms -->
                <div class="col-span-1">
                  <span class="block text-[10px] sm:text-[11px] uppercase font-bold text-gray-400 tracking-wider mb-1">Payment Terms</span>
                  <span class="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-gray-100 text-gray-800 border border-gray-200">
                    {{ order.paymentTerms || order.customer?.paymentTerms || '—' }}
                  </span>
                </div>

                <!-- Transport Mode -->
                <div class="col-span-2 sm:col-span-1 min-w-0">
                  <span class="block text-[10px] sm:text-[11px] uppercase font-bold text-gray-400 tracking-wider mb-1">Transport Mode</span>
                  <div 
                    class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold border max-w-full flex-wrap leading-tight"
                    :class="order.vehicleMode === 'PARTY_VEHICLE' 
                      ? 'bg-amber-50 text-amber-800 border-amber-200' 
                      : (order.vehicleMode === 'THIRD_PARTY' 
                        ? 'bg-indigo-50 text-indigo-800 border-indigo-200' 
                        : 'bg-[#1b3b5f]/10 text-[#1b3b5f] border-[#1b3b5f]/20')"
                  >
                    <Car v-if="order.vehicleMode === 'PARTY_VEHICLE'" class="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <Package v-else-if="order.vehicleMode === 'THIRD_PARTY'" class="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    <Truck v-else class="w-3.5 h-3.5 text-[#1b3b5f] shrink-0" />
                    <span class="whitespace-normal break-words">{{ order.vehicleMode === 'PARTY_VEHICLE' ? 'Party Vehicle / Pickup' : (order.vehicleMode === 'THIRD_PARTY' ? 'Third Party (Porter/Rapido)' : 'Our Delivery Fleet') }}</span>
                  </div>
                </div>

                <div class="col-span-2 pt-2 border-t border-gray-100">
                  <span class="block text-[10px] sm:text-[11px] uppercase font-bold text-gray-400 tracking-wider mb-0.5">Delivery Address</span>
                  <p class="text-xs sm:text-sm text-gray-800 leading-relaxed flex items-start gap-1.5">
                    <MapPin class="w-3.5 h-3.5 text-gray-400 mt-0.5 shrink-0" />
                    <span>{{ order.deliveryAddress || 'No delivery address specified' }}</span>
                  </p>
                </div>
              </div>
            </div>

            <!-- Advisory Banner: Customer Not in Busy -->
            <div v-if="order.customer?.isBusySynced === false" class="p-3 sm:p-3.5 bg-amber-50/90 border border-amber-200/90 rounded-xl flex items-start justify-between gap-3 text-xs text-amber-950 shadow-2xs">
              <div class="flex items-start gap-2.5">
                <div class="w-6 h-6 rounded-lg bg-amber-200/70 flex items-center justify-center shrink-0 text-amber-800 mt-0.5">
                  <UserCheck class="w-3.5 h-3.5" />
                </div>
                <div>
                  <div class="font-bold text-amber-950 flex items-center gap-1.5 flex-wrap">
                    <span>Customer not in Busy</span>
                  </div>
                  <p class="text-[11px] text-amber-800 mt-0.5 leading-relaxed">
                    Please link a Busy customer before generating the bill.
                  </p>
                </div>
              </div>
              <button
                v-if="canLinkBusyData"
                type="button"
                @click="isLinkModalOpen = true"
                class="px-2.5 py-1 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 active:scale-95 rounded-lg transition shadow-2xs flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Link2 class="w-3 h-3 text-white" />
                <span>Link Customer</span>
              </button>
            </div>

            <!-- Advisory Banner: Unsynced Busy Items -->
            <div v-if="hasUnsyncedBusyItems" class="p-3 sm:p-3.5 bg-amber-50/90 border border-amber-200/90 rounded-xl space-y-2.5 text-xs text-amber-950 shadow-2xs">
              <div class="flex items-start gap-2.5">
                <div class="w-6 h-6 rounded-lg bg-amber-200/70 flex items-center justify-center shrink-0 text-amber-800 mt-0.5">
                  <AlertTriangle class="w-3.5 h-3.5" />
                </div>
                <div class="min-w-0 flex-1">
                  <div class="font-bold text-amber-950 flex items-center gap-1.5 flex-wrap">
                    <span>Items not in Busy</span>
                    <span v-if="unsyncedBusyItems.length > 0" class="text-[10px] font-bold bg-amber-200 text-amber-900 px-1.5 py-0.2 rounded">
                      {{ unsyncedBusyItems.length }} {{ unsyncedBusyItems.length === 1 ? 'item' : 'items' }}
                    </span>
                  </div>
                  <p class="text-[11px] text-amber-800 mt-0.5 leading-relaxed">
                    Please link each item to a Busy product before generating the bill:
                  </p>
                </div>
              </div>

              <!-- Unsynced Items List with Link Button directly in banner -->
              <div v-if="unsyncedBusyItems.length > 0" class="space-y-1.5 pt-0.5">
                <div 
                  v-for="uItem in unsyncedBusyItems" 
                  :key="uItem.id"
                  class="p-2 sm:p-2.5 bg-white/95 border border-amber-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-2xs"
                >
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <span class="font-bold text-gray-900 break-words whitespace-normal text-xs" :title="uItem.product?.name || uItem.productName || ''">
                        {{ uItem.product?.name || uItem.productName || 'Unnamed Item' }}
                      </span>
                      <span v-if="(uItem.product?.sku || uItem.sku) && (uItem.product?.sku || uItem.sku).trim().toLowerCase() !== (uItem.product?.name || uItem.productName || '').trim().toLowerCase()" class="font-mono text-[10px] text-gray-500 bg-gray-100 px-1.5 py-0.2 rounded border border-gray-200 shrink-0 truncate max-w-[160px]">
                        {{ uItem.product?.sku || uItem.sku }}
                      </span>
                      <span class="text-[10px] text-gray-500 font-medium shrink-0">
                        &bull; {{ uItem.approvedQuantity ?? uItem.quantity }} {{ uItem.unit || 'PCS' }}
                      </span>
                    </div>
                  </div>

                  <div class="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                    <button
                      v-if="canLinkBusyData"
                      type="button"
                      @click.stop="openLinkItemModal(uItem)"
                      class="px-2.5 py-1 text-[11px] font-bold text-white bg-amber-600 hover:bg-amber-700 active:scale-95 rounded-md transition shadow-2xs flex items-center gap-1 cursor-pointer"
                      title="Link this item to an existing Busy product"
                    >
                      <Link2 class="w-3 h-3 text-white" />
                      <span>Link Product</span>
                    </button>
                    <button
                      type="button"
                      @click.stop="copyItemForBusy(uItem)"
                      class="px-2 py-1 text-[11px] font-semibold text-amber-800 hover:text-amber-950 bg-amber-100 hover:bg-amber-200 rounded-md border border-amber-300 transition cursor-pointer flex items-center gap-1"
                      title="Copy SKU & Name for entering into Busy"
                    >
                      <Copy class="w-3 h-3 text-amber-700" />
                      <span>Copy</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <!-- Advisory Banner: Out of Stock Items -->
            <div v-if="hasOutOfStockItems && order.overallStatus !== 'CANCELLED'" class="p-3 sm:p-3.5 bg-orange-50/90 border border-orange-200/90 rounded-xl space-y-1.5 text-xs text-orange-950 shadow-2xs">
              <div class="flex items-start gap-2.5">
                <div class="w-6 h-6 rounded-lg bg-orange-200/80 flex items-center justify-center shrink-0 text-orange-800 mt-0.5">
                  <PackageX class="w-3.5 h-3.5" />
                </div>
                <div class="min-w-0 flex-1">
                  <div class="font-bold text-orange-950 flex items-center gap-1.5 flex-wrap">
                    <span>Order Contains Items Not in Stock</span>
                    <span class="text-[10px] font-bold bg-orange-200 text-orange-900 px-1.5 py-0.2 rounded">
                      {{ outOfStockItems.length }} {{ outOfStockItems.length === 1 ? 'item' : 'items' }}
                    </span>
                  </div>
                  <p class="text-[11px] text-orange-800 mt-0.5 leading-relaxed">
                    {{ outOfStockItems.length === 1 ? 'An item in this order is currently out of stock or has insufficient quantity in inventory.' : 'Some items in this order are currently out of stock or have insufficient quantity in inventory.' }}
                  </p>
                </div>
              </div>
            </div>

            <!-- D. Line Items Table -->
            <div>
              <div class="flex items-center justify-between mb-2.5">
                <h3 class="text-xs font-bold text-gray-900 uppercase tracking-wider flex items-center gap-1.5">
                  <Package class="w-3.5 h-3.5 text-gray-400" />
                  Line Items ({{ order.items?.length || 0 }})
                </h3>
                <StatusBadge v-if="context === 'packing' && order.packingStatus?.status" :status="order.packingStatus.status" />
                <StatusBadge v-else-if="context === 'billing' && order.billingStatus?.status" :status="order.billingStatus.status" />
                <StatusBadge v-else-if="context === 'delivery' && order.deliveryStatus?.status" :status="order.deliveryStatus.status" />
              </div>
              
              <div class="border border-gray-200/80 rounded-xl bg-white shadow-2xs overflow-hidden">
                <div class="overflow-x-auto">
                  <table class="w-full text-left text-xs sm:text-sm">
                    <thead class="bg-gray-50/80 text-[11px] font-semibold text-gray-500 uppercase tracking-wider border-b border-gray-200/70">
                      <tr>
                        <th class="px-3.5 py-2.5 font-semibold" :class="context === 'packing' ? 'min-w-[240px]' : ''">Product</th>
                        <th 
                          class="px-3 py-2.5 font-semibold" 
                          :class="context === 'packing' ? 'text-center whitespace-nowrap w-28' : 'text-right'"
                        >
                          {{ context === 'approval' && (order as any)?.isApproved ? 'Approved Qty' : (context === 'packing' ? 'Approved Qty' : 'Qty') }}
                        </th>
                        <th v-if="context !== 'packing' && context !== 'delivery'" class="px-3 py-2.5 font-semibold text-right">Rate</th>
                        <th v-if="context !== 'packing' && context !== 'delivery'" class="px-3.5 py-2.5 font-semibold text-right">Total</th>
                        <th v-if="context === 'packing'" class="px-3 py-2.5 font-semibold text-center whitespace-nowrap w-40">Packing Qty</th>
                        <th v-if="context === 'packing'" class="px-3.5 py-2.5 font-semibold text-center whitespace-nowrap w-24">Packed</th>
                      </tr>
                    </thead>
                    <tbody ref="itemsTbodyRef" class="divide-y divide-gray-100">
                      <tr 
                        v-for="(item, idx) in order.items" 
                        :key="item.id" 
                        class="bg-white hover:bg-gray-50/60 transition-colors" 
                        :class="{ 
                          'bg-rose-50/40': context === 'packing' && packingForm.items[idx]?.isPacked && (packingForm.items[idx]?.packedQuantity || 0) === 0,
                          'bg-amber-50/30': context === 'packing' && ((packingForm.items[idx]?.packedQuantity || 0) < (item.approvedQuantity ?? item.quantity)) && (packingForm.items[idx]?.packedQuantity || 0) > 0,
                          'bg-emerald-50/20': context === 'packing' && packingForm.items[idx]?.isPacked && (packingForm.items[idx]?.packedQuantity || 0) >= (item.approvedQuantity ?? item.quantity)
                        }"
                      >
                        <td class="px-3.5 py-3">
                          <!-- Line 1: Item Name Full Name (wraps to next line, never truncated) -->
                          <div 
                            class="font-semibold text-xs sm:text-sm text-gray-900 leading-snug break-words whitespace-normal"
                            :title="item.product?.name || item.name || ''"
                          >
                            {{ item.product?.name || item.name || 'Unnamed Item' }}
                          </div>
                          <!-- Line 2: Alias / SKU in Next Line (hidden if same as product name, truncate allowed) -->
                          <div 
                            v-if="(item.product?.sku || item.sku) && (item.product?.sku || item.sku).trim().toLowerCase() !== (item.product?.name || item.name || '').trim().toLowerCase()"
                            class="font-mono text-[11px] sm:text-xs text-gray-500 mt-0.5 truncate max-w-[180px] sm:max-w-xs"
                            :title="item.product?.sku || item.sku"
                          >
                            {{ item.product?.sku || item.sku }}
                          </div>
                          <div class="flex flex-wrap items-center gap-1 mt-1.5">
                            <!-- Out of Stock Badge -->
                            <span 
                              v-if="isItemOutOfStock(item)" 
                              class="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider bg-orange-100 text-orange-950 px-1.5 py-0.5 rounded border border-orange-300 shadow-2xs"
                              :title="item.product?.stock !== undefined ? `Not in Stock: Available ${item.product.stock} • Ordered: ${item.approvedQuantity ?? item.quantity}` : 'Not in Stock'"
                            >
                              <PackageX class="w-2.5 h-2.5 text-orange-700 shrink-0" />
                              Not in Stock
                            </span>

                            <!-- Not in Busy Badge, Link Button & Copy Button -->
                            <div v-if="(item as any)?.isBusySynced === false" class="inline-flex items-center gap-1 flex-wrap">
                              <span 
                                class="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider bg-amber-100 text-amber-900 px-1.5 py-0.5 rounded border border-amber-300 shadow-2xs" 
                                title="Product not in Busy. Operations & delivery are unaffected."
                              >
                                <AlertCircle class="w-2.5 h-2.5 text-amber-700 shrink-0" />
                                Not in Busy
                              </span>
                              <button
                                v-if="canLinkBusyData"
                                type="button"
                                @click.stop="openLinkItemModal(item)"
                                class="inline-flex items-center gap-0.5 text-[9px] font-bold text-[#1b3b5f] hover:text-[#132c49] bg-white hover:bg-sky-50 px-1.5 py-0.5 rounded border border-[#1b3b5f]/30 transition-colors cursor-pointer"
                                title="Link this item to an existing Busy product"
                              >
                                <Link2 class="w-2.5 h-2.5 text-[#1b3b5f]" />
                                Link Product
                              </button>
                              <button
                                type="button"
                                @click.stop="copyItemForBusy(item)"
                                class="inline-flex items-center gap-0.5 text-[9px] font-bold text-amber-800 hover:text-amber-950 bg-white hover:bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200 transition-colors cursor-pointer"
                                title="Copy SKU & Name for entering into Busy"
                              >
                                <Copy class="w-2.5 h-2.5 text-amber-700" />
                                Copy
                              </button>
                            </div>

                            <span v-if="(item as any)?.isTaxInclusive && context !== 'delivery'" class="text-[9px] font-bold uppercase tracking-wider bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded border border-indigo-200/70" title="Tax Inclusive Rate">
                              Tax Inc.
                            </span>
                            <span v-if="(item as any)?.applyLastPrice && context !== 'delivery'" class="text-[9px] font-bold uppercase tracking-wider bg-teal-50 text-teal-700 px-1.5 py-0.5 rounded border border-teal-200/70" title="Apply Last Price">
                              Last Price
                            </span>
                            <span v-if="(item as any)?.isShortClosed" class="text-[9px] font-bold uppercase tracking-wider bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded border border-slate-300" title="Remaining pending quantity was manually marked as Short Closed">
                              Short Closed
                            </span>
                            <div 
                              v-if="(item as any)?.itemNotes" 
                              class="text-[10px] text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200/70 inline-block" 
                              :class="context === 'packing' ? 'break-words' : 'truncate max-w-[180px]'"
                              :title="(item as any)?.itemNotes"
                            >
                              💬 {{ (item as any)?.itemNotes }}
                            </div>
                          </div>
                        </td>

                        <!-- Approved Qty Column -->
                        <td 
                          class="px-3 py-3 font-bold tabular-nums whitespace-nowrap" 
                          :class="context === 'packing' ? 'text-center' : 'text-right text-gray-900'"
                        >
                          <span 
                            v-if="context === 'packing'" 
                            class="inline-flex items-center px-2 py-0.5 rounded-md bg-gray-100 text-gray-800 text-xs font-bold border border-gray-200/60"
                          >
                            {{ item.approvedQuantity ?? item.quantity }}
                          </span>
                          <div v-else class="flex flex-col items-end">
                            <span>{{ item.approvedQuantity ?? item.quantity }}</span>
                            <span 
                              v-if="context === 'billing' && item.packedQuantity !== undefined && item.packedQuantity !== null && item.packedQuantity !== (item.approvedQuantity ?? item.quantity) && (order.packingStatus?.status === 'PACKED' || order.packingStatus?.status === 'IN_PROGRESS' || Number(item.packedQuantity) > 0)" 
                              class="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 mt-1"
                              title="Packed quantity differs from approved quantity due to stock availability"
                            >
                              Packed: {{ item.packedQuantity }}
                              <span v-if="item.packedQuantity < (item.approvedQuantity ?? item.quantity)" class="text-amber-600">
                                (-{{ (item.approvedQuantity ?? item.quantity) - item.packedQuantity }})
                              </span>
                            </span>
                          </div>
                        </td>

                        <!-- Rate Column (Hidden in Packing and Delivery) -->
                        <td v-if="context !== 'packing' && context !== 'delivery'" class="px-3 py-3 text-right font-medium text-gray-600 tabular-nums whitespace-nowrap">
                          {{ formatPriceExact(item.unitPrice || 0) }}
                        </td>

                        <!-- Total Column (Hidden in Packing and Delivery) -->
                        <td v-if="context !== 'packing' && context !== 'delivery'" class="px-3.5 py-3 text-right font-bold text-[#1b3b5f] tabular-nums whitespace-nowrap">
                          {{ formatPriceExact(getItemTotal(item)) }}
                        </td>

                        <!-- Packing Qty with - and + buttons (Shown only in Packing) -->
                        <td v-if="context === 'packing'" class="px-3 py-3 text-center whitespace-nowrap">
                          <div class="inline-flex flex-col items-center">
                            <div class="inline-flex items-center justify-center gap-1 bg-gray-50 border border-gray-200/80 rounded-lg p-0.5 shadow-2xs">
                              <button 
                                type="button"
                                @click.stop="decrementPackedQty(idx)" 
                                :disabled="!hasRole('ADMIN', 'PACKING') || (packingForm.items[idx]?.packedQuantity || 0) <= 0"
                                class="w-7 h-7 flex items-center justify-center rounded-md bg-white border border-gray-200 text-gray-700 hover:bg-gray-100 hover:text-gray-900 active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed transition-all font-bold text-sm select-none cursor-pointer shadow-2xs"
                                title="Decrease packed quantity"
                              >
                                -
                              </button>
                              <input 
                                type="number" 
                                min="0"
                                :max="item.approvedQuantity ?? item.quantity"
                                v-model.number="packingForm.items[idx].packedQuantity" 
                                @change="handlePackedQtyInput(idx)" 
                                class="w-12 h-7 px-1 text-xs sm:text-sm font-bold text-center bg-transparent border-0 text-gray-900 focus:outline-none focus:ring-0 tabular-nums" 
                                :disabled="!hasRole('ADMIN', 'PACKING')"
                              />
                              <button 
                                type="button"
                                @click.stop="incrementPackedQty(idx)" 
                                :disabled="!hasRole('ADMIN', 'PACKING') || (packingForm.items[idx]?.packedQuantity || 0) >= (item.approvedQuantity ?? item.quantity)"
                                class="w-7 h-7 flex items-center justify-center rounded-md bg-white border border-gray-200 text-gray-700 hover:bg-gray-100 hover:text-gray-900 active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed transition-all font-bold text-sm select-none cursor-pointer shadow-2xs"
                                title="Increase packed quantity"
                              >
                                +
                              </button>
                            </div>
                            <span 
                              v-if="packingForm.items[idx]?.isPacked && (packingForm.items[idx]?.packedQuantity || 0) === 0" 
                              class="text-[10px] font-bold text-rose-600 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded mt-1 whitespace-nowrap"
                            >
                              Out of Stock (0 packed)
                            </span>
                            <span 
                              v-else-if="(packingForm.items[idx]?.packedQuantity || 0) < (item.approvedQuantity ?? item.quantity) && (packingForm.items[idx]?.packedQuantity || 0) > 0" 
                              class="text-[10px] font-bold text-amber-600 mt-1 whitespace-nowrap"
                            >
                              -{{ (item.approvedQuantity ?? item.quantity) - (packingForm.items[idx]?.packedQuantity || 0) }} short
                            </span>
                          </div>
                        </td>

                        <!-- Packed Checkbox Column (Shown only in Packing) -->
                        <td v-if="context === 'packing'" class="px-3.5 py-3 text-center whitespace-nowrap">
                          <label class="inline-flex items-center justify-center cursor-pointer select-none">
                            <input 
                              type="checkbox" 
                              :checked="packingForm.items[idx]?.isPacked"
                              @change="handlePackingCheckboxToggle(idx, $event)"
                              class="w-5 h-5 rounded text-[#1b3b5f] border-gray-300 focus:ring-[#1b3b5f] focus:ring-offset-0 transition-all cursor-pointer accent-[#1b3b5f]"
                              :disabled="!hasRole('ADMIN', 'PACKING')"
                              title="Check to mark item as packed"
                            />
                          </label>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <!-- Action Area: Approval -->
                <div 
                  v-if="context === 'approval'" 
                  class="p-4 bg-amber-50/50 border-t border-amber-200/60 rounded-b-lg relative"
                >
                  <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div class="flex items-center gap-2">
                        <span class="w-2 h-2 rounded-full" :class="order.isApproved ? 'bg-emerald-500' : 'bg-amber-500 animate-ping'"></span>
                        <p class="text-sm font-bold text-gray-900">
                          {{ order.isApproved ? 'Order Approved' : 'Approval Required' }}
                        </p>
                      </div>
                      <p class="text-xs text-gray-500 mt-0.5">
                        {{ order.isApproved 
                          ? `Approved by ${(order as any).approvedBy?.name || 'Administrator'} on ${formatDateTime((order as any).approvedAt || order.updatedAt)}` 
                          : 'Inspect line items, verify agreed rates, and authorize before dispatch.' 
                        }}
                      </p>
                    </div>

                    <div class="flex items-center gap-2 shrink-0">
                      <button 
                        v-if="canCancelOrder"
                        @click="openCancelModal"
                        class="px-3 py-1.5 text-xs font-semibold text-rose-600 bg-white border border-rose-200 hover:bg-rose-50 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs"
                      >
                        <Ban class="w-3.5 h-3.5" />
                        <span>{{ isChildBatch ? 'Cancel Batch' : 'Cancel Order' }}</span>
                      </button>

                      <button 
                        v-if="!order.isApproved && order.overallStatus !== 'CANCELLED'"
                        @click="emit('reviewApprove', order)"
                        class="px-3.5 py-1.5 text-xs font-bold text-white bg-[#1b3b5f] hover:bg-[#132c49] rounded-lg shadow-sm hover:shadow transition-all flex items-center gap-1.5 cursor-pointer"
                      >
                        <CheckCheck class="w-4 h-4" />
                        <span>Review & Approve</span>
                      </button>
                    </div>
                  </div>
                </div>

                <!-- Action Area: Billing -->
                <div v-if="context === 'billing'" class="p-4 bg-gray-50 border-t border-gray-200 rounded-b-lg relative">
                  <div class="flex items-center justify-between">
                    <div>
                      <p class="text-sm font-medium text-gray-900">Billing Action</p>
                      <p class="text-xs text-gray-500 mt-1" v-if="order.billingStatus?.invoiceNumber">
                        Invoice: <span class="font-mono text-gray-900">{{ order.billingStatus.invoiceNumber }}</span>
                      </p>
                    </div>
                    
                    <div class="flex items-center gap-2" v-if="hasRole('ADMIN', 'BILLING')">
                      <button 
                        v-if="order.billingStatus?.status !== 'GENERATED'"
                        @click="markBillGenerated" 
                        class="px-3 py-1.5 text-xs font-medium bg-[#1b3b5f] text-white rounded hover:bg-[#1b3b5f]/90 shadow-sm flex items-center gap-1.5 cursor-pointer"
                      >
                        <IndianRupee class="w-3.5 h-3.5" /> Mark as Generated
                      </button>
                    </div>
                  </div>
                </div>

                <!-- Action Area: Packing -->
                <div v-if="context === 'packing' && hasRole('ADMIN', 'PACKING')" class="p-4 bg-gray-50 border-t border-gray-200 rounded-b-lg relative">
                  <div class="flex items-center justify-between">
                    <div>
                      <div class="flex items-center gap-2">
                        <p class="text-sm font-bold text-gray-900">Packing Progress</p>
                        <span v-if="hasPackingChanges" class="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                          Unsaved Changes
                        </span>
                      </div>
                      <p class="text-xs text-gray-500 mt-1">
                        {{ packingForm.items.filter(i => i.isPacked).length }} of {{ packingForm.items.length }} items packed
                      </p>
                    </div>
                    
                    <div class="flex items-center gap-2">
                      <button 
                        @click="markAsPacked" 
                        :disabled="packingForm.status === 'PACKED'"
                        class="px-4 py-2 text-xs font-semibold bg-[#1b3b5f] text-white rounded-md transition-all shadow-sm hover:bg-[#132c49] active:scale-95 disabled:bg-gray-200 disabled:cursor-not-allowed disabled:text-gray-400 cursor-pointer"
                      >
                        {{ packingForm.status === 'PACKED' ? '✓ All Items Packed' : 'Pack All Items' }}
                      </button>
                    </div>
                  </div>
                </div>

                <!-- Action Area: Delivery (Read-Only Pin & Tracking) -->
                <div v-if="context === 'delivery'" class="p-4 bg-gray-50 border-t border-gray-200 rounded-b-lg relative flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                  <!-- Party Vehicle & Third Party Handover Actions -->
                  <template v-if="order.vehicleMode === 'PARTY_VEHICLE' || order.vehicleMode === 'THIRD_PARTY'">
                    <span 
                      v-if="order.deliveryStatus?.status === 'DELIVERED'"
                      class="px-3.5 py-2 text-xs font-bold text-emerald-800 bg-emerald-50 rounded-lg border border-emerald-200 flex items-center gap-1.5"
                    >
                      <CheckCircle2 class="w-3.5 h-3.5 text-emerald-600" />
                      <span>{{ order.vehicleMode === 'THIRD_PARTY' ? 'Handed Over to Porter/Rapido' : 'Handed Over to Party Vehicle' }}</span>
                    </span>
                    <button 
                      v-else-if="order.overallStatus !== 'CANCELLED'"
                      @click="isHandoverModalOpen = true"
                      class="px-4 py-2 text-xs font-bold text-white rounded-lg shadow-sm flex items-center justify-center gap-1.5 transition cursor-pointer"
                      :class="order.vehicleMode === 'THIRD_PARTY' ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-amber-600 hover:bg-amber-700'"
                    >
                      <PackageCheck class="w-3.5 h-3.5 text-white" />
                      <span>{{ order.vehicleMode === 'THIRD_PARTY' ? 'Hand Over to Porter/Rapido' : 'Hand Over to Party Vehicle' }}</span>
                    </button>
                  </template>

                  <!-- Fleet Multi-Stop Route & GPS Tracking -->
                  <template v-else>
                    <div class="flex items-center gap-2">
                      <button 
                        v-if="(order as any)?.hasDestinationPin || (order as any)?.destinationCoords"
                        @click="isPinModalOpen = true"
                        class="px-3.5 py-2 text-xs font-semibold border border-[#1b3b5f]/30 text-[#1b3b5f] bg-[#1b3b5f]/5 hover:bg-[#1b3b5f]/10 rounded-lg shadow-sm flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <MapPin class="w-3.5 h-3.5 text-[#1b3b5f]" /> Change Destination Pin
                      </button>
                      <button 
                        v-else
                        @click="isPinModalOpen = true"
                        class="px-3.5 py-2 text-xs font-bold border border-amber-400 text-amber-900 bg-amber-50 hover:bg-amber-100 rounded-lg shadow-sm flex items-center justify-center gap-1.5 transition animate-pulse cursor-pointer"
                      >
                        <MapPin class="w-3.5 h-3.5 text-amber-600" /> Set Destination Pin
                      </button>
                    </div>

                    <a 
                      v-if="order.deliveryStatus?.status === 'DISPATCHED' || (order as any)?.assignedTrip?.status === 'IN_TRANSIT'"
                      :href="`/track/${order.orderNumber}`"
                      target="_blank"
                      class="px-4 py-2 text-xs font-bold bg-[#1b3b5f] text-white rounded-lg hover:bg-[#132c49] shadow-sm flex items-center justify-center gap-1.5 transition"
                    >
                      <MapPin class="w-3.5 h-3.5 text-white" />
                      <span>Track Live GPS ↗</span>
                    </a>
                  </template>
                </div>

              </div>
            </div>

            <!-- E. Fleet Trip, Driver & Logistics Assignment -->
            <!-- E1. Party Vehicle or Third Party Transport Mode -->
            <div v-if="order.vehicleMode === 'PARTY_VEHICLE' || order.vehicleMode === 'THIRD_PARTY'" class="bg-white rounded-xl border border-gray-200/80 p-4 shadow-2xs space-y-3">
              <div class="flex justify-between items-center pb-2.5 border-b border-gray-100">
                <h3 class="text-xs font-bold text-gray-900 uppercase tracking-wider flex items-center gap-1.5">
                  <Package v-if="order.vehicleMode === 'THIRD_PARTY'" class="w-3.5 h-3.5 text-indigo-600" />
                  <Car v-else class="w-3.5 h-3.5 text-amber-600" />
                  {{ order.vehicleMode === 'THIRD_PARTY' ? 'Third Party Transport (Porter/Rapido)' : 'Party Vehicle Transport' }}
                </h3>
                <span 
                  class="font-mono text-[10px] sm:text-xs font-bold px-2 py-0.5 rounded border"
                  :class="order.deliveryStatus?.status === 'DELIVERED'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : (order.vehicleMode === 'THIRD_PARTY' ? 'bg-indigo-50 text-indigo-800 border-indigo-200' : 'bg-amber-50 text-amber-800 border-amber-200')"
                >
                  {{ order.deliveryStatus?.status === 'DELIVERED' ? 'HANDED OVER' : (order.vehicleMode === 'THIRD_PARTY' ? 'PORTER / RAPIDO' : 'CUSTOMER PICKUP') }}
                </span>
              </div>

              <!-- Delivered State -->
              <div v-if="order.deliveryStatus?.status === 'DELIVERED'" class="space-y-3">
                <div class="grid grid-cols-2 gap-y-3 gap-x-4 text-xs sm:text-sm">
                  <div>
                    <span class="block text-[10px] sm:text-[11px] uppercase font-bold text-gray-400 tracking-wider mb-0.5">Handover Info</span>
                    <div class="flex items-center gap-1.5 font-bold text-gray-900">
                      <Package v-if="order.vehicleMode === 'THIRD_PARTY'" class="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      <Car v-else class="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span>{{ order.deliveryStatus?.driverName || (order.vehicleMode === 'THIRD_PARTY' ? 'Porter / Rapido' : 'Party Vehicle') }}</span>
                    </div>
                  </div>

                  <div>
                    <span class="block text-[10px] sm:text-[11px] uppercase font-bold text-gray-400 tracking-wider mb-0.5">Delivered At</span>
                    <span class="font-semibold text-gray-800 block text-xs">
                      {{ order.deliveryStatus?.deliveredAt ? formatDateTime(order.deliveryStatus.deliveredAt) : 'Recorded' }}
                    </span>
                    <span class="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 mt-1">
                      <CheckCircle2 class="w-3 h-3 text-emerald-600" /> Handover Complete
                    </span>
                  </div>
                </div>
              </div>

              <!-- Pending Handover State -->
              <div 
                v-else 
                class="text-xs text-gray-600 rounded-xl p-3.5 border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
                :class="order.vehicleMode === 'THIRD_PARTY' ? 'bg-indigo-50/60 border-indigo-200/80' : 'bg-amber-50/60 border-amber-200/80'"
              >
                <div class="space-y-0.5">
                  <div 
                    class="font-bold flex items-center gap-1.5"
                    :class="order.vehicleMode === 'THIRD_PARTY' ? 'text-indigo-950' : 'text-amber-950'"
                  >
                    <Package v-if="order.vehicleMode === 'THIRD_PARTY'" class="w-4 h-4 text-indigo-600 shrink-0" />
                    <AlertCircle v-else class="w-4 h-4 text-amber-600 shrink-0" />
                    <span>{{ order.vehicleMode === 'THIRD_PARTY' ? 'Third Party Partner Handover' : 'Customer-Arranged Pickup' }}</span>
                  </div>
                  <p 
                    class="text-[11px] leading-relaxed"
                    :class="order.vehicleMode === 'THIRD_PARTY' ? 'text-indigo-900/80' : 'text-amber-900/80'"
                  >
                    {{ order.vehicleMode === 'THIRD_PARTY' 
                      ? 'This order is dispatched via Porter, Rapido, or other courier. It is not bundled into fleet trips.'
                      : 'This order is picked up via the customer\'s vehicle. It is not bundled into fleet trips.' }}
                  </p>
                </div>

                <button
                  v-if="context === 'delivery'"
                  type="button"
                  @click="isHandoverModalOpen = true"
                  class="px-4 py-2 text-white font-bold text-xs rounded-lg shadow-sm transition flex items-center gap-1.5 shrink-0 cursor-pointer"
                  :class="order.vehicleMode === 'THIRD_PARTY' ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-amber-600 hover:bg-amber-700'"
                >
                  <PackageCheck class="w-4 h-4" />
                  <span>Hand Over</span>
                </button>
                <span
                  v-else
                  class="text-[11px] font-semibold px-2.5 py-1 rounded-md border shrink-0 self-start sm:self-center"
                  :class="order.vehicleMode === 'THIRD_PARTY' ? 'text-indigo-800 bg-indigo-100/80 border-indigo-200/60' : 'text-amber-800 bg-amber-100/80 border-amber-200/60'"
                >
                  Pending Pickup
                </span>
              </div>
            </div>

            <!-- E2. Trip & Driver Manifest Assignment (Read-Only for Our Fleet) -->
            <div v-else class="bg-white rounded-xl border border-gray-200/80 p-4 shadow-2xs space-y-3">
              <div class="flex justify-between items-center pb-2.5 border-b border-gray-100">
                <h3 class="text-xs font-bold text-gray-900 uppercase tracking-wider flex items-center gap-1.5">
                  <Truck class="w-3.5 h-3.5 text-gray-400" />
                  Fleet Trip & Driver
                </h3>
                <span 
                  v-if="(order as any).assignedTrip?.tripNumber"
                  class="font-mono text-xs font-bold text-[#1b3b5f] bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200"
                >
                  {{ (order as any).assignedTrip.tripNumber }}
                </span>
                <span v-else class="text-[11px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                  Not Assigned to Trip
                </span>
              </div>

              <!-- When assigned to a trip -->
              <div v-if="(order as any).assignedTrip" class="space-y-3">
                <div class="grid grid-cols-2 gap-y-3 gap-x-4 text-xs sm:text-sm">
                  <div>
                    <span class="block text-[10px] sm:text-[11px] uppercase font-bold text-gray-400 tracking-wider mb-0.5">Driver</span>
                    <div class="flex items-center gap-1.5 font-bold text-gray-900">
                      <User class="w-3.5 h-3.5 text-gray-400 shrink-0" />
                      <span>{{ (order as any).assignedTrip.driverName }}</span>
                    </div>
                    <a
                      v-if="(order as any).assignedTrip.driverPhone"
                      :href="`tel:${(order as any).assignedTrip.driverPhone}`"
                      class="text-[11px] text-[#1b3b5f] font-medium hover:underline flex items-center gap-1 mt-0.5"
                    >
                      <Phone class="w-3 h-3 text-[#1b3b5f]" />
                      <span>{{ (order as any).assignedTrip.driverPhone }}</span>
                    </a>
                  </div>

                  <div>
                    <span class="block text-[10px] sm:text-[11px] uppercase font-bold text-gray-400 tracking-wider mb-0.5">Vehicle / Status</span>
                    <span class="font-semibold text-gray-800 block">
                      {{ (order as any).assignedTrip.vehicleNumber || 'Standard Delivery' }}
                    </span>
                    <span 
                      class="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase mt-1"
                      :class="[
                        (order as any).assignedTrip.status === 'IN_TRANSIT'
                          ? 'bg-emerald-100 text-emerald-800 animate-pulse'
                          : (order as any).assignedTrip.status === 'COMPLETED'
                          ? 'bg-gray-100 text-gray-700'
                          : 'bg-blue-50 text-blue-800'
                      ]"
                    >
                      Trip: {{ (order as any).assignedTrip.status }}
                    </span>
                  </div>

                  <div class="col-span-2 pt-2 border-t border-gray-100 flex items-center justify-between text-xs">
                    <div>
                      <span class="text-gray-500 font-medium">Manifest Sequence: </span>
                      <span class="font-bold text-gray-900">Stop #{{ (order as any).assignedTrip.stopSequence }}</span>
                      <span class="text-gray-400 mx-1.5">•</span>
                      <span class="text-gray-500 font-medium">Stop Status: </span>
                      <span 
                        class="font-bold"
                        :class="[
                          (order as any).assignedTrip.stopStatus === 'DELIVERED'
                            ? 'text-emerald-700'
                            : (order as any).assignedTrip.stopStatus === 'IN_TRANSIT'
                            ? 'text-blue-700'
                            : 'text-gray-700'
                        ]"
                      >
                        {{ (order as any).assignedTrip.stopStatus }}
                      </span>
                    </div>

                    <div class="flex items-center gap-2.5">
                      <a
                        v-if="order.deliveryStatus?.status === 'DISPATCHED' || (order as any).assignedTrip.status === 'IN_TRANSIT'"
                        :href="`/track/${order.orderNumber}`"
                        target="_blank"
                        class="text-xs font-bold text-[#1b3b5f] hover:underline flex items-center gap-1"
                      >
                        <MapPin class="w-3.5 h-3.5" />
                        <span>Live Track ↗</span>
                      </a>

                      <button
                        v-if="order.deliveryStatus?.status !== 'DELIVERED'"
                        type="button"
                        @click="handleRemoveFromAssignedTrip"
                        :disabled="isRemovingFromTrip"
                        class="text-xs font-semibold text-rose-600 hover:text-rose-700 hover:bg-rose-50 px-2 py-1 rounded border border-rose-200 transition-colors flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        title="Remove order from trip (returns to Waiting)"
                      >
                        <Loader2 v-if="isRemovingFromTrip" class="w-3 h-3 animate-spin text-rose-500" />
                        <Trash2 v-else class="w-3 h-3 text-rose-500" />
                        <span>Remove from Trip</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <!-- When legacy driver assigned (before trips) -->
              <div v-else-if="order.deliveryDriver || order.deliveryStatus?.driverName" class="text-xs">
                <div class="flex items-center justify-between">
                  <div>
                    <span class="text-[10px] uppercase font-bold text-gray-400 block tracking-wider mb-0.5">Assigned Driver</span>
                    <span class="font-bold text-gray-900 flex items-center gap-1.5">
                      <User class="w-3.5 h-3.5 text-gray-400 shrink-0" />
                      <span>{{ order.deliveryDriver || order.deliveryStatus?.driverName }}</span>
                    </span>
                  </div>
                  <StatusBadge v-if="order.deliveryStatus?.status" :status="order.deliveryStatus.status" />
                </div>
              </div>

              <!-- When NOT assigned to any trip yet -->
              <div v-else class="text-xs text-gray-500 bg-gray-50 rounded-lg p-3 border border-gray-100 flex items-center justify-between gap-3">
                <p class="leading-relaxed">
                  This order has not been assigned to a delivery trip yet. Driver assignment and dispatch are managed through <strong>Fleet Trips</strong>.
                </p>
                <button
                  type="button"
                  @click="isPinModalOpen = true"
                  class="px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded border border-emerald-200 transition cursor-pointer shrink-0"
                >
                  {{ (order as any)?.hasDestinationPin ? '📍 Pin Verified' : '📍 Set Pin' }}
                </button>
              </div>
            </div>

          </div>
          <!-- END DETAILS TAB -->

          <!-- MASTER ORDER DETAILS TAB (When viewing a Child Batch) -->
          <div v-else-if="activeTab === 'MASTER_ORDER'" class="space-y-6 flex flex-col">
            <!-- 1. Master Order Header Card -->
            <div class="bg-[#faf8f5] rounded-xl border border-gray-200/90 p-4 shadow-2xs">
              <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div class="flex items-center gap-3">
                  <div class="w-10 h-10 rounded-xl bg-[#1b3b5f]/10 text-[#1b3b5f] flex items-center justify-center shrink-0">
                    <FileText class="w-5 h-5" />
                  </div>
                  <div>
                    <div class="flex items-center gap-2 flex-wrap">
                      <span class="text-xs font-bold uppercase tracking-wider text-gray-500">Master Order</span>
                      <h3 class="text-base font-bold text-gray-900">{{ (order as any).parentOrder?.orderNumber }}</h3>
                      <StatusBadge 
                        v-if="(order as any).parentOrder?.overallStatus"
                        :status="(order as any).parentOrder.overallStatus" 
                        :display="getDisplayStatus((order as any).parentOrder)" 
                        :class="getOverallColor((order as any).parentOrder)" 
                      />
                    </div>
                    <p class="text-xs text-gray-500 mt-0.5">
                      Placed on {{ formatDate((order as any).parentOrder?.createdAt || order.createdAt) }} • Master order from which Batch #{{ order.batchNumber }} was created
                    </p>
                  </div>
                </div>

                <div class="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    @click="switchToOrder(order.parentOrderId)"
                    class="px-3.5 py-1.5 bg-[#1b3b5f] hover:bg-[#132c49] text-white text-xs font-bold rounded-xl transition shadow-2xs flex items-center gap-1.5 cursor-pointer"
                    title="Switch full drawer context to the master order"
                  >
                    <span>Open Master in Drawer</span>
                    <ArrowRight class="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            <!-- 2. Master Customer & Order Details Grid -->
            <div class="bg-white rounded-xl border border-gray-200/80 p-4 shadow-2xs space-y-3">
              <div class="flex justify-between items-center pb-2.5 border-b border-gray-100">
                <h3 class="text-xs font-bold text-gray-900 uppercase tracking-wider flex items-center gap-1.5">
                  <User class="w-3.5 h-3.5 text-gray-400" />
                  Master Customer & Order Details
                </h3>
              </div>
              
              <div class="grid grid-cols-2 gap-y-3.5 gap-x-4 text-xs sm:text-sm">
                <div>
                  <span class="block text-[10px] sm:text-[11px] uppercase font-bold text-gray-400 tracking-wider mb-0.5">Customer</span>
                  <span class="font-semibold text-gray-900">{{ (order as any).parentOrder?.customer?.name || order.customer?.name || '—' }}</span>
                  <span v-if="(order as any).parentOrder?.customer?.company && (order as any).parentOrder?.customer?.company.trim().toLowerCase() !== ((order as any).parentOrder?.customer?.name || '').trim().toLowerCase()" class="block text-xs text-gray-500">
                    {{ (order as any).parentOrder.customer.company }}
                  </span>
                </div>

                <div>
                  <span class="block text-[10px] sm:text-[11px] uppercase font-bold text-gray-400 tracking-wider mb-0.5">Created By</span>
                  <div class="flex items-center gap-1.5 font-medium text-gray-900">
                    <User class="w-3.5 h-3.5 text-gray-400 shrink-0" />
                    <span class="truncate">{{ (order as any).parentOrder?.salesPerson?.name || order.salesPerson?.name || '—' }}</span>
                  </div>
                  <span v-if="getActualCreatorName((order as any).parentOrder || order)" class="block text-[11px] text-gray-500 mt-0.5">
                    Actual Creator: <span class="font-medium text-gray-700">{{ getActualCreatorName((order as any).parentOrder || order) }}</span>
                  </span>
                </div>

                <!-- Payment Terms -->
                <div class="col-span-1">
                  <span class="block text-[10px] sm:text-[11px] uppercase font-bold text-gray-400 tracking-wider mb-1">Payment Terms</span>
                  <span class="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-gray-100 text-gray-800 border border-gray-200">
                    {{ (order as any).parentOrder?.paymentTerms || order.paymentTerms || '—' }}
                  </span>
                </div>

                <!-- Transport Mode -->
                <div class="col-span-1 min-w-0">
                  <span class="block text-[10px] sm:text-[11px] uppercase font-bold text-gray-400 tracking-wider mb-1">Transport Mode</span>
                  <div 
                    class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold border max-w-full flex-wrap leading-tight"
                    :class="(order as any).parentOrder?.vehicleMode === 'PARTY_VEHICLE' 
                      ? 'bg-amber-50 text-amber-800 border-amber-200' 
                      : ((order as any).parentOrder?.vehicleMode === 'THIRD_PARTY' 
                        ? 'bg-indigo-50 text-indigo-800 border-indigo-200' 
                        : 'bg-[#1b3b5f]/10 text-[#1b3b5f] border-[#1b3b5f]/20')"
                  >
                    <Car v-if="(order as any).parentOrder?.vehicleMode === 'PARTY_VEHICLE'" class="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <Package v-else-if="(order as any).parentOrder?.vehicleMode === 'THIRD_PARTY'" class="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    <Truck v-else class="w-3.5 h-3.5 text-[#1b3b5f] shrink-0" />
                    <span>{{ (order as any).parentOrder?.vehicleMode === 'PARTY_VEHICLE' ? 'Party Vehicle / Pickup' : ((order as any).parentOrder?.vehicleMode === 'THIRD_PARTY' ? 'Third Party' : 'Our Delivery Fleet') }}</span>
                  </div>
                </div>

                <div class="col-span-2 pt-2 border-t border-gray-100">
                  <span class="block text-[10px] sm:text-[11px] uppercase font-bold text-gray-400 tracking-wider mb-0.5">Delivery Address</span>
                  <p class="text-xs sm:text-sm text-gray-800 leading-relaxed flex items-start gap-1.5">
                    <MapPin class="w-3.5 h-3.5 text-gray-400 mt-0.5 shrink-0" />
                    <span>{{ (order as any).parentOrder?.deliveryAddress || order.deliveryAddress || 'No delivery address specified' }}</span>
                  </p>
                </div>
              </div>
            </div>

            <!-- 3. Master Order Items Breakdown -->
            <div class="bg-white rounded-xl border border-gray-200/80 p-4 shadow-2xs space-y-3">
              <div class="flex items-center justify-between pb-2.5 border-b border-gray-100">
                <h3 class="text-xs font-bold text-gray-900 uppercase tracking-wider flex items-center gap-1.5">
                  <Package class="w-3.5 h-3.5 text-gray-400" />
                  Master Order Items ({{ (order as any).parentOrder?.items?.length || 0 }})
                </h3>
                <span class="text-xs font-bold text-[#1b3b5f]">
                  {{ formatCurrency((order as any).parentOrder?.totalAmount || 0) }}
                </span>
              </div>

              <div class="overflow-x-auto rounded-lg border border-gray-200">
                <table class="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr class="bg-gray-50/80 border-b border-gray-200 text-gray-500 font-bold uppercase tracking-wider text-[10px]">
                      <th class="py-2.5 px-3">Product Name</th>
                      <th class="py-2.5 px-3 text-right">Master Qty</th>
                      <th class="py-2.5 px-3 text-right">In This Batch</th>
                      <th class="py-2.5 px-3 text-right">Rate</th>
                      <th class="py-2.5 px-3 text-right">Line Total</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-gray-100 bg-white">
                    <tr v-for="mi in ((order as any).parentOrder?.items || [])" :key="mi.id" class="hover:bg-gray-50/60 transition">
                      <td class="py-2.5 px-3">
                        <div class="font-bold text-gray-900 leading-tight">
                          {{ mi.product?.name || mi.productName || 'Item' }}
                        </div>
                        <div v-if="mi.sku || mi.product?.sku" class="text-[10px] text-gray-400 mt-0.5">
                          SKU: {{ mi.sku || mi.product?.sku }}
                        </div>
                      </td>
                      <td class="py-2.5 px-3 text-right whitespace-nowrap font-bold text-gray-900">
                        {{ mi.approvedQuantity ?? mi.quantity }} <span class="text-[10px] text-gray-500 font-normal">pcs</span>
                      </td>
                      <td class="py-2.5 px-3 text-right whitespace-nowrap">
                        <span class="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-blue-50 text-blue-800 border border-blue-200">
                          {{ order.items?.find((bi: any) => bi.productId === mi.productId)?.quantity || 0 }} pcs
                        </span>
                      </td>
                      <td class="py-2.5 px-3 text-right whitespace-nowrap font-medium text-gray-700">
                        {{ formatPriceExact(mi.unitPrice || 0) }}
                      </td>
                      <td class="py-2.5 px-3 text-right whitespace-nowrap font-bold text-gray-900">
                        {{ formatPriceExact(getItemTotal(mi)) }}
                      </td>
                    </tr>
                  </tbody>
                  <tfoot class="bg-gray-50/90 border-t border-gray-200 font-bold text-gray-900">
                    <tr>
                      <td class="py-2 px-3 text-[11px] uppercase tracking-wide text-gray-600">Total</td>
                      <td class="py-2 px-3 text-right text-xs">
                        {{ ((order as any).parentOrder?.items || []).reduce((s: number, i: any) => s + (Number(i.approvedQuantity ?? i.quantity) || 0), 0) }} pcs
                      </td>
                      <td class="py-2 px-3 text-right text-xs text-blue-800">
                        {{ getBatchTotalQty(order) }} pcs
                      </td>
                      <td class="py-2 px-3"></td>
                      <td class="py-2 px-3 text-right text-xs text-[#1b3b5f]">
                        {{ formatCurrency((order as any).parentOrder?.totalAmount || 0) }}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            <!-- 4. Sister Batches Overview -->
            <div v-if="(order as any).sisterBatches?.length > 0" class="bg-white rounded-xl border border-gray-200/80 p-4 shadow-2xs space-y-3">
              <div class="flex items-center justify-between pb-2 border-b border-gray-100">
                <h4 class="text-xs font-bold text-gray-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Layers class="w-3.5 h-3.5 text-gray-400" />
                  All Batches in this Order ({{ (order as any).sisterBatches.length }})
                </h4>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div
                  v-for="sb in (order as any).sisterBatches"
                  :key="sb.id"
                  class="p-3 rounded-xl border transition-all space-y-2 cursor-pointer"
                  :class="sb.id === order.id ? 'bg-blue-50/40 border-[#1b3b5f] ring-1 ring-[#1b3b5f]/30' : 'bg-gray-50/60 border-gray-200 hover:bg-white'"
                  @click="sb.id !== order.id ? switchToOrder(sb.id) : null"
                >
                  <div class="flex items-center justify-between">
                    <div class="flex items-center gap-1.5">
                      <span class="font-bold text-xs text-gray-900">{{ sb.orderNumber }}</span>
                      <span class="px-1.5 py-0.2 text-[10px] font-bold rounded bg-[#1b3b5f]/10 text-[#1b3b5f]">
                        Batch {{ sb.batchNumber }}
                      </span>
                    </div>
                    <span v-if="sb.id === order.id" class="px-1.5 py-0.2 text-[10px] font-bold rounded bg-blue-600 text-white">
                      Current
                    </span>
                    <span v-else class="text-[11px] font-bold text-[#1b3b5f] flex items-center gap-0.5 hover:underline">
                      View <ArrowRight class="w-3 h-3" />
                    </span>
                  </div>

                  <div class="flex items-center justify-between text-xs text-gray-500 pt-1 border-t border-gray-200/60">
                    <span>{{ sb.items?.length || 0 }} items • {{ getBatchTotalQty(sb) }} pcs</span>
                    <span class="font-bold text-gray-900 tabular-nums">{{ formatCurrency(sb.totalAmount || 0) }}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- BATCHES TAB -->
          <div v-else-if="activeTab === 'BATCHES'" class="space-y-6">
            <!-- Header card -->
            <div class="bg-[#faf8f5] rounded-xl border border-gray-200/90 p-4 shadow-2xs">
              <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div class="flex items-center gap-2.5">
                  <div class="w-9 h-9 rounded-xl bg-[#1b3b5f]/10 flex items-center justify-center text-[#1b3b5f] shrink-0">
                    <Layers class="w-5 h-5" />
                  </div>
                  <div>
                    <h3 class="text-sm font-bold text-gray-900 tracking-tight flex items-center gap-2">
                      <span>Fulfillment Batches</span>
                      <span v-if="(order as any)?.batches?.length" class="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-semibold">
                        {{ (order as any)?.batches?.length || 0 }} Created
                      </span>
                    </h3>
                    <p class="text-xs text-gray-500 mt-0.5">
                      {{ isChildBatch ? `Viewing Batch #${order.batchNumber} of parent order ${order.parentOrder?.orderNumber || ''}` : 'Fulfill partial quantities in independent batches drawn from pending pool.' }}
                    </p>
                  </div>
                </div>

                <div class="flex items-center gap-2 shrink-0">
                  <button
                    v-if="canCreateBatch"
                    type="button"
                    @click="openCreateBatchModal"
                    class="px-3.5 py-1.5 bg-[#1b3b5f] hover:bg-[#132c49] text-white text-xs font-bold rounded-xl transition shadow-2xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus class="w-4 h-4" />
                    <span>Create Batch</span>
                  </button>
                </div>
              </div>
            </div>

            <!-- Pending Pool Balance Table (Master Order only, shown only when at least one batch has been created) -->
            <div v-if="isMasterOrder && ((order as any)?.batches?.length || 0) > 0" class="bg-white rounded-xl border border-gray-200/90 p-4 shadow-2xs space-y-3">
              <div class="flex items-center justify-between">
                <div>
                  <h4 class="text-xs font-bold text-gray-800 uppercase tracking-wider">Pending Pool Allocation</h4>
                  <p class="text-[11px] text-gray-500 mt-0.5">Live availability of ordered items across all fulfillment batches.</p>
                </div>
                <span class="text-xs font-semibold px-2.5 py-0.5 rounded-md shrink-0" :class="poolMetrics.totalPending === 0 ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-blue-50 text-blue-700 border border-blue-200'">
                  {{ poolMetrics.batchedPercent }}% Batched
                </span>
              </div>

              <!-- Structured Per-Product Pool Table -->
              <div class="overflow-x-auto rounded-lg border border-gray-200">
                <table class="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr class="bg-gray-50/80 border-b border-gray-200 text-gray-500 font-bold uppercase tracking-wider text-[10px]">
                      <th class="py-2.5 px-3">Product Name</th>
                      <th class="py-2.5 px-3 text-right">Total Ordered</th>
                      <th class="py-2.5 px-3 text-right">Allocated</th>
                      <th class="py-2.5 px-3 text-right">Pending Pool</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-gray-100 bg-white">
                    <tr v-for="item in (order.items || [])" :key="item.id" class="hover:bg-gray-50/60 transition">
                      <td class="py-2.5 px-3">
                        <!-- Line 1: Full Product Name (wraps to next line, never truncated) -->
                        <div class="font-bold text-gray-900 leading-snug break-words whitespace-normal">
                          {{ item.product?.name || item.productName || item.name || 'Item' }}
                        </div>
                        <!-- Line 2: Alias / SKU (shown only if unique and distinct from product name) -->
                        <div 
                          v-if="(item.product?.sku || item.sku) && (item.product?.sku || item.sku).trim().toLowerCase() !== (item.product?.name || item.productName || item.name || '').trim().toLowerCase()" 
                          class="text-[10px] text-gray-500 mt-0.5 font-medium"
                        >
                          SKU: {{ item.product?.sku || item.sku }}
                        </div>
                      </td>
                      <td class="py-2.5 px-3 text-right whitespace-nowrap">
                        <span class="font-bold text-gray-900 tabular-nums">{{ item.approvedQuantity ?? item.quantity }}</span>
                        <span class="text-[10px] text-gray-500 ml-1">{{ item.unit || 'pcs' }}</span>
                      </td>
                      <td class="py-2.5 px-3 text-right whitespace-nowrap">
                        <span class="font-bold text-blue-800 tabular-nums">{{ getItemPoolAllocated(item) }}</span>
                        <span class="text-[10px] text-blue-600 ml-1">{{ item.unit || 'pcs' }}</span>
                      </td>
                      <td class="py-2.5 px-3 text-right whitespace-nowrap">
                        <span 
                          class="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold tabular-nums"
                          :class="getItemPoolPending(item) > 0 ? 'bg-amber-50 text-amber-900 border border-amber-200' : 'bg-emerald-50 text-emerald-800 border border-emerald-200'"
                        >
                          {{ getItemPoolPending(item) }} {{ item.unit || 'pcs' }}
                        </span>
                      </td>
                    </tr>
                  </tbody>
                  <tfoot class="bg-gray-50/90 border-t border-gray-200 font-bold text-gray-900">
                    <tr>
                      <td class="py-2 px-3 text-[11px] uppercase tracking-wide text-gray-600">Total Units</td>
                      <td class="py-2 px-3 text-right text-xs tabular-nums">
                        {{ poolMetrics.totalOrdered }} pcs
                      </td>
                      <td class="py-2 px-3 text-right text-xs text-blue-800 tabular-nums">
                        {{ poolMetrics.totalBatched }} pcs
                      </td>
                      <td class="py-2 px-3 text-right text-xs tabular-nums" :class="poolMetrics.totalPending > 0 ? 'text-amber-900' : 'text-emerald-800'">
                        {{ poolMetrics.totalPending }} pcs
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <!-- Progress bar & context note -->
              <div class="space-y-1 pt-1">
                <div class="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
                  <div 
                    class="h-2 rounded-full transition-all duration-300"
                    :class="poolMetrics.batchedPercent === 100 ? 'bg-emerald-500' : 'bg-blue-600'"
                    :style="{ width: `${poolMetrics.batchedPercent}%` }"
                  ></div>
                </div>
                <p class="text-[11px] text-gray-500">
                  <span v-if="poolMetrics.totalPending > 0">
                    💡 <strong>{{ poolMetrics.totalPending }} units</strong> remain in the pending pool and can be allocated to a new batch anytime.
                  </span>
                  <span v-else>
                    ✅ All ordered quantities have been allocated across {{ (order as any).batches?.length || 0 }} fulfillment batches.
                  </span>
                </p>
              </div>
            </div>

            <!-- Batches List -->
            <div class="space-y-3">
              <div class="flex items-center justify-between pb-1">
                <h4 class="text-xs font-bold text-gray-800 uppercase tracking-wider">
                  Created Batches ({{ (order as any).batches?.length || 0 }})
                </h4>
              </div>

              <!-- Batches Cards -->
              <div 
                v-if="((order as any)?.batches?.length || 0) > 0"
                class="space-y-3"
              >
                <div
                  v-for="b in ((order as any)?.batches || [])"
                  :key="b.id"
                  class="bg-white rounded-xl border p-4 shadow-2xs transition hover:shadow-xs space-y-3"
                  :class="b.id === order.id ? 'border-[#1b3b5f] ring-1 ring-[#1b3b5f]/30' : 'border-gray-200/90'"
                >
                  <!-- Batch Top Row -->
                  <div class="flex items-center justify-between gap-2.5 flex-wrap">
                    <div
                      class="flex items-center gap-2 flex-wrap"
                      :class="b.id !== order.id ? 'cursor-pointer group/batch-hdr' : ''"
                      :title="b.id !== order.id ? 'Open batch in drawer' : undefined"
                      @click="b.id !== order.id && switchToOrder(b.id)"
                    >
                      <span
                        class="font-bold text-sm text-gray-900 transition-colors"
                        :class="b.id !== order.id ? 'group-hover/batch-hdr:text-[#1b3b5f] group-hover/batch-hdr:underline' : ''"
                      >{{ b.orderNumber }}</span>
                      <span class="px-2 py-0.5 text-xs font-bold rounded-md bg-[#1b3b5f]/10 text-[#1b3b5f] border border-[#1b3b5f]/20">
                        Batch {{ b.batchNumber }}
                      </span>
                      <ArrowRight
                        v-if="b.id !== order.id"
                        class="w-3.5 h-3.5 text-gray-400 group-hover/batch-hdr:text-[#1b3b5f] group-hover/batch-hdr:translate-x-0.5 transition-all"
                      />
                      <button
                        type="button"
                        @click.stop="shareBatchSlip(b)"
                        :disabled="sharingBatchId === b.id"
                        title="Share Batch Order Summary Slip"
                        class="p-1.5 rounded-lg text-gray-500 hover:text-[#1b3b5f] hover:bg-[#1b3b5f]/10 active:scale-95 transition cursor-pointer disabled:opacity-50"
                      >
                        <Loader2 v-if="sharingBatchId === b.id" class="w-3.5 h-3.5 animate-spin text-[#1b3b5f]" />
                        <Share2 v-else class="w-3.5 h-3.5" />
                      </button>
                      <span v-if="b.id === order.id" class="px-2 py-0.5 text-[10px] font-bold rounded-md bg-blue-500 text-white">
                        Currently Viewing
                      </span>
                    </div>

                    <!-- Right Actions: Active / On Hold Segmented Toggle + Edit Button (Icon + "Edit" text) + Delete Trash Icon -->
                    <div class="flex items-center gap-2 justify-end ml-auto">
                      <!-- Active / On Hold Segmented Toggle -->
                      <div class="inline-flex items-center p-0.5 bg-gray-100 rounded-lg border border-gray-200 select-none">
                        <button
                          type="button"
                          @click.stop="canManageBatches && b.isBatchOnHold ? toggleBatchHold(b.id) : null"
                          :disabled="!canManageBatches || isTogglingHold === b.id"
                          class="px-2.5 py-1 rounded-md font-bold transition-all text-[11px]"
                          :class="[
                            !b.isBatchOnHold ? 'bg-emerald-600 text-white shadow-2xs' : 'text-gray-500 hover:text-gray-900',
                            !canManageBatches ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
                          ]"
                        >
                          Active
                        </button>
                        <button
                          type="button"
                          @click.stop="canManageBatches && !b.isBatchOnHold ? toggleBatchHold(b.id) : null"
                          :disabled="!canManageBatches || isTogglingHold === b.id"
                          class="px-2.5 py-1 rounded-md font-bold transition-all text-[11px]"
                          :class="[
                            b.isBatchOnHold ? 'bg-amber-500 text-white shadow-2xs' : 'text-gray-500 hover:text-gray-900',
                            !canManageBatches ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
                          ]"
                        >
                          On Hold
                        </button>
                      </div>

                      <!-- Edit Batch Button (with Edit Icon + "Edit" text on both PC and mobile) -->
                      <button
                        v-if="canManageBatches && (!b.billingStatus || b.billingStatus.status !== 'GENERATED')"
                        type="button"
                        @click.stop="editBatchById(b)"
                        title="Edit Batch (Modify batch quantities or items)"
                        class="px-2.5 py-1 text-xs font-bold text-[#1b3b5f] bg-[#1b3b5f]/10 hover:bg-[#1b3b5f]/20 rounded-lg border border-[#1b3b5f]/20 transition flex items-center gap-1.5 cursor-pointer"
                      >
                        <Edit class="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>

                      <!-- Direct Delete Batch Button (when bill not generated) -->
                      <button
                        v-if="canManageBatches && (!b.billingStatus || b.billingStatus.status !== 'GENERATED')"
                        type="button"
                        @click.stop="deleteBatchById(b)"
                        :disabled="isDeletingBatchId === b.id"
                        title="Delete Batch (Only deletes this batch and returns units to pending pool)"
                        class="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg border border-transparent hover:border-red-200 transition cursor-pointer disabled:opacity-50"
                      >
                        <Loader2 v-if="isDeletingBatchId === b.id" class="w-3.5 h-3.5 animate-spin text-red-600" />
                        <Trash2 v-else class="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <!-- Connected Workflow Pipeline for this Batch (Packing -> Billing -> Delivery) -->
                  <div class="pt-3 pb-1 border-t border-gray-100">
                    <div class="flex items-center justify-between sm:justify-start sm:gap-6 px-1">
                      <template v-for="(step, sIdx) in getBatchPipeline(b)" :key="step.key">
                        <div class="flex flex-col items-center min-w-[62px] text-center">
                          <!-- Circle Icon with status styling -->
                          <div 
                            class="relative flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-full text-xs shrink-0 transition-all shadow-2xs"
                            :class="[
                              step.status === 'completed' ? 'bg-emerald-50 text-emerald-700 border-2 border-emerald-500' :
                              step.status === 'ack_pending' ? 'bg-purple-50 text-purple-700 border-2 border-purple-500' :
                              step.status === 'in_progress' ? 'bg-blue-50 text-blue-700 border-2 border-blue-500 animate-pulse ring-2 ring-blue-400/20' :
                              step.status === 'paused' ? 'bg-amber-50 text-amber-700 border-2 border-amber-500' :
                              'bg-gray-50 text-gray-400 border-2 border-gray-200 opacity-60'
                            ]"
                          >
                            <Package v-if="step.key === 'P'" class="w-3.5 h-3.5" />
                            <IndianRupee v-else-if="step.key === 'B'" class="w-3 h-3" />
                            <Truck v-else-if="step.key === 'D'" class="w-3.5 h-3.5" />

                            <!-- Completed mini check badge -->
                            <span 
                              v-if="step.status === 'completed'" 
                              class="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[7px] font-black shadow-xs ring-1 ring-white"
                            >
                              ✓
                            </span>
                          </div>

                          <!-- Step Label (Packing, Billing, Delivery) -->
                          <span class="text-[10px] font-bold mt-1 text-gray-800 tracking-tight">
                            {{ step.label }}
                          </span>
                          <!-- Status Text (Packed, Invoiced, Delivered, etc.) -->
                          <span 
                            class="text-[9px] font-semibold tracking-tight"
                            :class="[
                              step.status === 'completed' ? 'text-emerald-700 font-bold' :
                              step.status === 'ack_pending' ? 'text-purple-700 font-bold' :
                              step.status === 'in_progress' ? 'text-blue-700 font-bold' :
                              step.status === 'paused' ? 'text-amber-700 font-bold' :
                              'text-gray-400'
                            ]"
                          >
                            {{ step.statusText }}
                          </span>
                        </div>

                        <!-- Connector Line between steps -->
                        <div 
                          v-if="sIdx < getBatchPipeline(b).length - 1"
                          class="flex-1 h-0.5 rounded-full min-w-[24px] max-w-[80px] -mt-5 transition-colors"
                          :class="getBatchPipeline(b)[sIdx + 1].status !== 'waiting' ? 'bg-emerald-400' : 'bg-gray-200'"
                        ></div>
                      </template>
                    </div>
                  </div>

                  <!-- Product Details (Expanded via View button) -->
                  <div
                    class="batch-accordion !mt-0"
                    :class="expandedBatchIds[b.id] ? 'is-open' : 'pointer-events-none'"
                    :aria-hidden="!expandedBatchIds[b.id]"
                  >
                    <div class="batch-accordion-inner">
                      <div class="mt-3 pt-3 border-t border-gray-100 space-y-2.5">
                    <div class="flex items-center justify-between">
                      <span class="text-[11px] font-bold uppercase tracking-wider text-gray-600">
                        Batch Products ({{ b.items?.length || 0 }})
                      </span>
                      <button
                        v-if="b.id !== order.id"
                        type="button"
                        @click.stop="switchToOrder(b.id)"
                        class="text-[11px] font-bold text-[#1b3b5f] hover:underline flex items-center gap-1 cursor-pointer"
                        title="Open this batch in the main order drawer"
                      >
                        <span>Open Batch in Drawer</span>
                        <ArrowRight class="w-3 h-3" />
                      </button>
                    </div>

                    <div class="overflow-x-auto rounded-lg border border-gray-200">
                      <table class="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr class="bg-gray-50/80 border-b border-gray-200 text-gray-500 font-bold uppercase tracking-wider text-[10px]">
                            <th class="py-2 px-3">Product Name</th>
                            <th class="py-2 px-3 text-right">Rate</th>
                            <th class="py-2 px-3 text-right">Quantity</th>
                            <th class="py-2 px-3 text-right">Total for Batch</th>
                          </tr>
                        </thead>
                        <tbody class="divide-y divide-gray-100 bg-white">
                          <tr v-for="item in (b.items || [])" :key="item.id" class="hover:bg-gray-50/60 transition">
                            <td class="py-2.5 px-3">
                              <div class="font-bold text-gray-900 leading-tight">
                                {{ item.product?.name || item.productName || 'Item' }}
                              </div>
                              <div v-if="item.sku || item.product?.sku" class="text-[10px] text-gray-400 mt-0.5">
                                SKU: {{ item.sku || item.product?.sku }}
                              </div>
                            </td>
                            <td class="py-2.5 px-3 text-right font-medium text-gray-700 whitespace-nowrap tabular-nums">
                              {{ formatPriceExact(item.unitPrice || 0) }}
                            </td>
                            <td class="py-2.5 px-3 text-right whitespace-nowrap">
                              <span class="font-bold text-gray-900 tabular-nums">{{ item.quantity }}</span>
                              <span class="text-[10px] text-gray-500 ml-1">pcs</span>
                            </td>
                            <td class="py-2.5 px-3 text-right font-bold text-gray-900 whitespace-nowrap tabular-nums">
                              {{ formatPriceExact(getItemTotal(item)) }}
                            </td>
                          </tr>
                        </tbody>
                        <tfoot class="bg-gray-50/90 border-t border-gray-200 font-bold text-gray-900">
                          <tr>
                            <td class="py-2 px-3 text-[11px] uppercase tracking-wide text-gray-600">Batch Total</td>
                            <td class="py-2 px-3"></td>
                            <td class="py-2 px-3 text-right text-xs tabular-nums">
                              {{ getBatchTotalQty(b) }} pcs
                            </td>
                            <td class="py-2 px-3 text-right text-xs text-[#1b3b5f] tabular-nums">
                              {{ formatCurrency(b.totalAmount || 0) }}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                      </div>
                    </div>
                  </div>

                  <!-- Bottom Summary Row: Items, Qty and Grand Total with View/Hide Button -->
                  <div class="pt-2 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
                    <div class="flex items-center gap-1.5">
                      <span class="font-semibold text-gray-700">{{ b.items?.length || 0 }} item(s)</span>
                      <span>•</span>
                      <span class="tabular-nums font-medium text-gray-700">{{ getBatchTotalQty(b) }} pcs</span>
                    </div>
                    <div class="flex items-center gap-2.5">
                      <span class="font-bold text-gray-900 text-sm tabular-nums">{{ formatCurrency(b.totalAmount || 0) }}</span>
                      <button
                        type="button"
                        @click.stop="toggleBatchExpanded(b.id)"
                        class="px-2.5 py-1 text-xs font-bold text-[#1b3b5f] bg-[#1b3b5f]/10 hover:bg-[#1b3b5f]/20 rounded-lg border border-[#1b3b5f]/20 transition flex items-center gap-1 cursor-pointer select-none"
                        :title="expandedBatchIds[b.id] ? 'Hide product details' : 'View product details'"
                      >
                        <span>{{ expandedBatchIds[b.id] ? 'Hide' : 'View' }}</span>
                        <ChevronDown class="w-3.5 h-3.5 transition-transform duration-200" :class="{ 'rotate-180': expandedBatchIds[b.id] }" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Empty State -->
              <div 
                v-else 
                class="text-center py-12 px-4 bg-gray-50/60 rounded-xl border border-dashed border-gray-200 space-y-3"
              >
                <div class="w-12 h-12 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
                  <Layers class="w-6 h-6" />
                </div>
                <div class="max-w-md mx-auto">
                  <h4 class="text-sm font-bold text-gray-900">No Batches Created Yet</h4>
                  <p class="text-xs text-gray-500 mt-1">
                    This order is currently set to be fulfilled in a single standard shipment. If stock is arriving in stages or the customer needs partial delivery, create a fulfillment batch from the pending pool.
                  </p>
                </div>
                <div v-if="order && !order.isApproved" class="pt-2">
                  <span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                    <ShieldAlert class="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Master order must be approved before fulfillment batches can be created</span>
                  </span>
                </div>
                <div v-else-if="canCreateBatch" class="pt-2">
                  <button
                    type="button"
                    @click="openCreateBatchModal"
                    class="px-4 py-2 bg-[#1b3b5f] hover:bg-[#132c49] text-white text-xs font-bold rounded-xl transition shadow-sm inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus class="w-4 h-4" />
                    <span>Create First Batch</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- TIMELINE TAB -->
          <div v-else-if="activeTab === 'TIMELINE'" class="space-y-4">
            <div class="flex items-center justify-between pb-2 border-b border-gray-100">
              <h3 class="text-xs font-bold text-gray-900 uppercase tracking-wider flex items-center gap-1.5">
                <Clock class="w-3.5 h-3.5 text-gray-400" />
                Order Activity Log
              </h3>
              <span class="text-xs text-gray-400 font-medium">{{ order.timeline?.length || 0 }} entries</span>
            </div>

            <div v-if="order.timeline && order.timeline.length > 0" class="relative pl-6 space-y-4 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-gray-200">
              <div v-for="t in order.timeline" :key="t.id" class="relative group">
                <span class="absolute -left-6 top-1 w-2.5 h-2.5 rounded-full bg-[#1b3b5f] ring-4 ring-white shadow-2xs"></span>
                <div class="bg-gray-50/70 hover:bg-gray-50 rounded-xl p-3 border border-gray-100 transition-colors">
                  <p class="text-xs sm:text-sm font-semibold text-gray-900">{{ t.action }}</p>
                  <p v-if="t.description" class="text-xs text-gray-600 mt-1 leading-relaxed">{{ t.description }}</p>
                  <div class="flex items-center gap-2 mt-2 text-[11px] text-gray-400">
                    <span class="flex items-center gap-1">
                      <Clock class="w-3 h-3 text-gray-400" />
                      {{ formatDateTime(t.timestamp) }}
                    </span>
                    <span v-if="t.performedBy" class="text-gray-500 font-medium">&bull; {{ t.performedBy.name }}</span>
                  </div>
                </div>
              </div>
            </div>

            <!-- Empty state -->
            <div v-else class="text-center py-12 px-4 bg-gray-50/50 rounded-xl border border-dashed border-gray-200">
              <Clock class="w-8 h-8 text-gray-300 mx-auto mb-2" />
              <p class="text-xs font-medium text-gray-500">No activity recorded for this order yet.</p>
            </div>
          </div>

          <!-- NOTES TAB -->
          <div v-else-if="activeTab === 'NOTES'" class="space-y-4">
            <div class="flex items-center justify-between pb-2 border-b border-gray-100">
              <h3 class="text-xs font-bold text-gray-900 uppercase tracking-wider flex items-center gap-1.5">
                <FileText class="w-3.5 h-3.5 text-gray-400" />
                Internal Notes
              </h3>
              <button 
                v-if="canEditCurrentOrder" 
                @click="openEditModal" 
                class="text-xs font-semibold text-[#1b3b5f] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Edit class="w-3 h-3" /> Edit Notes
              </button>
            </div>

            <div v-if="order.notes" class="bg-amber-50/60 border border-amber-200/70 rounded-xl p-4 text-amber-950 text-xs sm:text-sm leading-relaxed shadow-2xs">
              <div class="flex items-start gap-2.5">
                <FileText class="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div class="whitespace-pre-line">{{ order.notes }}</div>
              </div>
            </div>

            <div v-else class="text-center py-12 px-4 bg-gray-50/50 rounded-xl border border-dashed border-gray-200">
              <FileText class="w-8 h-8 text-gray-300 mx-auto mb-2" />
              <p class="text-xs font-medium text-gray-500">No internal notes for this order.</p>
              <button 
                v-if="canEditCurrentOrder" 
                @click="openEditModal" 
                class="mt-3 text-xs font-semibold text-[#1b3b5f] hover:underline cursor-pointer inline-flex items-center gap-1"
              >
                <Edit class="w-3 h-3" /> Add Internal Note
              </button>
            </div>
          </div>

        </div>

        <!-- 5. Sticky Bottom Action Footer (Hidden on Batches & Master Order tabs) -->
        <div 
          v-if="order && activeTab !== 'BATCHES' && activeTab !== 'MASTER_ORDER'"
          class="px-4 sm:px-6 py-2.5 sm:py-3.5 bg-white border-t border-gray-200 flex items-center justify-between gap-2.5 sm:gap-3 shrink-0 shadow-lg z-20"
        >
          <div 
            class="flex items-center justify-between"
            :class="hasFooterActionButtons ? 'flex-col sm:block items-start gap-0.5' : 'flex-1 w-full'"
          >
            <template v-if="context !== 'delivery'">
              <span 
                class="text-[10px] sm:text-[11px] uppercase font-bold text-gray-400 tracking-wider"
                :class="{ 'sm:block': hasFooterActionButtons }"
              >Grand Total</span>
              <span class="text-base sm:text-xl font-black text-[#1b3b5f] tracking-tight tabular-nums text-right">
                {{ formatCurrency(order.totalAmount || 0) }}
              </span>
            </template>
            <template v-else>
              <span 
                class="text-[10px] sm:text-[11px] uppercase font-bold text-gray-400 tracking-wider"
                :class="{ 'sm:block': hasFooterActionButtons }"
              >Total Quantity</span>
              <span class="text-base sm:text-xl font-black text-[#1b3b5f] tracking-tight tabular-nums text-right">
                {{ order.items?.reduce((sum, i) => sum + (Number(i.approvedQuantity ?? i.quantity) || 0), 0) }} nos.
              </span>
            </template>
          </div>

          <div v-if="hasFooterActionButtons" class="flex items-center gap-1.5 sm:gap-2 flex-wrap justify-end shrink-0">
            <!-- Packing footer action button -->
            <template v-if="context === 'packing'">
              <div 
                v-if="order.packingStatus?.status === 'PACKED' && !hasPackingChanges"
                class="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg text-[11px] sm:text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap"
              >
                <CheckCircle2 class="w-3.5 sm:w-4 h-3.5 sm:h-4 text-emerald-600" />
                <span>Packing Complete</span>
              </div>
              <button 
                v-else
                type="button"
                @click="savePackingChanges"
                :disabled="!hasPackingChanges || isSavingPacking"
                class="px-3.5 sm:px-4 py-1.5 sm:py-2 text-[11px] sm:text-xs font-bold rounded-lg shadow-sm transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
                :class="hasPackingChanges && !isSavingPacking 
                  ? 'bg-[#1b3b5f] text-white hover:bg-[#132c49] shadow hover:shadow-md' 
                  : 'bg-gray-100 text-gray-400 border border-gray-200'"
              >
                <Loader2 v-if="isSavingPacking" class="w-3.5 sm:w-4 h-3.5 sm:h-4 animate-spin text-white" />
                <Save v-else class="w-3.5 sm:w-4 h-3.5 sm:h-4" :class="hasPackingChanges ? 'text-white' : 'text-gray-400'" />
                <span>{{ isSavingPacking ? 'Saving...' : 'Save Changes' }}</span>
              </button>
            </template>

            <!-- Generate Bill button (Strictly Billing context only) -->
            <button 
              v-if="context === 'billing' && canGenerateBill"
              @click="markBillGenerated"
              class="px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-[11px] sm:text-xs font-bold text-white bg-[#1b3b5f] hover:bg-[#132c49] rounded-lg shadow-sm hover:shadow transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <IndianRupee class="w-3.5 h-3.5" />
              <span>Generate Bill</span>
            </button>
            <div 
              v-else-if="context === 'billing' && order.billingStatus?.status === 'GENERATED'"
              class="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg text-[11px] sm:text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap"
            >
              <CheckCircle2 class="w-3.5 sm:w-4 h-3.5 sm:h-4 text-emerald-600" />
              <span>Bill Generated</span>
            </div>

            <!-- Approval desk actions only -->
            <template v-if="context === 'approval'">
              <button 
                v-if="!order.isApproved && order.overallStatus !== 'CANCELLED'"
                @click="emit('reviewApprove', order)"
                class="px-3 sm:px-4 py-1.5 sm:py-2 text-[11px] sm:text-xs font-bold text-white bg-[#1b3b5f] hover:bg-[#132c49] rounded-lg shadow-sm hover:shadow transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCheck class="w-3.5 sm:w-4 h-3.5 sm:h-4" />
                <span>Review & Approve</span>
              </button>

              <div 
                v-else-if="order.isApproved" 
                class="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg text-[11px] sm:text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200"
              >
                <CheckCircle2 class="w-3.5 sm:w-4 h-3.5 sm:h-4 text-emerald-600" />
                <span>Approved</span>
              </div>
            </template>
          </div>
        </div>
        </div>
      
      <!-- Shimmer Skeleton State (Shown during slide-in and initial fetch) -->
        <div v-else-if="isLoading || (order && !isSlideReady)" key="skeleton" class="flex-1 min-h-0 flex flex-col w-full bg-white overflow-hidden">
          <!-- Header Skeleton -->
          <div class="px-5 py-4 border-b border-gray-200 flex items-center justify-between bg-white flex-shrink-0">
            <div class="flex items-center gap-3">
              <div class="h-6 w-36 skeleton-shimmer rounded-md"></div>
              <div class="h-5 w-20 skeleton-shimmer rounded-full"></div>
            </div>
            <button
              type="button"
              @click="closePanel"
              class="p-1.5 text-gray-400 hover:text-gray-600 rounded-lg"
              aria-label="Close"
            >
              <X class="w-5 h-5" />
            </button>
          </div>

          <!-- Tabs Skeleton -->
          <div class="border-b border-gray-200 bg-gray-50/70 flex-shrink-0">
            <div class="flex gap-5 px-5 py-2.5">
              <div class="h-5 w-20 skeleton-shimmer rounded"></div>
              <div class="h-5 w-20 skeleton-shimmer rounded"></div>
              <div class="h-5 w-24 skeleton-shimmer rounded"></div>
            </div>
          </div>

          <!-- Body Skeleton -->
          <div class="flex-1 overflow-y-auto p-5 space-y-6 bg-[#faf8f5]">
            <div class="bg-white rounded-xl border border-gray-200/80 p-4 space-y-3">
              <div class="h-3.5 skeleton-shimmer rounded w-28"></div>
              <div class="h-4 skeleton-shimmer rounded w-3/5"></div>
              <div class="h-3.5 skeleton-shimmer rounded w-2/5"></div>
            </div>

            <div class="bg-white rounded-xl border border-gray-200/80 p-4 space-y-3.5">
              <div class="h-3.5 skeleton-shimmer rounded w-24"></div>
              <div v-for="i in 4" :key="i" class="flex items-center justify-between gap-4 pt-2 border-t border-gray-100">
                <div class="space-y-2 flex-1">
                  <div class="h-3.5 skeleton-shimmer rounded w-3/4"></div>
                  <div class="h-3 skeleton-shimmer rounded w-1/3"></div>
                </div>
                <div class="h-4 skeleton-shimmer rounded w-14 shrink-0"></div>
                <div class="h-4 skeleton-shimmer rounded w-16 shrink-0"></div>
              </div>
            </div>
          </div>
        </div>
        </Transition>

      </div>
    </div>
    </Transition>
  </Teleport>

  <!-- Edit Order Modal -->
  <Teleport to="body">
    <div v-if="isEditModalOpen" data-modal-container class="fixed inset-0 z-[600] flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div class="absolute inset-0 bg-black/50 transition-opacity" @click="handleAttemptCancelEdit"></div>
      
      <div ref="editModalCardRef" class="relative bg-[#faf8f5] w-full max-w-4xl rounded-2xl shadow-2xl flex flex-col max-h-[94dvh] md:max-h-[92vh] overflow-hidden border border-gray-200">
        <div class="px-3.5 py-3 sm:px-6 sm:py-4 border-b border-gray-200 bg-white flex items-center justify-between shrink-0 gap-2">
          <h2 class="text-base sm:text-lg font-bold text-gray-900 truncate">{{ isChildBatch ? 'Edit Batch:' : 'Edit Order:' }} {{ order?.orderNumber }}</h2>
          <div class="flex items-center gap-2 sm:gap-3 shrink-0">
            <!-- UI Mode Toggle: Modern vs Classic -->
            <div class="inline-flex items-center p-0.5 sm:p-1 bg-slate-100 rounded-xl border border-slate-200 text-[10px] sm:text-xs font-bold shadow-2xs select-none">
              <button
                type="button"
                @click="setEditUiMode('modern')"
                class="px-2 sm:px-2.5 py-1 rounded-lg flex items-center gap-1 transition-all cursor-pointer"
                :class="editUiMode === 'modern' ? 'bg-[#1b3b5f] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'"
                title="Modern View (Comboboxes + Item sheet)"
              >
                <Zap class="w-3 sm:w-3.5 h-3 sm:h-3.5" :class="editUiMode === 'modern' ? 'text-amber-300 fill-amber-300' : 'text-slate-400'" />
                <span>Modern</span>
              </button>
              <button
                type="button"
                @click="setEditUiMode('classic')"
                class="px-2 sm:px-2.5 py-1 rounded-lg flex items-center gap-1 transition-all cursor-pointer"
                :class="editUiMode === 'classic' ? 'bg-[#1b3b5f] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'"
                title="Classic View (Traditional inline rows)"
              >
                <LayoutList class="w-3 sm:w-3.5 h-3 sm:h-3.5" :class="editUiMode === 'classic' ? 'text-white' : 'text-slate-400'" />
                <span>Classic</span>
              </button>
            </div>

            <!-- Desktop Urgent Order Toggle -->
            <label class="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl border cursor-pointer select-none transition-all shadow-xs"
              :class="editForm.isUrgent ? 'bg-rose-50 border-rose-300 text-rose-700 shadow-rose-100' : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'"
            >
              <input type="checkbox" v-model="editForm.isUrgent" class="w-4 h-4 text-rose-600 rounded focus:ring-rose-500" />
              <div class="flex items-center gap-1.5 font-bold text-xs uppercase tracking-wider">
                <Zap class="w-4 h-4 text-rose-600 fill-rose-600" />
                <span>Urgent</span>
              </div>
            </label>

            <button @click="handleAttemptCancelEdit" data-modal-close="true" class="p-1.5 sm:p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 transition-colors">
              <X class="w-5 h-5" />
            </button>
          </div>
        </div>
        
        <!-- Mobile Urgent Toggle (visible only on small screens) -->
        <div class="sm:hidden px-3.5 pt-3 pb-0 bg-[#faf8f5]">
          <label class="flex items-center justify-between px-3.5 py-2 rounded-xl border cursor-pointer select-none transition-all shadow-xs w-full"
            :class="editForm.isUrgent ? 'bg-rose-50 border-rose-300 text-rose-700 shadow-rose-100' : 'bg-white border-gray-200 text-gray-700'"
          >
            <div class="flex items-center gap-1.5 font-bold text-xs uppercase tracking-wider">
              <Zap class="w-4 h-4 text-rose-600 fill-rose-600" />
              <span>Mark as Urgent Order</span>
            </div>
            <input type="checkbox" v-model="editForm.isUrgent" class="w-4 h-4 text-rose-600 rounded focus:ring-rose-500" />
          </label>
        </div>

        <div class="relative p-3.5 sm:p-6 overflow-y-auto flex-1 space-y-4 sm:space-y-6">
          <template v-if="isEditLoading">
            <!-- Section 1 Sleek Skeleton -->
            <div class="bg-white p-4 sm:p-6 rounded-xl border border-gray-200 shadow-sm space-y-4 animate-pulse">
              <div class="h-5 bg-gray-200 rounded w-32"></div>
              <div class="space-y-4 pt-2">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div class="h-4 bg-gray-200 rounded w-3/4"></div>
                  <div class="h-4 bg-gray-200 rounded w-5/6"></div>
                  <div class="h-4 bg-gray-200 rounded w-2/3"></div>
                  <div class="h-4 bg-gray-200 rounded w-1/2"></div>
                </div>
              </div>
            </div>
            
            <!-- Section 2 Sleek Skeleton -->
            <div class="bg-white p-4 sm:p-6 rounded-xl border border-gray-200 shadow-sm space-y-4 animate-pulse">
              <div class="flex items-center justify-between">
                <div class="h-5 bg-gray-200 rounded w-32"></div>
                <div class="h-5 bg-gray-200 rounded w-24"></div>
              </div>
              <div class="space-y-3 pt-2">
                <div v-for="i in 2" :key="i" class="h-16 bg-gray-100 rounded-lg w-full"></div>
              </div>
            </div>
          </template>

          <template v-else>
            <!-- Section 1: Order & Customer Info -->
            <!-- Mode A: Collapsed Customer Summary Card (Only in Modern mode when collapsed) -->
            <div 
              v-if="editUiMode === 'modern' && isEditLogisticsCollapsed"
              @click="isEditLogisticsCollapsed = false"
              class="bg-gradient-to-r from-slate-50 via-white to-blue-50/30 rounded-2xl p-3 sm:p-4 border border-slate-200/90 shadow-2xs hover:shadow-xs hover:border-[#1b3b5f]/30 transition-all select-none cursor-pointer"
            >
              <div class="flex items-center justify-between gap-3">
                <div class="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                  <div class="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-[#1b3b5f] text-white flex items-center justify-center font-black text-xs sm:text-sm shadow-xs shrink-0 tracking-wider">
                    {{ getCustomerInitials(selectedEditCustomer?.name) }}
                  </div>
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <h3 class="text-xs sm:text-sm font-black text-slate-900 leading-snug break-words">
                        {{ selectedEditCustomer?.name || 'Customer' }}
                        <span v-if="selectedEditCustomer?.company && selectedEditCustomer?.company.trim().toLowerCase() !== selectedEditCustomer?.name?.trim().toLowerCase()" class="text-slate-500 font-semibold text-[11px] block sm:inline sm:ml-1">
                          ({{ selectedEditCustomer?.company }})
                        </span>
                      </h3>
                      <span 
                        v-if="selectedEditCustomer?.privilegeTier"
                        class="px-1.5 py-0.2 rounded font-extrabold text-[9px] uppercase tracking-wider border shadow-2xs"
                        :class="getPrivilegeBadgeStyle(selectedEditCustomer?.privilegeTier)"
                      >
                        {{ selectedEditCustomer.privilegeTier }}
                      </span>
                      <span 
                        v-if="selectedEditCustomer?.isBusySynced === false" 
                        class="px-1.5 py-0.2 rounded font-extrabold text-[9px] uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-300 shadow-2xs"
                      >
                        Not in Busy
                      </span>
                      <span class="px-1.5 py-0.2 rounded font-mono text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                        {{ editForm.orderNumber }}
                      </span>
                    </div>
                    <p class="text-[10px] sm:text-xs text-slate-500 leading-normal mt-0.5 break-words">
                      <span v-if="selectedEditCustomer?.city">{{ selectedEditCustomer.city }} • </span>
                      <span class="font-medium text-slate-700">
                        {{ editForm.vehicleMode === 'OUR_FLEET' ? 'Fleet Delivery' : (editForm.vehicleMode === 'PARTY_VEHICLE' ? 'Party Vehicle' : 'Third Party') }}
                      </span>
                      <span> • </span>
                      <span>{{ editForm.paymentTerms || '30 Days Credit' }}</span>
                    </p>
                  </div>
                </div>

                <button 
                  type="button" 
                  @click="isEditLogisticsCollapsed = false" 
                  class="text-[10px] sm:text-[11px] font-bold text-[#1b3b5f] bg-white px-2.5 py-1.5 rounded-xl border border-slate-200 shadow-2xs hover:bg-slate-50 transition-all cursor-pointer flex items-center gap-1 shrink-0"
                >
                  <span>Edit</span>
                  <ChevronDown class="w-3.5 h-3.5 text-[#1b3b5f]" />
                </button>
              </div>
            </div>

            <!-- Mode B: Expanded Customer & Logistics Form (When not collapsed or Classic mode) -->
            <div 
              v-else 
              class="bg-white p-4 sm:p-6 rounded-xl border border-gray-200 shadow-sm space-y-4 animate-in fade-in duration-150"
            >
              <div class="border-b border-gray-100 pb-2 mb-2 flex items-center justify-between">
                <h3 class="text-xs sm:text-sm font-bold text-gray-900 uppercase tracking-wider">Order & Customer Info</h3>
                <button 
                  v-if="editUiMode === 'modern'"
                  type="button" 
                  @click="isEditLogisticsCollapsed = true" 
                  class="text-xs font-bold text-[#1b3b5f] bg-blue-50 hover:bg-blue-100 px-3 py-1 rounded-lg border border-blue-200 flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <span>Done</span>
                  <ChevronUp class="w-3.5 h-3.5" />
                </button>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                <div>
                  <label class="block text-[10px] sm:text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Order Number</label>
                  <input v-model="editForm.orderNumber" required class="w-full text-sm border border-gray-300 rounded-lg p-2.5 focus:ring-[#1b3b5f] focus:border-[#1b3b5f]" />
                </div>
                <div>
                  <label class="block text-[10px] sm:text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Created By</label>
                  <CustomSelect
                    v-if="canEditCreatedBy"
                    :modelValue="editForm.salesPersonId"
                    @update:modelValue="val => editForm.salesPersonId = val"
                    :options="editSalesPersonOptions"
                    placeholder="Select Salesperson"
                    class="w-full"
                  />
                  <input v-else :value="order?.salesPerson?.name || 'Unknown'" disabled class="w-full text-sm border border-gray-200 bg-gray-50 rounded-lg p-2.5 text-gray-500 cursor-not-allowed" />
                </div>
                <div>
                  <label class="block text-[10px] sm:text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Customer</label>
                  <SearchCombobox 
                    :modelValue="editForm.customerId"
                    @update:modelValue="val => { editForm.customerId = val; onEditCustomerChange() }"
                    @select="onEditCustomerChange"
                    :options="customerOptions"
                    placeholder="Search customer by name, company, city, phone..."
                    class="w-full"
                  />
                </div>
                <div>
                  <label class="block text-[10px] sm:text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Payment Terms</label>
                  <CustomSelect 
                    :modelValue="editForm.paymentTerms"
                    @update:modelValue="val => editForm.paymentTerms = val"
                    :options="paymentTermsOptions"
                    placeholder="Select Terms"
                    class="w-full"
                  />
                </div>
                <div>
                  <label class="block text-[10px] sm:text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">
                    Purchase Order (PO #) <span class="text-[10px] font-normal normal-case text-gray-400">(Optional)</span>
                  </label>
                  <input
                    v-model="(editForm as any).poNumber"
                    type="text"
                    placeholder="e.g. PO/STK/26-27/2888"
                    class="w-full text-sm border border-gray-300 rounded-lg p-2.5 focus:ring-[#1b3b5f] focus:border-[#1b3b5f]"
                  />
                </div>
                <div>
                  <label class="block text-[10px] sm:text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">
                    Required Delivery Date <span class="text-[10px] font-normal normal-case text-gray-400">(Optional)</span>
                  </label>
                  <input
                    v-model="(editForm as any).requiredDeliveryDate"
                    type="date"
                    class="w-full text-sm border border-gray-300 rounded-lg p-2.5 focus:ring-[#1b3b5f] focus:border-[#1b3b5f] cursor-pointer"
                  />
                </div>
                <!-- Transport / Vehicle Selection Mode Tiles -->
                <div class="col-span-1 sm:col-span-2">
                  <label class="block text-[10px] sm:text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                    Transport & Delivery Vehicle *
                  </label>

                  <!-- Mobile Segmented Selector (All 3 in 1 line, exactly matching Create Order) -->
                  <div class="sm:hidden grid grid-cols-3 gap-1.5 p-1 bg-gray-100 rounded-xl border border-gray-200 text-xs select-none">
                    <button
                      type="button"
                      @click="editForm.vehicleMode = 'OUR_FLEET'"
                      class="py-2.5 px-1 rounded-lg font-bold text-center flex flex-col items-center justify-center gap-1 transition-all cursor-pointer"
                      :class="editForm.vehicleMode === 'OUR_FLEET'
                        ? 'bg-[#1b3b5f] text-white shadow-xs'
                        : 'text-gray-600 hover:text-gray-900 hover:bg-white/60'"
                    >
                      <Truck class="w-4 h-4" />
                      <span class="text-[10px] leading-tight">Our Fleet</span>
                    </button>
                    <button
                      type="button"
                      @click="editForm.vehicleMode = 'PARTY_VEHICLE'"
                      class="py-2.5 px-1 rounded-lg font-bold text-center flex flex-col items-center justify-center gap-1 transition-all cursor-pointer"
                      :class="editForm.vehicleMode === 'PARTY_VEHICLE'
                        ? 'bg-amber-600 text-white shadow-xs'
                        : 'text-gray-600 hover:text-gray-900 hover:bg-white/60'"
                    >
                      <Car class="w-4 h-4" />
                      <span class="text-[10px] leading-tight">Party Vehicle</span>
                    </button>
                    <button
                      type="button"
                      @click="editForm.vehicleMode = 'THIRD_PARTY'"
                      class="py-2.5 px-1 rounded-lg font-bold text-center flex flex-col items-center justify-center gap-1 transition-all cursor-pointer"
                      :class="editForm.vehicleMode === 'THIRD_PARTY'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-gray-600 hover:text-gray-900 hover:bg-white/60'"
                    >
                      <Package class="w-4 h-4" />
                      <span class="text-[10px] leading-tight">Third Party</span>
                    </button>
                  </div>

                  <!-- Desktop 3-Card Grid -->
                  <div class="hidden sm:grid sm:grid-cols-3 gap-3">
                    <!-- Option 1: Our Fleet -->
                    <div
                      @click="editForm.vehicleMode = 'OUR_FLEET'"
                      class="p-3 sm:p-4 rounded-xl border-2 cursor-pointer transition-all flex items-start gap-3 select-none"
                      :class="editForm.vehicleMode === 'OUR_FLEET'
                        ? 'border-[#1b3b5f] bg-emerald-50/50 shadow-xs ring-1 ring-[#1b3b5f]/20'
                        : 'border-gray-200 bg-white hover:border-gray-300 text-gray-600'"
                    >
                      <div
                        class="p-2 sm:p-2.5 rounded-lg shrink-0 mt-0.5 transition-colors"
                        :class="editForm.vehicleMode === 'OUR_FLEET' ? 'bg-[#1b3b5f] text-white shadow-xs' : 'bg-gray-100 text-gray-500'"
                      >
                        <Truck class="w-4 h-4" />
                      </div>
                      <div class="flex-1 min-w-0">
                        <div class="flex items-center justify-between">
                          <span class="text-xs font-bold text-gray-900">Our Vehicle (Fleet)</span>
                          <span v-if="editForm.vehicleMode === 'OUR_FLEET'" class="w-2 h-2 rounded-full bg-[#1b3b5f]"></span>
                        </div>
                        <p class="text-[11px] text-gray-500 mt-1 leading-relaxed">
                          Bundled into fleet trips with GPS tracking.
                        </p>
                      </div>
                    </div>

                    <!-- Option 2: Party Vehicle -->
                    <div
                      @click="editForm.vehicleMode = 'PARTY_VEHICLE'"
                      class="p-3 sm:p-4 rounded-xl border-2 cursor-pointer transition-all flex items-start gap-3 select-none"
                      :class="editForm.vehicleMode === 'PARTY_VEHICLE'
                        ? 'border-amber-600 bg-amber-50/60 shadow-xs ring-1 ring-amber-500/20'
                        : 'border-gray-200 bg-white hover:border-gray-300 text-gray-600'"
                    >
                      <div
                        class="p-2 sm:p-2.5 rounded-lg shrink-0 mt-0.5 transition-colors"
                        :class="editForm.vehicleMode === 'PARTY_VEHICLE' ? 'bg-amber-600 text-white shadow-xs' : 'bg-gray-100 text-gray-500'"
                      >
                        <Car class="w-4 h-4" />
                      </div>
                      <div class="flex-1 min-w-0">
                        <div class="flex items-center justify-between">
                          <span class="text-xs font-bold text-gray-900">Party Vehicle</span>
                          <span v-if="editForm.vehicleMode === 'PARTY_VEHICLE'" class="w-2 h-2 rounded-full bg-amber-600"></span>
                        </div>
                        <p class="text-[11px] text-gray-500 mt-1 leading-relaxed">
                          Customer sends own vehicle. Direct Handover.
                        </p>
                      </div>
                    </div>

                    <!-- Option 3: Third Party -->
                    <div
                      @click="editForm.vehicleMode = 'THIRD_PARTY'"
                      class="p-3 sm:p-4 rounded-xl border-2 cursor-pointer transition-all flex items-start gap-3 select-none"
                      :class="editForm.vehicleMode === 'THIRD_PARTY'
                        ? 'border-indigo-600 bg-indigo-50/60 shadow-xs ring-1 ring-indigo-500/20'
                        : 'border-gray-200 bg-white hover:border-gray-300 text-gray-600'"
                    >
                      <div
                        class="p-2 sm:p-2.5 rounded-lg shrink-0 mt-0.5 transition-colors"
                        :class="editForm.vehicleMode === 'THIRD_PARTY' ? 'bg-indigo-600 text-white shadow-xs' : 'bg-gray-100 text-gray-500'"
                      >
                        <Package class="w-4 h-4" />
                      </div>
                      <div class="flex-1 min-w-0">
                        <div class="flex items-center justify-between">
                          <span class="text-xs font-bold text-gray-900">Third Party</span>
                          <span v-if="editForm.vehicleMode === 'THIRD_PARTY'" class="w-2 h-2 rounded-full bg-indigo-600"></span>
                        </div>
                        <p class="text-[11px] text-gray-500 mt-1 leading-relaxed">
                          Porter, Rapido or hired transport handover.
                        </p>
                      </div>
                    </div>
                  </div>

                  <!-- Notice banners -->
                  <div
                    v-if="editForm.vehicleMode === 'PARTY_VEHICLE'"
                    class="mt-2.5 p-3 bg-amber-50/80 border border-amber-200/90 rounded-lg flex items-start gap-2 text-xs text-amber-900"
                  >
                    <AlertCircle class="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div class="leading-relaxed">
                      <strong>Party Vehicle Pickup:</strong> Excluded from Trip Creation. Staff marks as <strong>"Handed Over"</strong> upon pickup.
                    </div>
                  </div>
                  <div
                    v-else-if="editForm.vehicleMode === 'THIRD_PARTY'"
                    class="mt-2.5 p-3 bg-indigo-50/80 border border-indigo-200/90 rounded-lg flex items-start gap-2 text-xs text-indigo-900"
                  >
                    <Package class="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                    <div class="leading-relaxed">
                      <strong>Third Party Delivery:</strong> Excluded from fleet trips. Staff marks as <strong>"Handed Over"</strong> upon vehicle arrival.
                    </div>
                  </div>
                </div>
                <div class="col-span-1 sm:col-span-2">
                  <label class="block text-[10px] sm:text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Delivery Address</label>
                  <textarea v-model="editForm.deliveryAddress" rows="2" class="w-full text-sm border border-gray-300 rounded-lg p-2.5 focus:ring-[#1b3b5f] focus:border-[#1b3b5f] resize-none"></textarea>
                </div>
                <div class="col-span-1 sm:col-span-2">
                  <label class="block text-[10px] sm:text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Internal Notes</label>
                  <textarea v-model="editForm.notes" rows="2" class="w-full text-sm border border-gray-300 rounded-lg p-2.5 focus:ring-[#1b3b5f] focus:border-[#1b3b5f] resize-none"></textarea>
                </div>

                <!-- Done Button below Internal Notes (Only in Modern Mode) -->
                <div v-if="editUiMode === 'modern'" class="col-span-1 sm:col-span-2 pt-2 flex justify-end">
                  <button 
                    type="button" 
                    @click="isEditLogisticsCollapsed = true" 
                    class="w-full sm:w-auto py-2.5 px-6 bg-[#1b3b5f] hover:bg-[#132c49] text-white text-xs font-bold rounded-xl shadow-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95"
                  >
                    <Check class="w-4 h-4 text-white" />
                    <span>Done</span>
                    <ChevronUp class="w-3.5 h-3.5 text-white/80" />
                  </button>
                </div>
              </div>
            </div>

            <!-- Section 2: Items -->
            <div class="bg-white p-3.5 sm:p-6 rounded-xl border border-gray-200 shadow-sm space-y-4">
              <div class="flex items-center justify-between border-b border-gray-100 pb-2">
                <div class="flex items-center gap-2">
                  <h3 class="text-xs sm:text-sm font-bold text-gray-900 uppercase tracking-wider">
                    Order Items <span v-if="editForm.items.length">({{ editForm.items.length }})</span>
                  </h3>
                  <span v-if="editUiMode === 'modern'" class="text-[10px] text-gray-400 font-medium hidden sm:inline">• Tap item to edit</span>
                </div>
                <div class="flex items-center gap-3">
                  <button type="button" @click="addEditItem(false)" class="text-xs font-bold text-[#1b3b5f] flex items-center gap-1 hover:underline cursor-pointer">
                    <Plus class="w-3.5 h-3.5" /> Add Product
                  </button>
                  <button type="button" @click="addEditItem(true)" class="text-xs font-bold text-indigo-700 flex items-center gap-1 hover:underline cursor-pointer">
                    <Plus class="w-3.5 h-3.5" /> Add Service
                  </button>
                </div>
              </div>
              
              <!-- Mode A: Modern Item Summary Cards -->
              <template v-if="editUiMode === 'modern'">
                <div class="space-y-2.5">
                  <div 
                    v-for="(item, idx) in editForm.items" 
                    :key="idx" 
                    :data-edit-item-idx="idx"
                    @click="openEditSubItemModal(idx)"
                    class="group bg-white hover:bg-slate-50/80 p-3 sm:p-3.5 rounded-2xl border border-slate-200/90 hover:border-[#1b3b5f]/40 shadow-2xs hover:shadow-xs transition-all cursor-pointer relative select-none"
                  >
                    <!-- Line 1: Item # + Name + Badges + Trash button -->
                    <div class="flex items-start justify-between gap-2 mb-1.5">
                      <div class="min-w-0 flex-1">
                        <div class="flex items-center gap-1.5 flex-wrap">
                          <span class="text-[11px] font-mono font-bold text-slate-400 bg-slate-100 px-1.5 py-0.2 rounded">
                            #{{ idx + 1 }}
                          </span>
                          <h4 class="text-xs sm:text-sm font-black text-slate-900 leading-tight">
                            {{ getEditSelectedProduct(item.productId)?.name || 'Product #' + (idx + 1) }}
                          </h4>
                          <span v-if="getEditSelectedProduct(item.productId)?.sku && getEditSelectedProduct(item.productId)?.sku !== getEditSelectedProduct(item.productId)?.name" class="text-[10px] font-mono text-gray-400">
                            ({{ getEditSelectedProduct(item.productId)?.sku }})
                          </span>
                        </div>

                        <!-- Badges Row -->
                        <div class="flex items-center gap-1.5 mt-1.5 flex-wrap">
                          <!-- Live Stock badge -->
                          <span 
                            v-if="getEditSelectedProduct(item.productId)"
                            class="inline-flex items-center gap-1 text-[9px] sm:text-[10px] font-bold px-1.5 sm:px-2 py-0.5 rounded-md border"
                            :class="[
                              Number(getEditSelectedProduct(item.productId)?.stock ?? 0) <= 0 
                                ? 'bg-rose-50 text-rose-700 border-rose-200' 
                                : Number(getEditSelectedProduct(item.productId)?.stock ?? 0) < 10 
                                  ? 'bg-amber-50 text-amber-700 border-amber-200' 
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            ]"
                          >
                            <span 
                              class="w-1.5 h-1.5 rounded-full"
                              :class="[
                                Number(getEditSelectedProduct(item.productId)?.stock ?? 0) <= 0 
                                  ? 'bg-rose-500' 
                                  : Number(getEditSelectedProduct(item.productId)?.stock ?? 0) < 10 
                                    ? 'bg-amber-500' 
                                    : 'bg-emerald-500'
                              ]"
                            ></span>
                            <span>In Stock ({{ getEditSelectedProduct(item.productId)?.stock ?? 0 }})</span>
                          </span>

                          <!-- Not in Busy badge -->
                          <span 
                            v-if="getEditSelectedProduct(item.productId)?.isBusySynced === false"
                            class="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9px] font-black uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-300 shadow-2xs"
                          >
                            <AlertCircle class="w-2.5 h-2.5 text-amber-700 shrink-0" />
                            Not in Busy
                          </span>

                          <!-- UoM badge -->
                          <span v-if="getEditSelectedProduct(item.productId)?.unit" class="inline-flex items-center px-1.5 py-0.2 rounded text-[9px] sm:text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200 uppercase tracking-wide">
                            {{ getEditSelectedProduct(item.productId)?.unit }}
                          </span>

                          <!-- Category -->
                          <span v-if="getEditSelectedProduct(item.productId)?.category?.name" class="hidden sm:inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-medium bg-gray-100 text-gray-600 border border-gray-200">
                            {{ getEditSelectedProduct(item.productId)?.category?.name }}
                          </span>
                        </div>
                      </div>

                      <!-- Trash button -->
                      <button 
                        type="button" 
                        @click.stop="removeEditItem(idx)" 
                        class="text-slate-300 hover:text-rose-500 p-1.5 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
                        title="Remove Item"
                      >
                        <Trash2 class="w-4 h-4" />
                      </button>
                    </div>

                    <!-- Line 2: Pricing Math & Line Total -->
                    <div class="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                      <div class="text-slate-600 text-[11px] font-semibold flex items-center gap-1.5 flex-wrap">
                        <span class="font-bold text-slate-900">{{ item.quantity }} {{ getEditSelectedProduct(item.productId)?.unit || 'units' }}</span>
                        <span>×</span>
                        <span class="font-bold text-slate-900">{{ formatPriceExact(item.unitPrice) }}</span>
                        <span v-if="item.isTaxInclusive" class="text-[9px] font-bold text-blue-600 bg-blue-50 px-1.5 py-0.2 rounded border border-blue-200">
                          INCL
                        </span>
                        <span v-else class="text-[9px] font-bold text-slate-600 bg-slate-100 px-1.5 py-0.2 rounded border border-slate-200">
                          +{{ item.taxRate }}% Tax
                        </span>
                      </div>

                      <div class="text-right">
                        <div class="font-black text-slate-900 text-xs sm:text-sm">
                          {{ formatPriceExact(calculateEditItemTotal(item)) }}
                        </div>
                        <div class="text-[9px] text-slate-400">
                          {{ item.isTaxInclusive ? 'GST incl.' : `+${formatPriceExact(calculateEditItemTotal(item) - (item.quantity * item.unitPrice))} GST` }}
                        </div>
                      </div>
                    </div>

                    <!-- Line 3: Item Note (if any) -->
                    <div v-if="item.itemNotes?.trim()" class="mt-2 pt-1.5 border-t border-dashed border-gray-100 text-[11px] text-gray-500 flex items-center gap-1.5">
                      <span class="font-bold text-gray-600 shrink-0">Note:</span>
                      <span class="truncate italic text-gray-700">{{ item.itemNotes }}</span>
                    </div>
                  </div>

                  <!-- Empty State Box -->
                  <div 
                    v-if="!editForm.items.length" 
                    class="my-3 px-4 py-8 bg-slate-50/70 rounded-2xl border-2 border-dashed border-slate-200 flex flex-col items-center justify-center text-center transition-all"
                  >
                    <div class="w-12 h-12 rounded-2xl bg-white border border-slate-200/80 shadow-2xs flex items-center justify-center text-slate-400 mb-3">
                      <PackageSearch class="w-6 h-6 text-[#1b3b5f]/70" />
                    </div>
                    <p class="text-sm font-bold text-gray-800">No products in order</p>
                    <p class="text-xs text-gray-500 mt-1">Tap below to add a product to this order.</p>
                    <div class="mt-4 flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        @click="openAddSubItemModal(false)"
                        class="px-4 py-2 bg-[#1b3b5f] hover:bg-[#132c49] text-white rounded-xl text-xs font-bold shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer active:scale-95"
                      >
                        <Plus class="w-3.5 h-3.5" />
                        <span>Add Product</span>
                      </button>
                      <button
                        type="button"
                        @click="openAddSubItemModal(true)"
                        class="px-4 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-xl text-xs font-bold shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer active:scale-95"
                      >
                        <Plus class="w-3.5 h-3.5" />
                        <span>Add Service</span>
                      </button>
                    </div>
                  </div>
                </div>

                <!-- Add Item Button directly below items in Modern Mode -->
                <div v-if="editForm.items.length > 0" class="pt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    @click="openAddSubItemModal(false)"
                    class="flex-1 py-2.5 bg-[#1b3b5f] hover:bg-[#132c49] text-white text-xs font-bold rounded-xl shadow-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95"
                  >
                    <Plus class="w-3.5 h-3.5" />
                    <span>Add Product</span>
                  </button>
                  <button
                    type="button"
                    @click="openAddSubItemModal(true)"
                    class="py-2.5 px-4 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-bold rounded-xl shadow-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95"
                  >
                    <Plus class="w-3.5 h-3.5" />
                    <span>Add Service</span>
                  </button>
                </div>
              </template>

              <!-- Mode B: Classic Full Inline Items Rows -->
              <template v-else>
                <div class="space-y-4">
                  <div v-for="(item, idx) in editForm.items" :key="idx" :data-edit-item-idx="idx" class="bg-gray-50/80 p-4 rounded-xl border border-gray-200 space-y-3">
                    <div class="flex flex-wrap md:flex-nowrap gap-4 items-end">
                      <!-- Product / Service Select with Direct SearchCombobox -->
                      <div class="flex-1 w-full min-w-0">
                        <label class="block text-[10px] uppercase font-bold text-gray-500 mb-1.5">
                          {{ (item as any).isService || isServiceProduct(getEditSelectedProduct(item.productId)) ? 'Service (BUSY Services) *' : 'Product *' }}
                        </label>
                        <SearchCombobox 
                          :modelValue="item.productId"
                          @update:modelValue="val => { item.productId = val; onEditProductChange(idx) }"
                          :options="(item as any).isService ? serviceProductOptions : productOptions"
                          :placeholder="(item as any).isService ? 'Search service (Freight, Pressing...)...' : 'Search product by SKU, name, brand...'"
                          class="w-full"
                        />

                        <!-- Product Name & Badges: Stock, Category, UoM -->
                        <div v-if="getEditSelectedProduct(item.productId)" class="mt-2 space-y-1.5">
                          <div class="text-xs sm:text-sm font-bold text-slate-900 leading-snug break-words">
                            {{ getEditSelectedProduct(item.productId)?.name }}
                            <span v-if="getEditSelectedProduct(item.productId)?.sku && getEditSelectedProduct(item.productId)?.sku !== getEditSelectedProduct(item.productId)?.name" class="text-[11px] font-mono text-slate-500 font-normal ml-1">
                              ({{ getEditSelectedProduct(item.productId)?.sku }})
                            </span>
                          </div>

                          <div class="flex flex-wrap items-center gap-1.5">
                            <span 
                              v-if="!(item as any).isService && !isServiceProduct(getEditSelectedProduct(item.productId))"
                              class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold border shadow-2xs"
                              :class="[
                                Number(getEditSelectedProduct(item.productId)?.stock ?? 0) <= 0 
                                  ? 'bg-rose-50 text-rose-700 border-rose-200' 
                                  : Number(getEditSelectedProduct(item.productId)?.stock ?? 0) < 10 
                                    ? 'bg-amber-50 text-amber-700 border-amber-200' 
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              ]"
                            >
                              <span 
                                class="w-1.5 h-1.5 rounded-full"
                                :class="[
                                  Number(getEditSelectedProduct(item.productId)?.stock ?? 0) <= 0 
                                    ? 'bg-rose-500' 
                                    : Number(getEditSelectedProduct(item.productId)?.stock ?? 0) < 10 
                                      ? 'bg-amber-500' 
                                      : 'bg-emerald-500'
                                ]"
                              ></span>
                              <span>Stock: <strong class="font-bold">{{ getEditSelectedProduct(item.productId)?.stock ?? 0 }}</strong> {{ getEditSelectedProduct(item.productId)?.unit || 'units' }}</span>
                            </span>

                            <span v-if="getEditSelectedProduct(item.productId)?.isBusySynced === false" class="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9px] font-black uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-300 shadow-2xs">
                              <AlertCircle class="w-2.5 h-2.5 text-amber-700 shrink-0" />
                              Not in Busy
                            </span>

                            <span v-if="getEditSelectedProduct(item.productId)?.category?.name" class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-gray-100 text-gray-600 border border-gray-200">
                              {{ getEditSelectedProduct(item.productId)?.category?.name }}
                            </span>

                            <span v-if="getEditSelectedProduct(item.productId)?.unit" class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200 uppercase tracking-wide">
                              {{ getEditSelectedProduct(item.productId)?.unit }}
                            </span>
                          </div>
                        </div>
                      </div>

                      <!-- Numerical Fields: Mobile has 2 columns (Qty & Rate in line 1, Tax & Total in line 2) -->
                      <div class="grid grid-cols-2 md:flex md:items-start gap-3 w-full md:w-auto">
                        <!-- Qty -->
                        <div class="w-full md:w-20 shrink-0">
                        <label class="block text-[10px] uppercase font-bold text-gray-500 mb-1.5">Qty *</label>
                        <input type="number" v-model.number="item.quantity" min="1" required class="w-full border border-gray-300 rounded-lg shadow-xs p-2 bg-white text-sm font-bold focus:ring-[#1b3b5f] focus:border-[#1b3b5f]" />
                      </div>

                      <!-- Unit Price with Sq.ft Sheet Rate Calculator -->
                      <div class="w-full md:w-32 shrink-0">
                        <div class="flex items-center justify-between mb-1.5">
                          <label class="block text-[10px] uppercase font-bold text-gray-500 flex items-center gap-1 truncate">
                            <IndianRupee class="w-3 h-3 text-gray-400 shrink-0" />
                            <span>Rate *</span>
                          </label>
                          <button 
                            type="button" 
                            tabindex="-1"
                            @click="openEditRateCalculator(idx)" 
                            class="text-[9px] bg-[#1b3b5f] hover:bg-[#132c49] text-white font-bold flex items-center gap-1 px-2 py-0.5 rounded shadow-2xs transition-colors cursor-pointer"
                            title="Calculate rate by Sheet Sq.ft (A × B × Rate)"
                          >
                            <Calculator class="w-2.5 h-2.5 text-white" />
                            <span>Sq.ft Calc</span>
                          </button>
                        </div>
                        <div class="relative flex items-center">
                          <IndianRupee class="absolute left-2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
                          <input 
                            type="number" 
                            v-model.number="item.unitPrice" 
                            min="0" 
                            step="0.01" 
                            required 
                            class="w-full pl-6 pr-8 border border-gray-300 rounded-lg shadow-xs p-2 bg-white text-sm font-bold focus:ring-[#1b3b5f] focus:border-[#1b3b5f]" 
                          />
                          <button 
                            type="button"
                            tabindex="-1"
                            @click="openEditRateCalculator(idx)"
                            class="absolute right-1 px-1.5 py-1 bg-[#1b3b5f] hover:bg-[#132c49] text-white rounded-md transition-colors cursor-pointer shadow-2xs"
                            title="Sq.ft Sheet Rate Calculator"
                          >
                            <Calculator class="w-3.5 h-3.5 text-white" />
                          </button>
                        </div>
                      </div>

                      <!-- Tax % -->
                      <div class="w-full md:w-20 shrink-0">
                        <label class="block text-[10px] uppercase font-bold text-gray-500 mb-1.5">Tax %</label>
                        <div class="relative flex items-center">
                          <input type="number" v-model.number="item.taxRate" min="0" max="100" step="0.1" class="w-full pr-5 border border-gray-300 rounded-lg shadow-xs p-2 bg-white text-sm font-bold focus:ring-[#1b3b5f] focus:border-[#1b3b5f] text-right" />
                          <span class="absolute right-1.5 text-xs font-semibold text-gray-400 pointer-events-none">%</span>
                        </div>
                      </div>

                      <!-- Line Total -->
                      <div class="w-full md:w-28 shrink-0">
                        <label class="block text-[10px] uppercase font-bold text-gray-500 mb-1.5 flex items-center justify-between">
                          <span>Total</span>
                          <span v-if="item.isTaxInclusive" class="text-[8px] font-bold text-blue-700 bg-blue-50 px-1 py-0.2 rounded border border-blue-200">INCL</span>
                          <span v-else class="text-[8px] font-bold text-gray-600 bg-gray-100 px-1 py-0.2 rounded border border-gray-200">+TAX</span>
                        </label>
                        <div class="p-2 bg-white text-gray-900 rounded-lg font-bold text-sm border border-gray-200 text-right">
                          {{ formatCurrency(calculateEditItemTotal(item)) }}
                        </div>
                      </div>
                      </div>

                      <!-- Remove -->
                      <button type="button" @click="removeEditItem(idx)" class="p-2 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg shrink-0 transition-colors" title="Remove Item">
                        <Trash2 class="w-4 h-4" />
                      </button>
                    </div>

                    <!-- Item-Level Options & Notes (Identical to Create Order) -->
                    <div class="flex flex-wrap items-center gap-3 sm:gap-4 pt-2.5 border-t border-gray-200/60 text-xs">
                      <!-- Tax Inclusive Toggle -->
                      <label class="flex items-center gap-2 cursor-pointer select-none">
                        <input 
                          type="checkbox" 
                          v-model="item.isTaxInclusive" 
                          @change="onEditTaxInclusiveToggle(item)"
                          class="w-3.5 h-3.5 rounded text-[#1b3b5f] focus:ring-[#1b3b5f]" 
                        />
                        <span class="text-gray-700 font-medium">Tax Inclusive Rate</span>
                        <span v-if="item.isTaxInclusive" class="text-[10px] text-blue-600 font-semibold">(Tax incl.)</span>
                        <span v-else class="text-[10px] text-gray-500">(+{{ item.taxRate ?? 0 }}% Tax)</span>
                      </label>

                      <!-- Last Billed Price Interactive Pill with History Modal Trigger -->
                      <div v-if="editForm.customerId && item.productId" class="flex items-center">
                        <div 
                          v-if="editHistoricalPricesMap[item.productId]" 
                          @click="openEditPriceHistoryModal(item, idx)"
                          class="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg text-xs transition border cursor-pointer hover:shadow-xs select-none"
                          :class="item.applyLastPrice 
                            ? 'bg-emerald-50 text-emerald-900 border-emerald-300 shadow-xs ring-1 ring-emerald-400/30' 
                            : 'bg-amber-50/90 text-amber-900 border-amber-200 hover:bg-amber-100/80'"
                          title="Click to view complete price history for Current Party & All Parties"
                        >
                          <span class="w-1.5 h-1.5 rounded-full shrink-0" :class="item.applyLastPrice ? 'bg-emerald-600' : 'bg-amber-500'"></span>
                          <span v-if="getBilledBreakdown(editHistoricalPricesMap[item.productId])" class="inline-flex items-center gap-1 flex-wrap">
                            <span class="text-gray-500 font-medium">Last Billed:</span>
                            <span class="font-bold text-gray-800 tabular-nums">{{ getBilledBreakdown(editHistoricalPricesMap[item.productId])!.withoutTaxFormatted }}</span>
                            <span class="text-gray-400 font-bold">+</span>
                            <span class="text-gray-600 font-medium tabular-nums" :title="`${getBilledBreakdown(editHistoricalPricesMap[item.productId])!.gstRate}% GST`">GST {{ getBilledBreakdown(editHistoricalPricesMap[item.productId])!.gstAmountFormatted }}</span>
                            <span class="text-gray-400 font-bold">=</span>
                            <strong class="font-black text-gray-950 tabular-nums">{{ getBilledBreakdown(editHistoricalPricesMap[item.productId])!.finalRateFormatted }}</strong>
                            <span v-if="getBilledBreakdown(editHistoricalPricesMap[item.productId])!.daysAgo !== undefined" class="text-[10px] text-gray-400 ml-1">
                              ({{ getBilledBreakdown(editHistoricalPricesMap[item.productId])!.daysAgo }}d ago)
                            </span>
                          </span>

                          <span class="text-[10px] text-sky-700 font-bold hover:underline flex items-center gap-0.5 ml-0.5">
                            <span>History</span>
                            <ChevronRight class="w-3 h-3 text-sky-700" />
                          </span>

                          <button
                            type="button"
                            @click.stop="applyEditHistoricalPrice(item, editHistoricalPricesMap[item.productId])"
                            class="ml-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase transition cursor-pointer select-none"
                            :class="item.applyLastPrice 
                              ? 'bg-emerald-600 text-white shadow-xs' 
                              : 'bg-amber-200 text-amber-900 hover:bg-amber-300'"
                            :title="`Voucher ${editHistoricalPricesMap[item.productId].voucherNo} on ${formatDate(editHistoricalPricesMap[item.productId].voucherDate)}`"
                          >
                            {{ item.applyLastPrice ? '✓ Applied' : 'Apply' }}
                          </button>
                        </div>

                        <div v-else-if="editLoadingPrices[item.productId]" class="text-[11px] text-gray-400 flex items-center gap-1.5 italic">
                          <Loader2 class="w-3 h-3 animate-spin text-gray-400" />
                          <span>Checking price history...</span>
                        </div>

                        <div v-else-if="editHistoricalPricesMap[item.productId] === null" class="text-[11px] text-gray-400 italic">
                          First time ordering this item
                        </div>
                      </div>

                      <!-- Item Notes Input -->
                      <div class="flex-1 min-w-[200px]">
                        <input 
                          type="text" 
                          v-model="item.itemNotes" 
                          placeholder="Optional item note: e.g. 10% rate agreed, custom edge-banding..."
                          class="w-full px-2.5 py-1 text-xs border border-gray-300 rounded-lg bg-white focus:ring-1 focus:ring-[#1b3b5f]"
                        />
                      </div>
                    </div>
                  </div>
                  <div v-if="!editForm.items.length" class="text-sm text-gray-500 text-center py-4 bg-gray-50 rounded-lg border border-dashed border-gray-300">
                    No items added.
                  </div>
                </div>

                <!-- Bottom Add Item Actions (Below last item added in list) -->
                <div v-if="editForm.items.length > 0" class="flex items-center justify-between pt-3 pb-1 flex-wrap gap-2.5 border-t border-gray-100">
                  <div class="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      @click="addEditItem(false)"
                      class="px-3.5 py-2 bg-[#1b3b5f] hover:bg-[#132c49] text-white rounded-xl text-xs font-bold shadow-xs flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
                    >
                      <Plus class="w-3.5 h-3.5" />
                      <span>Add Product</span>
                    </button>
                    <button
                      type="button"
                      @click="addEditItem(true)"
                      class="px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-xl text-xs font-bold shadow-xs flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
                    >
                      <Plus class="w-3.5 h-3.5" />
                      <span>Add Service</span>
                    </button>
                  </div>
                  <span class="text-xs text-gray-500 font-medium">
                    {{ editForm.items.length }} {{ editForm.items.length === 1 ? 'item' : 'items' }} added
                  </span>
                </div>
              </template>
            </div>
          </template>
        </div>

        <!-- Sticky Footer with Save & Total -->
        <div class="px-4 py-3 sm:px-6 sm:py-4 bg-white border-t border-gray-200 flex items-center justify-between shrink-0">
          <button 
            type="button" 
            @click="handleAttemptCancelEdit" 
            class="px-4 py-2 text-xs sm:text-sm font-semibold text-gray-700 hover:bg-gray-100 rounded-lg border border-gray-300 transition-colors"
          >
            Cancel
          </button>
          <div class="flex items-center gap-3">
            <div class="text-right">
              <span class="text-xs text-gray-500 hidden sm:inline">Total: </span>
              <span class="font-bold text-[#1b3b5f] text-sm sm:text-base">{{ formatCurrency(editOrderTotal) }}</span>
            </div>
            <button 
              type="button" 
              @click="saveEdit" 
              :disabled="isSavingEdit"
              class="px-5 py-2 text-xs sm:text-sm font-bold bg-[#1b3b5f] hover:bg-[#132c49] disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg shadow-sm transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <span>{{ isSavingEdit ? 'Saving...' : 'Save Changes' }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>

  <!-- ── Edit Item Sub-Modal (Bottom Sheet on Mobile / Modal on Desktop) ── -->
  <Teleport to="body">
    <div 
      v-if="isEditSubItemModalOpen" 
      data-modal-container 
      class="fixed inset-0 z-[700] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto"
      @click.self="closeEditSubItemModal"
    >
      <div 
        class="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl w-full max-w-lg border border-gray-100 flex flex-col max-h-[92dvh] sm:max-h-[85dvh] overflow-hidden animate-in slide-in-from-bottom duration-200 sm:zoom-in-95"
      >
        <!-- Mobile Grab Handle -->
        <div class="sm:hidden w-full pt-2.5 pb-1 flex justify-center shrink-0">
          <div class="w-10 h-1 bg-gray-300 rounded-full"></div>
        </div>

        <!-- Modal Header -->
        <div class="px-4 sm:px-5 py-3 border-b border-gray-100 flex items-center justify-between shrink-0 bg-white">
          <div class="flex items-center gap-2.5">
            <div class="w-8 h-8 rounded-xl bg-[#1b3b5f]/10 text-[#1b3b5f] flex items-center justify-center border border-[#1b3b5f]/20">
              <Package class="w-4 h-4 text-[#1b3b5f]" />
            </div>
            <div>
              <h3 class="text-sm sm:text-base font-bold text-gray-900 leading-tight">
                {{ editingSubItemIndex !== null ? `Edit Item #${editingSubItemIndex + 1}` : (currentEditSubItem.isService ? 'Add Service to Order' : 'Add Product to Order') }}
              </h3>
              <p class="text-[11px] text-gray-500">
                {{ currentEditSubItem.isService ? 'Select service (Freight, Pressing...), quantity, and rate' : 'Select product, quantity, and pricing' }}
              </p>
            </div>
          </div>
          <button 
            type="button" 
            @click="closeEditSubItemModal"
            aria-label="Close"
            class="w-8 h-8 rounded-full bg-gray-100 text-gray-500 flex items-center justify-center hover:bg-gray-200 transition-colors cursor-pointer text-xs"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <!-- Modal Body (Scrollable) -->
        <div class="p-4 sm:p-5 space-y-4 overflow-y-auto text-xs">
          <!-- 1. Product / Service Field -->
          <div class="space-y-1.5">
            <label class="block text-[10px] uppercase font-bold text-gray-500">
              {{ currentEditSubItem.isService ? 'Service (BUSY Services) *' : 'Product *' }}
            </label>
            <SearchCombobox 
              :modelValue="currentEditSubItem.productId"
              @update:modelValue="val => { currentEditSubItem.productId = val; onEditSubItemProductChange() }"
              @select="onEditSubItemProductChange"
              :options="currentEditSubItem.isService ? serviceProductOptions : productOptions"
              :placeholder="currentEditSubItem.isService ? 'Search service (Freight, Pressing...)...' : 'Search product by SKU, name, brand...'"
              class="w-full"
            />

            <!-- Live Stock Badge right below the product name (hidden for Services) -->
            <div v-if="getEditSelectedProduct(currentEditSubItem.productId)" class="mt-2 flex flex-wrap items-center gap-2">
              <span 
                v-if="!currentEditSubItem.isService && !isServiceProduct(getEditSelectedProduct(currentEditSubItem.productId))"
                class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border shadow-2xs transition-colors"
                :class="[
                  Number(getEditSelectedProduct(currentEditSubItem.productId)?.stock ?? 0) <= 0 
                    ? 'bg-rose-50 text-rose-700 border-rose-200' 
                    : Number(getEditSelectedProduct(currentEditSubItem.productId)?.stock ?? 0) < 10 
                      ? 'bg-amber-50 text-amber-700 border-amber-200' 
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                ]"
              >
                <span 
                  class="w-2 h-2 rounded-full"
                  :class="[
                    Number(getEditSelectedProduct(currentEditSubItem.productId)?.stock ?? 0) <= 0 
                      ? 'bg-rose-500' 
                      : Number(getEditSelectedProduct(currentEditSubItem.productId)?.stock ?? 0) < 10 
                        ? 'bg-amber-500' 
                        : 'bg-emerald-500'
                  ]"
                ></span>
                <span>
                  Stock: <strong class="font-bold">{{ getEditSelectedProduct(currentEditSubItem.productId)?.stock ?? 0 }}</strong> {{ getEditSelectedProduct(currentEditSubItem.productId)?.unit || 'units' }}
                </span>
                <span v-if="Number(getEditSelectedProduct(currentEditSubItem.productId)?.stock ?? 0) <= 0" class="text-[10px] font-bold text-rose-600 uppercase tracking-wide">
                  (Out of Stock)
                </span>
                <span v-else-if="Number(getEditSelectedProduct(currentEditSubItem.productId)?.stock ?? 0) < 10" class="text-[10px] font-bold text-amber-600 uppercase tracking-wide">
                  (Low Stock)
                </span>
              </span>

              <span v-if="getEditSelectedProduct(currentEditSubItem.productId)?.isBusySynced === false" class="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9px] font-black uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-300 shadow-2xs">
                <AlertCircle class="w-2.5 h-2.5 text-amber-700 shrink-0" />
                Not in Busy
              </span>

              <span v-if="getEditSelectedProduct(currentEditSubItem.productId)?.category?.name" class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-gray-100 text-gray-600 border border-gray-200">
                {{ getEditSelectedProduct(currentEditSubItem.productId)?.category?.name }}
              </span>

              <span v-if="getEditSelectedProduct(currentEditSubItem.productId)?.unit" class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200 uppercase tracking-wide">
                {{ getEditSelectedProduct(currentEditSubItem.productId)?.unit }}
              </span>
            </div>
          </div>

          <!-- 2. Quantity & Unit Price Grid -->
          <div class="grid grid-cols-2 gap-3">
            <!-- Quantity Stepper -->
            <div>
              <label class="block text-[10px] uppercase font-bold text-gray-500 mb-1.5">Quantity *</label>
              <div class="flex items-center border border-gray-300 rounded-lg bg-white overflow-hidden shadow-2xs">
                <button 
                  type="button" 
                  @click="currentEditSubItem.quantity = Math.max(1, (currentEditSubItem.quantity || 1) - 1)" 
                  class="w-9 h-9 bg-gray-50 hover:bg-gray-100 font-bold text-gray-700 flex items-center justify-center text-sm active:bg-gray-200 select-none cursor-pointer"
                >-</button>
                <input 
                  type="number" 
                  v-model.number="currentEditSubItem.quantity" 
                  min="1" 
                  required 
                  class="w-full text-center font-bold text-gray-900 text-sm focus:outline-none p-1.5" 
                />
                <button 
                  type="button" 
                  @click="currentEditSubItem.quantity = (currentEditSubItem.quantity || 0) + 1" 
                  class="w-9 h-9 bg-gray-50 hover:bg-gray-100 font-bold text-gray-700 flex items-center justify-center text-sm active:bg-gray-200 select-none cursor-pointer"
                >+</button>
              </div>
            </div>

            <!-- Unit Price (Rate) -->
            <div>
              <div class="flex items-center justify-between mb-1.5">
                <label class="block text-[10px] uppercase font-bold text-gray-500 flex items-center gap-1 truncate">
                  <IndianRupee class="w-3 h-3 text-gray-400 shrink-0" />
                  <span>Rate *</span>
                </label>
                <button 
                  type="button" 
                  tabindex="-1"
                  @click="openEditRateCalculator('submodal')" 
                  class="text-[9px] bg-[#1b3b5f] hover:bg-[#132c49] text-white font-bold flex items-center gap-1 px-2 py-0.5 rounded shadow-2xs transition-colors cursor-pointer"
                  title="Calculate rate by Sheet Sq.ft (A × B × Rate)"
                >
                  <Calculator class="w-2.5 h-2.5 text-white" />
                  <span>Sq.ft Calc</span>
                </button>
              </div>
              <div class="relative flex items-center">
                <IndianRupee class="absolute left-2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
                <input 
                  type="number" 
                  v-model.number="currentEditSubItem.unitPrice" 
                  min="0" 
                  step="0.01" 
                  required 
                  class="w-full pl-6 pr-8 border border-gray-300 rounded-lg shadow-xs p-2 bg-white text-sm font-bold focus:ring-[#1b3b5f] focus:border-[#1b3b5f]" 
                />
                <button 
                  type="button"
                  tabindex="-1"
                  @click="openEditRateCalculator('submodal')"
                  class="absolute right-1 px-1.5 py-1 bg-[#1b3b5f] hover:bg-[#132c49] text-white rounded-md transition-colors cursor-pointer shadow-2xs"
                  title="Sq.ft Sheet Rate Calculator"
                >
                  <Calculator class="w-3.5 h-3.5 text-white" />
                </button>
              </div>
            </div>
          </div>

          <!-- 3. Last Billed Price Interactive Pill -->
          <div v-if="editForm.customerId && currentEditSubItem.productId" class="space-y-1">
            <div 
              v-if="editHistoricalPricesMap[currentEditSubItem.productId]" 
              @click="openEditPriceHistoryModal(currentEditSubItem, 'submodal')"
              class="flex items-center justify-between p-2 rounded-lg text-xs transition border cursor-pointer hover:shadow-xs select-none"
              :class="currentEditSubItem.applyLastPrice 
                ? 'bg-emerald-50 text-emerald-900 border-emerald-300 shadow-xs ring-1 ring-emerald-400/30' 
                : 'bg-amber-50/90 text-amber-900 border-amber-200 hover:bg-amber-100/80'"
            >
              <div class="flex items-center gap-1.5 min-w-0 truncate">
                <span class="w-1.5 h-1.5 rounded-full shrink-0" :class="currentEditSubItem.applyLastPrice ? 'bg-emerald-600' : 'bg-amber-500'"></span>
                <span v-if="getBilledBreakdown(editHistoricalPricesMap[currentEditSubItem.productId])" class="truncate inline-flex items-center gap-1 flex-wrap">
                  <span class="text-gray-500 font-medium">Last Billed:</span>
                  <span class="font-bold text-gray-800 tabular-nums">{{ getBilledBreakdown(editHistoricalPricesMap[currentEditSubItem.productId])!.withoutTaxFormatted }}</span>
                  <span class="text-gray-400 font-bold">+</span>
                  <span class="text-gray-600 font-medium tabular-nums" :title="`${getBilledBreakdown(editHistoricalPricesMap[currentEditSubItem.productId])!.gstRate}% GST`">GST {{ getBilledBreakdown(editHistoricalPricesMap[currentEditSubItem.productId])!.gstAmountFormatted }}</span>
                  <span class="text-gray-400 font-bold">=</span>
                  <strong class="font-black text-gray-950 tabular-nums">{{ getBilledBreakdown(editHistoricalPricesMap[currentEditSubItem.productId])!.finalRateFormatted }}</strong>
                  <span v-if="getBilledBreakdown(editHistoricalPricesMap[currentEditSubItem.productId])!.daysAgo !== undefined" class="text-[10px] text-gray-400 ml-1">
                    ({{ getBilledBreakdown(editHistoricalPricesMap[currentEditSubItem.productId])!.daysAgo }}d ago)
                  </span>
                </span>
                <span class="text-[10px] text-sky-700 font-bold hover:underline flex items-center gap-0.5 ml-1 shrink-0">
                  <span>History</span>
                  <ChevronRight class="w-3 h-3 text-sky-700" />
                </span>
              </div>

              <button
                type="button"
                @click.stop="applyEditSubItemHistoricalPrice(editHistoricalPricesMap[currentEditSubItem.productId])"
                class="ml-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase transition cursor-pointer select-none shrink-0"
                :class="currentEditSubItem.applyLastPrice 
                  ? 'bg-emerald-600 text-white shadow-xs' 
                  : 'bg-amber-200 text-amber-900 hover:bg-amber-300'"
              >
                {{ currentEditSubItem.applyLastPrice ? '✓ Applied' : 'Apply' }}
              </button>
            </div>

            <div v-else-if="editLoadingPrices[currentEditSubItem.productId]" class="text-[11px] text-gray-400 flex items-center gap-1.5 italic">
              <Loader2 class="w-3 h-3 animate-spin text-gray-400" />
              <span>Checking price history...</span>
            </div>

            <div v-else-if="editHistoricalPricesMap[currentEditSubItem.productId] === null" class="text-[11px] text-gray-400 italic">
              First time ordering this item
            </div>
          </div>

          <!-- 4. Tax Inclusive Toggle & Tax Rate % Grid -->
          <div class="grid grid-cols-2 gap-3 pt-1 items-center">
            <div>
              <label class="flex items-center gap-2 cursor-pointer select-none">
                <input 
                  type="checkbox" 
                  v-model="currentEditSubItem.isTaxInclusive" 
                  @change="onEditSubItemTaxInclusiveToggle"
                  class="w-4 h-4 rounded text-[#1b3b5f] focus:ring-[#1b3b5f]" 
                />
                <span class="text-xs font-bold text-gray-800">Tax Inclusive Rate</span>
              </label>
              <p class="text-[10px] text-gray-400 mt-0.5">
                {{ currentEditSubItem.isTaxInclusive ? '(Rate includes GST)' : '(GST added to rate)' }}
              </p>
            </div>

            <div>
              <label class="block text-[10px] uppercase font-bold text-gray-500 mb-1">Tax Rate %</label>
              <div class="relative flex items-center">
                <input 
                  type="number" 
                  v-model.number="currentEditSubItem.taxRate" 
                  min="0" 
                  max="100" 
                  step="0.1" 
                  placeholder="18"
                  class="w-full pr-6 border border-gray-300 rounded-lg shadow-xs p-1.5 bg-white text-sm font-bold focus:ring-[#1b3b5f] focus:border-[#1b3b5f] text-right" 
                />
                <span class="absolute right-2 text-xs font-semibold text-gray-400 pointer-events-none">%</span>
              </div>
            </div>
          </div>

          <!-- 5. Item Notes Input -->
          <div>
            <label class="block text-[10px] uppercase font-bold text-gray-500 mb-1">Item Note (Optional)</label>
            <input 
              type="text" 
              v-model="currentEditSubItem.itemNotes" 
              placeholder="Note (e.g. edge-banding, custom sizes)..."
              class="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-lg bg-white focus:ring-1 focus:ring-[#1b3b5f]"
            />
          </div>

          <!-- 6. Computed Line Total Preview Box -->
          <div class="p-3 bg-gray-50 border border-gray-200 rounded-xl flex items-center justify-between text-xs shadow-2xs">
            <div>
              <span class="text-gray-500 font-semibold">Item Total</span>
              <div class="text-[10px] text-gray-400">
                Rate: {{ formatPriceExact(currentEditSubItem.unitPrice) }} × {{ currentEditSubItem.quantity }}
              </div>
            </div>
            <span class="text-lg font-black text-[#1b3b5f]">
              {{ formatPriceExact(calculateEditItemTotal(currentEditSubItem)) }}
            </span>
          </div>
        </div>

        <!-- Modal Footer Actions -->
        <div class="p-3 sm:p-4 bg-gray-50/80 border-t border-gray-100 flex items-center gap-2 shrink-0">
          <button 
            type="button" 
            @click="saveEditSubItem(true)" 
            class="flex-1 py-2.5 px-3 border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 text-xs font-bold rounded-xl shadow-2xs flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer"
          >
            <Plus class="w-3.5 h-3.5 text-gray-600" />
            <span>Save & Add Another</span>
          </button>
          <button 
            type="button" 
            @click="saveEditSubItem(false)" 
            class="flex-1 py-2.5 px-4 bg-[#1b3b5f] hover:bg-[#132c49] text-white text-xs font-bold rounded-xl shadow-md flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer"
          >
            <Check class="w-3.5 h-3.5 text-white" />
            <span>{{ editingSubItemIndex !== null ? 'Save Changes' : 'Done' }}</span>
          </button>
        </div>
      </div>
    </div>
  </Teleport>

  <!-- Set Customer Delivery Pin Modal -->
    <SetDeliveryPinModal
      :isOpen="isPinModalOpen"
      :customerId="order?.customerId || order?.customer?.id"
      :customerName="order?.customer?.name || 'Customer'"
      :customerCompany="order?.customer?.company"
      :deliveryAddress="order?.deliveryAddress"
      :initialLat="order?.destinationCoords?.lat || order?.customer?.latitude"
      :initialLng="order?.destinationCoords?.lng || order?.customer?.longitude"
      :initialLandmark="order?.destinationCoords?.landmark || order?.customer?.landmark"
      @close="isPinModalOpen = false"
      @saved="(pin) => {
        if (order) {
          order.destinationCoords = pin
          order.hasDestinationPin = !!pin
          if (order.customer) {
            order.customer.latitude = pin ? pin.lat : null
            order.customer.longitude = pin ? pin.lng : null
            order.customer.landmark = pin ? pin.landmark : null
          }
        }
        if (pin) {
          showSaved('Customer delivery pin saved!')
        } else {
          showSaved('Customer delivery pin removed!')
        }
        if (order) {
          notifyChange({ orderId: order.id, action: 'PIN_CHANGED' })
        }
        emit('updated')
      }"
    />

    <!-- Party Vehicle Handover Modal -->
    <PartyVehicleHandoverModal
      :isOpen="isHandoverModalOpen"
      :order="order"
      @close="isHandoverModalOpen = false"
      @handedOver="() => {
        if (order?.id) fetchOrder(order.id);
        emit('updated');
      }"
    />

    <!-- Link Customer Ledger Modal -->
    <LinkCustomerModal
      :isOpen="isLinkModalOpen"
      :order="order"
      @close="isLinkModalOpen = false"
      @linked="handleCustomerLinked"
    />

    <!-- Link Busy Product Modal -->
    <LinkItemModal
      :isOpen="isLinkItemModalOpen"
      :order="order"
      :item="selectedItemForLinking"
      @close="isLinkItemModalOpen = false"
      @linked="handleItemLinked"
    />

    <!-- ── Rate Calculator Modal for Edit Order (A × B × Rate per Sq.ft) ─────────── -->
    <Teleport to="body">
      <div v-if="isEditRateCalcOpen" data-modal-container class="fixed inset-0 z-[850] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
        <div class="bg-white rounded-2xl shadow-2xl w-full max-w-md p-4 sm:p-5 border border-gray-100 space-y-3 animate-in fade-in zoom-in-95 duration-150 max-h-[90dvh] overflow-y-auto">
          <!-- Modal Header -->
          <div class="flex items-center justify-between border-b border-gray-100 pb-2.5">
            <div class="flex items-center gap-2.5">
              <div class="w-8 h-8 rounded-xl bg-[#1b3b5f]/10 text-[#1b3b5f] flex items-center justify-center border border-[#1b3b5f]/20">
                <Calculator class="w-4 h-4 text-[#1b3b5f]" />
              </div>
              <div>
                <h4 class="text-sm sm:text-base font-bold text-gray-900">Sq.ft Sheet Rate Calculator</h4>
                <p class="text-[11px] text-gray-500">Calculate unit rate: Size (A × B) × Sq.ft Rate</p>
              </div>
            </div>
            <button 
              type="button" 
              @click="isEditRateCalcOpen = false" 
              data-modal-close="true"
              aria-label="Close"
              class="text-gray-400 hover:text-gray-600 p-1.5 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
            >
              <X class="w-4 h-4" />
            </button>
          </div>

          <!-- Quick Size Presets -->
          <div v-if="sheetSizesOptions && sheetSizesOptions.length > 0" class="space-y-1">
            <label class="block text-[10px] font-bold text-gray-500 uppercase tracking-wider">Quick Sheet Sizes</label>
            <div class="flex items-center gap-1.5 flex-wrap">
              <button
                v-for="qs in sheetSizesOptions"
                :key="qs.label"
                type="button"
                @click="setEditCalcSize(qs.length, qs.width)"
                class="px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer flex items-center gap-1"
                :class="editCalcLength === qs.length && editCalcWidth === qs.width
                  ? 'bg-[#1b3b5f] text-white border-[#1b3b5f] shadow-xs'
                  : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'"
              >
                <span>{{ qs.label }}</span>
                <span v-if="qs.isDefault" class="text-[9px] opacity-75">★</span>
              </button>
            </div>
          </div>

          <!-- Dimensions & Area (Inline Compact Group) -->
          <div class="p-2.5 sm:p-3 bg-slate-50/90 rounded-xl border border-gray-200/90 space-y-2">
            <div class="flex items-center justify-between">
              <span class="text-[11px] font-bold text-gray-700 uppercase tracking-wider">Sheet Dimensions</span>
            </div>

            <div class="flex items-center gap-2">
              <div class="relative flex-1">
                <input
                  type="number"
                  v-model.number="editCalcLength"
                  min="0.1"
                  step="0.1"
                  class="w-full pl-3 pr-7 py-1.5 border border-gray-300 rounded-lg text-sm font-bold text-gray-900 bg-white shadow-2xs focus:ring-[#1b3b5f] focus:border-[#1b3b5f]"
                  placeholder="Length"
                />
                <span class="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold text-gray-400 pointer-events-none">ft</span>
              </div>

              <span class="text-gray-400 font-bold text-xs shrink-0">×</span>

              <div class="relative flex-1">
                <input
                  type="number"
                  v-model.number="editCalcWidth"
                  min="0.1"
                  step="0.1"
                  class="w-full pl-3 pr-7 py-1.5 border border-gray-300 rounded-lg text-sm font-bold text-gray-900 bg-white shadow-2xs focus:ring-[#1b3b5f] focus:border-[#1b3b5f]"
                  placeholder="Width"
                />
                <span class="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold text-gray-400 pointer-events-none">ft</span>
              </div>
            </div>
          </div>

          <!-- Rate per Sqft Input (No autofocus on mobile) -->
          <div class="space-y-1">
            <label class="block text-[11px] font-bold text-gray-700 uppercase tracking-wider">Rate per Sq.ft (₹) *</label>
            <div class="relative flex items-center">
              <IndianRupee class="absolute left-3 w-4 h-4 text-gray-400 pointer-events-none" />
              <input
                type="number"
                v-model.number="editCalcSqftRate"
                min="0"
                step="0.01"
                class="w-full pl-8 pr-3 py-2 border border-gray-300 rounded-xl text-base font-black text-gray-900 focus:ring-2 focus:ring-[#1b3b5f]/20 focus:border-[#1b3b5f] bg-white shadow-2xs"
                placeholder="e.g. 75.00"
                @keyup.enter="applyEditCalculatedRate"
              />
            </div>
          </div>

          <!-- Live Calculated Preview Box -->
          <div class="p-3 bg-emerald-50/80 border border-emerald-200/90 rounded-xl text-center space-y-0.5">
            <span class="text-[10px] font-bold text-emerald-800 uppercase tracking-wider block">Calculated Total Sheet Rate</span>
            <div class="text-2xl font-black text-[#1b3b5f] tabular-nums">
              ₹{{ editCalcTotalRate.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }}
            </div>
            <p class="text-[10px] text-emerald-700 font-medium">
              {{ editCalcSqftArea }} sq.ft × ₹{{ Number(editCalcSqftRate || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }} / sq.ft
            </p>
          </div>

          <!-- Modal Action Buttons -->
          <div class="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              @click="isEditRateCalcOpen = false"
              data-modal-close="true"
              class="px-3.5 py-1.5 border border-gray-300 text-gray-700 rounded-xl text-xs font-bold hover:bg-gray-50 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              @click="applyEditCalculatedRate"
              :disabled="editCalcTotalRate <= 0"
              class="px-4 py-1.5 bg-[#1b3b5f] hover:bg-[#132c49] text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-sm disabled:opacity-50"
            >
              <Check class="w-3.5 h-3.5" />
              <span>Apply Rate (₹{{ editCalcTotalRate.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }})</span>
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- ── Price History Modal for Edit Order ────────────────────────────────────── -->
    <PriceHistoryModal
      v-model="isEditPriceHistoryOpen"
      :product-id="editPriceHistoryProductId"
      :product-name="editPriceHistoryProductName"
      :product-sku="editPriceHistoryProductSku"
      :customer-id="editForm.customerId"
      :customer-name="selectedEditCustomerName"
      @apply-price="onApplyEditPriceHistory"
    />

    <!-- Create / Edit Fulfillment Batch Modal -->
    <CreateBatchModal
      :is-open="isBatchModalOpen"
      :order-id="batchModalOrderId"
      :mode="batchModalMode"
      :batch-data="batchModalData"
      :parent-order-id="batchModalParentOrderId"
      @close="isBatchModalOpen = false"
      @batch-created="onBatchSuccess"
      @batch-updated="onBatchSuccess"
    />

    <!-- Confirm Discard Edit Order Modal -->
    <ConfirmDiscardModal
      :is-open="isDiscardEditModalOpen"
      title="Discard order modifications?"
      message="You have unsaved changes in this order. If you leave now, all your edits will be discarded."
      badge-text="Edit Order"
      :item-count="editForm.items.length"
      confirm-text="Discard & Exit"
      cancel-text="Keep Editing"
      @confirm="confirmDiscardEdit"
      @cancel="cancelDiscardEdit"
    />

    <!-- Simple Share Slip Fallback Modal (when native file share isn't supported) -->
    <Teleport to="body">
      <div
        v-if="isShareSlipModalOpen"
        class="fixed inset-0 z-[900] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/55 backdrop-blur-xs"
        @click.self="isShareSlipModalOpen = false"
      >
        <div class="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-gray-200 w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden">
          <div class="px-4 py-3 border-b border-gray-200 flex items-center justify-between bg-[#1b3b5f] text-white shrink-0">
            <div class="flex items-center gap-2 min-w-0">
              <Share2 class="w-4 h-4 text-emerald-300 shrink-0" />
              <h3 class="text-sm font-bold truncate">Share Order • {{ order?.orderNumber }}</h3>
            </div>
            <button
              type="button"
              @click="isShareSlipModalOpen = false"
              class="p-1 rounded-lg hover:bg-white/15 transition cursor-pointer"
              title="Close"
            >
              <X class="w-4 h-4" />
            </button>
          </div>

          <div class="p-3.5 overflow-y-auto bg-[#faf8f5] flex-1">
            <img
              v-if="shareSlipDataUrl"
              :src="shareSlipDataUrl"
              :alt="`Order Slip ${order?.orderNumber || ''}`"
              class="w-full h-auto rounded-xl shadow-sm border border-[#e5e2dc]"
            />
          </div>

          <div class="px-4 py-3 border-t border-gray-200 bg-white flex flex-wrap items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              @click="shareOrderAsText"
              class="flex-1 sm:flex-none px-3 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition cursor-pointer flex items-center justify-center gap-1.5"
            >
              <Share2 class="w-3.5 h-3.5" />
              <span>WhatsApp Text</span>
            </button>

            <button
              type="button"
              @click="copySlipImageFromModal"
              class="hidden sm:flex px-3 py-2 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition cursor-pointer items-center gap-1.5"
            >
              <Copy class="w-3.5 h-3.5" />
              <span>Copy Image</span>
            </button>

            <button
              type="button"
              @click="downloadSlipImage"
              class="flex-1 sm:flex-none px-3.5 py-2 text-xs font-bold text-white bg-[#1b3b5f] hover:bg-[#132c49] rounded-lg transition cursor-pointer flex items-center justify-center gap-1.5"
            >
              <Download class="w-3.5 h-3.5" />
              <span>Download Image</span>
            </button>
          </div>
        </div>
      </div>
    </Teleport>
</template>

<style scoped>
.drawer-slide-enter-active .drawer-backdrop,
.drawer-slide-leave-active .drawer-backdrop {
  transition: opacity 200ms ease;
}
.drawer-slide-enter-from .drawer-backdrop,
.drawer-slide-leave-to .drawer-backdrop {
  opacity: 0;
}

.drawer-slide-enter-active .drawer-panel,
.drawer-slide-leave-active .drawer-panel {
  transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
  will-change: transform;
}
.drawer-slide-enter-from .drawer-panel,
.drawer-slide-leave-to .drawer-panel {
  transform: translate3d(100%, 0, 0);
}

.skeleton-shimmer {
  background: linear-gradient(90deg, #eceae4 25%, #f6f4ef 50%, #eceae4 75%);
  background-size: 200% 100%;
  animation: skeletonShimmer 1.25s infinite linear;
}

@keyframes skeletonShimmer {
  0% {
    background-position: 200% 0;
  }
  100% {
    background-position: -200% 0;
  }
}

.content-fade-enter-active {
  transition: opacity 180ms cubic-bezier(0.22, 1, 0.36, 1), transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}
.content-fade-leave-active {
  transition: opacity 90ms ease-out;
}
.content-fade-enter-from {
  opacity: 0;
  transform: translateY(4px);
}
.content-fade-leave-to {
  opacity: 0;
}

.pill-fade-enter-active {
  transition: opacity 180ms cubic-bezier(0.22, 1, 0.36, 1), transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}
.pill-fade-leave-active {
  transition: opacity 90ms ease-out;
}
.pill-fade-enter-from {
  opacity: 0;
  transform: scale(0.96);
}
.pill-fade-leave-to {
  opacity: 0;
}

.batch-accordion {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  transition: grid-template-rows 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease;
}
.batch-accordion.is-open {
  grid-template-rows: 1fr;
  opacity: 1;
}
.batch-accordion-inner {
  overflow: hidden;
  min-height: 0;
}
</style>
