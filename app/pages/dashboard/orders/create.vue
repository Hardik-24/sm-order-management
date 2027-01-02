<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { useRouter, onBeforeRouteLeave } from 'vue-router'
import { ArrowLeft, X, Plus, Trash2, Zap, MapPin, UserCheck, ShieldAlert, Award, FileText, IndianRupee, Truck, Car, AlertCircle, Package, PackageSearch, Loader2, Clock, Crown, Check, Tag, Calculator, ChevronRight, Database, Pencil, ChevronDown, ChevronUp, LayoutList, UserPlus, Table2 } from 'lucide-vue-next'
import { formatCurrency, formatPriceExact, formatDate } from '~/lib/utils'
import CustomSelect from '~/components/ui/CustomSelect.vue'
import SearchCombobox from '~/components/ui/SearchCombobox.vue'
import ConfirmDiscardModal from '~/components/ui/ConfirmDiscardModal.vue'
import QuickOrderModernForm from '~/components/orders/QuickOrderModernForm.vue'
import { useSnackbar } from '~/composables/useSnackbar'
import { useRealtimeSync } from '~/composables/useRealtimeSync'
import { useGsapAnimation } from '~/composables/useGsapAnimation'
import OdometerNumber from '~/components/ui/OdometerNumber.vue'

definePageMeta({ layout: 'dashboard' })

const router = useRouter()
const { user } = useAuth()
const { showSaving, showSaved, hide } = useSnackbar()
const { paymentTermsOptions, sheetSizesOptions } = useMasters()
const { animateModalOpen, initContext } = useGsapAnimation()

const customerBannerRef = ref<HTMLElement | null>(null)
const itemsContainerRef = ref<HTMLElement | null>(null)
const deliveryFieldRef = ref<HTMLElement | null>(null)
const deliveryTextareaRef = ref<HTMLTextAreaElement | null>(null)

// UI Mode State: 'modern' vs 'classic' vs 'table' (Admin-only Excel Grid)
const uiMode = ref<'modern' | 'classic' | 'table'>('classic')
const isAdminUser = computed(() => user.value?.role === 'ADMIN')

onMounted(() => {
  if (typeof window !== 'undefined') {
    const saved = localStorage.getItem('sm_order_form_layout')
    if (saved === 'classic' || saved === 'modern') {
      uiMode.value = saved
    } else if (saved === 'table' && isAdminUser.value) {
      uiMode.value = 'table'
    }
  }
})

watch(isAdminUser, (isAdmin) => {
  if (!isAdmin && uiMode.value === 'table') {
    uiMode.value = 'classic'
  } else if (isAdmin && typeof window !== 'undefined' && localStorage.getItem('sm_order_form_layout') === 'table') {
    uiMode.value = 'table'
  }
})

const setUiMode = (mode: 'modern' | 'classic' | 'table') => {
  if (mode === 'table' && !isAdminUser.value) return
  uiMode.value = mode
  if (typeof window !== 'undefined') {
    localStorage.setItem('sm_order_form_layout', mode)
  }
}

// Auto-Collapsing Logistics (Customer, Transport & Address) in Modern Mode (Starts collapsed by default)
const isLogisticsCollapsed = ref(true)

const onChangeDeliveryAddressClick = () => {
  isLogisticsCollapsed.value = false
  nextTick(() => {
    setTimeout(() => {
      if (deliveryFieldRef.value) {
        deliveryFieldRef.value.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
      if (deliveryTextareaRef.value) {
        deliveryTextareaRef.value.focus()
      }
    }, 100)
  })
}

// Custom Customer State (Not in Busy)
const isCustomCustomer = ref(false)
const customCustomer = ref({
  name: '',
  phone: '',
  city: ''
})

const toggleCustomCustomer = () => {
  isCustomCustomer.value = !isCustomCustomer.value
  if (isCustomCustomer.value) {
    form.value.customerId = ''
    form.value.deliveryAddressId = ''
    if (!form.value.paymentTerms) {
      form.value.paymentTerms = '30 Days'
    }
  } else {
    customCustomer.value = { name: '', phone: '', city: '' }
  }
}

const form = ref({
  customerId: '',
  salesPersonId: '',
  deliveryAddressId: '',
  deliveryAddress: '',
  vehicleMode: 'OUR_FLEET',
  paymentTerms: '',
  poNumber: '',
  requiredDeliveryDate: '',
  notes: '',
  isUrgent: false,
  items: [] as Array<{ 
    productId: string
    productSku?: string
    isCustom?: boolean
    customProductName?: string
    customSku?: string
    quantity: number
    unitPrice: number
    taxRate: number
    isTaxInclusive: boolean
    applyLastPrice: boolean
    itemNotes: string
  }>
})

const canCreateOnBehalf = computed(() => ['ADMIN', 'SUPERVISOR'].includes(user.value?.role || ''))

const { data: customers, pending: pendingCustomers, refresh: refreshCustomers } = useAsyncData(
  'create_order_customers',
  () => fetchWithVersionCache('customers_full', '/api/customers', user.value?.id),
  { lazy: true, server: false, default: () => [] }
)
const { data: products, pending: pendingProducts, refresh: refreshProducts } = useAsyncData(
  'create_order_products',
  () => fetchWithVersionCache('products_all', '/api/products?includeNonTrade=true', user.value?.id),
  { lazy: true, server: false, default: () => [] }
)

onMounted(() => {
  if ((!customers.value || customers.value.length === 0) && !pendingCustomers.value) {
    refreshCustomers()
  }
  if ((!products.value || products.value.length === 0) && !pendingProducts.value) {
    refreshProducts()
  }
})

const isInitialCatalogLoading = computed(() => {
  const noCust = !Array.isArray(customers.value) || customers.value.length === 0
  const noProd = !Array.isArray(products.value) || products.value.length === 0
  return (pendingCustomers.value && noCust) || (pendingProducts.value && noProd)
})
const { data: usersList, execute: fetchUsersList } = useFetch<any[]>('/api/users', {
  immediate: false
})

watch(
  () => user.value,
  (u) => {
    if (u?.id && !form.value.salesPersonId) {
      form.value.salesPersonId = u.id
    }
    if (u && ['ADMIN', 'SUPERVISOR'].includes(u.role) && !usersList.value) {
      fetchUsersList()
    }
  },
  { immediate: true }
)

const salesPersonOptions = computed(() => {
  const list = (usersList.value || []).filter(
    (u: any) => u.isActive !== false && ['SALES', 'SUPERVISOR', 'ADMIN'].includes(u.role)
  )
  // Put SALES first, then SUPERVISOR/ADMIN alphabetically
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
  if (user.value?.id && !opts.some(o => o.value === user.value!.id)) {
    opts.unshift({
      label: user.value.name,
      value: user.value.id,
      subtitle: user.value.role
    })
  }
  return opts
})

const selectedCustomer = computed(() => {
  return (customers.value as any[] || []).find(c => c.id === form.value.customerId)
})

const customerOptions = computed(() => {
  return (customers.value as any[] || []).map(c => {
    const hasDistinctCompany = c.company && c.company.trim().toLowerCase() !== c.name?.trim().toLowerCase()
    const label = hasDistinctCompany ? `${c.name} (${c.company.trim()})` : (c.name || c.company || '')
    return {
      label,
      value: c.id,
      subtitle: c.company && c.company !== c.name ? c.company : '',
      city: c.city ? c.city.trim() : '',
      phone: c.phone || '',
      badge: c.privilegeTier,
      badgeClass: getPrivilegeBadgeStyle(c.privilegeTier || 'BRONZE'),
      isBusySynced: c.isBusySynced
    }
  })
})

const addressOptions = computed(() => {
  if (!selectedCustomer.value?.addresses?.length) {
    if (selectedCustomer.value?.address || selectedCustomer.value?.city) {
      return [{
        label: 'Default Address',
        value: 'default',
        addressLine: [selectedCustomer.value.address, selectedCustomer.value.city, selectedCustomer.value.state].filter(Boolean).join(', ')
      }]
    }
    return []
  }
  return selectedCustomer.value.addresses.map((addr: any) => {
    const cleanLabel = (addr.label || 'Address')
      .replace(/\s*\(Main Showroom\s*\/\s*Billing\)/i, '')
      .replace(/\s*\(Main Showroom\)/i, '')
      .trim()
    return {
      label: `${cleanLabel}${addr.isDefault ? ' (Default)' : ''}`,
      value: addr.id,
      addressLine: [addr.addressLine, addr.city, addr.state, addr.pincode].filter(Boolean).join(', ')
    }
  })
})

const productMap = computed(() => {
  const map: Record<string, any> = {}
  for (const p of (products.value as any[] || [])) {
    map[p.id] = p
  }
  return map
})

const getSelectedProduct = (productId: string) => {
  if (!productId) return null
  return productMap.value[productId] || null
}

const nonTradeCategoryNames = new Set(['GENERAL', 'Services', 'DISPLAY SHOWROOM', 'MACHINE'])

const isServiceProduct = (p: any) =>
  (p?.category?.name || '').trim().toLowerCase() === 'services'

const productOptions = computed(() => {
  return (products.value as any[] || [])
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
  return (products.value as any[] || [])
    .filter(p => p.isBusySynced !== false && isServiceProduct(p))
    .map(p => ({
      label: p.name,
      sku: p.sku,
      value: p.id,
      unit: p.unit || '',
      hsnCode: p.hsnCode || '',
      subtitle: p.category?.name || 'Services',
      isBusySynced: p.isBusySynced
    }))
})

const isFirstOrderForCustomer = computed(() => {
  if (isCustomCustomer.value) return true
  if (!selectedCustomer.value) return false
  const count = selectedCustomer.value.orderCount ?? selectedCustomer.value._count?.orders ?? 0
  return count === 0
})

const normalizePaymentTerms = (val?: string | null): string => {
  const raw = String(val || '').trim()
  if (!raw) return ''
  if (/^net\s+30(\s+days)?$/i.test(raw)) return '30 Days'
  return raw.replace(/^net\s+/i, '')
}

const onCustomerChange = () => {
  const c = selectedCustomer.value
  if (c) {
    const normalizedTerms = normalizePaymentTerms(c.paymentTerms)
    const isFirst = (c.orderCount ?? c._count?.orders ?? 0) === 0
    if (isFirst) {
      // First order for this customer:
      // If customer has a specific custom term set, use it; otherwise leave blank so salesperson selects the party's terms
      form.value.paymentTerms = normalizedTerms && normalizedTerms !== '30 Days' ? normalizedTerms : ''
    } else {
      // Subsequent order: load established master payment terms
      form.value.paymentTerms = normalizedTerms || '30 Days'
    }
    
    // Auto-select default address if available
    if (c.addresses && c.addresses.length > 0) {
      const defaultAddr = c.addresses.find((a: any) => a.isDefault) || c.addresses[0]
      form.value.deliveryAddressId = defaultAddr.id
      form.value.deliveryAddress = [defaultAddr.addressLine, defaultAddr.city, defaultAddr.state, defaultAddr.pincode].filter(Boolean).join(', ')
    } else {
      const fullAddress = [c.address, c.city, c.state].filter(Boolean).join(', ')
      form.value.deliveryAddressId = ''
      form.value.deliveryAddress = `${fullAddress}${c.pincode ? ' - ' + c.pincode : ''}`
    }

    nextTick(() => {
      if (customerBannerRef.value) {
        animateModalOpen(customerBannerRef.value, null, { duration: 0.25 })
      }
    })
  }
}

const onAddressSelect = (addrId: string) => {
  form.value.deliveryAddressId = addrId
  const chosen = addressOptions.value.find((a: any) => a.value === addrId)
  if (chosen) {
    form.value.deliveryAddress = chosen.addressLine
  }
}

// ── Item Modal State (Mobile Bottom Sheet / Desktop Modal) ──────────────────
const isItemModalOpen = ref(false)
const editingItemIndex = ref<number | null>(null) // null = adding new item; number = editing index
const currentItem = ref({
  productId: '',
  productSku: '',
  isCustom: false,
  customProductName: '',
  customSku: '',
  quantity: 1,
  unitPrice: 0,
  taxRate: 18,
  isTaxInclusive: false,
  applyLastPrice: false,
  itemNotes: ''
})

const openAddItemModal = (isCustom = false, isService = false) => {
  editingItemIndex.value = null
  currentItem.value = {
    productId: '',
    productSku: '',
    isCustom,
    isService,
    customProductName: '',
    customSku: '',
    quantity: 1,
    unitPrice: 0,
    taxRate: 18,
    isTaxInclusive: false,
    applyLastPrice: false,
    itemNotes: ''
  }
  isItemModalOpen.value = true
}

const openEditItemModal = (index: number) => {
  if (index < 0 || index >= form.value.items.length) return
  editingItemIndex.value = index
  const src = form.value.items[index]
  currentItem.value = { ...src }
  if (form.value.customerId && src.productId && !src.isCustom) {
    if (historicalPricesMap.value[src.productId] === undefined) {
      fetchHistoricalPrice(form.value.customerId, src.productId)
    }
  }
  isItemModalOpen.value = true
}

const closeItemModal = () => {
  isItemModalOpen.value = false
  editingItemIndex.value = null
}

const addClassicItem = (isCustom = false, isService = false) => {
  form.value.items.push({ 
    productId: '', 
    productSku: '',
    isCustom,
    isService,
    customProductName: '',
    customSku: '',
    quantity: 1, 
    unitPrice: 0,
    taxRate: 18,
    isTaxInclusive: false,
    applyLastPrice: false,
    itemNotes: ''
  })

  nextTick(() => {
    const el = itemsContainerRef.value?.lastElementChild as HTMLElement | null
    if (el) {
      animateModalOpen(el, null, { duration: 0.25 })
      setTimeout(() => {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }, 80)
    }
  })
}

const addItem = (isCustom = false, isService = false) => {
  if (uiMode.value === 'classic') {
    addClassicItem(isCustom, isService)
  } else {
    openAddItemModal(isCustom, isService)
  }
}

const onModalProductChange = () => {
  const item = currentItem.value
  if (item.isCustom) return
  item.applyLastPrice = false
  const p = (products.value as any[])?.find((prod: any) => prod.id === item.productId)
  if (p) {
    item.unitPrice = Number(p.price) || 0
    item.productSku = p.sku || ''
    const dbTaxRate = p.taxRate !== null && p.taxRate !== undefined && !isNaN(Number(p.taxRate))
      ? Number(p.taxRate)
      : 18
    item.taxRate = dbTaxRate

    if (form.value.customerId && item.productId) {
      fetchHistoricalPrice(form.value.customerId, item.productId)
    }
  }
}

const applyModalHistoricalPrice = (hp: any) => {
  if (!hp) return
  if (currentItem.value.isTaxInclusive) {
    currentItem.value.unitPrice = Number(hp.unitPrice)
  } else {
    currentItem.value.unitPrice = Number(hp.basePrice)
  }
  if (hp.taxRate !== undefined && hp.taxRate !== null) {
    currentItem.value.taxRate = Number(hp.taxRate)
  }
  currentItem.value.applyLastPrice = true
}

const onModalTaxInclusiveToggle = () => {
  const hp = historicalPricesMap.value[currentItem.value.productId]
  if (currentItem.value.applyLastPrice && hp) {
    if (currentItem.value.isTaxInclusive) {
      currentItem.value.unitPrice = Number(hp.unitPrice)
    } else {
      currentItem.value.unitPrice = Number(hp.basePrice)
    }
  }
}

const validateCurrentItem = (): boolean => {
  const item = currentItem.value
  if (item.isCustom) {
    if (!item.customProductName || !item.customProductName.trim()) {
      alert('Please enter a product name for the custom item')
      return false
    }
  } else {
    if (!item.productId) {
      alert('Please select a catalog product')
      return false
    }
  }
  if (!item.quantity || item.quantity <= 0) {
    alert('Quantity must be at least 1')
    return false
  }
  return true
}

const saveItemFromModal = (closeAfter = true) => {
  if (!validateCurrentItem()) return false

  const itemToSave = { ...currentItem.value }
  
  if (editingItemIndex.value !== null) {
    form.value.items[editingItemIndex.value] = itemToSave
    showSaved('Item updated successfully')
  } else {
    form.value.items.push(itemToSave)
    showSaved('Item added to order')
  }

  if (closeAfter) {
    isItemModalOpen.value = false
    editingItemIndex.value = null
  } else {
    // Reset for next item while keeping modal open
    editingItemIndex.value = null
    const wasCustom = currentItem.value.isCustom
    currentItem.value = {
      productId: '',
      productSku: '',
      isCustom: wasCustom,
      customProductName: '',
      customSku: '',
      quantity: 1,
      unitPrice: 0,
      taxRate: 18,
      isTaxInclusive: false,
      applyLastPrice: false,
      itemNotes: ''
    }
  }
  return true
}

const removeItem = (index: number) => {
  form.value.items.splice(index, 1)
}

// Historical Prices Lookup
const historicalPricesMap = ref<Record<string, any>>({})
const loadingPrices = ref<Record<string, boolean>>({})

interface BilledBreakdown {
  withoutTax: number
  withoutTaxFormatted: string
  gstRate: number
  gstAmount: number
  gstAmountFormatted: string
  finalRate: number
  finalRateFormatted: string
  voucherNo?: string
  daysAgo?: number
}

const getBilledBreakdown = (hp: any): BilledBreakdown | null => {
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

const fetchHistoricalPrice = async (customerId: string, productId: string) => {
  if (!customerId || !productId) return
  loadingPrices.value[productId] = true
  try {
    const res = await $fetch<any>(`/api/customers/${customerId}/last-prices`, {
      method: 'POST',
      body: { productIds: [productId] }
    })
    if (res.prices && res.prices[productId]) {
      historicalPricesMap.value[productId] = res.prices[productId]
    } else {
      historicalPricesMap.value[productId] = null
    }
  } catch (err) {
    console.error('Failed to fetch historical price:', err)
  } finally {
    loadingPrices.value[productId] = false
  }
}

const fetchHistoricalPricesForList = async (customerId: string, productIds: string[]) => {
  const missing = productIds.filter(pId => pId && historicalPricesMap.value[pId] === undefined)
  if (!customerId || missing.length === 0) return
  for (const id of missing) {
    loadingPrices.value[id] = true
  }
  try {
    const res = await $fetch<any>(`/api/customers/${customerId}/last-prices`, {
      method: 'POST',
      body: { productIds: missing }
    })
    if (res.prices) {
      for (const pId of missing) {
        historicalPricesMap.value[pId] = res.prices[pId] || null
      }
    }
  } catch (err) {
    console.error('Failed to fetch historical prices list:', err)
  } finally {
    for (const id of missing) {
      loadingPrices.value[id] = false
    }
  }
}

// Watch customer selection to load price history for all current items
watch(() => form.value.customerId, (newCustId) => {
  historicalPricesMap.value = {}
  if (newCustId) {
    const pIds = form.value.items.map(it => it.productId).filter(Boolean)
    if (pIds.length > 0) {
      fetchHistoricalPricesForList(newCustId, pIds)
    }
  }
})

const onProductChange = (index: number) => {
  const item = form.value.items[index]
  if (item.isCustom) return
  item.applyLastPrice = false
  const p = (products.value as any[])?.find((p: any) => p.id === item.productId)
  if (p) {
    item.unitPrice = Number(p.price) || 0
    item.productSku = p.sku || ''
    // Pre-fill taxRate from the product in DB (if available); default to 18%
    const dbTaxRate = p.taxRate !== null && p.taxRate !== undefined && !isNaN(Number(p.taxRate))
      ? Number(p.taxRate)
      : 18
    item.taxRate = dbTaxRate

    // Fetch historical price if customer is selected
    if (form.value.customerId && item.productId) {
      fetchHistoricalPrice(form.value.customerId, item.productId)
    }
  }
}

const applyHistoricalPrice = (item: any, hp: any) => {
  if (!hp) return
  // If the user's row is currently tax inclusive: apply unitPrice (which includes tax)
  // If user row is tax exclusive: apply basePrice (which excludes tax)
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

const onTaxInclusiveToggle = (item: any) => {
  const hp = historicalPricesMap.value[item.productId]
  if (item.applyLastPrice && hp) {
    if (item.isTaxInclusive) {
      item.unitPrice = Number(hp.unitPrice)
    } else {
      item.unitPrice = Number(hp.basePrice)
    }
  }
}

// ── Price History Modal State ────────────────────────────────────────────────
const isPriceHistoryOpen = ref(false)
const priceHistoryTargetIndex = ref<number | null>(null)
const priceHistoryProductId = ref<string | null>(null)
const priceHistoryProductName = ref<string>('')
const priceHistoryProductSku = ref<string>('')

const openPriceHistoryModal = (item: any, idx: number | 'modal') => {
  if (item.isCustom || !item.productId) return
  priceHistoryTargetIndex.value = idx === 'modal' ? -1 : idx
  priceHistoryProductId.value = item.productId
  const p = (products.value as any[])?.find((prod: any) => prod.id === item.productId)
  priceHistoryProductName.value = p?.name || item.name || 'Product'
  priceHistoryProductSku.value = p?.sku || ''
  isPriceHistoryOpen.value = true
}

const onApplyPriceHistory = (data: { rate: number; isTaxInclusive?: boolean; voucherNo?: string }) => {
  if (priceHistoryTargetIndex.value === -1) {
    currentItem.value.unitPrice = data.rate
    if (data.isTaxInclusive !== undefined) {
      currentItem.value.isTaxInclusive = data.isTaxInclusive
    }
    currentItem.value.applyLastPrice = true
    showSaved(`Applied historical rate ₹${data.rate.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`)
  } else if (priceHistoryTargetIndex.value !== null && form.value.items[priceHistoryTargetIndex.value]) {
    const item = form.value.items[priceHistoryTargetIndex.value]
    item.unitPrice = data.rate
    if (data.isTaxInclusive !== undefined) {
      item.isTaxInclusive = data.isTaxInclusive
    }
    item.applyLastPrice = true
    showSaved(`Applied historical rate ₹${data.rate.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`)
  }
}

const calculateItemTotals = (item: { quantity: number; unitPrice: number; taxRate?: number; isTaxInclusive?: boolean }) => {
  const qty = Number(item.quantity || 0)
  const rate = Number(item.unitPrice || 0)
  const taxPct = Number(item.taxRate ?? 0)
  const isInc = Boolean(item.isTaxInclusive)

  if (isInc) {
    // When rate includes tax: Total = qty * rate
    // Taxable base = Total / (1 + taxPct / 100)
    // Tax amount = Total - Taxable base
    const total = qty * rate
    const taxable = taxPct > 0 ? (total / (1 + (taxPct / 100))) : total
    const taxAmount = total - taxable
    return {
      taxable: Number(taxable.toFixed(2)),
      taxAmount: Number(taxAmount.toFixed(2)),
      total: Number(total.toFixed(2))
    }
  } else {
    // When rate is exclusive of tax: Taxable base = qty * rate
    // Tax amount = Taxable base * (taxPct / 100)
    // Total = Taxable base + Tax amount
    const taxable = qty * rate
    const taxAmount = taxable * (taxPct / 100)
    const total = taxable + taxAmount
    return {
      taxable: Number(taxable.toFixed(2)),
      taxAmount: Number(taxAmount.toFixed(2)),
      total: Number(total.toFixed(2))
    }
  }
}

// ── Rate Calculator State (A × B × Rate per sq.ft) ──────────────────────────
const isRateCalcOpen = ref(false)
const calcItemIndex = ref<number | null>(null)
const calcLength = ref<number>(8)
const calcWidth = ref<number>(4)
const calcSqftRate = ref<number>(0)

const setCalcSize = (l: number, w: number) => {
  calcLength.value = l
  calcWidth.value = w
}

const calcSqftArea = computed(() => {
  const l = Number(calcLength.value || 0)
  const w = Number(calcWidth.value || 0)
  return Number((l * w).toFixed(3))
})

const calcTotalRate = computed(() => {
  const area = calcSqftArea.value
  const rate = Number(calcSqftRate.value || 0)
  return Number((area * rate).toFixed(2))
})

const openRateCalculator = (target: number | 'modal') => {
  const defaultSize = sheetSizesOptions.value.find(s => s.isDefault) || sheetSizesOptions.value[0]
  calcLength.value = defaultSize?.length || 8
  calcWidth.value = defaultSize?.width || 4
  const currentArea = calcLength.value * calcWidth.value

  if (target === 'modal') {
    calcItemIndex.value = -1
    if (currentItem.value && currentItem.value.unitPrice > 0) {
      calcSqftRate.value = currentArea > 0 ? Number((currentItem.value.unitPrice / currentArea).toFixed(2)) : 0
    } else {
      calcSqftRate.value = 0
    }
  } else {
    calcItemIndex.value = target
    const it = form.value.items[target]
    if (it && it.unitPrice > 0) {
      calcSqftRate.value = currentArea > 0 ? Number((it.unitPrice / currentArea).toFixed(2)) : 0
    } else {
      calcSqftRate.value = 0
    }
  }
  isRateCalcOpen.value = true
}

const applyCalculatedRate = () => {
  if (calcItemIndex.value === -1) {
    currentItem.value.unitPrice = calcTotalRate.value
    showSaved(`Applied rate ₹${calcTotalRate.value.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`)
  } else if (calcItemIndex.value !== null && form.value.items[calcItemIndex.value]) {
    form.value.items[calcItemIndex.value].unitPrice = calcTotalRate.value
    showSaved(`Applied rate ₹${calcTotalRate.value.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`)
  }
  isRateCalcOpen.value = false
}

const orderSummary = computed(() => {
  let subtotal = 0
  let totalTax = 0
  let grandTotal = 0

  for (const item of form.value.items) {
    const res = calculateItemTotals(item)
    subtotal += res.taxable
    totalTax += res.taxAmount
    grandTotal += res.total
  }

  return {
    subtotal: Number(subtotal.toFixed(2)),
    totalTax: Number(totalTax.toFixed(2)),
    grandTotal: Number(grandTotal.toFixed(2))
  }
})

const totalAmount = computed(() => {
  return orderSummary.value.grandTotal
})

const isSubmitting = ref(false)

const submitOrder = async () => {
  if (isSubmitting.value) return
  if (isCustomCustomer.value) {
    if (!customCustomer.value.name.trim()) {
      alert('Please enter a custom customer / party name')
      return
    }
    // Neither phone number nor place/city is required; fallback delivery address gracefully
    if (!form.value.deliveryAddress?.trim()) {
      form.value.deliveryAddress = customCustomer.value.city?.trim() || 'Address to be verified'
    }
  } else {
    if (!form.value.customerId) {
      alert('Please select a customer')
      return
    }
  }

  if (!form.value.paymentTerms) {
    alert('Please select payment terms for this order')
    return
  }
  if (!form.value.items.length) {
    alert('Please add at least one product')
    return
  }

  for (let i = 0; i < form.value.items.length; i++) {
    const item = form.value.items[i]
    if (item.isCustom) {
      if (!item.customProductName || !item.customProductName.trim()) {
        alert(`Please enter a product name for custom item #${i + 1}`)
        return
      }
    } else {
      if (!item.productId) {
        alert(`Please select a catalog product for item #${i + 1}`)
        return
      }
    }
    if (!item.quantity || item.quantity <= 0) {
      alert(`Quantity for item #${i + 1} must be at least 1`)
      return
    }
  }

  isSubmitting.value = true
  showSaving()
  try {
    const payload = {
      ...form.value,
      isCustomCustomer: isCustomCustomer.value,
      customCustomer: isCustomCustomer.value ? customCustomer.value : undefined
    }

    const res = await $fetch<any>('/api/orders', {
      method: 'POST',
      body: payload
    })
    const { notifyChange } = useRealtimeSync()
    notifyChange({ orderId: res?.id, action: 'ORDER_CREATED' })
    isOrderSubmitted.value = true
    showSaved('Order created successfully')
    router.push('/dashboard/orders')
  } catch (err: any) {
    console.error(err)
    isSubmitting.value = false
    showSaved(err.data?.message || 'Failed to create order')
  }
}

const getPrivilegeColor = (tier: string) => {
  switch ((tier || '').toUpperCase()) {
    case 'PLATINUM': return 'bg-purple-100 text-purple-900 border-purple-300'
    case 'GOLD': return 'bg-amber-100 text-amber-900 border-amber-300'
    case 'SILVER': return 'bg-slate-100 text-slate-800 border-slate-300'
    default: return 'bg-orange-100 text-orange-900 border-orange-200'
  }
}

const getPrivilegeBadgeStyle = (tier: string) => {
  switch ((tier || '').toUpperCase()) {
    case 'PLATINUM': return 'bg-purple-50 text-purple-800 border-purple-300'
    case 'GOLD': return 'bg-amber-50 text-amber-800 border-amber-300'
    case 'SILVER': return 'bg-slate-50 text-slate-800 border-slate-300'
    default: return 'bg-orange-50 text-orange-800 border-orange-200'
  }
}

const getCustomerInitials = (name: string) => {
  if (!name) return 'C'
  const clean = name.replace(/[()[\]{}]/g, ' ').replace(/\s+/g, ' ').trim()
  const words = clean.split(/\s+/)
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return (words[0][0] + words[words.length - 1][0]).toUpperCase()
}

// ── UNSAVED CHANGES GUARD ──────────────────────────────────────────────
const isOrderSubmitted = ref(false)
const showDiscardModal = ref(false)
const isDiscardConfirmed = ref(false)
let pendingNavigationTarget: any = null

const hasUnsavedChanges = computed(() => {
  if (isOrderSubmitted.value) return false
  const hasItems = form.value.items && form.value.items.length > 0
  const hasCustomer = !!form.value.customerId || !!customCustomer.value.name.trim()
  const hasNotes = !!form.value.notes?.trim()
  return hasItems || hasCustomer || hasNotes
})

onBeforeRouteLeave((to, from, next) => {
  if (uiMode.value === 'modern') {
    next()
    return
  }
  if (isDiscardConfirmed.value || !hasUnsavedChanges.value) {
    next()
    return
  }
  pendingNavigationTarget = to
  showDiscardModal.value = true
  next(false)
})

const handleManualBack = (target = '/dashboard/orders') => {
  if (hasUnsavedChanges.value) {
    pendingNavigationTarget = target
    showDiscardModal.value = true
  } else {
    router.push(target)
  }
}

const handleConfirmDiscard = () => {
  showDiscardModal.value = false
  isDiscardConfirmed.value = true
  nextTick(() => {
    if (pendingNavigationTarget) {
      router.push(pendingNavigationTarget)
    } else {
      router.push('/dashboard/orders')
    }
  })
}

const handleCancelDiscard = () => {
  showDiscardModal.value = false
  pendingNavigationTarget = null
}

const handleBeforeUnload = (e: BeforeUnloadEvent) => {
  if (uiMode.value === 'modern') return
  if (hasUnsavedChanges.value && !isDiscardConfirmed.value) {
    e.preventDefault()
    e.returnValue = ''
  }
}

onMounted(() => {
  window.addEventListener('beforeunload', handleBeforeUnload)
})

onUnmounted(() => {
  window.removeEventListener('beforeunload', handleBeforeUnload)
})
</script>

<template>
  <div class="mx-auto space-y-3.5 sm:space-y-6 md:space-y-8 pb-32 sm:pb-12" :class="uiMode === 'table' ? 'max-w-6xl' : 'max-w-4xl'">
    <!-- Top UI Mode Bar (Above Headers & Form) -->
    <div class="flex items-center justify-end">
      <div class="inline-flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200 text-xs font-bold shadow-2xs select-none">
        <button
          type="button"
          @click="setUiMode('modern')"
          class="px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all cursor-pointer"
          :class="uiMode === 'modern' ? 'bg-[#1b3b5f] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'"
          title="Modern View (Comboboxes + Item sheet)"
        >
          <Zap class="w-3.5 h-3.5" :class="uiMode === 'modern' ? 'text-amber-300 fill-amber-300' : 'text-slate-400'" />
          <span>Modern UI</span>
        </button>
        <button
          type="button"
          @click="setUiMode('classic')"
          class="px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all cursor-pointer"
          :class="uiMode === 'classic' ? 'bg-[#1b3b5f] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'"
          title="Classic View (Traditional inline rows)"
        >
          <LayoutList class="w-3.5 h-3.5" :class="uiMode === 'classic' ? 'text-white' : 'text-slate-400'" />
          <span>Classic UI</span>
        </button>
        <button
          v-if="isAdminUser"
          type="button"
          @click="setUiMode('table')"
          class="px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all cursor-pointer"
          :class="uiMode === 'table' ? 'bg-[#1b3b5f] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'"
          title="Admin Excel Table View"
        >
          <Table2 class="w-3.5 h-3.5" :class="uiMode === 'table' ? 'text-white' : 'text-slate-400'" />
          <span>Table UI</span>
        </button>
      </div>
    </div>

    <QuickOrderModernForm v-if="uiMode === 'modern'" />

    <!-- ── ADMIN-ONLY EXCEL TABLE UI ───────────────────────────────────────── -->
    <template v-else-if="uiMode === 'table' && isAdminUser">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2 min-w-0">
          <button
            type="button"
            @click="handleManualBack('/dashboard/orders')"
            class="w-8 h-8 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 flex items-center justify-center text-slate-600 transition-colors shrink-0 cursor-pointer"
            title="Back to Orders"
          >
            <ArrowLeft class="w-4 h-4" />
          </button>
          <h1 class="text-sm font-bold tracking-tight text-[#1b3b5f] truncate">Create Order</h1>
          <span class="px-1.5 py-0.5 rounded bg-[#1b3b5f]/10 text-[#1b3b5f] text-[10px] font-bold uppercase shrink-0">Admin</span>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            @click="handleManualBack('/dashboard/orders')"
            class="px-2.5 sm:px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            @click="submitOrder"
            :disabled="isSubmitting || !form.items.length"
            class="px-3 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#1b3b5f] text-white hover:bg-[#152e4a] disabled:opacity-50 disabled:cursor-not-allowed transition shadow-xs cursor-pointer"
          >
            {{ isSubmitting ? 'Saving...' : 'Submit Order' }}
          </button>
        </div>
      </div>

      <div v-if="isInitialCatalogLoading" class="bg-white rounded-xl border border-slate-300 p-10 flex flex-col items-center justify-center min-h-[40vh] text-center space-y-2">
        <Loader2 class="w-6 h-6 animate-spin text-[#1b3b5f]" />
        <div class="text-xs font-semibold text-slate-700">Loading customers &amp; products...</div>
      </div>

      <form v-else @submit.prevent="submitOrder" class="-mx-1.5 sm:mx-0 space-y-3 text-xs">
        <!-- Table 1: Customer & Order Details (1 col on mobile, 2 cols on desktop) -->
        <div class="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs text-[13px] divide-y divide-slate-200">
          <!-- Row 1: Customer Name (+ Custom toggle) -->
          <div class="flex items-stretch">
            <span class="w-[90px] sm:w-32 px-2.5 sm:px-3 py-2.5 text-[11px] sm:text-xs font-semibold uppercase tracking-wide text-slate-600 bg-slate-100 border-r border-slate-200 shrink-0 flex items-center whitespace-nowrap">
              Customer<span class="text-rose-600 ml-0.5">*</span>
            </span>
            <div v-if="!isCustomCustomer" class="flex-1 min-w-0 flex items-center gap-1.5">
              <SearchCombobox
                :modelValue="form.customerId"
                @update:modelValue="val => { form.customerId = val; onCustomerChange() }"
                @select="onCustomerChange"
                :options="customerOptions"
                :placeholder="pendingCustomers && !customerOptions.length ? 'Loading...' : 'Search customer...'"
                :tableCell="true"
                tableCellTextClass="text-[13px] font-medium"
                class="flex-1 min-w-0"
              />
              <span
                v-if="selectedCustomer"
                class="hidden sm:inline-block mr-1.5 px-1.5 py-0.5 rounded text-xs font-semibold border shrink-0"
                :class="getPrivilegeBadgeStyle(selectedCustomer.privilegeTier || 'BRONZE')"
              >
                {{ selectedCustomer.privilegeTier || 'BRONZE' }}
              </span>
            </div>
            <div v-else class="flex-1 min-w-0 flex items-center bg-amber-50/40">
              <input
                type="text"
                v-model="customCustomer.name"
                required
                placeholder="Custom party name..."
                class="w-full min-w-0 px-2.5 sm:px-3 py-2.5 bg-transparent text-[13px] font-semibold text-slate-900 focus:outline-none"
              />
              <span class="hidden sm:inline-block mr-2 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 text-xs font-semibold shrink-0 whitespace-nowrap">
                Not in Busy
              </span>
            </div>
            <button
              type="button"
              @click="toggleCustomCustomer"
              class="px-2.5 sm:px-3 py-2.5 border-l border-slate-200 text-xs font-semibold text-amber-700 hover:bg-amber-50 transition cursor-pointer shrink-0 whitespace-nowrap"
            >
              {{ isCustomCustomer ? 'DB' : 'Custom' }}
            </button>
          </div>

          <!-- Row 2: Address (3 cols: Header | Editable Address | Saved Address Selector) -->
          <div class="flex items-stretch">
            <span class="w-[90px] sm:w-32 px-2.5 sm:px-3 py-2 text-[11px] sm:text-xs font-semibold uppercase tracking-wide text-slate-600 bg-slate-100 border-r border-slate-200 shrink-0 flex items-center whitespace-nowrap">
              Address
            </span>
            <textarea
              rows="2"
              v-model="form.deliveryAddress"
              :required="!isCustomCustomer"
              placeholder="Delivery address, site or landmark..."
              class="flex-1 min-w-0 px-2.5 sm:px-3 py-2 bg-transparent text-[13px] leading-snug text-slate-900 resize-none focus:outline-none focus:bg-[#1b3b5f]/5 focus:ring-1 focus:ring-inset focus:ring-[#1b3b5f]"
            ></textarea>
            <div v-if="!isCustomCustomer && addressOptions.length" class="w-24 sm:w-32 border-l border-slate-200 bg-slate-50/70 shrink-0 flex items-center">
              <CustomSelect
                :modelValue="form.deliveryAddressId"
                @update:modelValue="onAddressSelect"
                :options="addressOptions"
                :compact="true"
                placeholder="Addr..."
                triggerClass="!border-0 !rounded-none !ring-0 px-2 py-2 text-xs font-medium text-[#1b3b5f] bg-transparent hover:bg-[#1b3b5f]/5"
                class="w-full"
              />
            </div>
          </div>

          <!-- Row 3: Salesperson & Dispatch Mode (1 col on mobile, 2 cols on desktop) -->
          <div class="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
            <div class="flex items-stretch min-w-0">
              <span class="w-[90px] sm:w-32 px-2.5 sm:px-3 py-2.5 text-[11px] sm:text-xs font-semibold uppercase tracking-wide text-slate-600 bg-slate-100 border-r border-slate-200 shrink-0 flex items-center whitespace-nowrap">
                Salesperson
              </span>
              <div class="flex-1 min-w-0 flex items-center">
                <CustomSelect
                  v-if="canCreateOnBehalf"
                  :modelValue="form.salesPersonId || user?.id || ''"
                  @update:modelValue="val => form.salesPersonId = val || user?.id || ''"
                  :options="salesPersonOptions"
                  :compact="true"
                  placeholder="Select..."
                  triggerClass="!border-0 !rounded-none !ring-0 px-2.5 py-2.5 text-[13px] text-slate-900 bg-transparent hover:bg-[#1b3b5f]/5"
                  class="flex-1 min-w-0"
                />
                <span v-else class="px-2.5 sm:px-3 py-2.5 text-[13px] text-slate-800 truncate">{{ user?.name || '—' }}</span>
                <span
                  v-if="canCreateOnBehalf && form.salesPersonId && form.salesPersonId !== user?.id"
                  class="hidden sm:inline-block mr-1.5 px-1.5 py-0.5 rounded bg-[#1b3b5f]/10 text-[#1b3b5f] text-[10px] font-semibold shrink-0 whitespace-nowrap"
                >
                  On Behalf
                </span>
              </div>
            </div>
            <div class="flex items-stretch min-w-0">
              <span class="w-[90px] sm:w-32 px-2.5 sm:px-3 py-2.5 text-[11px] sm:text-xs font-semibold uppercase tracking-wide text-slate-600 bg-slate-100 border-r border-slate-200 shrink-0 flex items-center whitespace-nowrap">
                Dispatch
              </span>
              <div class="flex-1 min-w-0">
                <CustomSelect
                  :modelValue="form.vehicleMode"
                  @update:modelValue="val => form.vehicleMode = val"
                  :options="[
                    { value: 'OUR_FLEET', label: 'Our Vehicle' },
                    { value: 'PARTY_VEHICLE', label: 'Party Pickup' },
                    { value: 'THIRD_PARTY', label: '3rd Party' }
                  ]"
                  :compact="true"
                  placeholder="Mode..."
                  triggerClass="!border-0 !rounded-none !ring-0 px-2.5 py-2.5 text-[13px] text-slate-900 bg-transparent hover:bg-[#1b3b5f]/5"
                  class="w-full"
                />
              </div>
            </div>
          </div>

          <!-- Row 4: Payment Terms & Required Date (1 col on mobile, 2 cols on desktop) -->
          <div class="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
            <div class="flex items-stretch min-w-0">
              <span class="w-[90px] sm:w-32 px-2.5 sm:px-3 py-2.5 text-[11px] sm:text-xs font-semibold uppercase tracking-wide text-slate-600 bg-slate-100 border-r border-slate-200 shrink-0 flex items-center whitespace-nowrap">
                Terms<span class="text-rose-600 ml-0.5">*</span>
              </span>
              <div class="flex-1 min-w-0">
                <CustomSelect
                  :modelValue="form.paymentTerms"
                  @update:modelValue="val => form.paymentTerms = val"
                  :options="paymentTermsOptions"
                  :compact="true"
                  placeholder="Select..."
                  triggerClass="!border-0 !rounded-none !ring-0 px-2.5 py-2.5 text-[13px] text-slate-900 bg-transparent hover:bg-[#1b3b5f]/5"
                  class="w-full"
                />
              </div>
            </div>
            <div class="flex items-stretch min-w-0">
              <span class="w-[90px] sm:w-32 px-2.5 sm:px-3 py-2.5 text-[11px] sm:text-xs font-semibold uppercase tracking-wide text-slate-600 bg-slate-100 border-r border-slate-200 shrink-0 flex items-center whitespace-nowrap">
                Req. Date
              </span>
              <input
                type="date"
                v-model="form.requiredDeliveryDate"
                class="w-full min-w-0 px-2.5 py-2.5 bg-transparent text-[13px] text-slate-900 tabular-nums focus:outline-none focus:bg-[#1b3b5f]/5 focus:ring-1 focus:ring-inset focus:ring-[#1b3b5f]"
              />
            </div>
          </div>

          <!-- Row 5: PO Number & Urgent Checkbox (1 col on mobile, 2 cols on desktop) -->
          <div class="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
            <div class="flex items-stretch min-w-0">
              <span class="w-[90px] sm:w-32 px-2.5 sm:px-3 py-2.5 text-[11px] sm:text-xs font-semibold uppercase tracking-wide text-slate-600 bg-slate-100 border-r border-slate-200 shrink-0 flex items-center whitespace-nowrap">
                PO #
              </span>
              <input
                type="text"
                v-model="form.poNumber"
                placeholder="Optional..."
                class="w-full min-w-0 px-2.5 py-2.5 bg-transparent text-[13px] text-slate-900 focus:outline-none focus:bg-[#1b3b5f]/5 focus:ring-1 focus:ring-inset focus:ring-[#1b3b5f]"
              />
            </div>
            <div class="flex items-stretch min-w-0">
              <span class="w-[90px] sm:w-32 px-2.5 sm:px-3 py-2.5 text-[11px] sm:text-xs font-semibold uppercase tracking-wide text-slate-600 bg-slate-100 border-r border-slate-200 shrink-0 flex items-center whitespace-nowrap">
                Priority
              </span>
              <label class="flex-1 flex items-center gap-2 px-2.5 py-2.5 cursor-pointer select-none hover:bg-rose-50/40 whitespace-nowrap">
                <input type="checkbox" v-model="form.isUrgent" class="w-4 h-4 accent-rose-600 cursor-pointer shrink-0" />
                <span class="text-[13px] font-semibold text-rose-700">Urgent</span>
              </label>
            </div>
          </div>

          <!-- Row 6: Full-Width Order Note -->
          <div class="flex items-stretch">
            <span class="w-[90px] sm:w-32 px-2.5 sm:px-3 py-2.5 text-[11px] sm:text-xs font-semibold uppercase tracking-wide text-slate-600 bg-slate-100 border-r border-slate-200 shrink-0 flex items-center whitespace-nowrap">
              Order Note
            </span>
            <input
              type="text"
              v-model="form.notes"
              placeholder="Gate timing, site contact, dispatch instructions..."
              class="w-full min-w-0 px-2.5 sm:px-3 py-2.5 bg-transparent text-[13px] text-slate-900 focus:outline-none focus:bg-[#1b3b5f]/5 focus:ring-1 focus:ring-inset focus:ring-[#1b3b5f]"
            />
          </div>
        </div>

        <!-- Table 2: Order Items (Horizontally Scrollable Excel Grid) -->
        <div class="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
          <div class="w-full overflow-x-auto">
            <table class="w-full text-left border-collapse min-w-[980px] text-xs">
              <thead>
                <tr class="bg-[#1b3b5f] text-white text-[11px] font-semibold uppercase tracking-wide border-b border-[#152e4a]">
                  <th class="py-2 px-2 text-right border-r border-white/15 w-9">#</th>
                  <th class="py-2 px-2.5 text-left border-r border-white/15 min-w-[300px]">Product Name &amp; SKU</th>
                  <th class="py-2 px-2 text-right border-r border-white/15 min-w-[76px]">Stock</th>
                  <th class="py-2 px-2 text-right border-r border-white/15 min-w-[68px]">Tax %</th>
                  <th class="py-2 px-2 text-right border-r border-white/15 min-w-[76px]">Qty</th>
                  <th class="py-2 px-2 text-right border-r border-white/15 min-w-[144px]">Rate (₹)</th>
                  <th class="py-2 px-1.5 text-center border-r border-white/15 min-w-[48px]">Incl.</th>
                  <th class="py-2 px-2.5 text-right border-r border-white/15 min-w-[106px]">Total (₹)</th>
                  <th class="py-2 px-1.5 text-center w-10">Del</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-200 text-xs bg-white">
                <tr
                  v-for="(item, idx) in form.items"
                  :key="'tbl-row-' + idx"
                  :class="idx % 2 === 1 ? 'bg-slate-50/50' : 'bg-white'"
                  class="hover:bg-[#1b3b5f]/[0.03] transition-colors"
                >
                  <td class="py-2 px-2 text-right tabular-nums text-slate-500 border-r border-slate-200 align-top">
                    {{ idx + 1 }}
                  </td>
                  <td class="p-0 border-r border-slate-200 min-w-[300px] align-top">
                    <!-- Custom Item -->
                    <div v-if="item.isCustom" class="flex flex-col">
                      <div class="flex items-center">
                        <input
                          type="text"
                          v-model="item.customProductName"
                          required
                          placeholder="Enter custom item name..."
                          class="flex-1 min-w-0 bg-amber-50/50 px-2 py-2 text-xs font-medium text-slate-900 focus:outline-none focus:ring-1 focus:ring-inset focus:ring-[#1b3b5f]"
                        />
                        <button
                          type="button"
                          @click="item.isCustom = false; item.productId = ''"
                          class="shrink-0 px-2 py-2 text-[11px] font-semibold text-[#1b3b5f] hover:underline cursor-pointer border-l border-slate-200"
                        >
                          Catalog
                        </button>
                      </div>
                      <div class="flex items-center gap-1.5 px-2 pb-1 text-[11px] border-t border-slate-100">
                        <input
                          type="text"
                          v-model="item.customSku"
                          placeholder="SKU (optional)"
                          class="w-28 bg-transparent py-0.5 text-[11px] text-slate-600 focus:outline-none"
                        />
                        <span class="px-1 py-0.2 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-semibold whitespace-nowrap">Not in Busy</span>
                        <input
                          type="text"
                          v-model="item.itemNotes"
                          placeholder="+ Note..."
                          class="flex-1 min-w-0 bg-transparent py-0.5 text-[11px] text-slate-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    <!-- Catalog / Service Item (Row 1: Product Name, Row 2: Notes) -->
                    <div v-else class="flex flex-col divide-y divide-slate-100">
                      <SearchCombobox
                        :modelValue="item.productId"
                        @update:modelValue="val => { item.productId = val; onProductChange(idx) }"
                        :options="item.isService ? serviceProductOptions : productOptions"
                        :placeholder="pendingProducts && !productOptions.length ? 'Loading...' : (item.isService ? 'Search service...' : 'Search product...')"
                        :tableCell="true"
                        class="w-full"
                      />
                      <div class="flex items-center gap-1.5 px-2 py-1">
                        <span
                          v-if="getSelectedProduct(item.productId)?.sku && getSelectedProduct(item.productId)?.sku !== getSelectedProduct(item.productId)?.name"
                          class="text-[11px] font-mono text-slate-500 shrink-0"
                        >{{ getSelectedProduct(item.productId)?.sku }}</span>
                        <span
                          v-if="getSelectedProduct(item.productId)?.isBusySynced === false"
                          class="px-1 py-0.2 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-semibold shrink-0"
                        >Not in Busy</span>
                        <span
                          v-if="item.isService || isServiceProduct(getSelectedProduct(item.productId))"
                          class="px-1 py-0.2 rounded bg-[#1b3b5f]/10 text-[#1b3b5f] text-[10px] font-semibold shrink-0"
                        >Service</span>
                        <input
                          type="text"
                          v-model="item.itemNotes"
                          placeholder="+ Note..."
                          class="flex-1 min-w-0 bg-transparent text-[11px] text-slate-500 placeholder:text-slate-400 focus:outline-none"
                        />
                      </div>
                    </div>
                  </td>

                  <!-- Stock -->
                  <td class="py-2 px-2 text-right font-semibold tabular-nums border-r border-slate-200 align-top whitespace-nowrap">
                    <span v-if="item.isCustom" class="text-amber-700">Custom</span>
                    <span v-else-if="item.isService || (getSelectedProduct(item.productId) && isServiceProduct(getSelectedProduct(item.productId)))" class="text-[#1b3b5f]">Service</span>
                    <span
                      v-else-if="getSelectedProduct(item.productId)"
                      :class="(getSelectedProduct(item.productId)?.stock || 0) > 20 ? 'text-emerald-700' : (getSelectedProduct(item.productId)?.stock || 0) > 0 ? 'text-amber-700' : 'text-rose-600'"
                    >
                      {{ getSelectedProduct(item.productId)?.stock ?? 0 }} pcs
                    </span>
                    <span v-else class="text-slate-400">—</span>
                  </td>

                  <!-- Tax % -->
                  <td class="p-0 border-r border-slate-200 align-top min-w-[68px]">
                    <input
                      type="number"
                      v-model.number="item.taxRate"
                      min="0"
                      max="100"
                      step="0.1"
                      class="excel-num-input w-full box-border px-2 py-2 text-right text-xs text-slate-900 bg-transparent tabular-nums focus:outline-none focus:bg-[#1b3b5f]/5 focus:ring-1 focus:ring-inset focus:ring-[#1b3b5f]"
                    />
                  </td>

                  <!-- Qty -->
                  <td class="p-0 border-r border-slate-200 align-top min-w-[76px]">
                    <input
                      type="number"
                      v-model.number="item.quantity"
                      min="1"
                      required
                      class="excel-num-input w-full box-border px-2 py-2 text-right text-xs text-slate-900 bg-transparent tabular-nums font-medium focus:outline-none focus:bg-[#1b3b5f]/5 focus:ring-1 focus:ring-inset focus:ring-[#1b3b5f]"
                    />
                  </td>

                  <!-- Rate + Calc + Exc/Inc + Last Price -->
                  <td class="p-0 border-r border-slate-200 align-top min-w-[144px]">
                    <div class="flex flex-col">
                      <div class="flex items-center">
                        <button
                          type="button"
                          tabindex="-1"
                          @click="openRateCalculator(idx)"
                          title="Sq.ft Sheet Rate Calculator"
                          class="ml-1.5 px-1.5 py-0.5 rounded bg-[#1b3b5f]/10 hover:bg-[#1b3b5f] text-[#1b3b5f] hover:text-white text-[11px] font-semibold transition cursor-pointer shrink-0"
                        >
                          Calc
                        </button>
                        <input
                          type="number"
                          v-model.number="item.unitPrice"
                          min="0"
                          step="0.01"
                          required
                          class="excel-num-input w-full min-w-0 box-border px-2 py-2 text-right text-xs text-slate-900 bg-transparent tabular-nums focus:outline-none focus:bg-[#1b3b5f]/5 focus:ring-1 focus:ring-inset focus:ring-[#1b3b5f]"
                        />
                      </div>
                      <div class="px-2 pb-1 flex items-center justify-between gap-1 text-[10px]">
                        <span
                          class="px-1 py-0.2 rounded font-semibold uppercase"
                          :class="item.isTaxInclusive ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-600 border border-slate-200'"
                        >
                          {{ item.isTaxInclusive ? 'Inc' : 'Exc' }}
                        </span>
                        <div v-if="!item.isCustom && item.productId && historicalPricesMap[item.productId] && getBilledBreakdown(historicalPricesMap[item.productId])" class="flex items-center gap-1">
                          <button
                            type="button"
                            @click="openPriceHistoryModal(item, idx)"
                            class="text-[11px] text-sky-700 hover:underline tabular-nums cursor-pointer"
                            title="View price history"
                          >
                            Last: {{ getBilledBreakdown(historicalPricesMap[item.productId])!.finalRateFormatted }}
                          </button>
                          <button
                            type="button"
                            @click.stop="applyHistoricalPrice(item, historicalPricesMap[item.productId])"
                            class="px-1 py-0.2 rounded text-[10px] font-semibold cursor-pointer"
                            :class="item.applyLastPrice ? 'bg-emerald-600 text-white' : 'bg-amber-100 text-amber-800 hover:bg-amber-200'"
                          >
                            {{ item.applyLastPrice ? '✓' : 'Apply' }}
                          </button>
                        </div>
                      </div>
                    </div>
                  </td>

                  <!-- Tax Inclusive -->
                  <td class="py-2 px-1.5 text-center border-r border-slate-200 align-top">
                    <input type="checkbox" v-model="item.isTaxInclusive" class="w-3.5 h-3.5 accent-[#1b3b5f] cursor-pointer mt-0.5" />
                  </td>

                  <!-- Line Total -->
                  <td class="py-2 px-2.5 text-right text-xs font-semibold tabular-nums text-slate-900 border-r border-slate-200 align-top whitespace-nowrap">
                    {{ formatCurrency(calculateItemTotals(item).total) }}
                  </td>

                  <!-- Delete -->
                  <td class="py-2 px-1.5 text-center align-top">
                    <button
                      type="button"
                      @click="removeItem(idx)"
                      class="px-1.5 py-0.5 rounded text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Remove Row"
                    >✕</button>
                  </td>
                </tr>

                <tr v-if="!form.items.length">
                  <td colspan="9" class="py-6 px-4 text-left sm:text-center text-xs text-slate-400">
                    No items added yet. Tap <strong>+ Add Row</strong> below.
                  </td>
                </tr>
              </tbody>
              <tfoot v-if="form.items.length" class="bg-slate-50 border-t border-slate-300 text-xs tabular-nums">
                <tr>
                  <td colspan="4" class="py-2 px-3 text-right font-semibold uppercase tracking-wide text-slate-600 border-r border-slate-200">
                    {{ form.items.length }} {{ form.items.length === 1 ? 'ITEM' : 'ITEMS' }} • TOTALS
                  </td>
                  <td class="py-2 px-2 text-right font-bold text-slate-900 border-r border-slate-200">
                    {{ form.items.reduce((s, i) => s + (Number(i.quantity) || 0), 0) }}
                  </td>
                  <td colspan="2" class="py-2 px-2.5 text-right text-slate-600 border-r border-slate-200 whitespace-nowrap">
                    Subtotal: <strong class="text-slate-900">{{ formatCurrency(orderSummary.subtotal) }}</strong> • Tax: <strong class="text-slate-900">{{ formatCurrency(orderSummary.totalTax) }}</strong>
                  </td>
                  <td class="py-2 px-2.5 text-right font-bold text-[#1b3b5f] border-r border-slate-200 whitespace-nowrap">
                    {{ formatCurrency(orderSummary.grandTotal) }}
                  </td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>

          <!-- Non-Scrolling Bottom Bar (Always 100% visible on Mobile & Desktop) -->
          <div class="px-3 py-2 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              @click="addClassicItem(false, false)"
              class="px-2.5 py-1 rounded-md text-xs font-semibold border border-[#1b3b5f] text-[#1b3b5f] bg-white hover:bg-[#1b3b5f]/5 transition cursor-pointer"
            >
              + Add Row
            </button>
            <button
              type="button"
              @click="addClassicItem(false, true)"
              class="px-2.5 py-1 rounded-md text-xs font-semibold border border-slate-300 text-slate-700 bg-white hover:bg-slate-100 transition cursor-pointer"
            >
              + Service
            </button>
            <button
              type="button"
              @click="addClassicItem(true, false)"
              class="px-2.5 py-1 rounded-md text-xs font-semibold border border-amber-300 text-amber-800 bg-amber-50/70 hover:bg-amber-100 transition cursor-pointer"
            >
              + Custom
            </button>
          </div>
        </div>
      </form>
    </template>

    <template v-else>
    <!-- Mobile Top Header -->
    <div class="sm:hidden flex items-center justify-between bg-white p-3 rounded-2xl border border-slate-200/90 shadow-2xs gap-2">
      <div class="flex items-center gap-2 min-w-0">
        <button
          type="button"
          @click="handleManualBack('/dashboard/orders')"
          class="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 transition-colors shrink-0 cursor-pointer"
          title="Back to Orders"
        >
          <ArrowLeft class="w-4 h-4" />
        </button>
        <div class="min-w-0">
          <div class="flex items-center gap-1.5">
            <h1 class="text-sm font-black text-slate-900 leading-tight">Create Order</h1>
            <span class="px-1.5 py-0.2 rounded text-[9px] font-bold bg-slate-100 text-slate-600 font-mono">#Draft</span>
          </div>
          <p class="text-[10px] text-slate-400 truncate">Customer, items & delivery</p>
        </div>
      </div>

      <label class="flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold border cursor-pointer select-none transition-all shadow-2xs shrink-0"
        :class="form.isUrgent ? 'bg-rose-50 border-rose-300 text-rose-700' : 'bg-slate-50 border-slate-200 text-slate-600'"
      >
        <input type="checkbox" v-model="form.isUrgent" class="sr-only" />
        <Zap class="w-3 h-3" :class="form.isUrgent ? 'text-rose-600 fill-rose-600' : 'text-slate-400'" />
        <span>Urgent</span>
      </label>
    </div>

    <!-- Desktop Header -->
    <div class="hidden sm:flex sm:items-center justify-between gap-4 mb-6 sm:mb-8">
      <div>
        <h1 class="text-2xl font-bold text-gray-900 tracking-tight flex items-center gap-2">
          <span>Create New Order</span>
          <span class="text-xs px-2.5 py-0.5 rounded-full font-bold bg-[#1b3b5f]/10 text-[#1b3b5f]">Draft</span>
        </h1>
        <p class="text-xs text-gray-500 mt-1">Capture customer requirements, choose delivery destinations, and specify rates.</p>
      </div>
      
      <div class="flex items-center gap-3">
        <!-- Urgent Order Toggle Header -->
        <label class="flex items-center gap-2.5 sm:gap-3 px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl border cursor-pointer select-none transition-all shadow-xs self-start sm:self-auto shrink-0"
          :class="form.isUrgent ? 'bg-rose-50 border-rose-300 text-rose-700 shadow-rose-100' : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'"
        >
          <input type="checkbox" v-model="form.isUrgent" class="w-4 h-4 text-rose-600 rounded focus:ring-rose-500" />
          <div class="flex items-center gap-1.5 font-bold text-xs uppercase tracking-wider">
            <Zap class="w-4 h-4 text-rose-600" />
            <span>Urgent Order</span>
          </div>
        </label>
      </div>
    </div>

    <div v-if="isInitialCatalogLoading" class="bg-white rounded-2xl border border-slate-200/90 p-10 flex flex-col items-center justify-center min-h-[45vh] text-center space-y-3 shadow-2xs">
      <div class="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-200/70 flex items-center justify-center">
        <Loader2 class="w-6 h-6 animate-spin text-[#1b3b5f]" />
      </div>
      <div>
        <div class="text-sm font-bold text-slate-900">Loading customers & products...</div>
        <div class="text-xs text-slate-500 mt-0.5">Please wait a moment before searching</div>
      </div>
    </div>

    <form v-else @submit.prevent="submitOrder" class="space-y-3.5 sm:space-y-6">
      
      <!-- ── Section 1: Customer Profile & Order Info ────────────────────── -->
      <div
        class="bg-white p-4 sm:p-6 rounded-2xl border border-gray-200 shadow-sm space-y-4 animate-in fade-in duration-150"
      >
        <div class="border-b border-gray-100 pb-2 mb-4 flex items-center justify-between">
          <h3 class="text-sm font-bold text-gray-900 uppercase tracking-wider">
            Customer & Delivery Details
          </h3>
        </div>
        
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
          <!-- Customer Picker / Custom Customer Entry -->
          <div class="md:col-span-2">
            <div class="flex items-center justify-between mb-2">
              <label class="block text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap shrink-0">Customer *</label>
              <button 
                type="button"
                @click="toggleCustomCustomer"
                class="text-xs font-bold text-[#1b3b5f] hover:text-[#132c49] flex items-center gap-1 hover:underline cursor-pointer"
              >
                <component :is="isCustomCustomer ? Database : Plus" class="w-3.5 h-3.5 text-[#1b3b5f]" />
                <span>{{ isCustomCustomer ? 'Choose from Database' : 'Custom Customer (Not in Busy)' }}</span>
              </button>
            </div>

            <!-- Mode A: Database Customer Picker -->
            <div v-if="!isCustomCustomer">
              <SearchCombobox 
                :modelValue="form.customerId"
                @update:modelValue="val => { form.customerId = val; onCustomerChange() }"
                @select="onCustomerChange"
                :options="customerOptions"
                :placeholder="pendingCustomers && !customerOptions.length ? 'Loading customers...' : 'Search customers by name, company, city, phone...'"
                class="w-full"
              />

              <!-- Selected Customer Info Banner (Enhanced & Mobile-Optimized) -->
              <div v-if="selectedCustomer" ref="customerBannerRef" class="mt-3.5 bg-gradient-to-r from-slate-50 via-white to-sky-50/20 rounded-2xl border border-gray-200 shadow-2xs transition-all overflow-hidden">
                <!-- Mobile Compact Card -->
                <div class="sm:hidden p-3">
                  <div class="flex items-center gap-2.5 min-w-0">
                    <div class="w-9 h-9 rounded-xl bg-[#1b3b5f] text-white flex items-center justify-center font-black text-xs shadow-xs shrink-0 tracking-wider">
                      {{ getCustomerInitials(selectedCustomer.name) }}
                    </div>
                    <div class="min-w-0 flex-1">
                      <div class="flex items-center gap-1.5 flex-wrap">
                        <h4 class="text-xs font-black text-gray-900 truncate">
                          {{ selectedCustomer.name }}
                        </h4>
                        <span 
                          class="px-1.5 py-0.2 rounded font-extrabold text-[9px] uppercase tracking-wider border shadow-2xs"
                          :class="getPrivilegeBadgeStyle(selectedCustomer.privilegeTier || 'BRONZE')"
                        >
                          {{ selectedCustomer.privilegeTier || 'BRONZE' }}
                        </span>
                        <span v-if="selectedCustomer.isPriorityClient" class="px-1.5 py-0.2 rounded font-extrabold text-[9px] uppercase tracking-wider bg-amber-500 text-white shadow-2xs">
                          Priority
                        </span>
                      </div>
                      <p class="text-[10px] text-gray-500 truncate mt-0.5">
                        <span v-if="selectedCustomer.city">{{ selectedCustomer.city }}</span>
                        <span v-if="selectedCustomer.city && selectedCustomer.phone"> • </span>
                        <span v-if="selectedCustomer.phone" class="font-mono">{{ selectedCustomer.phone }}</span>
                        <span v-if="selectedCustomer.company && selectedCustomer.company !== selectedCustomer.name"> • {{ selectedCustomer.company }}</span>
                      </p>
                    </div>
                  </div>
                </div>

                <!-- Desktop Full Banner -->
                <div class="hidden sm:block p-4 sm:p-5">
                  <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <!-- Left: Avatar, Name, Company, Code, & Badges -->
                    <div class="flex items-start sm:items-center gap-3 sm:gap-3.5 min-w-0">
                      <div class="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-[#1b3b5f] text-white flex items-center justify-center font-black text-sm sm:text-base shadow-xs shrink-0 tracking-wider">
                        {{ getCustomerInitials(selectedCustomer.name) }}
                      </div>
                      <div class="min-w-0 flex-1">
                        <div class="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                          <h4 class="text-sm sm:text-base font-extrabold text-gray-900 tracking-tight leading-snug">
                            {{ selectedCustomer.name }}
                          </h4>
                          <div class="flex items-center gap-1.5 flex-wrap">
                            <span 
                              class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg font-extrabold text-[10px] uppercase tracking-wider border shadow-2xs"
                              :class="getPrivilegeBadgeStyle(selectedCustomer.privilegeTier || 'BRONZE')"
                            >
                              <Award class="w-3 h-3" />
                              <span>{{ selectedCustomer.privilegeTier || 'BRONZE' }}</span>
                            </span>

                            <span v-if="selectedCustomer.isPriorityClient" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg font-extrabold text-[10px] uppercase tracking-wider bg-gradient-to-r from-amber-500 to-amber-600 text-white shadow-xs">
                              <Crown class="w-3 h-3" />
                              <span>Priority</span>
                            </span>

                            <span v-if="selectedCustomer.customerCode" class="px-1.5 py-0.2 rounded text-[10px] font-mono font-bold bg-gray-100 text-gray-600 border border-gray-200">
                              {{ selectedCustomer.customerCode }}
                            </span>
                          </div>
                        </div>

                        <div class="flex items-center gap-2 text-xs text-gray-500 font-medium mt-1 flex-wrap">
                          <span v-if="selectedCustomer.company && selectedCustomer.company !== selectedCustomer.name" class="text-gray-700 font-semibold">{{ selectedCustomer.company }}</span>
                          <span v-if="selectedCustomer.company && selectedCustomer.company !== selectedCustomer.name && (selectedCustomer.city || selectedCustomer.phone)">•</span>
                          <span v-if="selectedCustomer.city" class="flex items-center gap-1 text-gray-600">
                            <MapPin class="w-3 h-3 text-gray-400 shrink-0" />
                            {{ selectedCustomer.city }}
                          </span>
                          <span v-if="selectedCustomer.phone" class="text-gray-500 font-mono">{{ selectedCustomer.phone }}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <!-- Bottom Meta Row: Account Manager -->
                  <div v-if="selectedCustomer.customerManager" class="mt-2.5 pt-2.5 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div class="flex items-center gap-1.5 text-gray-600 bg-white px-2.5 py-1 rounded-lg border border-gray-200 shadow-2xs text-[11px]">
                      <UserCheck class="w-3.5 h-3.5 text-[#1b3b5f]" />
                      <span>Account Manager: <strong class="text-gray-900 font-bold">{{ selectedCustomer.customerManager.name }}</strong></span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Mode B: Custom Customer Input (Not in Busy) -->
            <div v-else class="p-4 sm:p-5 bg-amber-50/60 border border-amber-200/90 rounded-2xl space-y-3.5 shadow-2xs">
              <div class="flex items-center justify-between">
                <span class="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider bg-amber-100 text-amber-900 px-2.5 py-1 rounded-lg border border-amber-300 shadow-2xs">
                  <AlertCircle class="w-3.5 h-3.5 text-amber-700" />
                  <span>Custom Customer &bull; Not in Busy</span>
                </span>
                <button 
                  type="button" 
                  @click="toggleCustomCustomer" 
                  class="text-xs font-bold text-gray-500 hover:text-gray-800 hover:underline cursor-pointer"
                >
                  Cancel
                </button>
              </div>

              <div>
                <label class="block text-xs font-bold text-gray-700 mb-1">Customer / Party Name *</label>
                <input 
                  type="text" 
                  v-model="customCustomer.name" 
                  required
                  placeholder="e.g. Royal Interiors / Rajesh Patel" 
                  class="w-full border border-amber-300 rounded-lg p-2.5 bg-white text-sm font-bold text-gray-900 focus:ring-amber-500 focus:border-amber-500 shadow-2xs"
                />
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-bold text-gray-700 mb-1 flex items-center justify-between">
                    <span>Phone Number</span>
                    <span class="text-gray-400 font-normal text-[11px]">(Optional)</span>
                  </label>
                  <input 
                    type="tel" 
                    v-model="customCustomer.phone" 
                    placeholder="e.g. 9876543210" 
                    class="w-full border border-gray-300 rounded-lg p-2.5 bg-white text-sm font-medium text-gray-900 focus:ring-[#1b3b5f] focus:border-[#1b3b5f]"
                  />
                </div>
                <div>
                  <label class="block text-xs font-bold text-gray-700 mb-1 flex items-center justify-between">
                    <span>Place / City</span>
                    <span class="text-gray-400 font-normal text-[11px]">(Optional)</span>
                  </label>
                  <input 
                    type="text" 
                    v-model="customCustomer.city" 
                    placeholder="e.g. Mysuru / Bengaluru" 
                    class="w-full border border-gray-300 rounded-lg p-2.5 bg-white text-sm font-medium text-gray-900 focus:ring-[#1b3b5f] focus:border-[#1b3b5f]"
                  />
                </div>
              </div>

              <p class="text-[11px] text-amber-800 leading-relaxed font-medium">
                💡 Creates a provisional customer record tagged with <strong>Not in Busy</strong>. The order can be processed and tracked immediately; billing staff will link it to an official Busy customer ledger before generating the invoice.
              </p>
            </div>
          </div>
          
          <!-- Placed By (Searchable dropdown for Admin/Supervisor; locked on desktop for other roles) -->
          <div :class="canCreateOnBehalf ? 'block' : 'hidden md:block'">
            <label class="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
              Order Created By
              <span v-if="canCreateOnBehalf && form.salesPersonId && form.salesPersonId !== user?.id" class="ml-1 text-[10px] font-semibold text-[#1b3b5f] normal-case">(On Behalf)</span>
            </label>
            <SearchCombobox
              v-if="canCreateOnBehalf"
              :modelValue="form.salesPersonId || user?.id || ''"
              @update:modelValue="val => form.salesPersonId = val || user?.id || ''"
              :options="salesPersonOptions"
              placeholder="Search salesperson..."
            />
            <input v-else :value="user?.name || 'Unknown'" disabled class="w-full text-sm border border-gray-200 bg-gray-50 rounded-lg p-2.5 text-gray-500 cursor-not-allowed" />
          </div>
          
          <!-- Payment Terms -->
          <div>
            <div class="flex items-center justify-between mb-2">
              <label class="block text-xs font-bold text-gray-500 uppercase tracking-wider">Payment Terms *</label>
              <span v-if="isFirstOrderForCustomer" class="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                ★ 1st Order (Saves as Customer Default)
              </span>
              <span v-else-if="selectedCustomer && selectedCustomer.paymentTerms" class="text-[10px] text-gray-400">
                Profile Default: <strong class="text-gray-700">{{ selectedCustomer.paymentTerms }}</strong>
              </span>
            </div>
            <CustomSelect 
              :modelValue="form.paymentTerms"
              @update:modelValue="val => form.paymentTerms = val"
              :options="paymentTermsOptions"
              placeholder="Select Terms"
              class="w-full"
            />
            <p v-if="isFirstOrderForCustomer" class="text-[11px] text-amber-700 mt-1.5 flex items-center gap-1 font-medium">
              💡 First order for this customer: the chosen terms will be saved to their master profile.
            </p>
            <p v-else-if="selectedCustomer && form.paymentTerms && form.paymentTerms !== selectedCustomer.paymentTerms" class="text-[11px] text-sky-700 mt-1.5 flex items-center gap-1 font-medium">
              ℹ Tweak for this order only — customer profile default remains "{{ selectedCustomer.paymentTerms }}".
            </p>
          </div>

          <!-- Optional PO # -->
          <div>
            <label class="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">
              Purchase Order (PO #) <span class="text-[10px] font-normal normal-case text-gray-400">(Optional)</span>
            </label>
            <input
              v-model="form.poNumber"
              type="text"
              placeholder="e.g. PO/STK/26-27/2888"
              class="w-full px-3.5 py-2.5 text-sm bg-white border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1b3b5f]/20 focus:border-[#1b3b5f]"
            />
          </div>

          <!-- Optional Required Delivery Date -->
          <div>
            <label class="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">
              Required Delivery Date <span class="text-[10px] font-normal normal-case text-gray-400">(Optional)</span>
            </label>
            <input
              v-model="form.requiredDeliveryDate"
              type="date"
              class="w-full px-3.5 py-2.5 text-sm bg-white border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1b3b5f]/20 focus:border-[#1b3b5f] cursor-pointer"
            />
          </div>

          <!-- Transport / Vehicle Selection Mode -->
          <div class="md:col-span-2">
            <label class="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
              Transport & Delivery Vehicle *
            </label>

            <!-- Mobile Segmented Selector (Ultra-clean, saves 250px) -->
            <div class="md:hidden grid grid-cols-3 gap-1.5 p-1 bg-gray-100 rounded-xl border border-gray-200 text-xs select-none">
              <button
                type="button"
                @click="form.vehicleMode = 'OUR_FLEET'"
                class="py-2.5 px-1 rounded-lg font-bold text-center flex flex-col items-center justify-center gap-1 transition-all cursor-pointer"
                :class="form.vehicleMode === 'OUR_FLEET'
                  ? 'bg-[#1b3b5f] text-white shadow-xs'
                  : 'text-gray-600 hover:text-gray-900 hover:bg-white/60'"
              >
                <Truck class="w-4 h-4" />
                <span class="text-[10px] leading-tight">Our Fleet</span>
              </button>
              <button
                type="button"
                @click="form.vehicleMode = 'PARTY_VEHICLE'"
                class="py-2.5 px-1 rounded-lg font-bold text-center flex flex-col items-center justify-center gap-1 transition-all cursor-pointer"
                :class="form.vehicleMode === 'PARTY_VEHICLE'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-gray-600 hover:text-gray-900 hover:bg-white/60'"
              >
                <Car class="w-4 h-4" />
                <span class="text-[10px] leading-tight">Party Vehicle</span>
              </button>
              <button
                type="button"
                @click="form.vehicleMode = 'THIRD_PARTY'"
                class="py-2.5 px-1 rounded-lg font-bold text-center flex flex-col items-center justify-center gap-1 transition-all cursor-pointer"
                :class="form.vehicleMode === 'THIRD_PARTY'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-gray-600 hover:text-gray-900 hover:bg-white/60'"
              >
                <Package class="w-4 h-4" />
                <span class="text-[10px] leading-tight">Third Party</span>
              </button>
            </div>

            <!-- Desktop 3-Card Grid -->
            <div class="hidden md:grid md:grid-cols-3 gap-3">
              <!-- Option 1: Our Fleet -->
              <div
                @click="form.vehicleMode = 'OUR_FLEET'"
                class="p-4 rounded-xl border-2 cursor-pointer transition-all flex items-start gap-3 select-none"
                :class="form.vehicleMode === 'OUR_FLEET'
                  ? 'border-[#1b3b5f] bg-emerald-50/50 shadow-xs ring-1 ring-[#1b3b5f]/20'
                  : 'border-gray-200 bg-white hover:border-gray-300 text-gray-600'"
              >
                <div
                  class="p-2.5 rounded-lg shrink-0 mt-0.5 transition-colors"
                  :class="form.vehicleMode === 'OUR_FLEET' ? 'bg-[#1b3b5f] text-white shadow-xs' : 'bg-gray-100 text-gray-500'"
                >
                  <Truck class="w-4 h-4" />
                </div>
                <div class="flex-1 min-w-0">
                  <div class="flex items-center justify-between">
                    <span class="text-xs font-bold text-gray-900">Our Vehicle (Fleet)</span>
                    <span v-if="form.vehicleMode === 'OUR_FLEET'" class="w-2 h-2 rounded-full bg-[#1b3b5f]"></span>
                  </div>
                  <p class="text-[11px] text-gray-500 mt-1 leading-relaxed">
                    Bundled into fleet trips. Drivers assigned via OMS with GPS tracking.
                  </p>
                </div>
              </div>

              <!-- Option 2: Party Vehicle -->
              <div
                @click="form.vehicleMode = 'PARTY_VEHICLE'"
                class="p-4 rounded-xl border-2 cursor-pointer transition-all flex items-start gap-3 select-none"
                :class="form.vehicleMode === 'PARTY_VEHICLE'
                  ? 'border-amber-600 bg-amber-50/60 shadow-xs ring-1 ring-amber-500/20'
                  : 'border-gray-200 bg-white hover:border-gray-300 text-gray-600'"
              >
                <div
                  class="p-2.5 rounded-lg shrink-0 mt-0.5 transition-colors"
                  :class="form.vehicleMode === 'PARTY_VEHICLE' ? 'bg-amber-600 text-white shadow-xs' : 'bg-gray-100 text-gray-500'"
                >
                  <Car class="w-4 h-4" />
                </div>
                <div class="flex-1 min-w-0">
                  <div class="flex items-center justify-between">
                    <span class="text-xs font-bold text-gray-900">Party Vehicle</span>
                    <span v-if="form.vehicleMode === 'PARTY_VEHICLE'" class="w-2 h-2 rounded-full bg-amber-600"></span>
                  </div>
                  <p class="text-[11px] text-gray-500 mt-1 leading-relaxed">
                    Customer sends own vehicle. Staff marks as Handed Over directly.
                  </p>
                </div>
              </div>

              <!-- Option 3: Third Party (Porter / Rapido) -->
              <div
                @click="form.vehicleMode = 'THIRD_PARTY'"
                class="p-4 rounded-xl border-2 cursor-pointer transition-all flex items-start gap-3 select-none"
                :class="form.vehicleMode === 'THIRD_PARTY'
                  ? 'border-indigo-600 bg-indigo-50/60 shadow-xs ring-1 ring-indigo-500/20'
                  : 'border-gray-200 bg-white hover:border-gray-300 text-gray-600'"
              >
                <div
                  class="p-2.5 rounded-lg shrink-0 mt-0.5 transition-colors"
                  :class="form.vehicleMode === 'THIRD_PARTY' ? 'bg-indigo-600 text-white shadow-xs' : 'bg-gray-100 text-gray-500'"
                >
                  <Package class="w-4 h-4" />
                </div>
                <div class="flex-1 min-w-0">
                  <div class="flex items-center justify-between">
                    <span class="text-xs font-bold text-gray-900">Third Party (Porter/Rapido)</span>
                    <span v-if="form.vehicleMode === 'THIRD_PARTY'" class="w-2 h-2 rounded-full bg-indigo-600"></span>
                  </div>
                  <p class="text-[11px] text-gray-500 mt-1 leading-relaxed">
                    Porter, Rapido or hired transport. Staff marks as Handed Over directly.
                  </p>
                </div>
              </div>
            </div>

            <!-- Party Vehicle Informational Notice -->
            <div
              v-if="form.vehicleMode === 'PARTY_VEHICLE'"
              class="mt-2.5 p-3 bg-amber-50/80 border border-amber-200/90 rounded-lg flex items-start gap-2 text-xs text-amber-900"
            >
              <AlertCircle class="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div class="leading-relaxed">
                <strong>Party Vehicle Pickup:</strong> This order will not appear in Trip Creation. Once billing and packing are done, warehouse staff will see a <strong>"Hand Over"</strong> button to complete delivery.
              </div>
            </div>

            <!-- Third Party Informational Notice -->
            <div
              v-else-if="form.vehicleMode === 'THIRD_PARTY'"
              class="mt-2.5 p-3 bg-indigo-50/80 border border-indigo-200/90 rounded-lg flex items-start gap-2 text-xs text-indigo-900"
            >
              <Package class="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
              <div class="leading-relaxed">
                <strong>Third Party Delivery (Porter / Rapido):</strong> This order is excluded from multi-stop fleet trips. Warehouse staff will record the handover and driver details using the <strong>"Hand Over"</strong> button upon pickup.
              </div>
            </div>
          </div>
          
          <!-- Registered Address Picker Dropdown -->
          <div v-if="addressOptions.length > 1" class="md:col-span-2">
            <label class="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
              Select Registered Destination Address
            </label>
            <CustomSelect 
              :modelValue="form.deliveryAddressId"
              @update:modelValue="onAddressSelect"
              :options="addressOptions"
              placeholder="Choose destination address..."
              class="w-full"
            />
          </div>

          <!-- Delivery Address Textarea -->
          <div class="md:col-span-2" ref="deliveryFieldRef">
            <label class="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
              <span class="sm:hidden">{{ isCustomCustomer ? 'Delivery Address' : 'Delivery Address *' }}</span>
              <span class="hidden sm:inline">{{ isCustomCustomer ? 'Delivery Address (Site / Destination - Optional)' : 'Delivery Address (Site / Destination) *' }}</span>
            </label>
            <textarea ref="deliveryTextareaRef" v-model="form.deliveryAddress" rows="2" class="w-full text-sm border border-gray-300 rounded-lg p-3 focus:ring-[#1b3b5f] focus:border-[#1b3b5f] resize-none" :required="!isCustomCustomer" placeholder="Delivery address, site or landmark..."></textarea>
          </div>

          <!-- Internal Order Notes -->
          <div class="md:col-span-2">
            <label class="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
              <span class="sm:hidden">Internal Dispatch Notes</span>
              <span class="hidden sm:inline">Internal Order Instructions / Dispatch Notes</span>
            </label>
            <textarea v-model="form.notes" rows="2" class="w-full text-sm border border-gray-300 rounded-lg p-3 focus:ring-[#1b3b5f] focus:border-[#1b3b5f] resize-none" :placeholder="uiMode === 'modern' ? '' : 'e.g. Call before arrival, gate timing, site contact...'"></textarea>
          </div>

          <!-- Done Button below Internal Dispatch Notes to close/collapse Customer Details (Only in Modern Mode) -->
          <div v-if="uiMode === 'modern'" class="md:col-span-2 pt-2 flex justify-end">
            <button 
              type="button" 
              @click="isLogisticsCollapsed = true" 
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
      <div class="bg-white p-3.5 sm:p-6 rounded-2xl border border-gray-200 shadow-sm space-y-3.5">
        <div class="flex items-center justify-between border-b border-gray-100 pb-2 mb-2 flex-wrap gap-2">
          <div class="flex items-center gap-2">
            <h3 class="text-xs sm:text-sm font-black text-slate-900 uppercase tracking-wider">
              Order Items <span v-if="form.items.length">({{ form.items.length }})</span>
            </h3>
          </div>
          <div class="flex items-center gap-2">
            <button type="button" @click="addItem(false)" class="text-xs font-bold text-[#1b3b5f] flex items-center gap-1 hover:underline cursor-pointer">
              <Plus class="w-3.5 h-3.5" /> Add Product
            </button>
            <button type="button" @click="addItem(true)" class="text-xs font-bold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 px-2.5 py-1 rounded-lg flex items-center gap-1 transition-colors cursor-pointer shadow-2xs">
              <Plus class="w-3.5 h-3.5 text-amber-700" /> Custom Item (Not in Busy)
            </button>
          </div>
        </div>

        <!-- Classic Inline Items Layout (Traditional full inline rows) -->
        <div ref="itemsContainerRef" class="space-y-4">
            <div 
              v-for="(item, idx) in form.items" 
              :key="idx" 
              class="bg-gray-50/80 p-3.5 sm:p-4 rounded-xl border border-gray-200 space-y-3"
            >
              <!-- Row Header: Index tag + Remove action -->
              <div class="flex items-center justify-between pb-1.5 border-b border-gray-200/60">
                <div class="flex items-center gap-1.5">
                  <span class="text-xs font-bold font-mono text-gray-600 bg-gray-200/70 px-2 py-0.5 rounded">
                    #{{ idx + 1 }} Item
                  </span>
                  <span 
                    v-if="item.isCustom || getSelectedProduct(item.productId)?.isBusySynced === false"
                    class="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider bg-amber-100 text-amber-900 px-1.5 py-0.5 rounded border border-amber-300 shadow-2xs"
                  >
                    <AlertCircle class="w-2.5 h-2.5 text-amber-700 shrink-0" />
                    Not in Busy
                  </span>
                </div>
                <button 
                  type="button" 
                  @click="removeItem(idx)" 
                  class="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors flex items-center gap-1 text-xs font-semibold cursor-pointer"
                  title="Remove Item"
                >
                  <Trash2 class="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>
              </div>

              <div class="flex flex-col md:flex-row md:items-start gap-3 md:gap-4">
                <!-- Product Select / Custom Item Entry -->
                <div v-if="item.isCustom" class="flex-1 w-full min-w-0 space-y-2">
                  <div class="flex items-center justify-between">
                    <div class="flex items-center gap-1.5">
                      <label class="block text-[10px] uppercase font-bold text-amber-800">Custom Item Name *</label>
                      <span class="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider bg-amber-100 text-amber-900 px-1.5 py-0.2 rounded border border-amber-300 shadow-2xs">
                        <AlertCircle class="w-2.5 h-2.5 text-amber-700 shrink-0" />
                        Not in Busy
                      </span>
                    </div>
                    <button 
                      type="button" 
                      @click="item.isCustom = false; item.productId = ''" 
                      class="text-[10px] font-bold text-[#1b3b5f] hover:underline cursor-pointer flex items-center gap-1"
                    >
                      <Database class="w-3 h-3" />
                      <span>Choose from Catalog</span>
                    </button>
                  </div>
                  <input 
                    type="text" 
                    v-model="item.customProductName" 
                    required
                    placeholder="e.g. Custom Profile Handle 200mm / Labour Charges" 
                    class="w-full border border-amber-300 rounded-lg p-2.5 bg-amber-50/30 text-sm font-semibold text-gray-900 focus:ring-amber-500 focus:border-amber-500 shadow-2xs"
                  />
                  <div class="flex items-center gap-2 text-[11px] text-gray-500">
                    <span>SKU / Code:</span>
                    <input 
                      type="text" 
                      v-model="item.customSku" 
                      placeholder="Auto-generated if empty" 
                      class="font-mono text-xs border border-gray-200 rounded px-2 py-0.5 w-48 bg-white text-gray-800"
                    />
                  </div>
                </div>

                <!-- Catalog Product Select with Direct SearchCombobox -->
                <div v-else class="flex-1 w-full min-w-0">
                  <div class="flex items-center justify-between mb-1.5">
                    <label class="block text-[10px] uppercase font-bold text-gray-500">Product *</label>
                    <button 
                      type="button" 
                      @click="item.isCustom = true; item.productId = ''; item.customProductName = ''" 
                      class="text-[10px] font-bold text-amber-700 hover:text-amber-900 flex items-center gap-0.5 hover:underline cursor-pointer"
                    >
                      <Plus class="w-3 h-3" />
                      <span>Custom Item (Not in Busy)</span>
                    </button>
                  </div>
                  <SearchCombobox 
                    :modelValue="item.productId"
                    @update:modelValue="val => { item.productId = val; onProductChange(idx) }"
                    :options="item.isService ? serviceProductOptions : productOptions"
                    :placeholder="pendingProducts && !productOptions.length ? 'Loading products...' : (item.isService ? 'Search service (Freight, Pressing...)...' : 'Search product by SKU, name, brand...')"
                    class="w-full"
                  />

                  <!-- Full Product Name & Live Stock Badges right below product picker in Classic Mode -->
                  <div v-if="getSelectedProduct(item.productId)" class="mt-2 space-y-1.5">
                    <div class="text-xs sm:text-sm font-bold text-slate-900 leading-snug break-words">
                      {{ getSelectedProduct(item.productId)?.name }}
                      <span v-if="getSelectedProduct(item.productId)?.sku && getSelectedProduct(item.productId)?.sku !== getSelectedProduct(item.productId)?.name" class="text-[11px] font-mono text-slate-500 font-normal ml-1">
                        ({{ getSelectedProduct(item.productId)?.sku }})
                      </span>
                    </div>

                    <div class="flex flex-wrap items-center gap-2">
                      <span 
                        v-if="!isServiceProduct(getSelectedProduct(item.productId))"
                        class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border shadow-2xs transition-colors"
                      :class="[
                        Number(getSelectedProduct(item.productId)?.stock ?? 0) <= 0 
                          ? 'bg-rose-50 text-rose-700 border-rose-200' 
                          : Number(getSelectedProduct(item.productId)?.stock ?? 0) < 10 
                            ? 'bg-amber-50 text-amber-700 border-amber-200' 
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      ]"
                    >
                      <span 
                        class="w-2 h-2 rounded-full"
                        :class="[
                          Number(getSelectedProduct(item.productId)?.stock ?? 0) <= 0 
                            ? 'bg-rose-500' 
                            : Number(getSelectedProduct(item.productId)?.stock ?? 0) < 10 
                              ? 'bg-amber-500' 
                              : 'bg-emerald-500'
                        ]"
                      ></span>
                      <span>
                        Stock: <strong class="font-bold">{{ getSelectedProduct(item.productId)?.stock ?? 0 }}</strong> {{ getSelectedProduct(item.productId)?.unit || 'units' }}
                      </span>
                      <span v-if="Number(getSelectedProduct(item.productId)?.stock ?? 0) <= 0" class="text-[10px] font-bold text-rose-600 uppercase tracking-wide">
                        (Out of Stock)
                      </span>
                      <span v-else-if="Number(getSelectedProduct(item.productId)?.stock ?? 0) < 10" class="text-[10px] font-bold text-amber-600 uppercase tracking-wide">
                        (Low Stock)
                      </span>
                    </span>

                    <span 
                      v-if="getSelectedProduct(item.productId)?.isBusySynced === false"
                      class="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider bg-amber-100 text-amber-900 px-2 py-0.5 rounded border border-amber-300 shadow-2xs"
                    >
                      <AlertCircle class="w-2.5 h-2.5 text-amber-700 shrink-0" />
                      Not in Busy
                    </span>

                    <span v-if="getSelectedProduct(item.productId)?.category?.name" class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-gray-100 text-gray-600 border border-gray-200">
                      {{ getSelectedProduct(item.productId)?.category?.name }}
                    </span>

                    <span v-if="getSelectedProduct(item.productId)?.unit" class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200 uppercase tracking-wide">
                      {{ getSelectedProduct(item.productId)?.unit }}
                    </span>
                  </div>
                </div>
                </div>

                <!-- Numerical Fields: Mobile has 2 columns (Qty & Rate in line 1, Tax & Total in line 2) -->
                <div class="grid grid-cols-2 md:flex md:items-start gap-3 w-full md:w-auto">
                  <!-- Qty Stepper -->
                <div class="w-full md:w-28 shrink-0">
                  <label class="block text-[10px] uppercase font-bold text-gray-500 mb-1.5">Quantity *</label>
                  <div class="flex items-center border border-gray-300 rounded-lg bg-white overflow-hidden shadow-2xs">
                    <button 
                      type="button" 
                      @click="item.quantity = Math.max(1, (item.quantity || 1) - 1)" 
                      class="w-8 h-9 bg-gray-50 hover:bg-gray-100 font-bold text-gray-700 flex items-center justify-center text-sm active:bg-gray-200 select-none cursor-pointer"
                    >-</button>
                    <input 
                      type="number" 
                      v-model.number="item.quantity" 
                      min="1" 
                      required 
                      class="w-full text-center font-bold text-gray-900 text-sm focus:outline-none p-1" 
                    />
                    <button 
                      type="button" 
                      @click="item.quantity = (item.quantity || 0) + 1" 
                      class="w-8 h-9 bg-gray-50 hover:bg-gray-100 font-bold text-gray-700 flex items-center justify-center text-sm active:bg-gray-200 select-none cursor-pointer"
                    >+</button>
                  </div>
                </div>

                <!-- Unit Price with Sq.ft Sheet Rate Calculator -->
                <div class="w-full md:w-36 shrink-0">
                  <div class="flex items-center justify-between mb-1.5">
                    <label class="block text-[10px] uppercase font-bold text-gray-500 flex items-center gap-1 truncate">
                      <IndianRupee class="w-3 h-3 text-gray-400 shrink-0" />
                      <span>Rate *</span>
                    </label>
                    <button 
                      type="button" 
                      tabindex="-1"
                      @click="openRateCalculator(idx)" 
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
                      @click="openRateCalculator(idx)"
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
                    {{ formatCurrency(calculateItemTotals(item).total) }}
                  </div>
                </div>
                </div>
              </div>

              <!-- Item-Level Options & Notes -->
              <div class="flex flex-wrap items-center gap-3 sm:gap-4 pt-2.5 border-t border-gray-200/60 text-xs">
                <!-- Tax Inclusive Toggle -->
                <label class="flex items-center gap-2 cursor-pointer select-none">
                  <input 
                    type="checkbox" 
                    v-model="item.isTaxInclusive" 
                    @change="onTaxInclusiveToggle(item)"
                    class="w-3.5 h-3.5 rounded text-[#1b3b5f] focus:ring-[#1b3b5f]" 
                  />
                  <span class="text-gray-700 font-medium">Tax Inclusive Rate</span>
                  <span v-if="item.isTaxInclusive" class="text-[10px] text-blue-600 font-semibold">(Tax incl.)</span>
                  <span v-else class="text-[10px] text-gray-500">(+{{ item.taxRate }}% Tax)</span>
                </label>

                <!-- Last Billed Price Pill -->
                <div v-if="form.customerId && item.productId && !item.isCustom" class="flex items-center">
                  <div 
                    v-if="historicalPricesMap[item.productId]" 
                    @click="openPriceHistoryModal(item, idx)"
                    class="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg text-xs transition border cursor-pointer hover:shadow-xs select-none"
                    :class="item.applyLastPrice 
                      ? 'bg-emerald-50 text-emerald-900 border-emerald-300 shadow-xs ring-1 ring-emerald-400/30' 
                      : 'bg-amber-50/90 text-amber-900 border-amber-200 hover:bg-amber-100/80'"
                    title="Click to view complete price history for Current Party & All Parties"
                  >
                    <span class="w-1.5 h-1.5 rounded-full shrink-0" :class="item.applyLastPrice ? 'bg-emerald-600' : 'bg-amber-500'"></span>
                    <span v-if="getBilledBreakdown(historicalPricesMap[item.productId])" class="inline-flex items-center gap-1 flex-wrap">
                      <span class="text-gray-500 font-medium">Last Billed:</span>
                      <span class="font-bold text-gray-800 tabular-nums">{{ getBilledBreakdown(historicalPricesMap[item.productId])!.withoutTaxFormatted }}</span>
                      <span class="text-gray-400 font-bold">+</span>
                      <span class="text-gray-600 font-medium tabular-nums" :title="`${getBilledBreakdown(historicalPricesMap[item.productId])!.gstRate}% GST`">GST {{ getBilledBreakdown(historicalPricesMap[item.productId])!.gstAmountFormatted }}</span>
                      <span class="text-gray-400 font-bold">=</span>
                      <strong class="font-black text-gray-950 tabular-nums">{{ getBilledBreakdown(historicalPricesMap[item.productId])!.finalRateFormatted }}</strong>
                      <span v-if="getBilledBreakdown(historicalPricesMap[item.productId])!.daysAgo !== undefined" class="text-[10px] text-gray-400 ml-1">
                        ({{ getBilledBreakdown(historicalPricesMap[item.productId])!.daysAgo }}d ago)
                      </span>
                    </span>

                    <span class="text-[10px] text-sky-700 font-bold hover:underline flex items-center gap-0.5 ml-0.5">
                      <span>History</span>
                      <ChevronRight class="w-3 h-3 text-sky-700" />
                    </span>

                    <button
                      type="button"
                      @click.stop="applyHistoricalPrice(item, historicalPricesMap[item.productId])"
                      class="ml-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase transition cursor-pointer select-none"
                      :class="item.applyLastPrice 
                        ? 'bg-emerald-600 text-white shadow-xs' 
                        : 'bg-amber-200 text-amber-900 hover:bg-amber-300'"
                    >
                      {{ item.applyLastPrice ? '✓ Applied' : 'Apply' }}
                    </button>
                  </div>

                  <div v-else-if="loadingPrices[item.productId]" class="text-[11px] text-gray-400 flex items-center gap-1.5 italic">
                    <Loader2 class="w-3 h-3 animate-spin text-gray-400" />
                    <span>Checking price history...</span>
                  </div>

                  <div v-else-if="historicalPricesMap[item.productId] === null" class="text-[11px] text-gray-400 italic">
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

            <div v-if="!form.items.length" class="flex flex-col items-center justify-center text-center py-6 bg-gray-50 rounded-xl border border-dashed border-gray-300 gap-2">
              <PackageSearch class="w-6 h-6 text-gray-400" />
              <span class="text-xs font-semibold text-gray-500">No products added yet</span>
            </div>
          </div>

          <!-- Add Item Buttons directly below items in Classic Mode (One in each line on mobile) -->
          <div class="pt-2 flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2">
            <button
              type="button"
              @click="addItem(false)"
              class="w-full sm:w-auto py-2.5 px-4 bg-[#1b3b5f] hover:bg-[#132c49] text-white text-xs font-bold rounded-xl shadow-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95"
            >
              <Plus class="w-3.5 h-3.5" />
              <span>Add Product</span>
            </button>
            <button
              type="button"
              @click="addItem(false, true)"
              class="w-full sm:w-auto py-2.5 px-4 bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-300 text-xs font-bold rounded-xl shadow-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95"
            >
              <Plus class="w-3.5 h-3.5 text-sky-700" />
              <span>Add Service</span>
            </button>
            <button
              type="button"
              @click="addItem(true)"
              class="w-full sm:w-auto py-2.5 px-4 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold rounded-xl shadow-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95"
            >
              <Plus class="w-3.5 h-3.5 text-amber-700" />
              <span>Add Custom Item (Not in Busy)</span>
            </button>
          </div>

        <!-- Order Totals & Tax Summary -->
        <div
          class="flex flex-col sm:flex-row justify-between items-start sm:items-end pt-5 border-t border-gray-200 mt-6 gap-4"
        >
          <div class="text-xs text-gray-500 space-y-1">
            <p class="flex items-center gap-1.5 font-medium">
              <span class="w-2 h-2 rounded-full bg-blue-500 shrink-0"></span>
              <span><strong>Tax Inclusive:</strong> Rate includes GST. Taxable base is calculated automatically.</span>
            </p>
            <p class="flex items-center gap-1.5 font-medium">
              <span class="w-2 h-2 rounded-full bg-gray-400 shrink-0"></span>
              <span><strong>Tax Exclusive:</strong> GST is added to the subtotal of the line item.</span>
            </p>
          </div>

          <div class="w-full sm:w-80 bg-gray-50/80 rounded-xl p-4 border border-gray-200 space-y-2 text-xs self-end">
            <div class="flex justify-between items-center text-gray-600">
              <span>Taxable Subtotal</span>
              <span class="font-semibold text-gray-900">{{ formatCurrency(orderSummary.subtotal) }}</span>
            </div>
            <div class="flex justify-between items-center text-gray-600">
              <span>Total GST / Tax</span>
              <span class="font-semibold text-gray-900">{{ formatCurrency(orderSummary.totalTax) }}</span>
            </div>
            <div class="pt-2.5 border-t border-gray-200 flex justify-between items-center">
              <span class="text-xs font-bold text-gray-900 uppercase tracking-wider">Total Amount</span>
              <span class="text-2xl font-black text-[#1b3b5f] flex items-baseline">
                <OdometerNumber :value="orderSummary.grandTotal" prefix="₹" />
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- Actions -->
      <div
        class="flex flex-col sm:flex-row justify-end gap-3 pt-4"
      >
        <button
          type="button"
          @click="handleManualBack('/dashboard/orders')"
          class="px-6 py-2.5 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 transition-colors text-center cursor-pointer"
        >
          Cancel
        </button>
        <button type="submit" :disabled="isSubmitting || !form.items.length" class="px-6 py-2.5 bg-[#1b3b5f] text-white text-sm font-bold rounded-lg hover:bg-[#1b3b5f]/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm cursor-pointer text-center">
          {{ isSubmitting ? 'Submitting...' : 'Submit Order' }}
        </button>
      </div>

    </form>

    <!-- ── Add / Edit Item Bottom Sheet Modal ────────────────────────────── -->
    <Teleport to="body">
      <div 
        v-if="isItemModalOpen" 
        data-modal-container 
        class="fixed inset-0 z-[500] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto"
        @click.self="closeItemModal"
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
                <component :is="currentItem.isCustom ? Tag : Package" class="w-4 h-4 text-[#1b3b5f]" />
              </div>
              <div>
                <h3 class="text-sm sm:text-base font-bold text-gray-900 leading-tight">
                  {{ editingItemIndex !== null ? `Edit Item #${editingItemIndex + 1}` : (currentItem.isCustom ? 'Add Custom Item' : 'Add Product to Order') }}
                </h3>
                <p class="text-[11px] text-gray-500">
                  {{ currentItem.isCustom ? 'Non-catalog item not tracked in Busy' : 'Select product, quantity, and pricing' }}
                </p>
              </div>
            </div>
            <button 
              type="button" 
              @click="closeItemModal"
              aria-label="Close"
              class="w-8 h-8 rounded-full bg-gray-100 text-gray-500 flex items-center justify-center hover:bg-gray-200 transition-colors cursor-pointer text-xs"
            >
              <X class="w-4 h-4" />
            </button>
          </div>

          <!-- Modal Body (Scrollable) -->
          <div class="p-4 sm:p-5 space-y-4 overflow-y-auto text-xs">
            
            <!-- 1. Product Field / Custom Product -->
            <div v-if="currentItem.isCustom" class="space-y-2">
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-1.5">
                  <label class="block text-[10px] uppercase font-bold text-amber-800">Custom Item Name *</label>
                  <span class="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider bg-amber-100 text-amber-900 px-1.5 py-0.2 rounded border border-amber-300 shadow-2xs">
                    <AlertCircle class="w-2.5 h-2.5 text-amber-700 shrink-0" />
                    Not in Busy
                  </span>
                </div>
                <button 
                  type="button" 
                  @click="currentItem.isCustom = false; currentItem.productId = ''" 
                  class="text-[10px] font-bold text-[#1b3b5f] hover:underline cursor-pointer flex items-center gap-1"
                >
                  <Database class="w-3 h-3" />
                  <span>Choose from Catalog</span>
                </button>
              </div>
              <input 
                type="text" 
                v-model="currentItem.customProductName" 
                required
                placeholder="e.g. Custom Profile Handle 200mm / Labour Charges" 
                class="w-full border border-amber-300 rounded-lg p-2.5 bg-amber-50/30 text-sm font-semibold text-gray-900 focus:ring-amber-500 focus:border-amber-500 shadow-2xs"
              />
              <div class="flex items-center gap-2 text-[11px] text-gray-500">
                <span>SKU / Code:</span>
                <input 
                  type="text" 
                  v-model="currentItem.customSku" 
                  placeholder="Auto-generated if empty" 
                  class="font-mono text-xs border border-gray-200 rounded px-2 py-0.5 w-48 bg-white text-gray-800"
                />
              </div>
            </div>

            <!-- Catalog Product Select -->
            <div v-else class="space-y-1.5">
              <div class="flex items-center justify-between">
                <label class="block text-[10px] uppercase font-bold text-gray-500">
                  {{ currentItem.isService ? 'Service (BUSY Services) *' : 'Product *' }}
                </label>
                <button 
                  v-if="!currentItem.isService"
                  type="button" 
                  @click="currentItem.isCustom = true; currentItem.productId = ''; currentItem.customProductName = ''" 
                  class="text-[10px] font-bold text-amber-700 hover:text-amber-900 flex items-center gap-0.5 hover:underline cursor-pointer"
                >
                  <Plus class="w-3 h-3" />
                  <span>Custom Item (Not in Busy)</span>
                </button>
              </div>

              <SearchCombobox 
                :modelValue="currentItem.productId"
                @update:modelValue="val => { currentItem.productId = val; onModalProductChange() }"
                @select="onModalProductChange"
                :options="currentItem.isService ? serviceProductOptions : productOptions"
                :placeholder="pendingProducts && !productOptions.length ? 'Loading products...' : (currentItem.isService ? 'Search service (Freight, Pressing...)...' : 'Search product by SKU, name, brand...')"
                class="w-full"
              />

              <!-- Live Stock Badge right below the product name (hidden for Services) -->
              <div v-if="getSelectedProduct(currentItem.productId) && !currentItem.isService && !isServiceProduct(getSelectedProduct(currentItem.productId))" class="mt-2 flex flex-wrap items-center gap-2">
                <span 
                  class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border shadow-2xs transition-colors"
                  :class="[
                    Number(getSelectedProduct(currentItem.productId)?.stock ?? 0) <= 0 
                      ? 'bg-rose-50 text-rose-700 border-rose-200' 
                      : Number(getSelectedProduct(currentItem.productId)?.stock ?? 0) < 10 
                        ? 'bg-amber-50 text-amber-700 border-amber-200' 
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  ]"
                >
                  <span 
                    class="w-2 h-2 rounded-full"
                    :class="[
                      Number(getSelectedProduct(currentItem.productId)?.stock ?? 0) <= 0 
                        ? 'bg-rose-500' 
                        : Number(getSelectedProduct(currentItem.productId)?.stock ?? 0) < 10 
                          ? 'bg-amber-500' 
                          : 'bg-emerald-500'
                    ]"
                  ></span>
                  <span>
                    Stock: <strong class="font-bold">{{ getSelectedProduct(currentItem.productId)?.stock ?? 0 }}</strong> {{ getSelectedProduct(currentItem.productId)?.unit || 'units' }}
                  </span>
                  <span v-if="Number(getSelectedProduct(currentItem.productId)?.stock ?? 0) <= 0" class="text-[10px] font-bold text-rose-600 uppercase tracking-wide">
                    (Out of Stock)
                  </span>
                  <span v-else-if="Number(getSelectedProduct(currentItem.productId)?.stock ?? 0) < 10" class="text-[10px] font-bold text-amber-600 uppercase tracking-wide">
                    (Low Stock)
                  </span>
                </span>

                <span 
                  v-if="getSelectedProduct(currentItem.productId)?.isBusySynced === false"
                  class="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider bg-amber-100 text-amber-900 px-2 py-0.5 rounded border border-amber-300 shadow-2xs"
                  title="Product not yet created in Busy. Operations & delivery are unaffected."
                >
                  <AlertCircle class="w-2.5 h-2.5 text-amber-700 shrink-0" />
                  Not in Busy
                </span>

                <span v-if="getSelectedProduct(currentItem.productId)?.category?.name" class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-gray-100 text-gray-600 border border-gray-200">
                  {{ getSelectedProduct(currentItem.productId)?.category?.name }}
                </span>

                <!-- UoM Badge -->
                <span v-if="getSelectedProduct(currentItem.productId)?.unit" class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200 uppercase tracking-wide">
                  {{ getSelectedProduct(currentItem.productId)?.unit }}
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
                    @click="currentItem.quantity = Math.max(1, (currentItem.quantity || 1) - 1)" 
                    class="w-9 h-9 bg-gray-50 hover:bg-gray-100 font-bold text-gray-700 flex items-center justify-center text-sm active:bg-gray-200 select-none cursor-pointer"
                  >-</button>
                  <input 
                    type="number" 
                    v-model.number="currentItem.quantity" 
                    min="1" 
                    required 
                    class="w-full text-center font-bold text-gray-900 text-sm focus:outline-none p-1.5" 
                  />
                  <button 
                    type="button" 
                    @click="currentItem.quantity = (currentItem.quantity || 0) + 1" 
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
                    @click="openRateCalculator('modal')" 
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
                    v-model.number="currentItem.unitPrice" 
                    min="0" 
                    step="0.01" 
                    required 
                    class="w-full pl-6 pr-8 border border-gray-300 rounded-lg shadow-xs p-2 bg-white text-sm font-bold focus:ring-[#1b3b5f] focus:border-[#1b3b5f]" 
                  />
                  <button 
                    type="button"
                    tabindex="-1"
                    @click="openRateCalculator('modal')"
                    class="absolute right-1 px-1.5 py-1 bg-[#1b3b5f] hover:bg-[#132c49] text-white rounded-md transition-colors cursor-pointer shadow-2xs"
                    title="Sq.ft Sheet Rate Calculator"
                  >
                    <Calculator class="w-3.5 h-3.5 text-white" />
                  </button>
                </div>
              </div>
            </div>

            <!-- 3. Last Billed Price Interactive Pill -->
            <div v-if="form.customerId && currentItem.productId && !currentItem.isCustom" class="space-y-1">
              <!-- If Price History Exists -->
              <div 
                v-if="historicalPricesMap[currentItem.productId]" 
                @click="openPriceHistoryModal(currentItem, 'modal')"
                class="flex items-center justify-between p-2 rounded-lg text-xs transition border cursor-pointer hover:shadow-xs select-none"
                :class="currentItem.applyLastPrice 
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-300 shadow-xs ring-1 ring-emerald-400/30' 
                  : 'bg-amber-50/90 text-amber-900 border-amber-200 hover:bg-amber-100/80'"
              >
                <div class="flex items-center gap-1.5 min-w-0 truncate">
                  <span class="w-1.5 h-1.5 rounded-full shrink-0" :class="currentItem.applyLastPrice ? 'bg-emerald-600' : 'bg-amber-500'"></span>
                  <span v-if="getBilledBreakdown(historicalPricesMap[currentItem.productId])" class="truncate inline-flex items-center gap-1 flex-wrap">
                    <span class="text-gray-500 font-medium">Last Billed:</span>
                    <span class="font-bold text-gray-800 tabular-nums">{{ getBilledBreakdown(historicalPricesMap[currentItem.productId])!.withoutTaxFormatted }}</span>
                    <span class="text-gray-400 font-bold">+</span>
                    <span class="text-gray-600 font-medium tabular-nums" :title="`${getBilledBreakdown(historicalPricesMap[currentItem.productId])!.gstRate}% GST`">GST {{ getBilledBreakdown(historicalPricesMap[currentItem.productId])!.gstAmountFormatted }}</span>
                    <span class="text-gray-400 font-bold">=</span>
                    <strong class="font-black text-gray-950 tabular-nums">{{ getBilledBreakdown(historicalPricesMap[currentItem.productId])!.finalRateFormatted }}</strong>
                    <span v-if="getBilledBreakdown(historicalPricesMap[currentItem.productId])!.daysAgo !== undefined" class="text-[10px] text-gray-400 ml-1">
                      ({{ getBilledBreakdown(historicalPricesMap[currentItem.productId])!.daysAgo }}d ago)
                    </span>
                  </span>
                  <span class="text-[10px] text-sky-700 font-bold hover:underline flex items-center gap-0.5 ml-1 shrink-0">
                    <span>History</span>
                    <ChevronRight class="w-3 h-3 text-sky-700" />
                  </span>
                </div>

                <button
                  type="button"
                  @click.stop="applyModalHistoricalPrice(historicalPricesMap[currentItem.productId])"
                  class="ml-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase transition cursor-pointer select-none shrink-0"
                  :class="currentItem.applyLastPrice 
                    ? 'bg-emerald-600 text-white shadow-xs' 
                    : 'bg-amber-200 text-amber-900 hover:bg-amber-300'"
                >
                  {{ currentItem.applyLastPrice ? '✓ Applied' : 'Apply' }}
                </button>
              </div>

              <!-- If Loading -->
              <div v-else-if="loadingPrices[currentItem.productId]" class="text-[11px] text-gray-400 flex items-center gap-1.5 italic">
                <Loader2 class="w-3 h-3 animate-spin text-gray-400" />
                <span>Checking price history...</span>
              </div>

              <!-- If First Time Item -->
              <div v-else-if="historicalPricesMap[currentItem.productId] === null" class="text-[11px] text-gray-400 italic">
                First time ordering this item
              </div>
            </div>

            <!-- 4. Tax Inclusive Toggle & Tax Rate % Grid -->
            <div class="grid grid-cols-2 gap-3 pt-1 items-center">
              <div>
                <label class="flex items-center gap-2 cursor-pointer select-none">
                  <input 
                    type="checkbox" 
                    v-model="currentItem.isTaxInclusive" 
                    @change="onModalTaxInclusiveToggle"
                    class="w-4 h-4 rounded text-[#1b3b5f] focus:ring-[#1b3b5f]" 
                  />
                  <span class="text-xs font-bold text-gray-800">Tax Inclusive Rate</span>
                </label>
                <p class="text-[10px] text-gray-400 mt-0.5">
                  {{ currentItem.isTaxInclusive ? '(Rate includes GST)' : '(GST added to rate)' }}
                </p>
              </div>

              <div>
                <label class="block text-[10px] uppercase font-bold text-gray-500 mb-1">Tax Rate %</label>
                <div class="relative flex items-center">
                  <input 
                    type="number" 
                    v-model.number="currentItem.taxRate" 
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
                v-model="currentItem.itemNotes" 
                placeholder="Note (e.g. edge-banding, batch, cut size)..."
                class="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-lg bg-white focus:ring-1 focus:ring-[#1b3b5f]"
              />
            </div>

            <!-- 6. Computed Line Total Preview Box -->
            <div class="p-3 bg-gray-50 border border-gray-200 rounded-xl flex items-center justify-between text-xs shadow-2xs">
              <div>
                <span class="text-gray-500 font-semibold">Item Total</span>
                <div class="text-[10px] text-gray-400">
                  Taxable: {{ formatCurrency(calculateItemTotals(currentItem).taxable) }} • Tax: {{ formatCurrency(calculateItemTotals(currentItem).taxAmount) }}
                </div>
              </div>
              <span class="text-lg font-black text-[#1b3b5f]">
                {{ formatCurrency(calculateItemTotals(currentItem).total) }}
              </span>
            </div>

          </div>

          <!-- Modal Footer Actions -->
          <div class="p-3 sm:p-4 bg-gray-50/80 border-t border-gray-100 flex items-center gap-2 shrink-0">
            <button 
              type="button" 
              @click="saveItemFromModal(false)" 
              class="flex-1 py-2.5 px-3 border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 text-xs font-bold rounded-xl shadow-2xs flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer"
            >
              <Plus class="w-3.5 h-3.5 text-gray-600" />
              <span>Save & Add Another</span>
            </button>
            <button 
              type="button" 
              @click="saveItemFromModal(true)" 
              class="flex-1 py-2.5 px-4 bg-[#1b3b5f] hover:bg-[#132c49] text-white text-xs font-bold rounded-xl shadow-md flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer"
            >
              <Check class="w-3.5 h-3.5 text-white" />
              <span>{{ editingItemIndex !== null ? 'Save Changes' : 'Done' }}</span>
            </button>
          </div>

        </div>
      </div>
    </Teleport>

    </template>

    <!-- ── Rate Calculator Modal (A × B × Rate per Sq.ft) ────────────────────── -->
    <Teleport to="body">
      <div v-if="isRateCalcOpen" data-modal-container class="fixed inset-0 z-[800] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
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
              @click="isRateCalcOpen = false" 
              data-modal-close="true"
              aria-label="Close"
              class="text-gray-400 hover:text-gray-600 p-1.5 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
            >
              <X class="w-4 h-4" />
            </button>
          </div>

          <!-- Quick Size Presets -->
          <div v-if="sheetSizesOptions.length > 0" class="space-y-1">
            <label class="block text-[10px] font-bold text-gray-500 uppercase tracking-wider">Quick Sheet Sizes</label>
            <div class="flex items-center gap-1.5 flex-wrap">
              <button
                v-for="qs in sheetSizesOptions"
                :key="qs.label"
                type="button"
                @click="setCalcSize(qs.length, qs.width)"
                class="px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer flex items-center gap-1"
                :class="calcLength === qs.length && calcWidth === qs.width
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
                  v-model.number="calcLength"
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
                  v-model.number="calcWidth"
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
                v-model.number="calcSqftRate"
                min="0"
                step="0.01"
                class="w-full pl-8 pr-3 py-2 border border-gray-300 rounded-xl text-base font-black text-gray-900 focus:ring-2 focus:ring-[#1b3b5f]/20 focus:border-[#1b3b5f] bg-white shadow-2xs"
                placeholder="e.g. 75.00"
                @keyup.enter="applyCalculatedRate"
              />
            </div>
          </div>

          <!-- Live Calculated Preview Box -->
          <div class="p-3 bg-emerald-50/80 border border-emerald-200/90 rounded-xl text-center space-y-0.5">
            <span class="text-[10px] font-bold text-emerald-800 uppercase tracking-wider block">Calculated Total Sheet Rate</span>
            <div class="text-2xl font-mono font-black text-[#1b3b5f]">
              ₹{{ calcTotalRate.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }}
            </div>
            <p class="text-[10px] text-emerald-700 font-medium">
              {{ calcSqftArea }} sq.ft × ₹{{ Number(calcSqftRate || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }} / sq.ft
            </p>
          </div>

          <!-- Modal Action Buttons -->
          <div class="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              @click="isRateCalcOpen = false"
              data-modal-close="true"
              class="px-3.5 py-1.5 border border-gray-300 text-gray-700 rounded-xl text-xs font-bold hover:bg-gray-50 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              @click="applyCalculatedRate"
              :disabled="calcTotalRate <= 0"
              class="px-4 py-1.5 bg-[#1b3b5f] hover:bg-[#132c49] text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-sm disabled:opacity-50"
            >
              <Check class="w-3.5 h-3.5" />
              <span>Apply Rate (₹{{ calcTotalRate.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }})</span>
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- ── Price History Modal (Current Party & All Parties) ──────────── -->
    <PriceHistoryModal
      v-model="isPriceHistoryOpen"
      :product-id="priceHistoryProductId"
      :product-name="priceHistoryProductName"
      :product-sku="priceHistoryProductSku"
      :customer-id="form.customerId"
      :customer-name="selectedCustomer?.name"
      @apply-price="onApplyPriceHistory"
    />

    <!-- ── Confirm Discard Unsaved Changes Modal ───────────────────────── -->
    <ConfirmDiscardModal
      :is-open="showDiscardModal"
      title="Discard unsaved order?"
      message="You have unsaved items or customer details in this order form. Leaving now will discard your progress."
      badge-text="Order Draft"
      :item-count="form.items.length"
      confirm-text="Discard & Leave"
      cancel-text="Keep Editing"
      @confirm="handleConfirmDiscard"
      @cancel="handleCancelDiscard"
    />
  </div>
</template>

<style scoped>
.excel-num-input::-webkit-inner-spin-button,
.excel-num-input::-webkit-outer-spin-button {
  -webkit-appearance: none;
  margin: 0;
}
.excel-num-input {
  -moz-appearance: textfield;
  appearance: textfield;
}
</style>
