<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { useRouter, onBeforeRouteLeave } from 'vue-router'
import gsap from 'gsap'
import { 
  ArrowLeft, X, Plus, Minus, Trash2, Zap, Calculator, Clock, Check, 
  Truck, Car, AlertCircle, Package, Loader2, Tag, ChevronDown, ChevronUp, 
  ChevronRight, ShoppingBag, Search, Sparkles, Building2, User, Phone, MapPin, 
  ShieldCheck, ShieldAlert, CheckCircle2, History, Pencil, CreditCard, Calendar, FileText
} from 'lucide-vue-next'
import { formatCurrency, formatPriceExact } from '~/lib/utils'
import PriceHistoryModal from '~/components/orders/PriceHistoryModal.vue'
import ConfirmDiscardModal from '~/components/ui/ConfirmDiscardModal.vue'
import { useSnackbar } from '~/composables/useSnackbar'
import { useMasters } from '~/composables/useMasters'
import { fetchWithVersionCache } from '~/composables/useCatalogCache'
import { transformProductToSmart, type SmartProduct } from '~/composables/useSmartCatalog'
import { rankAndFilter } from '~/utils/search'

const router = useRouter()
const { user } = useAuth()
const { showSaving, showSaved, hide } = useSnackbar()
const { paymentTermsOptions } = useMasters()

const isOrderCompleted = ref(false)

// Prevent accidental exit when cart has active items
const showDiscardModal = ref(false)
const isDiscardConfirmed = ref(false)
let pendingNavigationTarget: any = null

onBeforeRouteLeave((to, from, next) => {
  isTaxBreakdownOpen.value = false
  isOrderDetailsOpen.value = false
  isVehicleModalOpen.value = false
  isPaymentTermsModalOpen.value = false
  isServiceModalOpen.value = false
  isDeleteItemModalOpen.value = false
  isSearchDropdownOpen.value = false
  isResetDraftModalOpen.value = false
  if (isDiscardConfirmed.value || totalItemsCount.value === 0 || isOrderCompleted.value) {
    next()
    return
  }
  pendingNavigationTarget = to
  showDiscardModal.value = true
  next(false)
})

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

// ── DATA FETCHING (Client-only Version-Cached for 0 Extra Egress) ──
const { data: rawCustomers, pending: loadingCustomers, refresh: refreshCustomers } = useAsyncData<any[]>(
  'quick_order_customers',
  () => fetchWithVersionCache('customers_all', '/api/customers', user.value?.id),
  { lazy: true, server: false, default: () => [] }
)
const { data: rawProducts, pending: loadingProducts, refresh: refreshProducts } = useAsyncData<any[]>(
  'quick_order_products',
  () => fetchWithVersionCache('products_all', '/api/products?includeNonTrade=true', user.value?.id),
  { lazy: true, server: false, default: () => [] }
)

const isInitialCatalogLoading = computed(() => {
  const noCust = !rawCustomers.value || rawCustomers.value.length === 0
  const noProd = !rawProducts.value || rawProducts.value.length === 0
  return (loadingCustomers.value && noCust) || (loadingProducts.value && noProd)
})

// Fetch Tally Receivables Data (Admin Only) for live credit status
const { data: tallyReceivablesRes } = useFetch<any>('/api/admin/tally/receivables', {
  lazy: true,
  server: false
})
const tallyPartiesMap = computed(() => {
  const map: Record<string, any> = {}
  if (tallyReceivablesRes.value?.data?.parties) {
    for (const p of tallyReceivablesRes.value.data.parties) {
      const k1 = (p.name || '').trim().toLowerCase()
      map[k1] = p
    }
  }
  return map
})

// ── CUSTOMER STATE ─────────────────────────────────────────────
const isCustomCustomer = ref(false)
const selectedCustomerId = ref<string>('')
const customCustomer = ref({
  name: '',
  phone: '',
  city: ''
})

// Initialize with first available customer or restore draft
onMounted(() => {
  loadQuickOrderDraft()
  if (rawCustomers.value && rawCustomers.value.length > 0 && !selectedCustomerId.value && !isCustomCustomer.value) {
    selectedCustomerId.value = rawCustomers.value[0].id
  }
})

watch(rawCustomers, (list) => {
  if (list && list.length > 0 && !selectedCustomerId.value && !isCustomCustomer.value) {
    selectedCustomerId.value = list[0].id
  }
})

watch(() => user.value?.id, (uid) => {
  if (uid) {
    if (!rawCustomers.value?.length) refreshCustomers()
    if (!rawProducts.value?.length) refreshProducts()
  }
})

const selectedCustomer = computed(() => {
  if (isCustomCustomer.value) return null
  return (rawCustomers.value || []).find(c => c.id === selectedCustomerId.value) || null
})

const deliveryAddress = ref('')
const paymentTerms = ref('30 Days')

const isFirstOrderForCustomer = computed(() => {
  if (isCustomCustomer.value) return true
  if (!selectedCustomer.value) return false
  const count = (selectedCustomer.value as any).orderCount ?? (selectedCustomer.value as any)._count?.orders ?? 0
  return count === 0
})

const availablePaymentTerms = computed(() => {
  const options: Array<{ label: string; value: string; subtitle?: string }> = []
  
  if (paymentTermsOptions.value && paymentTermsOptions.value.length > 0) {
    options.push(...paymentTermsOptions.value)
  } else {
    options.push(
      { label: '30 Days', value: '30 Days', subtitle: 'Default Term' },
      { label: '15 Days', value: '15 Days' },
      { label: '45 Days', value: '45 Days' },
      { label: '60 Days', value: '60 Days' },
      { label: 'Cash on Delivery (COD)', value: 'COD' },
      { label: 'Due on Receipt', value: 'Due on Receipt' },
      { label: 'Advance Payment', value: 'Advance Payment' }
    )
  }

  // Ensure current paymentTerms value is present in dropdown
  const currentVal = paymentTerms.value
  if (currentVal && !options.some(o => o.value === currentVal || o.label === currentVal)) {
    options.unshift({ label: currentVal, value: currentVal })
  }

  // Ensure customer's profile default term is present
  const custVal = selectedCustomer.value?.paymentTerms
  if (custVal && !options.some(o => o.value === custVal || o.label === custVal)) {
    options.unshift({ label: custVal, value: custVal })
  }

  return options
})

const canCreateOnBehalf = computed(() => ['ADMIN', 'SUPERVISOR'].includes(user.value?.role || ''))
const salesPersonId = ref('')
const isSalesPersonDropdownOpen = ref(false)
const { data: usersList, execute: fetchUsersList } = useFetch<any[]>('/api/users', {
  immediate: false
})

watch(
  () => user.value,
  (u) => {
    if (u?.id && !salesPersonId.value) {
      salesPersonId.value = u.id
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

const selectedSalesPersonLabel = computed(() => {
  const targetId = salesPersonId.value || user.value?.id || ''
  const match = salesPersonOptions.value.find(o => o.value === targetId)
  return match?.label || user.value?.name || 'Unknown'
})

const paymentTermsLabel = computed(() => {
  const val = paymentTerms.value
  if (!val) return ''
  const match = availablePaymentTerms.value.find(o => o.value === val || o.label === val)
  return match?.label || val
})

const syncCustomerPaymentTerms = (cust: any) => {
  if (!cust) return
  const isFirst = (cust.orderCount ?? cust._count?.orders ?? 0) === 0
  if (isFirst) {
    paymentTerms.value = cust.paymentTerms && cust.paymentTerms !== '30 Days' ? cust.paymentTerms : ''
  } else {
    paymentTerms.value = cust.paymentTerms || '30 Days'
  }
}

// Credit information for selected customer
const customerCreditInfo = computed(() => {
  if (isCustomCustomer.value) {
    return {
      status: 'CASH',
      badgeText: 'Cash / Walk-in',
      badgeClass: 'bg-amber-100 text-amber-800 border-amber-300',
      description: 'Walk-in / Ad-hoc Party • Immediate Settlement (No Credit Hold)',
      pendingBalance: 0
    }
  }

  const cust = selectedCustomer.value
  if (!cust) {
    return {
      status: 'UNKNOWN',
      badgeText: 'Select Party',
      badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
      description: 'Choose a customer to load credit & pricing',
      pendingBalance: 0
    }
  }

  // Lookup in Tally Receivables
  const key1 = (cust.name || '').trim().toLowerCase()
  const key2 = (cust.company || '').trim().toLowerCase()
  const tallyParty = tallyPartiesMap.value[key1] || tallyPartiesMap.value[key2]

  if (tallyParty) {
    const bal = Number(tallyParty.closingBalance || tallyParty.closing_balance || 0)
    const overdueDays = Number(tallyParty.overdueDays || 0)
    const isOverdue = overdueDays > 0 || (tallyParty.status && String(tallyParty.status).toUpperCase().includes('OVERDUE'))

    if (isOverdue) {
      return {
        status: 'OVERDUE',
        badgeText: `Overdue (${overdueDays}d)`,
        badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
        description: `Pending Balance: ₹${Math.round(bal).toLocaleString('en-IN')} • Overdue Bills Detected`,
        pendingBalance: bal
      }
    }

    return {
      status: 'OK',
      badgeText: 'Credit OK',
      badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
      description: `Pending Balance: ₹${Math.round(bal).toLocaleString('en-IN')} • Standard Terms: ${cust.paymentTerms || '30 Days'}`,
      pendingBalance: bal
    }
  }

  // Fallback if not in Tally receivables snapshot
  return {
    status: 'OK',
    badgeText: 'Credit OK',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    description: `Standard Terms: ${cust.paymentTerms || '30 Days'} • No outstanding alerts`,
    pendingBalance: 0
  }
})

// Customer Last Prices map
const customerLastPrices = ref<Record<string, any>>({})
const loadingLastPrices = ref(false)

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
      finalRate = Number(hp.unitPrice ?? (withoutTax * (1 + taxRate / 100)))
    } else {
      finalRate = withoutTax * (1 + taxRate / 100)
    }
  } else if (hp.unitPrice !== null && hp.unitPrice !== undefined && Number(hp.unitPrice) > 0) {
    const uPrice = Number(hp.unitPrice)
    if (isIncl) {
      finalRate = uPrice
      withoutTax = taxRate > 0 ? (finalRate / (1 + taxRate / 100)) : finalRate
    } else {
      withoutTax = uPrice
      finalRate = withoutTax * (1 + taxRate / 100)
    }
  } else if (hp.lastPrice !== null && hp.lastPrice !== undefined && Number(hp.lastPrice) > 0) {
    const lp = Number(hp.lastPrice)
    if (isIncl) {
      finalRate = lp
      withoutTax = taxRate > 0 ? (finalRate / (1 + taxRate / 100)) : finalRate
    } else {
      withoutTax = lp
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

const loadCustomerLastPrices = async (custId: string) => {
  if (!custId || isCustomCustomer.value) {
    customerLastPrices.value = {}
    return
  }

  const productIds = (rawProducts.value || []).map(p => p.id)
  if (productIds.length === 0) return

  loadingLastPrices.value = true
  try {
    const res = await $fetch<any>(`/api/customers/${custId}/last-prices`, {
      method: 'POST',
      body: { productIds }
    })
    customerLastPrices.value = res?.prices || {}
  } catch (err) {
    console.error('Failed to load last prices:', err)
  } finally {
    loadingLastPrices.value = false
  }
}

watch(selectedCustomerId, (newId) => {
  if (newId) {
    loadCustomerLastPrices(newId)
    // Update delivery address from customer default
    const cust = (rawCustomers.value || []).find(c => c.id === newId)
    if (cust) {
      deliveryAddress.value = cust.address || cust.city || ''
      syncCustomerPaymentTerms(cust)
    }
  }
}, { immediate: true })

// ── SMART QUICK ORDER (OPTION B) CATALOG & SEARCH ──────────────
const searchQuery = ref('')
const selectedCategory = ref('All')
const activeQuickChip = ref<string>('')
const stockFilter = ref<'all' | 'in_stock' | 'out_of_stock'>('all')

const PORTAL_PILLS = ['All', 'Plywood', 'MDF / HDHMR', 'Laminates', 'Doors', 'Hardware', 'Adhesives', 'Appliances'] as const
const CONTEXTUAL_CHIPS = [
  { label: '18mm', token: '18mm' },
  { label: '16.75mm', token: '16.75mm' },
  { label: '12mm', token: '12mm' },
  { label: 'BSL', token: 'bsl' },
  { label: 'OSL', token: 'osl' },
  { label: 'BWP / 710', token: 'bwp' },
  { label: 'MR', token: 'mr' },
  { label: '0° Crank', token: '0 crank' }
]

const smartProductsMap = computed<Record<string, SmartProduct>>(() => {
  const map: Record<string, SmartProduct> = {}
  for (const p of rawProducts.value || []) {
    map[p.id] = transformProductToSmart(p)
  }
  return map
})

const portalVisibleProducts = computed(() => {
  return (rawProducts.value || []).filter(p => smartProductsMap.value[p.id]?.isPortalVisible !== false)
})

// Category Counts & Sorted List (for "All Groups" modal + Option B Pills)
const categoryCounts = computed(() => {
  const counts: Record<string, number> = {
    All: portalVisibleProducts.value.length
  }
  for (const p of portalVisibleProducts.value) {
    const s = smartProductsMap.value[p.id]
    if (s) {
      counts[s.portalCategory] = (counts[s.portalCategory] || 0) + 1
    }
    const rawCat = p.category?.name || p.categoryName || 'Other'
    counts[rawCat] = (counts[rawCat] || 0) + 1
  }
  return counts
})

const allCategories = computed(() => {
  const set = new Set<string>()
  for (const p of portalVisibleProducts.value) {
    const name = p.category?.name || p.categoryName
    if (name) set.add(name)
  }
  const sorted = Array.from(set).sort((a, b) => (categoryCounts.value[b] || 0) - (categoryCounts.value[a] || 0))
  return ['All', ...sorted]
})

const topCategories = computed(() => {
  const pills: string[] = [...PORTAL_PILLS]
  if (selectedCategory.value && !pills.includes(selectedCategory.value)) {
    pills.splice(1, 0, selectedCategory.value)
  }
  return pills
})

// Category Selector Modal / Sheet
const isCategoryModalOpen = ref(false)
const categorySearchQuery = ref('')

const openCategoryModal = () => {
  categorySearchQuery.value = ''
  isCategoryModalOpen.value = true
  pushModalHistory('category')
  animateModalEntry('.category-modal-card', false)
}

const closeCategoryModal = () => {
  isCategoryModalOpen.value = false
  popModalHistory()
}

const selectCategoryFromModal = (cat: string) => {
  selectedCategory.value = cat
  closeCategoryModal()
}

const filteredModalCategories = computed(() => {
  const q = categorySearchQuery.value.trim().toLowerCase()
  const cats = allCategories.value
  if (!q) return cats
  return cats.filter(c => c.toLowerCase().includes(q))
})

// Stock counts for filter pills
const stockCounts = computed(() => {
  let inStock = 0
  let outOfStock = 0
  const list = portalVisibleProducts.value
  for (const p of list) {
    if (Number(p.stock) > 0) inStock++
    else outOfStock++
  }
  return {
    all: list.length,
    inStock,
    outOfStock
  }
})

const filteredProducts = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  const chip = activeQuickChip.value.trim().toLowerCase()
  const cat = selectedCategory.value
  const stockMode = stockFilter.value
  const combinedQuery = [q, chip].filter(Boolean).join(' ')

  const list = portalVisibleProducts.value.filter(p => {
    // 1. Stock availability filter
    if (stockMode === 'in_stock' && !(Number(p.stock) > 0)) return false
    if (stockMode === 'out_of_stock' && Number(p.stock) > 0) return false

    const s = smartProductsMap.value[p.id]

    // 2. Category / Group filter
    if (cat !== 'All') {
      const rawCat = p.category?.name || p.categoryName || ''
      const matchPortalCat = s?.portalCategory === cat
      const matchRawCat = rawCat === cat
      if (!matchPortalCat && !matchRawCat) return false
    }

    return true
  })

  // Traditional Create Order search & relevance ranking
  if (combinedQuery) {
    return rankAndFilter(list, combinedQuery, {
      primary: (p) => p.name || '',
      secondary: (p) => [p.sku, getProductAlias(p)],
      meta: (p) => [p.category?.name, p.categoryName, p.brand, smartProductsMap.value[p.id]?.displayTitle]
    })
  }

  return list
})

// ── CATALOG PAGINATION & PROGRESSIVE SCROLL ───────────────────
const PAGE_BATCH_SIZE = 30
const visibleProductCount = ref(PAGE_BATCH_SIZE)

const displayedProducts = computed(() => {
  return filteredProducts.value.slice(0, visibleProductCount.value)
})

const hasMoreProducts = computed(() => {
  return visibleProductCount.value < filteredProducts.value.length
})

const loadMoreProducts = () => {
  if (hasMoreProducts.value) {
    visibleProductCount.value += PAGE_BATCH_SIZE
  }
}

// Reset visible count when search, category, chip or stock filter changes
watch([searchQuery, selectedCategory, activeQuickChip, stockFilter], () => {
  visibleProductCount.value = PAGE_BATCH_SIZE
  nextTick(() => {
    animateProductCards()
  })
})

const infiniteScrollSentinel = ref<HTMLElement | null>(null)
let scrollObserver: IntersectionObserver | null = null
const isSearchPinned = ref(false)

const handleWindowScroll = () => {
  if (typeof window !== 'undefined') {
    const scrollTop = window.scrollY || document.documentElement.scrollTop
    isSearchPinned.value = scrollTop > 220
  }

  if (!hasMoreProducts.value) return
  const scrollHeight = document.documentElement.scrollHeight
  const scrollTop = window.scrollY || document.documentElement.scrollTop
  const clientHeight = window.innerHeight || document.documentElement.clientHeight
  if (scrollHeight - (scrollTop + clientHeight) < 400) {
    loadMoreProducts()
  }
}

const scrollToTop = () => {
  if (typeof window !== 'undefined') {
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
}

const setupScrollObserver = () => {
  if (typeof window === 'undefined') return
  if (scrollObserver) {
    scrollObserver.disconnect()
    scrollObserver = null
  }

  if ('IntersectionObserver' in window) {
    scrollObserver = new IntersectionObserver(
      (entries) => {
        const target = entries[0]
        if (target && target.isIntersecting) {
          loadMoreProducts()
        }
      },
      {
        root: null,
        rootMargin: '400px',
        threshold: 0.05
      }
    )

    if (infiniteScrollSentinel.value) {
      scrollObserver.observe(infiniteScrollSentinel.value)
    }
  }
}

watch(infiniteScrollSentinel, (el) => {
  if (el && scrollObserver) {
    scrollObserver.disconnect()
    scrollObserver.observe(el)
  }
})

// ── UNIQUE ALIAS & TAX HELPERS ─────────────────────────────────
const getProductAlias = (item: any): string | null => {
  if (!item) return null
  const name = (item.name || item.customName || '').trim().toLowerCase()
  if (item.alias && item.alias.trim().toLowerCase() !== name) {
    return item.alias.trim()
  }
  if (item.sku && item.sku.trim().toLowerCase() !== name) {
    return item.sku.trim()
  }
  return null
}

const getItemTaxRate = (c: CartItem | any): number => {
  if (!c) return 18
  if (c.isCustom) {
    if (c.customTaxRate != null && !isNaN(Number(c.customTaxRate))) {
      return Number(c.customTaxRate)
    }
    return 18
  }
  const p = (rawProducts.value || []).find(x => x.id === c.id)
  if (p && p.taxRate != null && !isNaN(Number(p.taxRate))) {
    return Number(p.taxRate)
  }
  return 18
}

// ── CART STATE ─────────────────────────────────────────────────
interface CartItem {
  id: string
  isCustom?: boolean
  customName?: string
  customSpec?: string
  customUnit?: string
  customTaxRate?: number
  qty: number
  customPrice: number
  isTaxInclusive: boolean
  applyLastPrice: boolean
  isExpanded: boolean
}

const cart = ref<Record<string, CartItem>>({})
const isCartDrawerOpen = ref(false)
let customItemCounter = 1

const cartItemsList = computed(() => {
  return Object.keys(cart.value).map(id => cart.value[id])
})

const totalUnitsCount = computed(() => {
  return Object.keys(cart.value).reduce((sum, id) => sum + (cart.value[id]?.qty || 0), 0)
})

const totalItemsCount = computed(() => {
  return Object.keys(cart.value).length
})

const getCartLineTotal = (c: CartItem) => {
  const taxRate = getItemTaxRate(c)
  const qty = Math.max(0, Number(c.qty) || 0)
  const rate = Math.max(0, Number(c.customPrice) || 0)
  if (c.isTaxInclusive) return Number((rate * qty).toFixed(2))
  return Number((rate * qty * (1 + taxRate / 100)).toFixed(2))
}

const getCartProduct = (c: CartItem) => {
  if (c.isCustom) return null
  return (rawProducts.value || []).find(x => x.id === c.id) || null
}

// Totals Calculation
const cartTotals = computed(() => {
  let taxableTotal = 0
  let gstTotal = 0
  let grandTotal = 0

  for (const id of Object.keys(cart.value)) {
    const c = cart.value[id]
    if (!c || c.qty <= 0) continue

    const taxRate = getItemTaxRate(c)
    const qty = Number(c.qty) || 1
    const rate = Number(c.customPrice) || 0

    if (c.isTaxInclusive) {
      const totalWithTax = Number((rate * qty).toFixed(2))
      const base = taxRate > 0 ? Number((totalWithTax / (1 + (taxRate / 100))).toFixed(2)) : totalWithTax
      const gst = Number((totalWithTax - base).toFixed(2))
      taxableTotal += base
      gstTotal += gst
      grandTotal += totalWithTax
    } else {
      const base = Number((rate * qty).toFixed(2))
      const gst = Number((base * (taxRate / 100)).toFixed(2))
      const lineTotal = Number((base + gst).toFixed(2))
      taxableTotal += base
      gstTotal += gst
      grandTotal += lineTotal
    }
  }

  return {
    taxableTotal: Number(taxableTotal.toFixed(2)),
    gstTotal: Number(gstTotal.toFixed(2)),
    grandTotal: Number(grandTotal.toFixed(2))
  }
})

// Cart Actions
const addToCart = (product: any, change: number = 1) => {
  const id = product.id
  if (!cart.value[id]) {
    cart.value[id] = {
      id,
      qty: Math.max(1, change),
      customPrice: Number(product.price) || 0,
      isTaxInclusive: false,
      applyLastPrice: false,
      isExpanded: false
    }
  } else {
    cart.value[id].qty = Math.max(1, cart.value[id].qty + change)
  }
}

const setDirectCartQty = (id: string, val: string | number, inputEl?: HTMLInputElement | null) => {
  const num = parseInt(String(val)) || 0
  if (cart.value[id]) {
    const safeQty = Math.max(1, num)
    cart.value[id].qty = safeQty
    if (inputEl) inputEl.value = String(safeQty)
  } else if (num > 0) {
    const p = (rawProducts.value || []).find(x => x.id === id)
    if (p) {
      cart.value[id] = {
        id,
        qty: num,
        customPrice: Number(p.price) || 0,
        isTaxInclusive: false,
        applyLastPrice: false,
        isExpanded: false
      }
    }
  }
}

const toggleItemAccordion = (id: string) => {
  if (cart.value[id]) {
    cart.value[id].isExpanded = !cart.value[id].isExpanded
  }
}

const isDeleteItemModalOpen = ref(false)
const pendingDeleteItem = ref<CartItem | null>(null)

const requestDeleteCartItem = (c: CartItem) => {
  pendingDeleteItem.value = c
  isDeleteItemModalOpen.value = true
}

const confirmDeleteCartItem = () => {
  if (pendingDeleteItem.value) {
    deleteCartItem(pendingDeleteItem.value.id)
  }
  pendingDeleteItem.value = null
  isDeleteItemModalOpen.value = false
}

const deleteCartItem = (id: string) => {
  delete cart.value[id]
  if (Object.keys(cart.value).length === 0) {
    isCartDrawerOpen.value = false
  }
}

const applyLastPriceToItem = (id: string) => {
  const lp = customerLastPrices.value[id]
  const priceVal = lp?.unitPrice ?? lp?.lastPrice
  if (lp && priceVal && cart.value[id]) {
    cart.value[id].customPrice = Number(priceVal)
    cart.value[id].applyLastPrice = true
  }
}

// ── GSAP ANIMATIONS ────────────────────────────────────────────
const animateProductCards = () => {
  nextTick(() => {
    const cards = document.querySelectorAll('.quick-product-card')
    if (cards.length > 0) {
      gsap.fromTo(cards, 
        { opacity: 0, y: 12 },
        { opacity: 1, y: 0, duration: 0.28, stagger: 0.02, ease: 'power2.out', clearProps: 'transform,opacity' }
      )
    }
  })
}

const animateCartPill = () => {
  nextTick(() => {
    const pill = document.querySelector('.floating-cart-pill')
    if (pill) {
      gsap.fromTo(pill,
        { y: 35, opacity: 0, scale: 0.94 },
        { y: 0, opacity: 1, scale: 1, duration: 0.35, ease: 'back.out(1.4)' }
      )
    }
  })
}

const animateModalEntry = (_cardSelector: string, _isDrawer = false) => {
  // Handled via zero-flash CSS .modal-enter-smooth animation
}

const animateButtonTap = (el?: HTMLElement | EventTarget | null) => {
  if (!el || !(el instanceof HTMLElement)) return
  gsap.fromTo(el,
    { scale: 0.85 },
    { scale: 1, duration: 0.18, ease: 'back.out(2.5)' }
  )
}

// ── MODAL NAVIGATION & BROWSER/MOBILE BACK BUTTON STACK ────────
let internalPopCounter = 0

const pushModalHistory = (name: string) => {
  if (typeof window !== 'undefined') {
    window.history.pushState({ ...(window.history.state || {}), quickOrderModal: name }, '')
  }
}

const popModalHistory = () => {
  if (typeof window !== 'undefined' && window.history.state?.quickOrderModal) {
    internalPopCounter++
    window.history.back()
  }
}

const onPopState = (e: PopStateEvent) => {
  if (internalPopCounter > 0) {
    internalPopCounter--
    return
  }

  // Handle hardware / browser back button in priority order of modal hierarchy:
  if (isPriceHistoryOpen.value) {
    isPriceHistoryOpen.value = false
    return
  }
  if (isItemModalOpen.value) {
    isItemModalOpen.value = false
    return
  }
  if (isRateCalcModalOpen.value) {
    isRateCalcModalOpen.value = false
    return
  }
  if (isCustomItemModalOpen.value) {
    isCustomItemModalOpen.value = false
    return
  }
  if (isCheckoutModalOpen.value) {
    isCheckoutModalOpen.value = false
    return
  }
  if (isServiceModalOpen.value) {
    isServiceModalOpen.value = false
    return
  }
  if (isVehicleModalOpen.value) {
    isVehicleModalOpen.value = false
    return
  }
  if (isPaymentTermsModalOpen.value) {
    isPaymentTermsModalOpen.value = false
    return
  }
  if (isOrderDetailsOpen.value) {
    isOrderDetailsOpen.value = false
    return
  }
  if (isTaxBreakdownOpen.value) {
    isTaxBreakdownOpen.value = false
    return
  }
  if (isCategoryModalOpen.value) {
    isCategoryModalOpen.value = false
    return
  }
  if (isCustomerModalOpen.value) {
    isCustomerModalOpen.value = false
    return
  }
  if (isSearchOverlayOpen.value) {
    isSearchOverlayOpen.value = false
    isSwappingProduct.value = false
    return
  }
  if (isCartDrawerOpen.value) {
    isCartDrawerOpen.value = false
    return
  }
}

onMounted(() => {
  if (typeof window !== 'undefined') {
    window.addEventListener('popstate', onPopState)
    window.addEventListener('scroll', handleWindowScroll, { passive: true })
    window.addEventListener('beforeunload', handleBeforeUnload)
    setupScrollObserver()
  }
  nextTick(() => {
    gsap.from('.quick-top-nav', {
      y: -10,
      opacity: 0,
      duration: 0.3,
      ease: 'power2.out'
    })
    gsap.from('.quick-order-header', {
      y: -14,
      opacity: 0,
      duration: 0.35,
      ease: 'power2.out'
    })
    animateProductCards()
  })
})

onUnmounted(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('popstate', onPopState)
    window.removeEventListener('scroll', handleWindowScroll)
    window.removeEventListener('beforeunload', handleBeforeUnload)
  }
  if (scrollObserver) {
    scrollObserver.disconnect()
    scrollObserver = null
  }
})

const handleBeforeUnload = (e: BeforeUnloadEvent) => {
  if (totalItemsCount.value > 0 && !isOrderCompleted.value && !isDiscardConfirmed.value) {
    e.preventDefault()
    e.returnValue = ''
  }
}

// Header / Page Back Button handler
const handlePageBack = () => {
  if (isPriceHistoryOpen.value) {
    closePriceHistory()
    return
  }
  if (isRateCalcModalOpen.value) {
    closeRateCalcModal()
    return
  }
  if (isCustomItemModalOpen.value) {
    closeCustomItemModal()
    return
  }
  if (isCheckoutModalOpen.value) {
    isCheckoutModalOpen.value = false
    popModalHistory()
    return
  }
  if (isServiceModalOpen.value) {
    isServiceModalOpen.value = false
    popModalHistory()
    return
  }
  if (isVehicleModalOpen.value) {
    isVehicleModalOpen.value = false
    popModalHistory()
    return
  }
  if (isPaymentTermsModalOpen.value) {
    isPaymentTermsModalOpen.value = false
    popModalHistory()
    return
  }
  if (isOrderDetailsOpen.value) {
    closeOrderDetailsSheet()
    return
  }
  if (isTaxBreakdownOpen.value) {
    closeTaxBreakdown()
    return
  }
  if (isCategoryModalOpen.value) {
    closeCategoryModal()
    return
  }
  if (isCustomerModalOpen.value) {
    closeCustomerModal()
    return
  }
  if (isSearchOverlayOpen.value) {
    closeSearchOverlay()
    return
  }
  if (isCartDrawerOpen.value) {
    closeCartDrawer()
    return
  }

  if (totalItemsCount.value > 0 && !isOrderCompleted.value) {
    pendingNavigationTarget = '/dashboard/orders'
    showDiscardModal.value = true
    return
  }
  router.push('/dashboard/orders')
}

// Modal Open / Close wrappers
const openCartDrawer = () => {
  isCartDrawerOpen.value = true
  pushModalHistory('cart')
  animateModalEntry('.cart-drawer-card', true)
}

const closeCartDrawer = () => {
  isCartDrawerOpen.value = false
  popModalHistory()
}

// ── CUSTOM NON-CATALOG ITEM MODAL ──────────────────────────────
const isCustomItemModalOpen = ref(false)
const editingCustomItemId = ref<string | null>(null)
const customItemForm = ref({
  name: '',
  spec: '',
  qty: 25,
  unit: 'Sheets',
  rate: 1850,
  taxRate: 18,
  isTaxInclusive: false
})

const openCustomItemModal = (prefillTitle: string = '', isService: boolean = false) => {
  editingCustomItemId.value = null
  customItemForm.value = {
    name: prefillTitle || '',
    spec: isService ? 'Service / Labour / Freight' : '',
    qty: isService ? 1 : 25,
    unit: isService ? 'SERVICE' : 'Sheets',
    rate: isService ? 500 : 1850,
    taxRate: 18,
    isTaxInclusive: false
  }
  isCustomItemModalOpen.value = true
  pushModalHistory('custom-item')
  animateModalEntry('.custom-item-card', false)
}

// ── DEDICATED ADD SERVICE MODAL (BUSY Services + Custom Service Fallback) ──
const isServiceModalOpen = ref(false)
const isServiceDropdownOpen = ref(false)
const editingServiceItemId = ref<string | null>(null)
const serviceCatalogItems = computed(() => {
  return (rawProducts.value || []).filter((p: any) => {
    const cat = String(p.category?.name || p.categoryName || '').trim().toLowerCase()
    return cat === 'services' || cat === 'service'
  })
})
const serviceModalState = ref<{
  selectedProductId: string | null
  customName: string
  qty: number
  rate: number
  isTaxInclusive: boolean
  notes: string
  isCustomMode: boolean
}>({
  selectedProductId: null,
  customName: '',
  qty: 1,
  rate: 0,
  isTaxInclusive: false,
  notes: '',
  isCustomMode: false
})

const selectServiceProduct = (svc: any) => {
  serviceModalState.value.selectedProductId = svc.id
  serviceModalState.value.isCustomMode = false
  serviceModalState.value.rate = Number(svc.price) || 0
}

const selectServiceFromDropdown = (val: string) => {
  isServiceDropdownOpen.value = false
  if (val === '__CUSTOM__') {
    serviceModalState.value.selectedProductId = null
    serviceModalState.value.isCustomMode = true
    return
  }
  const found = serviceCatalogItems.value.find((s: any) => s.id === val)
  if (found) {
    selectServiceProduct(found)
  }
}

const openServiceItemModal = () => {
  editingServiceItemId.value = null
  const list = serviceCatalogItems.value
  const first = list[0] || null
  serviceModalState.value = {
    selectedProductId: first ? first.id : null,
    customName: '',
    qty: 1,
    rate: first ? (Number(first.price) || 0) : 500,
    isTaxInclusive: false,
    notes: '',
    isCustomMode: !first
  }
  isServiceDropdownOpen.value = false
  isServiceModalOpen.value = true
  pushModalHistory('service-item')
}

const openSwapServiceModal = () => {
  const st = itemModalState.value
  const currentId = st.originalProductId || st.product?.id || null
  editingServiceItemId.value = currentId
  const isCustomSvc = Boolean(st.isCustom)
  serviceModalState.value = {
    selectedProductId: isCustomSvc ? null : (st.product?.id || null),
    customName: isCustomSvc ? (st.customName || st.product?.name || '') : '',
    qty: 1,
    rate: Number(st.rate) || 0,
    isTaxInclusive: Boolean(st.isTaxInclusive),
    notes: st.notes || '',
    isCustomMode: isCustomSvc
  }
  closeItemConfigModal()
  isServiceDropdownOpen.value = false
  isServiceModalOpen.value = true
  pushModalHistory('service-item')
}

const closeServiceModal = () => {
  isServiceDropdownOpen.value = false
  isServiceModalOpen.value = false
  editingServiceItemId.value = null
  popModalHistory()
}

const scrollToCartItem = (id: string) => {
  if (!id) return
  nextTick(() => {
    setTimeout(() => {
      document.getElementById(`cart-item-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 60)
  })
}

const saveServiceItem = () => {
  const st = serviceModalState.value
  const qty = Math.max(1, Number(st.qty) || 1)
  const rate = Math.max(0, Number(st.rate) || 0)
  const prevId = editingServiceItemId.value
  let savedId = ''

  if (!st.isCustomMode && st.selectedProductId) {
    if (prevId && prevId !== st.selectedProductId) {
      delete cart.value[prevId]
    }
    savedId = st.selectedProductId
    cart.value[st.selectedProductId] = {
      id: st.selectedProductId,
      qty,
      customPrice: rate,
      isTaxInclusive: st.isTaxInclusive,
      applyLastPrice: false,
      customSpec: st.notes.trim(),
      isExpanded: false
    }
  } else {
    const name = st.customName.trim()
    if (!name) {
      alert('Please enter a service name')
      return
    }
    const isExistingCustom = Boolean(prevId && cart.value[prevId]?.isCustom)
    const id = isExistingCustom ? prevId! : `CUSTOM_SVC_${Date.now()}_${customItemCounter++}`
    if (prevId && prevId !== id) {
      delete cart.value[prevId]
    }
    savedId = id
    cart.value[id] = {
      id,
      isCustom: true,
      customName: name,
      customSpec: st.notes.trim(),
      customUnit: 'SERVICE',
      qty,
      customPrice: rate,
      isTaxInclusive: st.isTaxInclusive,
      applyLastPrice: false,
      isExpanded: false
    }
  }
  closeServiceModal()
  if (!prevId && savedId) scrollToCartItem(savedId)
}

const openEditCustomItemModal = (c: CartItem) => {
  if (!c) return
  const taxRate = Number(c.customTaxRate ?? 18)
  isSwappingProduct.value = false
  itemModalState.value = {
    originalProductId: c.id,
    isCustom: true,
    customName: c.customName || '',
    customUnit: c.customUnit || 'Sheets',
    customTaxRate: taxRate,
    product: {
      id: c.id,
      name: c.customName || '',
      unit: c.customUnit || 'Sheets',
      taxRate,
      stock: 0
    },
    smart: null,
    qty: Math.max(1, Number(c.qty) || 1),
    rate: Number(c.customPrice) || 0,
    isTaxInclusive: Boolean(c.isTaxInclusive),
    notes: c.customSpec || '',
    sqftRequired: '',
    sqftRateInput: ''
  }
  isItemModalOpen.value = true
  pushModalHistory('item-config')
  animateModalEntry('.item-config-card', false)
}

const closeCustomItemModal = () => {
  isCustomItemModalOpen.value = false
  editingCustomItemId.value = null
  popModalHistory()
}

const addCustomItemToCart = () => {
  if (!customItemForm.value.name.trim()) {
    alert('Please enter an item title / description')
    return
  }

  const cid = editingCustomItemId.value && cart.value[editingCustomItemId.value]
    ? editingCustomItemId.value
    : `custom_${customItemCounter++}`
  cart.value[cid] = {
    id: cid,
    isCustom: true,
    customName: customItemForm.value.name.trim(),
    customSpec: customItemForm.value.spec.trim(),
    customUnit: customItemForm.value.unit,
    customTaxRate: Number(customItemForm.value.taxRate ?? 18),
    qty: Math.max(1, Number(customItemForm.value.qty) || 1),
    customPrice: Number(customItemForm.value.rate) || 0,
    isTaxInclusive: customItemForm.value.isTaxInclusive,
    applyLastPrice: false,
    isExpanded: false
  }

  const isNewCustomItem = !editingCustomItemId.value
  isCustomItemModalOpen.value = false
  editingCustomItemId.value = null
  if (isSearchOverlayOpen.value) {
    isSearchOverlayOpen.value = false
    isSwappingProduct.value = false
  }
  popModalHistory()
  if (isNewCustomItem) scrollToCartItem(cid)
}

// ── SQ.FT RATE CALCULATOR MODAL ────────────────────────────────
const isRateCalcModalOpen = ref(false)
const rateCalcTargetId = ref<string | null>(null)
const rateCalcState = ref({
  length: 8,
  width: 4,
  sqftRate: 65,
  title: 'Sheet Rate Calculator'
})

const calculatedSheetArea = computed(() => {
  return Number((rateCalcState.value.length * rateCalcState.value.width).toFixed(2))
})

const calculatedSheetRate = computed(() => {
  return Math.round(calculatedSheetArea.value * (Number(rateCalcState.value.sqftRate) || 0))
})

const openRateCalc = (targetId: string | null = null, defaultTitle: string = 'Sheet Rate Calculator') => {
  rateCalcTargetId.value = targetId
  rateCalcState.value.title = defaultTitle
  rateCalcState.value.length = 8
  rateCalcState.value.width = 4
  rateCalcState.value.sqftRate = 65
  isRateCalcModalOpen.value = true
  pushModalHistory('rate-calc')
  animateModalEntry('.rate-calc-card', false)
}

const closeRateCalcModal = () => {
  isRateCalcModalOpen.value = false
  rateCalcTargetId.value = null
  popModalHistory()
}

const applyCalculatedRate = () => {
  const rate = calculatedSheetRate.value
  if (rateCalcTargetId.value === 'custom_form') {
    customItemForm.value.rate = rate
  } else if (rateCalcTargetId.value === 'item_modal') {
    onModalRateInput(String(rate))
  } else if (rateCalcTargetId.value && cart.value[rateCalcTargetId.value]) {
    cart.value[rateCalcTargetId.value].customPrice = rate
    cart.value[rateCalcTargetId.value].applyLastPrice = false
  }
  closeRateCalcModal()
}

// ── ITEM CONFIGURATOR MODAL (+ ADD / EDIT WITH SQ.FT. CALCULATOR) ──
const isItemModalOpen = ref(false)
const isSwappingProduct = ref(false)
const itemModalState = ref<{
  originalProductId: string | null
  isCustom?: boolean
  customName?: string
  customUnit?: string
  customTaxRate?: number
  product: any
  smart: SmartProduct | null
  qty: number
  rate: number
  isTaxInclusive: boolean
  notes: string
  sqftRequired: string
  sqftRateInput: string
}>({
  originalProductId: null,
  isCustom: false,
  customName: '',
  customUnit: 'Sheets',
  customTaxRate: 18,
  product: null,
  smart: null,
  qty: 1,
  rate: 0,
  isTaxInclusive: false,
  notes: '',
  sqftRequired: '',
  sqftRateInput: ''
})

const selectReplacementProduct = (newProd: any) => {
  if (!newProd) return
  const smart = smartProductsMap.value[newProd.id] || null
  const hp = customerLastPrices.value[newProd.id]
  const lastPrice = hp ? Number(hp.unitPrice || hp.lastPrice || 0) : 0
  const rate = lastPrice > 0 ? lastPrice : Number(newProd.price || 0)
  const isTaxInclusive = hp ? Boolean(hp.isTaxInclusive) : false
  const area = smart?.sqftPerUnit || 0

  itemModalState.value.isCustom = false
  itemModalState.value.product = newProd
  itemModalState.value.smart = smart
  itemModalState.value.rate = rate
  itemModalState.value.isTaxInclusive = isTaxInclusive
  itemModalState.value.sqftRequired = area > 0 ? String(Number((itemModalState.value.qty * area).toFixed(2))) : ''
  itemModalState.value.sqftRateInput = area > 0 && rate > 0 ? (rate / area).toFixed(2) : ''
  closeSearchOverlay()
}

const isServiceCartItem = (c: any) => {
  if (!c) return false
  if (c.customUnit === 'SERVICE') return true
  const prod = getCartProduct(c)
  const cat = (prod?.category?.name || prod?.categoryName || '').toLowerCase()
  return cat === 'services' || cat === 'service'
}

const getCartSqftRate = (productId: string, price: number): { perSqft: string; area: number } | null => {
  const area = smartProductsMap.value[productId]?.sqftPerUnit
  if (!area || area <= 0 || !price) return null
  return {
    perSqft: (price / area).toFixed(2),
    area
  }
}

const isItemModalService = computed(() => {
  const st = itemModalState.value
  if (st.isCustom && st.customUnit === 'SERVICE') return true
  const cat = String(st.product?.category?.name || st.product?.categoryName || '').trim().toLowerCase()
  return cat === 'service' || cat === 'services'
})

const customItemLineSummary = computed(() => {
  const taxRate = Number(customItemForm.value.taxRate ?? 18)
  const qty = Math.max(1, Number(customItemForm.value.qty) || 1)
  const rate = Math.max(0, Number(customItemForm.value.rate) || 0)
  const raw = rate * qty
  if (customItemForm.value.isTaxInclusive) {
    const total = Number(raw.toFixed(2))
    const base = taxRate > 0 ? Number((total / (1 + taxRate / 100)).toFixed(2)) : total
    const gst = Math.max(0, Number((total - base).toFixed(2)))
    return { base, gst, total, taxRate, isIncl: true }
  }
  const base = Number(raw.toFixed(2))
  const gst = Number((base * (taxRate / 100)).toFixed(2))
  const total = Number((base + gst).toFixed(2))
  return { base, gst, total, taxRate, isIncl: false }
})

const itemModalLastPriceBreakdown = computed(() => {
  const pid = itemModalState.value.product?.id
  if (!pid || itemModalState.value.isCustom) return null
  const hp = customerLastPrices.value[pid]
  return hp ? getBilledBreakdown(hp) : null
})

const itemModalLineSummary = computed(() => {
  const prod = itemModalState.value.product
  const taxRate = itemModalState.value.isCustom
    ? Number(itemModalState.value.customTaxRate ?? 18)
    : Number(prod?.taxRate ?? 18)
  const qty = Math.max(1, Number(itemModalState.value.qty) || 1)
  const rate = Math.max(0, Number(itemModalState.value.rate) || 0)
  const raw = rate * qty
  if (itemModalState.value.isTaxInclusive) {
    const total = Number(raw.toFixed(2))
    const base = taxRate > 0 ? Number((total / (1 + taxRate / 100)).toFixed(2)) : total
    const gst = Math.max(0, Number((total - base).toFixed(2)))
    return { base, gst, total, taxRate, isIncl: true }
  }
  const base = Number(raw.toFixed(2))
  const gst = Number((base * (taxRate / 100)).toFixed(2))
  const total = Number((base + gst).toFixed(2))
  return { base, gst, total, taxRate, isIncl: false }
})

const openItemConfigModal = (product: any) => {
  if (!product) return
  const existing = cart.value[product.id]
  const smart = smartProductsMap.value[product.id] || null
  const hp = customerLastPrices.value[product.id]
  const lastPrice = hp ? Number(hp.unitPrice || hp.lastPrice || 0) : 0

  const isSvc = ['service', 'services'].includes(String(product.category?.name || product.categoryName || '').trim().toLowerCase())
  const qty = isSvc ? 1 : (existing ? existing.qty : 1)
  const rate = existing ? existing.customPrice : (lastPrice > 0 ? lastPrice : Number(product.price || 0))
  const isTaxInclusive = existing ? existing.isTaxInclusive : Boolean(hp?.isTaxInclusive)
  const notes = existing ? (existing.customSpec || '') : ''

  const area = smart?.sqftPerUnit || 0
  isSwappingProduct.value = false
  itemModalState.value = {
    originalProductId: existing ? product.id : null,
    isCustom: false,
    customName: '',
    customUnit: product.unit || 'Sheets',
    customTaxRate: Number(product.taxRate ?? 18),
    product,
    smart,
    qty,
    rate,
    isTaxInclusive,
    notes,
    sqftRequired: area > 0 ? String(Number((qty * area).toFixed(2))) : '',
    sqftRateInput: area > 0 && rate > 0 ? (rate / area).toFixed(2) : ''
  }
  isItemModalOpen.value = true
  pushModalHistory('item-config')
  animateModalEntry('.item-config-card', false)
}

const closeItemConfigModal = () => {
  isItemModalOpen.value = false
  popModalHistory()
}

const onModalSqftRequiredInput = (val: string) => {
  itemModalState.value.sqftRequired = val
  const area = itemModalState.value.smart?.sqftPerUnit
  const req = parseFloat(val)
  if (area && area > 0 && !isNaN(req) && req > 0) {
    itemModalState.value.qty = Math.max(1, Math.ceil(req / area))
  }
}

const onModalQtyChange = (newQty: number) => {
  if (isItemModalService.value) {
    itemModalState.value.qty = 1
    return
  }
  const q = Math.max(1, Math.round(Number(newQty) || 1))
  itemModalState.value.qty = q
  const area = itemModalState.value.smart?.sqftPerUnit
  if (area && area > 0) {
    itemModalState.value.sqftRequired = String(Number((q * area).toFixed(2)))
  }
}

const onModalSqftRateInput = (val: string) => {
  itemModalState.value.sqftRateInput = val
  const area = itemModalState.value.smart?.sqftPerUnit
  const r = parseFloat(val)
  if (area && area > 0 && !isNaN(r) && r >= 0) {
    itemModalState.value.rate = Math.round(r * area)
  }
}

const onModalRateInput = (val: string) => {
  const r = Number(val) || 0
  itemModalState.value.rate = r
  const area = itemModalState.value.smart?.sqftPerUnit
  if (area && area > 0 && r >= 0) {
    itemModalState.value.sqftRateInput = (r / area).toFixed(2)
  }
}

const saveItemConfigModal = () => {
  const p = itemModalState.value.product
  if (!p) return
  const rate = Math.max(0, Number(itemModalState.value.rate) || 0)

  if (itemModalState.value.isCustom) {
    const name = (itemModalState.value.customName || p.name || '').trim()
    if (!name) {
      alert('Please enter an item title / description')
      return
    }
    cart.value[p.id] = {
      id: p.id,
      isCustom: true,
      customName: name,
      customSpec: itemModalState.value.notes.trim(),
      customUnit: itemModalState.value.customUnit || 'Sheets',
      customTaxRate: Number(itemModalState.value.customTaxRate ?? 18),
      qty: Math.max(1, Number(itemModalState.value.qty) || 1),
      customPrice: rate,
      isTaxInclusive: itemModalState.value.isTaxInclusive,
      applyLastPrice: false,
      isExpanded: false
    }
    closeItemConfigModal()
    isSearchDropdownOpen.value = false
    if (isSearchOverlayOpen.value) {
      closeSearchOverlay()
    }
    return
  }

  const hp = customerLastPrices.value[p.id]
  const lastPrice = hp ? Number(hp.unitPrice || hp.lastPrice || 0) : 0

  const isNewItem = !itemModalState.value.originalProductId
  if (itemModalState.value.originalProductId && itemModalState.value.originalProductId !== p.id) {
    delete cart.value[itemModalState.value.originalProductId]
  }

  cart.value[p.id] = {
    id: p.id,
    qty: Math.max(1, Number(itemModalState.value.qty) || 1),
    customPrice: rate,
    isTaxInclusive: itemModalState.value.isTaxInclusive,
    applyLastPrice: lastPrice > 0 && rate === lastPrice,
    customSpec: itemModalState.value.notes.trim(),
    isExpanded: false
  }
  closeItemConfigModal()
  isSearchDropdownOpen.value = false
  if (isSearchOverlayOpen.value) {
    closeSearchOverlay()
  }
  if (isNewItem) scrollToCartItem(p.id)
}

// ── PRICE HISTORY MODAL ────────────────────────────────────────
const isPriceHistoryOpen = ref(false)
const phProductId = ref('')
const phProductName = ref('')
const phProductSku = ref('')

const openPriceHistory = (product: any) => {
  phProductId.value = product.id
  phProductName.value = product.name
  phProductSku.value = product.sku || ''
  isPriceHistoryOpen.value = true
  pushModalHistory('price-history')
}

const closePriceHistory = () => {
  isPriceHistoryOpen.value = false
  popModalHistory()
}

const onApplyPriceHistory = (data: any) => {
  const rate = typeof data === 'object' && data !== null ? Number(data.rate) : Number(data)
  const isIncl = typeof data === 'object' && data !== null && data.isTaxInclusive !== undefined
    ? Boolean(data.isTaxInclusive)
    : undefined

  if (phProductId.value && rate > 0) {
    if (isItemModalOpen.value && itemModalState.value.product?.id === phProductId.value) {
      if (isIncl !== undefined) itemModalState.value.isTaxInclusive = isIncl
      onModalRateInput(String(rate))
    }
    if (!cart.value[phProductId.value]) {
      const p = (rawProducts.value || []).find(x => x.id === phProductId.value)
      if (p) addToCart(p, 1)
    }
    if (cart.value[phProductId.value]) {
      cart.value[phProductId.value].customPrice = rate
      if (isIncl !== undefined) cart.value[phProductId.value].isTaxInclusive = isIncl
      cart.value[phProductId.value].applyLastPrice = true
    }
  }
  closePriceHistory()
}

// ── CUSTOMER SELECTOR MODAL ────────────────────────────────────
const isCustomerModalOpen = ref(false)
const customerModalTab = ref<'db' | 'custom'>('db')
const customerSearchQuery = ref('')

const openCustomerModal = () => {
  isCustomerModalOpen.value = true
  pushModalHistory('customer')
  animateModalEntry('.customer-modal-card', false)
}

const closeCustomerModal = () => {
  isCustomerModalOpen.value = false
  popModalHistory()
}

const filteredDbCustomers = computed(() => {
  const q = customerSearchQuery.value.trim()
  const list = rawCustomers.value || []
  if (!q) return list

  return rankAndFilter(list, q, {
    primary: (c) => c.company || c.name || '',
    secondary: (c) => [c.name, c.city],
    code: (c) => c.phone || ''
  })
})

const selectDbCustomer = (cust: any) => {
  isCustomCustomer.value = false
  selectedCustomerId.value = cust.id
  if (cust.addresses && cust.addresses.length > 0) {
    const defaultAddr = cust.addresses.find((a: any) => a.isDefault) || cust.addresses[0]
    deliveryAddressId.value = defaultAddr.id
    deliveryAddress.value = [defaultAddr.addressLine, defaultAddr.city, defaultAddr.state, defaultAddr.pincode].filter(Boolean).join(', ')
  } else {
    deliveryAddressId.value = ''
    const fullAddress = [cust.address, cust.city, cust.state].filter(Boolean).join(', ')
    deliveryAddress.value = `${fullAddress}${cust.pincode ? ' - ' + cust.pincode : ''}`
  }
  syncCustomerPaymentTerms(cust)
  closeCustomerModal()
}

const saveCustomCustomer = () => {
  if (!customCustomer.value.name.trim()) {
    alert('Please enter a party / customer name')
    return
  }
  isCustomCustomer.value = true
  selectedCustomerId.value = ''
  deliveryAddressId.value = ''
  deliveryAddress.value = customCustomer.value.city ? `${customCustomer.value.city} (Site Delivery)` : 'Counter Pickup'
  paymentTerms.value = 'Due on Receipt'
  closeCustomerModal()
}

// ── STEP 2: DELIVERY, ORDER DETAILS & DRAFT PERSISTENCE ─────────
const DRAFT_STORAGE_KEY = 'sm_quick_order_draft_v1'
const isCheckoutModalOpen = ref(false)
const isSearchOverlayOpen = ref(false)
const isSearchDropdownOpen = ref(false)
const isOrderDetailsOpen = ref(false)
const isVehicleModalOpen = ref(false)
const isPaymentTermsModalOpen = ref(false)
const isPaymentTermsWarningOpen = ref(false)
const isTaxBreakdownOpen = ref(false)
const isResetDraftModalOpen = ref(false)
const searchOverlayInputRef = ref<HTMLInputElement | null>(null)

const transportMode = ref<'OUR_FLEET' | 'PARTY_VEHICLE' | 'THIRD_PARTY'>('OUR_FLEET')
const deliveryAddressId = ref('')
const isUrgent = ref(false)

const customerAddressOptions = computed(() => {
  if (isCustomCustomer.value) return []
  const addrs = selectedCustomer.value?.addresses || []
  return addrs.map((a: any) => ({
    id: a.id,
    label: a.label || a.city || 'Saved Address',
    fullAddress: [a.addressLine, a.city, a.state, a.pincode].filter(Boolean).join(', '),
    isDefault: Boolean(a.isDefault)
  }))
})

const onSelectSavedAddress = (addr: { id: string; fullAddress: string }) => {
  deliveryAddressId.value = addr.id
  deliveryAddress.value = addr.fullAddress
}
const orderNotes = ref('')
const poNumber = ref('')
const requiredDeliveryDate = ref('')
const isSubmitting = ref(false)

const transportModeLabel = computed(() => {
  if (transportMode.value === 'PARTY_VEHICLE') return 'Party Pickup'
  if (transportMode.value === 'THIRD_PARTY') return 'Third Party'
  return 'Our Vehicle'
})

const shortAddressLabel = computed(() => {
  const addr = (deliveryAddress.value || selectedCustomer.value?.city || 'Counter Delivery').trim()
  return addr.length > 26 ? addr.slice(0, 26) + '…' : addr
})

const formatShortDate = (iso: string) => {
  if (!iso) return 'Select Date'
  const d = new Date(iso + 'T00:00:00')
  if (isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

const toggleUrgentInline = () => {
  isUrgent.value = !isUrgent.value
  showSaved(isUrgent.value ? 'Marked as Urgent Order' : 'Urgent flag removed')
}

const openSearchOverlay = () => {
  isSearchOverlayOpen.value = true
  pushModalHistory('search')
  nextTick(() => {
    setTimeout(() => {
      searchOverlayInputRef.value?.focus()
    }, 60)
  })
}

const openSwapProductModal = () => {
  isSwappingProduct.value = true
  searchQuery.value = ''
  openSearchOverlay()
}

const closeSearchOverlay = () => {
  isSearchOverlayOpen.value = false
  isSwappingProduct.value = false
  popModalHistory()
}

const orderDetailsBodyRef = ref<HTMLElement | null>(null)
const isOrderDetailsOpening = ref(false)

const resetOrderDetailsScroll = () => {
  if (orderDetailsBodyRef.value && orderDetailsBodyRef.value.scrollTop !== 0) {
    orderDetailsBodyRef.value.scrollTop = 0
  }
}

const onOrderDetailsScroll = () => {
  if (isOrderDetailsOpening.value) {
    resetOrderDetailsScroll()
  }
}

const openOrderDetailsSheet = () => {
  if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
    document.activeElement.blur()
  }
  isSalesPersonDropdownOpen.value = false
  isOrderDetailsOpening.value = true
  isOrderDetailsOpen.value = true
  pushModalHistory('order-details')
  nextTick(() => {
    resetOrderDetailsScroll()
    requestAnimationFrame(resetOrderDetailsScroll)
    setTimeout(resetOrderDetailsScroll, 50)
    setTimeout(() => {
      resetOrderDetailsScroll()
      isOrderDetailsOpening.value = false
    }, 250)
  })
}

const closeOrderDetailsSheet = () => {
  isSalesPersonDropdownOpen.value = false
  isOrderDetailsOpen.value = false
  popModalHistory()
}

const openTaxBreakdown = () => {
  isTaxBreakdownOpen.value = true
  pushModalHistory('tax-breakdown')
}

const closeTaxBreakdown = () => {
  isTaxBreakdownOpen.value = false
  popModalHistory()
}

const loadQuickOrderDraft = () => {
  if (typeof window === 'undefined') return
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw)
    if (!parsed) return
    if (parsed.cart && typeof parsed.cart === 'object') cart.value = parsed.cart
    if (typeof parsed.isCustomCustomer === 'boolean') isCustomCustomer.value = parsed.isCustomCustomer
    if (parsed.selectedCustomerId) selectedCustomerId.value = parsed.selectedCustomerId
    if (parsed.customCustomer) customCustomer.value = { ...customCustomer.value, ...parsed.customCustomer }
    if (typeof parsed.deliveryAddress === 'string') deliveryAddress.value = parsed.deliveryAddress
    if (typeof parsed.deliveryAddressId === 'string') deliveryAddressId.value = parsed.deliveryAddressId
    if (parsed.transportMode) transportMode.value = parsed.transportMode
    if (parsed.paymentTerms) paymentTerms.value = parsed.paymentTerms
    if (parsed.requiredDeliveryDate) requiredDeliveryDate.value = parsed.requiredDeliveryDate
    if (typeof parsed.isUrgent === 'boolean') isUrgent.value = parsed.isUrgent
    if (typeof parsed.poNumber === 'string') poNumber.value = parsed.poNumber
    if (typeof parsed.orderNotes === 'string') orderNotes.value = parsed.orderNotes
    if (parsed.salesPersonId && canCreateOnBehalf.value) salesPersonId.value = parsed.salesPersonId
  } catch (e) {
    console.warn('Could not load quick order draft:', e)
  }
}

const saveQuickOrderDraft = () => {
  if (typeof window === 'undefined' || isOrderCompleted.value) return
  try {
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({
      cart: cart.value,
      isCustomCustomer: isCustomCustomer.value,
      selectedCustomerId: selectedCustomerId.value,
      customCustomer: customCustomer.value,
      deliveryAddress: deliveryAddress.value,
      deliveryAddressId: deliveryAddressId.value,
      transportMode: transportMode.value,
      paymentTerms: paymentTerms.value,
      requiredDeliveryDate: requiredDeliveryDate.value,
      isUrgent: isUrgent.value,
      poNumber: poNumber.value,
      orderNotes: orderNotes.value,
      salesPersonId: salesPersonId.value
    }))
  } catch (e) {
    console.warn('Could not save quick order draft:', e)
  }
}

watch(
  [cart, isCustomCustomer, selectedCustomerId, customCustomer, deliveryAddress, deliveryAddressId, transportMode, paymentTerms, requiredDeliveryDate, isUrgent, poNumber, orderNotes, salesPersonId],
  () => saveQuickOrderDraft(),
  { deep: true }
)

const confirmResetDraft = () => {
  cart.value = {}
  isCustomCustomer.value = false
  customCustomer.value = { name: '', phone: '', city: '' }
  if (rawCustomers.value && rawCustomers.value.length > 0) {
    selectedCustomerId.value = rawCustomers.value[0].id
  }
  const cust = selectedCustomer.value
  if (cust?.addresses && cust.addresses.length > 0) {
    const defaultAddr = cust.addresses.find((a: any) => a.isDefault) || cust.addresses[0]
    deliveryAddressId.value = defaultAddr.id
    deliveryAddress.value = [defaultAddr.addressLine, defaultAddr.city, defaultAddr.state, defaultAddr.pincode].filter(Boolean).join(', ')
  } else {
    deliveryAddressId.value = ''
    deliveryAddress.value = cust?.address || cust?.city || ''
  }
  transportMode.value = 'OUR_FLEET'
  if (cust) {
    syncCustomerPaymentTerms(cust)
  } else {
    paymentTerms.value = ''
  }
  requiredDeliveryDate.value = ''
  isUrgent.value = false
  poNumber.value = ''
  orderNotes.value = ''
  salesPersonId.value = user.value?.id || ''
  if (typeof window !== 'undefined') {
    localStorage.removeItem(DRAFT_STORAGE_KEY)
  }
  isResetDraftModalOpen.value = false
  showSaved('Draft cleared')
}

const proceedToCheckout = () => {
  if (totalItemsCount.value === 0) {
    alert('Your cart is empty. Please add items to proceed.')
    return
  }
  if (!paymentTerms.value || !paymentTerms.value.trim()) {
    isPaymentTermsWarningOpen.value = true
    return
  }
  isCartDrawerOpen.value = false
  isCheckoutModalOpen.value = true
  pushModalHistory('checkout')
  animateModalEntry('.checkout-modal-card', false)
}

const backToCartFromCheckout = () => {
  isCheckoutModalOpen.value = false
  popModalHistory()
}

const handleAddToCart = (product: any, change: number = 1, event?: MouseEvent) => {
  if (event?.currentTarget) animateButtonTap(event.currentTarget)
  addToCart(product, change)
}

const quickAddFromModal = (product: any, event?: MouseEvent) => {
  if (event?.currentTarget) animateButtonTap(event.currentTarget)
  addToCart(product, 1)
  if (isSearchOverlayOpen.value) {
    closeSearchOverlay()
  }
  scrollToCartItem(product.id)
}

// Watchers for GSAP reactive animations
watch(selectedCategory, () => {
  animateProductCards()
})

watch(() => totalItemsCount.value > 0, (hasItems, wasHaving) => {
  if (hasItems && !wasHaving) {
    animateCartPill()
  }
})

watch(() => cartTotals.value.grandTotal, (newVal, oldVal) => {
  if (newVal !== oldVal) {
    nextTick(() => {
      const totalEl = document.querySelector('.cart-pill-total')
      if (totalEl) {
        gsap.fromTo(totalEl,
          { scale: 1.15 },
          { scale: 1, duration: 0.25, ease: 'power2.out' }
        )
      }
    })
  }
})

const confirmAndPlaceOrder = async () => {
  if (isSubmitting.value) return

  if (isCustomCustomer.value && !customCustomer.value.name.trim()) {
    alert('Please provide a valid custom customer name')
    return
  }

  if (!isCustomCustomer.value && !selectedCustomerId.value) {
    alert('Please select a customer for this order')
    return
  }

  if (!paymentTerms.value || !paymentTerms.value.trim()) {
    alert('Please select payment terms for this order')
    return
  }

  const items = Object.keys(cart.value).map(id => {
    const c = cart.value[id]
    if (c.isCustom) {
      return {
        isCustom: true,
        customProductName: c.customName,
        unit: c.customUnit || 'PIECE',
        quantity: c.qty,
        unitPrice: c.customPrice,
        taxRate: getItemTaxRate(c),
        isTaxInclusive: c.isTaxInclusive,
        applyLastPrice: false,
        itemNotes: c.customSpec || undefined
      }
    } else {
      const p = (rawProducts.value || []).find(x => x.id === id)
      return {
        productId: id,
        quantity: c.qty,
        unitPrice: c.customPrice,
        taxRate: p?.taxRate ?? 18,
        isTaxInclusive: c.isTaxInclusive,
        applyLastPrice: Boolean(c.applyLastPrice),
        itemNotes: c.customSpec || undefined
      }
    }
  })

  if (items.length === 0) {
    alert('No items in order')
    return
  }

  isSubmitting.value = true
  showSaving('Booking order into system...')

  try {
    const payload = {
      customerId: isCustomCustomer.value ? undefined : selectedCustomerId.value,
      isCustomCustomer: isCustomCustomer.value,
      customCustomer: isCustomCustomer.value ? customCustomer.value : undefined,
      deliveryAddress: deliveryAddress.value || 'Counter Delivery',
      deliveryAddressId: isCustomCustomer.value ? undefined : (deliveryAddressId.value || undefined),
      vehicleMode: transportMode.value,
      paymentTerms: paymentTerms.value || '30 Days',
      requiredDeliveryDate: requiredDeliveryDate.value || undefined,
      poNumber: poNumber.value || undefined,
      isUrgent: isUrgent.value,
      notes: orderNotes.value || undefined,
      salesPersonId: canCreateOnBehalf.value ? (salesPersonId.value || user.value?.id) : undefined,
      items
    }

    const res = await $fetch<any>('/api/orders', {
      method: 'POST',
      body: payload
    })

    const { notifyChange } = useRealtimeSync()
    notifyChange({ orderId: res?.id, action: 'ORDER_CREATED' })

    isOrderCompleted.value = true
    if (typeof window !== 'undefined') {
      localStorage.removeItem(DRAFT_STORAGE_KEY)
    }
    showSaved('Order booked successfully!')
    isCheckoutModalOpen.value = false
    popModalHistory()
    cart.value = {}

    // Redirect to orders list
    setTimeout(() => {
      router.push('/dashboard/orders')
    }, 700)
  } catch (err: any) {
    hide()
    console.error('Order creation error:', err)
    alert(err?.data?.message || err?.message || 'Failed to submit order. Please verify inputs.')
  } finally {
    isSubmitting.value = false
  }
}
</script>

<template>
  <div v-if="isInitialCatalogLoading" class="max-w-4xl mx-auto px-4 py-12 flex flex-col items-center justify-center min-h-[60vh] text-center space-y-3">
    <div class="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-200/70 flex items-center justify-center">
      <Loader2 class="w-6 h-6 animate-spin text-[#1b3b5f]" />
    </div>
    <div>
      <div class="text-sm font-bold text-slate-900">Loading customers & products...</div>
      <div class="text-xs text-slate-500 mt-0.5">Please wait a moment before searching</div>
    </div>
  </div>

  <div v-else class="max-w-4xl mx-auto pb-32 sm:pb-28">
    <!-- ==================== 1. TOP APP BAR ==================== -->
    <header class="quick-top-nav bg-white border border-slate-200 rounded-t-2xl sm:rounded-2xl px-3.5 sm:px-4 py-3 flex items-center justify-between gap-2 shadow-2xs">
      <div class="flex items-center gap-2 min-w-0">
        <button
          @click="handlePageBack"
          class="p-2 -ml-1 rounded-xl text-slate-600 hover:bg-slate-100 active:scale-95 transition cursor-pointer shrink-0"
          title="Back to Orders"
        >
          <ArrowLeft class="w-4 h-4" />
        </button>
        <h1 class="text-base sm:text-lg font-extrabold text-slate-900 leading-tight truncate">New Order</h1>
      </div>

      <div class="flex items-center gap-1.5 shrink-0">
        <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
          <span>Draft ✓</span>
        </span>
        <button
          type="button"
          @click="isResetDraftModalOpen = true"
          title="Reset / Clear Draft"
          class="p-2 rounded-xl text-slate-500 hover:text-rose-600 hover:bg-rose-50 active:scale-95 transition cursor-pointer"
        >
          <Trash2 class="w-4 h-4" />
        </button>
      </div>
    </header>

    <!-- ==================== 2. CUSTOMER & ORDER DETAILS ==================== -->
    <section class="quick-order-header bg-white border-x border-b border-slate-200 sm:border sm:mt-3 sm:rounded-2xl px-3.5 sm:px-4 pt-3.5 pb-3.5 space-y-3 shadow-2xs">
      <!-- Customer Card -->
      <div>
        <div class="flex items-center justify-between mb-1.5">
          <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Customer / Party</span>
          <button
            type="button"
            @click="openCustomerModal"
            class="text-xs font-semibold text-[#1b3b5f] hover:underline cursor-pointer"
          >
            Change
          </button>
        </div>
        <button
          type="button"
          @click="openCustomerModal"
          class="w-full text-left p-3 rounded-2xl border border-slate-200 bg-slate-50/70 hover:bg-blue-50/40 hover:border-blue-300 active:scale-[0.99] transition flex items-center justify-between gap-2 cursor-pointer"
        >
          <div class="min-w-0 flex-1">
            <div class="text-sm sm:text-[15px] font-bold text-slate-900 leading-snug break-words">
              {{ isCustomCustomer ? (customCustomer.name || 'Custom / Walk-in Party') : (selectedCustomer?.company || selectedCustomer?.name || 'Select Customer') }}
            </div>
            <div class="text-xs text-slate-500 font-medium mt-0.5">
              {{ isCustomCustomer ? `${customCustomer.city || 'Walk-in'}${customCustomer.phone ? ' • ' + customCustomer.phone : ''}` : `${selectedCustomer?.city || '—'}${selectedCustomer?.phone ? ' • ' + selectedCustomer.phone : ''}` }}
            </div>
          </div>
          <ChevronDown class="w-5 h-5 text-slate-400 shrink-0" />
        </button>
      </div>

      <!-- Editable Order Detail Pills -->
      <div>
        <div class="flex items-center justify-between mb-1.5">
          <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Order Details (Tap to edit)</span>
        </div>
        <div class="flex flex-wrap gap-1.5">
          <button
            type="button"
            @click="isVehicleModalOpen = true"
            class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:border-blue-300 active:scale-95 transition cursor-pointer"
          >
            <Truck class="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>{{ transportModeLabel }}</span>
          </button>
          <button
            type="button"
            @click="isPaymentTermsModalOpen = true"
            class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border active:scale-95 transition cursor-pointer"
            :class="!paymentTerms ? 'bg-amber-50 border-amber-300 text-amber-800 hover:border-amber-400' : 'bg-white border-slate-200 text-slate-700 hover:border-blue-300'"
          >
            <CreditCard class="w-3.5 h-3.5 shrink-0" :class="!paymentTerms ? 'text-amber-600' : 'text-slate-500'" />
            <span>{{ paymentTerms || 'Choose Payment Terms' }}</span>
          </button>
          <button
            type="button"
            @click="toggleUrgentInline"
            class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold border active:scale-95 transition cursor-pointer"
            :class="isUrgent ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs' : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'"
          >
            <Zap class="w-3.5 h-3.5" :class="isUrgent ? 'fill-white' : 'text-amber-500'" />
            <span>{{ isUrgent ? 'URGENT' : 'Urgent' }}</span>
          </button>
          <button
            type="button"
            @click="openOrderDetailsSheet"
            class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 border border-slate-200 text-slate-700 hover:bg-slate-200/70 active:scale-95 transition cursor-pointer"
          >
            <FileText class="w-3.5 h-3.5 shrink-0" />
            <span>More Details</span>
          </button>
        </div>
      </div>
    </section>

    <!-- ==================== 3. STICKY ADD PRODUCT SEARCH TRIGGER ==================== -->
    <div class="sticky top-0 z-30 bg-slate-50/95 backdrop-blur-xs py-3 px-1 sm:px-0">
      <button
        type="button"
        @click="openSearchOverlay"
        class="w-full flex items-center justify-between gap-2.5 bg-white border-2 border-[#1b3b5f]/25 hover:border-[#1b3b5f]/60 rounded-2xl px-3.5 py-3 text-left shadow-xs active:scale-[0.99] transition cursor-pointer"
      >
        <div class="flex items-center gap-2.5 min-w-0 flex-1">
          <Search class="w-4 h-4 sm:w-5 sm:h-5 text-[#1b3b5f] shrink-0" />
          <span class="text-xs sm:text-sm text-slate-500 font-medium truncate">
            Tap to search and add products
          </span>
        </div>
      </button>
    </div>

    <!-- ==================== 4. ORDER ITEMS WORKSPACE ==================== -->
    <section class="space-y-3 px-1 sm:px-0">
      <div class="flex items-center justify-between">
        <h2 class="text-xs font-bold uppercase tracking-wider text-slate-500">
          Order Items ({{ totalItemsCount }})
        </h2>
        <span class="text-xs font-semibold text-slate-600">
          Total Qty: <span class="text-slate-900 font-bold">{{ totalUnitsCount }}</span>
        </span>
      </div>

      <!-- Empty State -->
      <div
        v-if="totalItemsCount === 0"
        class="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center space-y-2.5"
      >
        <Package class="w-9 h-9 text-slate-300 mx-auto" />
        <div class="text-sm font-bold text-slate-800">No items added yet</div>
        <p class="text-xs text-slate-500 max-w-xs mx-auto">
          Tap the search bar above to add items.
        </p>
        <button
          type="button"
          @click="openSearchOverlay"
          class="mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1b3b5f] hover:bg-[#132c49] text-white text-xs font-bold cursor-pointer transition"
        >
          <Search class="w-3.5 h-3.5" />
          <span>Browse & Search Catalog</span>
        </button>
      </div>

      <!-- Cart Line Item Cards -->
      <div v-else class="space-y-2.5">
        <div
          v-for="c in cartItemsList"
          :key="c.id"
          :id="`cart-item-${c.id}`"
          @click="c.isCustom ? openEditCustomItemModal(c) : (getCartProduct(c) ? openItemConfigModal(getCartProduct(c)) : null)"
          class="bg-white rounded-2xl border border-slate-200 hover:border-slate-300 p-3.5 shadow-2xs space-y-2.5 cursor-pointer transition"
        >
          <!-- Top Area -->
          <div class="space-y-1.5">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0 flex-1">
                <span
                  v-if="c.isCustom"
                  class="inline-block text-[9px] font-bold px-1.5 py-0.2 rounded mb-1 border"
                  :class="c.customUnit === 'SERVICE' ? 'bg-slate-100 text-slate-700 border-slate-200' : 'bg-amber-100 text-amber-800 border-amber-300'"
                >
                  {{ c.customUnit === 'SERVICE' ? 'Service' : 'Not in BUSY' }}
                </span>
                <!-- FULL ITEM NAME — NO TRUNCATION -->
                <h3 class="text-sm sm:text-[15.5px] font-bold text-slate-900 leading-snug break-words">
                  {{ c.isCustom ? c.customName : (smartProductsMap[c.id]?.displayTitle || getCartProduct(c)?.name || 'Product') }}
                </h3>
                <div v-if="!c.isCustom && getProductAlias(getCartProduct(c))" class="text-[10px] font-mono text-slate-500 mt-0.5 break-words">
                  Alias: {{ getProductAlias(getCartProduct(c)) }}
                </div>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                <button
                  v-if="c.isCustom || getCartProduct(c)"
                  type="button"
                  @click.stop="c.isCustom ? openEditCustomItemModal(c) : openItemConfigModal(getCartProduct(c))"
                  class="text-slate-400 hover:text-[#1b3b5f] p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
                  title="Edit rate, tax & notes"
                >
                  <Pencil class="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  @click.stop="requestDeleteCartItem(c)"
                  class="text-slate-400 hover:text-rose-600 p-1 rounded-lg hover:bg-rose-50 cursor-pointer"
                  title="Remove item"
                >
                  <Trash2 class="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-1.5 text-xs text-slate-600 font-medium">
              <span
                class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700"
              >
                {{ c.isTaxInclusive ? `Incl. ${getItemTaxRate(c)}% GST` : `+ ${getItemTaxRate(c)}% GST` }}
              </span>
              <span
                v-if="c.applyLastPrice"
                class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-50 text-purple-800 border border-purple-200"
              >
                Last Price
              </span>
              <span
                v-if="!c.isCustom && !isServiceCartItem(c) && getCartProduct(c) && (getCartProduct(c)!.stock ?? 0) <= 10"
                class="text-[10px] font-bold px-1.5 py-0.5 rounded border"
                :class="(getCartProduct(c)!.stock ?? 0) <= 0 ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-amber-50 text-amber-800 border-amber-200'"
              >
                {{ (getCartProduct(c)!.stock ?? 0) <= 0 ? 'Out of stock' : `Only ${getCartProduct(c)!.stock} left` }}
              </span>
            </div>

            <div
              v-if="c.customSpec"
              class="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded-lg"
            >
              <span>Note: {{ c.customSpec }}</span>
            </div>
          </div>

          <!-- Bottom Row: Compact 1-Line Qty | Rate | Total -->
          <div class="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-[11.5px] sm:text-xs tabular-nums">
            <div class="whitespace-nowrap">
              <span class="text-slate-500 font-medium">Qty: </span>
              <span class="font-bold text-slate-900">{{ c.qty }}</span>
              <span v-if="!isServiceCartItem(c)" class="font-semibold text-slate-700"> {{ c.isCustom ? (c.customUnit || 'PIECE') : (getCartProduct(c)?.unit || 'Sheet') }}</span>
            </div>

            <div class="h-3.5 w-px bg-slate-200 shrink-0"></div>

            <div class="min-w-0 text-center leading-tight">
              <span class="text-slate-500 font-medium">Rate: </span>
              <span class="font-bold text-slate-900">₹{{ Number(c.customPrice || 0).toLocaleString('en-IN') }}</span>
              <span
                v-if="!c.isCustom && getCartSqftRate(c.id, c.customPrice)"
                class="text-[10.5px] text-slate-500 font-medium inline-block ml-0.5"
              >
                (₹{{ getCartSqftRate(c.id, c.customPrice)!.perSqft }}/sqft)
              </span>
            </div>

            <div class="h-3.5 w-px bg-slate-200 shrink-0"></div>

            <div class="whitespace-nowrap text-right">
              <span class="text-slate-500 font-medium">Total: </span>
              <span class="font-extrabold text-slate-900">₹{{ getCartLineTotal(c).toLocaleString('en-IN') }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Bottom Actions: Add Product, Add Custom Item & Add Service -->
      <div class="grid grid-cols-2 gap-2.5 pt-1">
        <button
          type="button"
          @click="openSearchOverlay"
          class="col-span-2 py-3 px-3 rounded-2xl border border-dashed border-[#1b3b5f]/40 bg-blue-50/50 hover:bg-blue-50 text-[#1b3b5f] text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-98"
        >
          <Plus class="w-4 h-4 shrink-0" />
          <span>Add Product</span>
        </button>
        <button
          type="button"
          @click="openCustomItemModal('')"
          class="py-3 px-3 rounded-2xl border border-dashed border-amber-300 bg-amber-50/70 hover:bg-amber-100/70 text-amber-900 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-98"
        >
          <Plus class="w-4 h-4 text-amber-700 shrink-0" />
          <span>Add Custom Item</span>
        </button>
        <button
          type="button"
          @click="openServiceItemModal"
          class="py-3 px-3 rounded-2xl border border-dashed border-slate-300 bg-white hover:border-[#1b3b5f] hover:text-[#1b3b5f] hover:bg-blue-50/40 text-slate-700 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-98"
        >
          <Plus class="w-4 h-4 shrink-0" />
          <span>Add Service</span>
        </button>
      </div>
    </section>

    <!-- ==================== 5. STICKY BOTTOM CHECKOUT BAR ==================== -->
    <div class="fixed bottom-[calc(3.5rem+env(safe-area-inset-bottom,0px))] md:bottom-0 inset-x-0 md:left-64 bg-white border-t border-slate-200 px-4 py-3 shadow-[0_-8px_24px_rgba(15,23,42,0.08)] z-30">
      <div class="max-w-4xl mx-auto flex items-center justify-between gap-3">
        <!-- Order Totals Summary -->
        <div class="text-left min-w-0 flex-1 py-0.5">
          <div class="text-[11px] font-semibold text-slate-500">
            {{ totalItemsCount }} Item{{ totalItemsCount === 1 ? '' : 's' }} • {{ totalUnitsCount }} Qty
          </div>
          <div class="text-lg sm:text-[19px] font-extrabold text-slate-900 leading-tight tracking-tight tabular-nums">
            ₹{{ cartTotals.grandTotal.toLocaleString('en-IN') }}
          </div>
          <div class="text-[11px] text-slate-500 font-medium">
            Incl. ₹{{ cartTotals.gstTotal.toLocaleString('en-IN') }} GST
          </div>
        </div>

        <!-- Primary CTA -->
        <button
          type="button"
          :disabled="totalItemsCount === 0"
          @click="proceedToCheckout"
          class="shrink-0 bg-[#1b3b5f] hover:bg-[#132c49] active:scale-[0.98] disabled:opacity-40 disabled:pointer-events-none text-white font-bold text-xs sm:text-[14px] px-4 sm:px-5 py-3.5 rounded-2xl shadow-md flex items-center gap-1.5 transition cursor-pointer"
        >
          <span>Review & Confirm</span>
          <ChevronRight class="w-4 h-4" />
        </button>
      </div>
    </div>

    <!-- ========================================================================= -->
    <!-- ADD PRODUCT SEARCH MODAL                                                  -->
    <!-- ========================================================================= -->
    <Teleport to="body">
      <div
        v-if="isSearchOverlayOpen"
        class="fixed inset-0 bg-slate-900/60 flex items-center justify-center p-3.5 sm:p-5"
        :class="isSwappingProduct ? 'z-[920]' : 'z-[800]'"
        @click.self="closeSearchOverlay"
      >
        <div class="modal-enter-smooth bg-slate-50 rounded-3xl max-w-xl w-full max-h-[82dvh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
          <!-- Light Header -->
          <div class="p-3.5 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between shrink-0">
            <div class="flex items-center gap-2.5">
              <div class="w-8 h-8 rounded-xl bg-blue-50 text-[#1b3b5f] border border-blue-200/70 flex items-center justify-center shrink-0">
                <Package class="w-4 h-4" />
              </div>
              <div>
                <h3 class="font-bold text-sm text-slate-900">
                  {{ isSwappingProduct ? 'Update Product' : 'Add Product' }}
                </h3>
                <p class="text-[11px] text-slate-500">
                  {{ isSwappingProduct ? 'Select a replacement catalog item' : 'Search catalog items or add a custom item' }}
                </p>
              </div>
            </div>
            <button
              type="button"
              @click="closeSearchOverlay"
              class="w-8 h-8 rounded-full bg-slate-200/70 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer transition"
            >
              <X class="w-4 h-4" />
            </button>
          </div>

          <!-- Search + Category Chips -->
          <div class="bg-white border-b border-slate-200 px-3.5 sm:px-4 pt-3 pb-2.5 space-y-2.5 shrink-0">

            <div class="flex items-center gap-2">
              <div class="relative flex-1">
                <Search class="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  ref="searchOverlayInputRef"
                  v-model="searchQuery"
                  type="text"
                  autocomplete="off"
                  placeholder='Try "710 18", "tesa bsl", "0 crank", "fevicol"...'
                  class="w-full bg-slate-100 border border-slate-200 rounded-xl py-2 pl-9 pr-8 text-xs sm:text-sm text-slate-900 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-[#1b3b5f]/20 focus:border-[#1b3b5f] focus:bg-white"
                />
                <button
                  v-if="searchQuery"
                  type="button"
                  @click="searchQuery = ''"
                  class="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X class="w-4 h-4" />
                </button>
              </div>
              <button
                v-if="!isSwappingProduct"
                type="button"
                @click="openCustomItemModal(searchQuery)"
                class="h-9 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-800 text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Plus class="w-3.5 h-3.5" />
                <span class="hidden sm:inline">Custom</span>
              </button>
            </div>

            <!-- Category Chips (Scrollable) -->
            <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 text-[11px]">
              <button
                v-for="cat in topCategories"
                :key="cat"
                type="button"
                @click="selectedCategory = cat"
                class="px-2.5 py-1 rounded-lg font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer flex items-center gap-1"
                :class="selectedCategory === cat ? 'bg-[#1b3b5f] text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'"
              >
                <span>{{ cat }}</span>
                <span v-if="cat !== 'All' && categoryCounts[cat]" class="text-[9px] font-mono opacity-75">
                  ({{ categoryCounts[cat] }})
                </span>
              </button>
              <button
                type="button"
                @click="openCategoryModal"
                class="px-2.5 py-1 rounded-lg font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer flex items-center gap-1 border"
                :class="!topCategories.includes(selectedCategory) && selectedCategory !== 'All' ? 'bg-amber-100 border-amber-300 text-amber-900 shadow-xs' : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'"
              >
                <span>All Groups ({{ allCategories.length - 1 }})</span>
                <ChevronDown class="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <!-- Stock Availability Bar -->
          <div class="bg-white border-b border-slate-200 px-3 sm:px-4 py-1.5 shrink-0 flex items-center">
            <div class="flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200 text-[11px]">
              <button
                type="button"
                @click="stockFilter = 'all'"
                class="py-1 px-2.5 rounded-lg font-bold transition cursor-pointer"
                :class="stockFilter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'"
              >
                All ({{ stockCounts.all }})
              </button>
              <button
                type="button"
                @click="stockFilter = 'in_stock'"
                class="py-1 px-2.5 rounded-lg font-bold transition cursor-pointer"
                :class="stockFilter === 'in_stock' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600'"
              >
                In Stock ({{ stockCounts.inStock }})
              </button>
              <button
                type="button"
                @click="stockFilter = 'out_of_stock'"
                class="py-1 px-2.5 rounded-lg font-bold transition cursor-pointer"
                :class="stockFilter === 'out_of_stock' ? 'bg-rose-600 text-white shadow-xs' : 'text-slate-600'"
              >
                Out ({{ stockCounts.outOfStock }})
              </button>
            </div>
          </div>

          <!-- Scrollable Search Results -->
          <div class="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2.5">
            <div v-if="loadingProducts" class="py-16 text-center text-slate-400 space-y-2">
              <Loader2 class="w-6 h-6 animate-spin mx-auto text-blue-600" />
              <p class="text-xs">Loading live warehouse inventory...</p>
            </div>

            <div v-else-if="filteredProducts.length === 0" class="py-12 bg-white rounded-2xl border border-slate-200 text-center text-slate-400 space-y-3 p-6">
              <Package class="w-10 h-10 mx-auto text-slate-300" />
              <p class="text-xs text-slate-600">No catalog products match "{{ searchQuery }}"</p>
              <button
                v-if="!isSwappingProduct"
                type="button"
                @click="openCustomItemModal(searchQuery)"
                class="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 px-4 py-2 rounded-xl transition cursor-pointer"
              >
                <Plus class="w-4 h-4 text-amber-700" />
                <span>Add "{{ searchQuery }}" as Custom Item</span>
              </button>
            </div>

            <div v-else class="space-y-1.5">
              <div
                v-for="item in displayedProducts"
                :key="item.id"
                class="bg-white rounded-xl px-3 py-2 border border-slate-200/90 hover:border-slate-300 transition-all flex items-center justify-between gap-2.5"
              >
                <div class="flex-1 min-w-0">
                  <h4 class="font-bold text-slate-900 text-xs sm:text-[13px] break-words leading-snug">
                    {{ smartProductsMap[item.id]?.displayTitle || item.name }}
                  </h4>

                  <div v-if="getProductAlias(item)" class="text-[10px] font-mono text-slate-500 mt-0.5 break-words">
                    Alias: {{ getProductAlias(item) }}
                  </div>

                  <div class="flex items-center gap-1.5 flex-wrap mt-1">
                    <span
                      v-if="item.category?.name || item.categoryName || item.brand"
                      class="text-[9.5px] font-bold px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 border border-slate-200 uppercase tracking-wide"
                    >
                      {{ item.category?.name || item.categoryName || item.brand }}
                    </span>
                    <span
                      class="text-[9.5px] font-semibold px-1.5 py-0.2 rounded border"
                      :class="item.stock > 30 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : (item.stock > 0 ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-rose-50 text-rose-700 border-rose-200')"
                    >
                      {{ item.stock > 0 ? `${item.stock} in stock` : 'Out of stock' }}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  @click.stop="isSwappingProduct ? selectReplacementProduct(item) : quickAddFromModal(item, $event)"
                  class="shrink-0 h-8 px-3 rounded-lg text-xs font-bold transition-all flex items-center gap-1 cursor-pointer active:scale-95 border"
                  :class="isSwappingProduct
                    ? (itemModalState.product?.id === item.id ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-blue-50 hover:bg-[#1b3b5f] text-[#1b3b5f] hover:text-white border-blue-200')
                    : (cart[item.id]?.qty ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-blue-50 hover:bg-[#1b3b5f] text-[#1b3b5f] hover:text-white border-blue-200')"
                >
                  <template v-if="isSwappingProduct">
                    <span>{{ itemModalState.product?.id === item.id ? 'Selected' : 'Select' }}</span>
                  </template>
                  <template v-else>
                    <Plus class="w-3.5 h-3.5" />
                    <span>{{ cart[item.id]?.qty ? `Added (${cart[item.id].qty})` : 'Add' }}</span>
                  </template>
                </button>
              </div>

              <div v-if="hasMoreProducts" ref="infiniteScrollSentinel" class="py-4 text-center">
                <button
                  type="button"
                  @click="loadMoreProducts"
                  class="px-4 py-2 text-xs font-semibold text-slate-600 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl shadow-2xs cursor-pointer inline-flex items-center gap-2"
                >
                  <span class="w-2 h-2 rounded-full bg-blue-600 animate-ping"></span>
                  <span>Load more ({{ displayedProducts.length }} of {{ filteredProducts.length }})...</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- ========================================================================= -->
    <!-- ORDER & DISPATCH DETAILS BOTTOM SHEET                                     -->
    <!-- ========================================================================= -->
    <Teleport to="body">
      <div
        v-if="isOrderDetailsOpen"
        class="fixed inset-0 bg-slate-900/60 z-[860] flex items-center justify-center p-3.5 sm:p-5"
        @click.self="closeOrderDetailsSheet"
      >
        <div class="modal-enter-smooth bg-white rounded-3xl max-w-lg w-full mx-auto max-h-[85dvh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
          <div class="px-4 pt-3 pb-3 border-b border-slate-200 flex items-center justify-between shrink-0">
            <h3 class="text-sm sm:text-base font-bold text-slate-900">Order & Dispatch Details</h3>
            <button type="button" @click="closeOrderDetailsSheet" class="p-1.5 rounded-full text-slate-400 hover:bg-slate-100 cursor-pointer">
              <X class="w-5 h-5" />
            </button>
          </div>

          <div ref="orderDetailsBodyRef" @scroll="onOrderDetailsScroll" class="flex-1 min-h-0 overflow-y-auto overscroll-contain [overflow-anchor:none] p-4 space-y-4 text-xs">
            <!-- Order Created By (Dropdown for Admin/Supervisor, locked for others) -->
            <div class="space-y-1.5 relative">
              <label class="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <span>Order Created By</span>
                <span
                  v-if="canCreateOnBehalf && salesPersonId && salesPersonId !== user?.id"
                  class="text-[10px] font-bold text-[#1b3b5f] bg-blue-50 border border-blue-200 px-1.5 py-0.2 rounded normal-case"
                >
                  On Behalf
                </span>
              </label>

              <template v-if="canCreateOnBehalf">
                <button
                  type="button"
                  @click="isSalesPersonDropdownOpen = !isSalesPersonDropdownOpen"
                  class="w-full flex items-center justify-between gap-2 bg-slate-50 hover:bg-white border rounded-xl px-3.5 py-2.5 text-left transition cursor-pointer"
                  :class="isSalesPersonDropdownOpen ? 'border-[#1b3b5f] ring-2 ring-[#1b3b5f]/15 bg-white' : 'border-slate-200'"
                >
                  <span class="font-bold text-xs sm:text-sm text-slate-900 truncate">
                    {{ selectedSalesPersonLabel }}
                  </span>
                  <ChevronDown
                    class="w-4 h-4 text-slate-500 shrink-0 transition-transform duration-150"
                    :class="isSalesPersonDropdownOpen ? 'rotate-180 text-[#1b3b5f]' : ''"
                  />
                </button>

                <div
                  v-if="isSalesPersonDropdownOpen"
                  class="rounded-2xl border border-slate-200 bg-white shadow-lg overflow-hidden max-h-48 overflow-y-auto divide-y divide-slate-100"
                >
                  <button
                    v-for="opt in salesPersonOptions"
                    :key="opt.value"
                    type="button"
                    @click="salesPersonId = opt.value; isSalesPersonDropdownOpen = false"
                    class="w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 transition cursor-pointer"
                    :class="(salesPersonId || user?.id) === opt.value ? 'bg-blue-50/70 text-[#1b3b5f]' : 'hover:bg-slate-50 text-slate-800'"
                  >
                    <div class="min-w-0 flex-1">
                      <div class="text-xs font-bold truncate">{{ opt.label }}</div>
                      <div class="text-[10px] text-slate-500 font-medium">{{ opt.subtitle }}</div>
                    </div>
                    <Check
                      v-if="(salesPersonId || user?.id) === opt.value"
                      class="w-4 h-4 text-[#1b3b5f] shrink-0"
                    />
                  </button>
                </div>
              </template>

              <input
                v-else
                :value="user?.name || 'Unknown'"
                disabled
                class="w-full bg-slate-100 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-slate-500 cursor-not-allowed"
              />
            </div>

            <!-- Delivery Address -->
            <div class="space-y-1.5">
              <label class="text-[11px] font-bold uppercase tracking-wider text-slate-500">Delivery Address</label>
              <div v-if="customerAddressOptions.length > 0" class="flex flex-wrap gap-1.5">
                <button
                  v-for="addr in customerAddressOptions"
                  :key="addr.id"
                  type="button"
                  @click="onSelectSavedAddress(addr)"
                  class="px-2.5 py-1 rounded-xl border text-[11px] font-bold transition cursor-pointer flex items-center gap-1"
                  :class="deliveryAddressId === addr.id ? 'border-[#1b3b5f] bg-[#1b3b5f] text-white' : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'"
                >
                  <span>{{ addr.label }}</span>
                  <span v-if="addr.isDefault" class="text-[9px] opacity-80">(Default)</span>
                </button>
              </div>
              <textarea
                v-model="deliveryAddress"
                rows="2"
                placeholder="Type delivery address, site, or landmark..."
                class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs sm:text-sm focus:outline-hidden focus:ring-2 focus:ring-[#1b3b5f] focus:bg-white"
              ></textarea>
            </div>

            <!-- Vehicle / Dispatch Mode -->
            <div class="space-y-1.5">
              <label class="text-[11px] font-bold uppercase tracking-wider text-slate-500">Vehicle / Dispatch Mode</label>
              <div class="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  @click="transportMode = 'OUR_FLEET'"
                  class="py-2.5 px-2 rounded-xl border text-[11px] font-bold text-center transition cursor-pointer"
                  :class="transportMode === 'OUR_FLEET' ? 'border-[#1b3b5f] bg-[#1b3b5f] text-white' : 'border-slate-200 bg-white text-slate-700'"
                >Our Vehicle</button>
                <button
                  type="button"
                  @click="transportMode = 'PARTY_VEHICLE'"
                  class="py-2.5 px-2 rounded-xl border text-[11px] font-bold text-center transition cursor-pointer"
                  :class="transportMode === 'PARTY_VEHICLE' ? 'border-[#1b3b5f] bg-[#1b3b5f] text-white' : 'border-slate-200 bg-white text-slate-700'"
                >Party Pickup</button>
                <button
                  type="button"
                  @click="transportMode = 'THIRD_PARTY'"
                  class="py-2.5 px-2 rounded-xl border text-[11px] font-bold text-center transition cursor-pointer"
                  :class="transportMode === 'THIRD_PARTY' ? 'border-[#1b3b5f] bg-[#1b3b5f] text-white' : 'border-slate-200 bg-white text-slate-700'"
                >Third Party</button>
              </div>
            </div>

            <!-- Payment Terms -->
            <div class="space-y-1.5">
              <label class="text-[11px] font-bold uppercase tracking-wider text-slate-500">Payment Terms</label>
              <select
                v-model="paymentTerms"
                class="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-bold text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-[#1b3b5f]"
              >
                <option v-for="opt in availablePaymentTerms" :key="opt.value" :value="opt.value">
                  {{ opt.label }}{{ opt.subtitle ? ` (${opt.subtitle})` : '' }}
                </option>
              </select>
            </div>

            <!-- Delivery Date & Urgent -->
            <div class="grid grid-cols-2 gap-3">
              <div class="space-y-1.5">
                <label class="text-[11px] font-bold uppercase tracking-wider text-slate-500">Required Delivery Date (Optional)</label>
                <input
                  v-model="requiredDeliveryDate"
                  type="date"
                  class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs sm:text-sm font-medium focus:outline-hidden focus:ring-2 focus:ring-[#1b3b5f]"
                />
              </div>
              <div class="space-y-1.5">
                <label class="text-[11px] font-bold uppercase tracking-wider text-slate-500">Priority</label>
                <button
                  type="button"
                  @click="isUrgent = !isUrgent"
                  class="w-full py-2 px-3 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
                  :class="isUrgent ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-200 bg-slate-50 text-slate-700'"
                >
                  <Zap class="w-3.5 h-3.5" :class="isUrgent ? 'fill-white' : 'text-amber-500'" />
                  <span>Urgent Order</span>
                </button>
              </div>
            </div>

            <!-- PO Number & Order Notes -->
            <div class="space-y-1.5">
              <label class="text-[11px] font-bold uppercase tracking-wider text-slate-500">PO Number (Optional)</label>
              <input
                v-model="poNumber"
                type="text"
                placeholder="e.g., PO-SI-2026-44"
                class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs sm:text-sm focus:outline-hidden focus:ring-2 focus:ring-[#1b3b5f] focus:bg-white"
              />
            </div>
            <div class="space-y-1.5">
              <label class="text-[11px] font-bold uppercase tracking-wider text-slate-500">Order Notes / Site Instructions</label>
              <textarea
                v-model="orderNotes"
                rows="2"
                placeholder="e.g., Call site supervisor 30 mins before unloading..."
                class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs sm:text-sm focus:outline-hidden focus:ring-2 focus:ring-[#1b3b5f] focus:bg-white"
              ></textarea>
            </div>
          </div>

          <div class="p-4 border-t border-slate-200 bg-white shrink-0">
            <button
              type="button"
              @click="closeOrderDetailsSheet"
              class="w-full py-3 rounded-2xl bg-[#1b3b5f] hover:bg-[#132c49] text-white font-bold text-sm shadow-md cursor-pointer"
            >
              Done & Apply Details
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- ========================================================================= -->
    <!-- QUICK VEHICLE / DISPATCH PICKER MODAL (Centered, Auto-closes)             -->
    <!-- ========================================================================= -->
    <Teleport to="body">
      <div
        v-if="isVehicleModalOpen"
        class="fixed inset-0 bg-slate-900/55 z-[870] flex items-center justify-center p-4"
        @click.self="isVehicleModalOpen = false"
      >
        <div class="modal-enter-smooth bg-white rounded-3xl w-full max-w-sm p-4 space-y-2.5 shadow-2xl border border-slate-200">
          <div class="flex items-center justify-between pb-1">
            <h3 class="text-sm font-bold text-slate-900">Select Vehicle / Dispatch Mode</h3>
            <button type="button" @click="isVehicleModalOpen = false" class="p-1.5 rounded-full text-slate-400 hover:bg-slate-100 cursor-pointer">
              <X class="w-4 h-4" />
            </button>
          </div>
          <div class="space-y-2">
            <button
              v-for="opt in [
                { val: 'OUR_FLEET', label: 'Our Vehicle', sub: 'Dispatch using Silicon Marketing fleet' },
                { val: 'PARTY_VEHICLE', label: 'Party Pickup', sub: 'Customer arranges own vehicle / pickup' },
                { val: 'THIRD_PARTY', label: 'Third Party', sub: 'Porter / Rapido / external transport' }
              ]"
              :key="opt.val"
              type="button"
              @click="transportMode = opt.val as any; isVehicleModalOpen = false"
              class="w-full text-left p-3 rounded-2xl border transition flex items-center justify-between cursor-pointer"
              :class="transportMode === opt.val ? 'border-[#1b3b5f] bg-blue-50/70 text-[#1b3b5f]' : 'border-slate-200 hover:border-slate-300 text-slate-800'"
            >
              <div>
                <div class="text-xs sm:text-sm font-bold">{{ opt.label }}</div>
                <div class="text-[11px] text-slate-500">{{ opt.sub }}</div>
              </div>
              <Check v-if="transportMode === opt.val" class="w-4 h-4 text-[#1b3b5f] shrink-0" />
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- ========================================================================= -->
    <!-- QUICK PAYMENT TERMS PICKER MODAL (Centered, Auto-closes)                  -->
    <!-- ========================================================================= -->
    <Teleport to="body">
      <div
        v-if="isPaymentTermsModalOpen"
        class="fixed inset-0 bg-slate-900/55 z-[870] flex items-center justify-center p-4"
        @click.self="isPaymentTermsModalOpen = false"
      >
        <div class="modal-enter-smooth bg-white rounded-3xl w-full max-w-sm max-h-[75vh] flex flex-col p-4 space-y-2.5 shadow-2xl border border-slate-200">
          <div class="flex items-center justify-between pb-1 shrink-0">
            <h3 class="text-sm font-bold text-slate-900">Select Payment Terms</h3>
            <button type="button" @click="isPaymentTermsModalOpen = false" class="p-1.5 rounded-full text-slate-400 hover:bg-slate-100 cursor-pointer">
              <X class="w-4 h-4" />
            </button>
          </div>
          <div class="overflow-y-auto space-y-1.5">
            <button
              v-for="opt in availablePaymentTerms"
              :key="opt.value"
              type="button"
              @click="paymentTerms = opt.value; isPaymentTermsModalOpen = false"
              class="w-full text-left p-3 rounded-2xl border transition flex items-center justify-between cursor-pointer"
              :class="paymentTerms === opt.value ? 'border-[#1b3b5f] bg-blue-50/70 text-[#1b3b5f]' : 'border-slate-200 hover:border-slate-300 text-slate-800'"
            >
              <span class="text-xs sm:text-sm font-bold">{{ opt.label }}</span>
              <Check v-if="paymentTerms === opt.value" class="w-4 h-4 text-[#1b3b5f] shrink-0" />
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- ========================================================================= -->
    <!-- PAYMENT TERMS REQUIRED WARNING MODAL                                      -->
    <!-- ========================================================================= -->
    <Teleport to="body">
      <div
        v-if="isPaymentTermsWarningOpen"
        class="fixed inset-0 bg-slate-900/55 z-[920] flex items-center justify-center p-5"
        @click.self="isPaymentTermsWarningOpen = false"
      >
        <div class="modal-enter-smooth bg-white rounded-3xl p-5 w-full max-w-xs shadow-2xl space-y-4 border border-slate-200">
          <div class="flex items-start gap-3">
            <div class="w-9 h-9 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <AlertCircle class="w-5 h-5" />
            </div>
            <div>
              <h3 class="text-sm font-bold text-slate-900">Choose Payment Terms</h3>
              <p class="text-xs text-slate-600 mt-1 leading-relaxed">
                {{ isFirstOrderForCustomer
                  ? 'This is the first order for this customer. Please select their payment terms before continuing.'
                  : 'Please choose payment terms before reviewing and confirming this order.' }}
              </p>
            </div>
          </div>
          <div class="flex gap-2">
            <button
              type="button"
              @click="isPaymentTermsWarningOpen = false"
              class="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              @click="isPaymentTermsWarningOpen = false; isPaymentTermsModalOpen = true"
              class="flex-1 py-2.5 rounded-xl bg-[#1b3b5f] hover:bg-[#132c49] text-white font-bold text-xs cursor-pointer"
            >
              Choose Terms
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- ========================================================================= -->
    <!-- DEDICATED ADD SERVICE MODAL (BUSY Services + Custom Fallback)             -->
    <!-- ========================================================================= -->
    <Teleport to="body">
      <div
        v-if="isServiceModalOpen"
        class="fixed inset-0 bg-slate-900/60 z-[900] flex items-center justify-center p-3.5 sm:p-5"
      >
        <div class="modal-enter-smooth bg-white rounded-3xl w-full max-w-md max-h-[85dvh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
          <div class="p-3.5 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between shrink-0">
            <div class="flex items-center gap-2.5">
              <div class="w-8 h-8 rounded-xl bg-blue-50 text-[#1b3b5f] border border-blue-200/70 flex items-center justify-center shrink-0">
                <Tag class="w-4 h-4" />
              </div>
              <div>
                <h3 class="font-bold text-sm text-slate-900">
                  {{ editingServiceItemId ? 'Update Service / Charge' : 'Add Service / Charge' }}
                </h3>
                <p class="text-[11px] text-slate-500">Pick a Busy service ledger or add a custom charge</p>
              </div>
            </div>
            <button type="button" @click="closeServiceModal" class="w-8 h-8 rounded-full bg-slate-200/70 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer transition">
              <X class="w-4 h-4" />
            </button>
          </div>

          <div class="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
            <!-- Busy Services Styled Dropdown -->
            <div class="space-y-1.5 relative">
              <label class="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">Select Service</label>
              <button
                type="button"
                @click="isServiceDropdownOpen = !isServiceDropdownOpen"
                class="w-full flex items-center justify-between gap-2 bg-slate-50 hover:bg-white border rounded-xl px-3.5 py-2.5 text-left transition cursor-pointer"
                :class="isServiceDropdownOpen ? 'border-[#1b3b5f] ring-2 ring-[#1b3b5f]/15 bg-white' : 'border-slate-300'"
              >
                <span class="font-bold text-xs sm:text-sm text-slate-900 truncate">
                  {{ serviceModalState.isCustomMode
                    ? '+ Custom Service (Enter manually)'
                    : (serviceCatalogItems.find(s => s.id === serviceModalState.selectedProductId)?.name || 'Select a service') }}
                </span>
                <ChevronDown
                  class="w-4 h-4 text-slate-500 shrink-0 transition-transform duration-150"
                  :class="isServiceDropdownOpen ? 'rotate-180 text-[#1b3b5f]' : ''"
                />
              </button>

              <div
                v-if="isServiceDropdownOpen"
                class="rounded-2xl border border-slate-200 bg-white shadow-lg overflow-hidden max-h-52 overflow-y-auto divide-y divide-slate-100"
              >
                <button
                  v-for="svc in serviceCatalogItems"
                  :key="svc.id"
                  type="button"
                  @click="selectServiceFromDropdown(svc.id)"
                  class="w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 transition cursor-pointer"
                  :class="!serviceModalState.isCustomMode && serviceModalState.selectedProductId === svc.id ? 'bg-blue-50/70 text-[#1b3b5f]' : 'hover:bg-slate-50 text-slate-800'"
                >
                  <div class="min-w-0 flex-1">
                    <div class="text-xs font-bold truncate">{{ svc.name }}</div>
                    <div class="text-[10px] text-slate-500 font-medium">
                      {{ svc.taxRate ?? 18 }}% GST{{ Number(svc.price) > 0 ? ` • ₹${Number(svc.price).toLocaleString('en-IN')}` : '' }}
                    </div>
                  </div>
                  <Check
                    v-if="!serviceModalState.isCustomMode && serviceModalState.selectedProductId === svc.id"
                    class="w-4 h-4 text-[#1b3b5f] shrink-0"
                  />
                </button>
                <button
                  type="button"
                  @click="selectServiceFromDropdown('__CUSTOM__')"
                  class="w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 transition cursor-pointer"
                  :class="serviceModalState.isCustomMode ? 'bg-amber-50 text-amber-900' : 'hover:bg-amber-50/50 text-amber-800'"
                >
                  <span class="text-xs font-bold">+ Custom Service (Enter manually)</span>
                  <Check v-if="serviceModalState.isCustomMode" class="w-4 h-4 text-amber-700 shrink-0" />
                </button>
              </div>
            </div>

            <!-- Custom Service Name -->
            <div v-if="serviceModalState.isCustomMode" class="space-y-1.5">
              <label class="text-[11px] font-bold text-slate-700 block">Service Name *</label>
              <input
                v-model="serviceModalState.customName"
                type="text"
                placeholder="e.g., Delivery / Loading / Laminate Pressing..."
                class="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-medium focus:outline-hidden focus:border-[#1b3b5f] focus:bg-white"
              />
            </div>

            <!-- Rate (Qty defaults to 1) -->
            <div>
              <label class="block text-[11px] font-bold text-slate-700 mb-1">Rate (₹)</label>
              <div class="relative h-10">
                <span class="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-mono font-bold">₹</span>
                <input
                  type="number"
                  min="0"
                  v-model.number="serviceModalState.rate"
                  class="w-full h-full pl-7 pr-3 border border-slate-300 rounded-xl font-mono font-bold text-sm text-slate-900 focus:outline-hidden focus:border-[#1b3b5f]"
                />
              </div>
            </div>

            <!-- Tax Mode -->
            <div class="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200">
              <button
                type="button"
                @click="serviceModalState.isTaxInclusive = false"
                class="py-2 rounded-lg font-bold transition cursor-pointer"
                :class="!serviceModalState.isTaxInclusive ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'"
              >+ GST Extra</button>
              <button
                type="button"
                @click="serviceModalState.isTaxInclusive = true"
                class="py-2 rounded-lg font-bold transition cursor-pointer"
                :class="serviceModalState.isTaxInclusive ? 'bg-[#1b3b5f] text-white shadow-2xs' : 'text-slate-600'"
              >Incl. Tax</button>
            </div>

            <!-- Notes -->
            <div>
              <label class="block text-[11px] font-bold text-slate-700 mb-1">Service Remarks (Optional)</label>
              <input
                v-model="serviceModalState.notes"
                type="text"
                placeholder="e.g., Tempo freight to HSR site..."
                class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-hidden focus:border-[#1b3b5f] focus:bg-white"
              />
            </div>
          </div>

          <div class="p-4 border-t border-slate-200 bg-white shrink-0">
            <button
              type="button"
              @click="saveServiceItem"
              class="w-full py-3 rounded-2xl bg-[#1b3b5f] hover:bg-[#132c49] text-white font-bold text-sm shadow-md cursor-pointer"
            >
              {{ editingServiceItemId ? 'Update Service' : 'Add Service to Order' }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- ========================================================================= -->
    <!-- REMOVE ITEM CONFIRMATION MODAL                                            -->
    <!-- ========================================================================= -->
    <Teleport to="body">
      <div
        v-if="isDeleteItemModalOpen && pendingDeleteItem"
        class="fixed inset-0 bg-slate-900/55 z-[920] flex items-center justify-center p-5"
        @click.self="isDeleteItemModalOpen = false"
      >
        <div class="modal-enter-smooth bg-white rounded-3xl p-5 w-full max-w-xs shadow-2xl space-y-4 border border-slate-200">
          <div>
            <h3 class="text-base font-bold text-slate-900">Remove item from order?</h3>
            <p class="text-xs text-slate-600 mt-1.5 leading-relaxed font-medium break-words">
              {{ pendingDeleteItem.isCustom ? pendingDeleteItem.customName : (smartProductsMap[pendingDeleteItem.id]?.displayTitle || getCartProduct(pendingDeleteItem)?.name || 'Selected item') }}
            </p>
          </div>
          <div class="flex gap-2">
            <button
              type="button"
              @click="isDeleteItemModalOpen = false"
              class="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              @click="confirmDeleteCartItem"
              class="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs cursor-pointer"
            >
              Remove
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- ========================================================================= -->
    <!-- CLEAR DRAFT CONFIRMATION MODAL                                            -->
    <!-- ========================================================================= -->
    <Teleport to="body">
      <div
        v-if="isResetDraftModalOpen"
        class="fixed inset-0 bg-slate-900/55 z-[920] flex items-center justify-center p-5"
        @click.self="isResetDraftModalOpen = false"
      >
        <div class="modal-enter-smooth bg-white rounded-3xl p-5 w-full max-w-xs shadow-2xl space-y-4 border border-slate-200">
          <div>
            <h3 class="text-base font-bold text-slate-900">Clear current draft?</h3>
            <p class="text-xs text-slate-500 mt-1 leading-relaxed">
              This will remove all items and reset order details back to a fresh order.
            </p>
          </div>
          <div class="flex gap-2">
            <button
              type="button"
              @click="isResetDraftModalOpen = false"
              class="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              @click="confirmResetDraft"
              class="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs cursor-pointer"
            >
              Clear Draft
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- ========================================================================= -->
    <!-- CART DRAWER (Slide-up Item Configurator) -->
    <!-- ========================================================================= -->
    <Teleport to="body">
      <div 
        v-if="isCartDrawerOpen" 
        class="fixed inset-0 bg-slate-900/60 z-[850] flex items-center justify-center p-3.5 sm:p-5"
        @click.self="closeCartDrawer"
      >
        <div class="modal-enter-smooth cart-drawer-card bg-white rounded-3xl max-w-xl w-full mx-auto max-h-[85dvh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
          
          <!-- Header -->
          <div class="p-3.5 border-b border-slate-100 flex items-center justify-between shrink-0">
            <div class="flex items-center gap-2">
              <button 
                @click="closeCartDrawer" 
                class="w-8 h-8 rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200 flex items-center justify-center text-xs cursor-pointer transition-colors sm:hidden"
                title="Back to Catalog"
              >
                <ArrowLeft class="w-4 h-4" />
              </button>
              <div class="w-8 h-8 rounded-xl bg-blue-50 text-blue-700 sm:flex hidden items-center justify-center font-bold text-xs">
                <ShoppingBag class="w-4 h-4" />
              </div>
              <div>
                <h3 class="font-bold text-slate-900 text-sm">Your Order Items</h3>
                <span class="text-[11px] text-slate-400 font-medium">
                  {{ totalItemsCount }} items ({{ totalUnitsCount }} units)
                </span>
              </div>
            </div>
            <button 
              @click="closeCartDrawer" 
              class="w-8 h-8 rounded-full bg-slate-100 text-slate-500 hover:text-slate-800 flex items-center justify-center text-xs cursor-pointer"
              title="Close drawer"
            >
              <X class="w-4 h-4" />
            </button>
          </div>

          <!-- Items List -->
          <div class="flex-1 overflow-y-auto p-3.5 space-y-3">
            <div 
              v-for="c in cartItemsList" 
              :key="c.id"
              class="bg-slate-50 border border-slate-200/90 rounded-2xl p-3 space-y-2"
            >
              <div class="flex items-center justify-between gap-2">
                <div class="flex-1 min-w-0">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span v-if="c.isCustom" class="text-[9px] font-bold px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 border border-amber-300">
                      Custom Item
                    </span>
                    <h5 class="text-xs sm:text-sm font-bold text-slate-900 break-words leading-snug">
                      {{ c.isCustom ? c.customName : (smartProductsMap[c.id]?.displayTitle || (rawProducts || []).find(x => x.id === c.id)?.name || 'Product') }}
                    </h5>
                    <span v-if="c.applyLastPrice" class="text-[9px] font-bold px-1.5 py-0.2 rounded bg-purple-100 text-purple-800">
                      Last Price
                    </span>
                    <span v-if="c.isTaxInclusive" class="text-[9px] font-bold px-1.5 py-0.2 rounded bg-blue-100 text-blue-800">
                      Incl. Tax
                    </span>
                    <span v-else class="text-[9px] font-bold px-1.5 py-0.2 rounded bg-slate-200/80 text-slate-700">
                      +{{ getItemTaxRate(c) }}% GST
                    </span>
                  </div>

                  <div class="text-xs sm:text-sm text-slate-600 font-mono mt-1 flex items-center gap-2 flex-wrap">
                    <span>
                      ₹{{ c.customPrice.toLocaleString('en-IN') }} × {{ c.qty }} = 
                      <span class="font-bold text-blue-950 font-mono text-sm sm:text-base">₹{{ (c.customPrice * c.qty).toLocaleString('en-IN') }}</span>
                    </span>
                    <span
                      v-if="!c.isCustom && getCartSqftRate(c.id, c.customPrice)"
                      class="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200"
                    >
                      ₹{{ getCartSqftRate(c.id, c.customPrice)!.perSqft }} / sq.ft. ({{ getCartSqftRate(c.id, c.customPrice)!.area }} sq.ft.)
                    </span>
                  </div>

                  <div v-if="c.customSpec" class="mt-1 text-[11px] text-amber-900 bg-amber-50 border border-amber-200/80 rounded-lg px-2 py-1 inline-block">
                    <span class="font-bold">Note:</span> {{ c.customSpec }}
                  </div>
                </div>

                <!-- Quantity Stepper -->
                <div class="flex items-center gap-2 shrink-0">
                  <div class="flex items-center bg-white border border-slate-300 rounded-xl p-0.5 shadow-2xs">
                    <button 
                      @click="c.isCustom ? (c.qty > 1 ? c.qty-- : deleteCartItem(c.id)) : addToCart({ id: c.id }, -1)" 
                      class="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center text-sm font-bold cursor-pointer transition-colors"
                    >
                      <Minus class="w-3.5 h-3.5" />
                    </button>
                    
                    <input 
                      type="number" 
                      min="1"
                      v-model.number="c.qty"
                      class="w-14 h-7 text-center font-mono font-bold text-sm sm:text-base text-slate-950 bg-transparent border-0 focus:outline-hidden"
                      title="Type any quantity directly"
                    />

                    <button 
                      @click="c.isCustom ? c.qty++ : addToCart({ id: c.id }, 1)" 
                      class="w-7 h-7 rounded-lg bg-[#1b3b5f] hover:bg-[#132c49] text-white flex items-center justify-center text-sm font-bold cursor-pointer transition-colors"
                    >
                      <Plus class="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <!-- Accordion toggle -->
                  <button 
                    @click="toggleItemAccordion(c.id)" 
                    class="text-slate-400 hover:text-blue-600 p-1 text-xs cursor-pointer" 
                    title="Edit Rate & Tax"
                  >
                    <ChevronUp v-if="c.isExpanded" class="w-4 h-4 text-blue-600" />
                    <ChevronDown v-else class="w-4 h-4" />
                  </button>

                  <!-- Delete -->
                  <button 
                    @click="deleteCartItem(c.id)" 
                    class="text-slate-300 hover:text-rose-600 p-1 text-xs cursor-pointer"
                  >
                    <Trash2 class="w-4 h-4" />
                  </button>
                </div>
              </div>

              <!-- Expandable Pricing Controls -->
              <div v-if="c.isExpanded" class="pt-2.5 mt-2 border-t border-slate-200/80 space-y-2.5 text-xs animate-in fade-in duration-150">
                <div class="grid grid-cols-2 gap-2">
                  <!-- Rate override -->
                  <div>
                    <div class="flex items-center justify-between mb-1">
                      <label class="text-[10px] font-bold text-slate-600">Billing Rate (₹)</label>
                      <button 
                        @click="openRateCalc(c.id, c.isCustom ? c.customName : 'Sq.ft Calculator')"
                        class="text-[10px] font-bold text-blue-600 hover:text-blue-800 flex items-center gap-1 cursor-pointer"
                      >
                        <Calculator class="w-3 h-3" />
                        <span>Sq.ft Calc</span>
                      </button>
                    </div>
                    <div class="relative">
                      <span class="absolute left-2.5 top-2 text-slate-400 font-mono text-xs font-bold">₹</span>
                      <input 
                        type="number" 
                        v-model.number="c.customPrice"
                        class="w-full bg-white border border-slate-300 rounded-xl py-2 pl-6 pr-2 font-mono font-bold text-sm text-slate-900 focus:outline-hidden focus:border-blue-500"
                      />
                    </div>
                  </div>

                  <!-- Tax Mode toggle -->
                  <div>
                    <label class="text-[10px] font-bold text-slate-600 block mb-1">Tax Status</label>
                    <div class="grid grid-cols-2 bg-slate-200/80 p-0.5 rounded-xl text-[10px] font-bold text-center">
                      <button 
                        type="button"
                        @click="c.isTaxInclusive = false"
                        class="py-1 rounded-lg transition-all cursor-pointer"
                        :class="!c.isTaxInclusive ? 'bg-white text-blue-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
                      >
                        + {{ getItemTaxRate(c) }}% GST
                      </button>
                      <button 
                        type="button"
                        @click="c.isTaxInclusive = true"
                        class="py-1 rounded-lg transition-all cursor-pointer"
                        :class="c.isTaxInclusive ? 'bg-[#1b3b5f] text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
                      >
                        Incl. Tax
                      </button>
                    </div>
                  </div>
                </div>

                <!-- Price History Bar -->
                <div 
                  v-if="!c.isCustom && (customerLastPrices[c.id]?.unitPrice || customerLastPrices[c.id]?.lastPrice)"
                  class="flex items-center justify-between bg-white border border-slate-200 p-2 rounded-xl text-[11px]"
                >
                  <div class="text-slate-600">
                    <span v-if="getBilledBreakdown(customerLastPrices[c.id])" class="font-bold text-purple-700 tabular-nums">
                      Last: {{ getBilledBreakdown(customerLastPrices[c.id])!.withoutTaxFormatted }} + GST {{ getBilledBreakdown(customerLastPrices[c.id])!.gstAmountFormatted }} = {{ getBilledBreakdown(customerLastPrices[c.id])!.finalRateFormatted }}
                    </span>
                    <span v-else class="font-bold text-purple-700">
                      Last: ₹{{ Number(customerLastPrices[c.id].lastPrice || customerLastPrices[c.id].unitPrice).toLocaleString('en-IN') }}
                    </span>
                  </div>
                  <div class="flex items-center gap-1.5">
                    <button 
                      @click="openPriceHistory((rawProducts || []).find(x => x.id === c.id))"
                      class="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-[10px] font-bold transition-all flex items-center gap-1 cursor-pointer"
                    >
                      <Clock class="w-3 h-3 text-purple-600" />
                      <span>History</span>
                    </button>
                    <button 
                      @click="applyLastPriceToItem(c.id)"
                      class="px-2 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 text-[10px] font-bold transition-all flex items-center gap-1 cursor-pointer"
                    >
                      <Zap class="w-3 h-3 text-amber-500" />
                      <span>Apply Last</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <!-- Add Custom Item Inside Drawer -->
            <div class="pt-1">
              <button 
                @click="openCustomItemModal()"
                class="w-full py-2.5 px-3 border border-dashed border-slate-300 hover:border-blue-400 bg-slate-50 hover:bg-blue-50/50 rounded-xl text-xs font-bold text-slate-600 hover:text-blue-700 flex items-center justify-center gap-1.5 transition-all cursor-pointer"
              >
                <Plus class="w-3.5 h-3.5 text-blue-500" />
                <span>Add Non-Catalog / Custom Item</span>
              </button>
            </div>
          </div>

          <!-- Drawer Footer -->
          <div class="p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] bg-slate-50 border-t border-slate-200 shrink-0 space-y-3">
            <div class="space-y-1.5 text-xs sm:text-sm">
              <div class="flex justify-between text-slate-500">
                <span>Taxable Subtotal</span>
                <span class="font-mono font-medium text-slate-800">₹{{ cartTotals.taxableTotal.toLocaleString('en-IN') }}</span>
              </div>
              <div class="flex justify-between text-slate-500">
                <span>GST</span>
                <span class="font-mono font-medium text-slate-800">₹{{ cartTotals.gstTotal.toLocaleString('en-IN') }}</span>
              </div>
              <div class="flex justify-between text-sm sm:text-base font-bold text-slate-900 pt-1.5 border-t border-slate-200">
                <span>Grand Total</span>
                <span class="font-mono text-lg sm:text-xl font-black text-blue-950">₹{{ cartTotals.grandTotal.toLocaleString('en-IN') }}</span>
              </div>
            </div>

            <div class="flex items-center gap-2 pt-1">
              <button 
                type="button"
                @click="closeCartDrawer" 
                class="py-3.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-all shadow-2xs active:scale-95 cursor-pointer shrink-0"
                title="Back to Catalog"
              >
                <ArrowLeft class="w-4 h-4 text-slate-500" />
                <span class="hidden sm:inline">Back to</span> <span>Catalog</span>
              </button>
              <button 
                @click="proceedToCheckout"
                class="flex-1 py-3.5 rounded-xl bg-[#1b3b5f] hover:bg-[#132c49] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all shadow-md active:scale-95 cursor-pointer"
              >
                <span>Proceed to Delivery & Logistics</span>
                <ChevronDown class="w-4 h-4 rotate-270" />
              </button>
            </div>
          </div>

        </div>
      </div>
    </Teleport>

    <!-- ========================================================================= -->
    <!-- CUSTOMER SELECTOR MODAL -->
    <!-- ========================================================================= -->
    <Teleport to="body">
      <div 
        v-if="isCustomerModalOpen"
        class="fixed inset-0 bg-slate-900/60 z-[900] flex items-center justify-center p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]"
        @click.self="closeCustomerModal"
      >
        <div class="modal-enter-smooth customer-modal-card bg-white rounded-3xl w-full max-w-md overflow-hidden shadow-2xl border border-slate-200 flex flex-col max-h-[85vh]">
          
          <!-- Header -->
          <div class="p-3.5 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between shrink-0">
            <div class="flex items-center gap-2.5">
              <button 
                v-if="customerModalTab === 'custom'" 
                @click="customerModalTab = 'db'" 
                class="w-7 h-7 rounded-lg bg-slate-200/70 hover:bg-slate-200 text-slate-700 flex items-center justify-center text-xs cursor-pointer transition-colors"
                title="Back to Database list"
              >
                <ArrowLeft class="w-3.5 h-3.5" />
              </button>
              <div class="w-8 h-8 rounded-xl bg-blue-50 text-[#1b3b5f] border border-blue-200/70 flex items-center justify-center shrink-0">
                <Building2 class="w-4 h-4" />
              </div>
              <div>
                <h4 class="font-bold text-sm text-slate-900">Select Customer / Party</h4>
                <p class="text-[11px] text-slate-500">Choose from BUSY or enter custom / new party</p>
              </div>
            </div>
            <button @click="closeCustomerModal" class="w-8 h-8 rounded-full bg-slate-200/70 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer transition">
              <X class="w-4 h-4" />
            </button>
          </div>

          <!-- Tabs -->
          <div class="grid grid-cols-2 p-1.5 bg-slate-100 border-b border-slate-200 text-xs font-bold text-center">
            <button 
              @click="customerModalTab = 'db'"
              class="py-1.5 rounded-xl transition-all cursor-pointer"
              :class="customerModalTab === 'db' ? 'bg-white text-blue-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
            >
              Database (BUSY)
            </button>
            <button 
              @click="customerModalTab = 'custom'"
              class="py-1.5 rounded-xl transition-all cursor-pointer"
              :class="customerModalTab === 'custom' ? 'bg-white text-amber-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
            >
              + Custom / New
            </button>
          </div>

          <!-- Content -->
          <div class="p-3.5 overflow-y-auto flex-1 space-y-3">
            
            <!-- View 1: Database Customers -->
            <div v-if="customerModalTab === 'db'" class="space-y-2">
              <div class="relative">
                <Search class="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input 
                  v-model="customerSearchQuery"
                  type="text" 
                  placeholder="Search customer name, city, phone..." 
                  class="w-full bg-slate-50 border border-slate-200 rounded-xl py-1.5 pl-8 pr-3 text-xs text-slate-800 focus:outline-hidden focus:border-blue-500" 
                />
              </div>

              <div class="space-y-1.5 pt-1 max-h-72 overflow-y-auto">
                <div 
                  v-for="c in filteredDbCustomers" 
                  :key="c.id"
                  @click="selectDbCustomer(c)"
                  class="p-2.5 rounded-xl border border-slate-200 hover:border-blue-400 hover:bg-blue-50/50 cursor-pointer transition-all flex items-start justify-between gap-2.5"
                  :class="selectedCustomerId === c.id && !isCustomCustomer ? 'border-blue-500 bg-blue-50/70' : ''"
                >
                  <div class="min-w-0 flex-1">
                    <div class="font-bold text-xs sm:text-sm text-slate-900 break-words leading-snug">{{ c.company || c.name }}</div>
                    <div class="text-[10px] sm:text-[11px] text-slate-500 mt-0.5 break-words">
                      {{ [c.city, c.phone, c.paymentTerms].filter(Boolean).join(' • ') }}
                    </div>
                  </div>
                  <span class="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 shrink-0 mt-0.5">
                    Active
                  </span>
                </div>
              </div>
            </div>

            <!-- View 2: Custom Customer Form -->
            <div v-else class="space-y-3 text-xs">
              <div class="text-xs font-semibold text-slate-600 pb-0.5">
                Enter new customer details
              </div>

              <div>
                <label class="text-[11px] font-bold text-slate-700 block mb-1">Customer / Party Name *</label>
                <input 
                  v-model="customCustomer.name"
                  type="text" 
                  placeholder="e.g. Royal Interiors / Rajesh Patel" 
                  class="w-full bg-white border border-slate-300 rounded-xl p-2.5 text-xs text-slate-900 font-bold focus:outline-hidden focus:border-amber-500 shadow-2xs" 
                />
              </div>

              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label class="text-[11px] font-bold text-slate-700 block mb-1">Phone Number</label>
                  <input 
                    v-model="customCustomer.phone"
                    type="tel" 
                    placeholder="e.g. 9845012345" 
                    class="w-full bg-white border border-slate-300 rounded-xl p-2 text-xs text-slate-900 font-medium focus:outline-hidden focus:border-amber-500 shadow-2xs" 
                  />
                </div>
                <div>
                  <label class="text-[11px] font-bold text-slate-700 block mb-1">City / Location</label>
                  <input 
                    v-model="customCustomer.city"
                    type="text" 
                    placeholder="e.g. Hubli / Dharwad" 
                    class="w-full bg-white border border-slate-300 rounded-xl p-2 text-xs text-slate-900 font-medium focus:outline-hidden focus:border-amber-500 shadow-2xs" 
                  />
                </div>
              </div>

              <div class="flex items-center gap-2 mt-2">
                <button 
                  type="button"
                  @click="customerModalTab = 'db'"
                  class="py-2.5 px-3.5 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs transition-all cursor-pointer shrink-0"
                >
                  Back
                </button>
                <button 
                  @click="saveCustomCustomer"
                  class="flex-1 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 active:scale-98 text-white font-bold text-xs shadow-md transition-all cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <span>Custom</span>
                </button>
              </div>
            </div>

          </div>

        </div>
      </div>
    </Teleport>

    <!-- ========================================================================= -->
    <!-- CATEGORY / GROUP SELECTOR MODAL (Option A)                                -->
    <!-- ========================================================================= -->
    <Teleport to="body">
      <div 
        v-if="isCategoryModalOpen"
        class="fixed inset-0 bg-slate-900/60 z-[940] flex items-center justify-center p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]"
        @click.self="closeCategoryModal"
      >
        <div class="modal-enter-smooth category-modal-card bg-white rounded-3xl w-full max-w-md overflow-hidden shadow-2xl border border-slate-200 flex flex-col max-h-[85vh]">
          
          <!-- Header -->
          <div class="p-3.5 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between shrink-0">
            <div class="flex items-center gap-2.5">
              <div class="w-8 h-8 rounded-xl bg-blue-50 text-[#1b3b5f] border border-blue-200/70 flex items-center justify-center shrink-0">
                <Package class="w-4 h-4" />
              </div>
              <div>
                <h4 class="font-bold text-sm text-slate-900">Select Product Group</h4>
                <p class="text-[11px] text-slate-500">Filter catalog by category ({{ allCategories.length - 1 }} groups)</p>
              </div>
            </div>
            <button @click="closeCategoryModal" class="w-8 h-8 rounded-full bg-slate-200/70 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer transition">
              <X class="w-4 h-4" />
            </button>
          </div>

          <!-- Search Input -->
          <div class="p-3 bg-slate-50 border-b border-slate-200">
            <div class="relative">
              <Search class="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input 
                v-model="categorySearchQuery"
                type="text" 
                placeholder="Search product groups..." 
                class="w-full bg-white border border-slate-200 rounded-xl py-1.5 pl-8 pr-8 text-xs text-slate-800 focus:outline-hidden focus:border-blue-500 shadow-2xs font-medium" 
              />
              <button 
                v-if="categorySearchQuery"
                @click="categorySearchQuery = ''"
                class="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X class="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <!-- Category List -->
          <div class="p-3 overflow-y-auto flex-1 space-y-1.5 max-h-[60vh]">
            <div 
              v-for="cat in filteredModalCategories" 
              :key="cat"
              @click="selectCategoryFromModal(cat)"
              class="p-2.5 rounded-xl border transition-all flex items-center justify-between cursor-pointer"
              :class="selectedCategory === cat ? 'bg-blue-50 border-blue-500 text-blue-950 font-bold shadow-2xs' : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-800 font-medium'"
            >
              <div class="flex items-center gap-2">
                <span class="text-xs sm:text-sm">{{ cat }}</span>
                <span 
                  v-if="cat === 'All'" 
                  class="text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-slate-200 text-slate-700 uppercase"
                >
                  All Items
                </span>
              </div>
              <div class="flex items-center gap-2">
                <span class="text-[11px] font-mono text-slate-500">
                  {{ categoryCounts[cat] || 0 }} {{ (categoryCounts[cat] || 0) === 1 ? 'item' : 'items' }}
                </span>
                <span v-if="selectedCategory === cat" class="text-blue-600 text-sm font-bold">✓</span>
              </div>
            </div>

            <div v-if="filteredModalCategories.length === 0" class="py-8 text-center text-slate-400 text-xs">
              No product groups match "{{ categorySearchQuery }}"
            </div>
          </div>

          <!-- Footer -->
          <div class="p-3 bg-slate-100 border-t border-slate-200 flex justify-end">
            <button 
              type="button"
              @click="selectCategoryFromModal('All')"
              class="px-3.5 py-1.5 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer mr-auto shadow-2xs"
            >
              Show All Groups
            </button>
            <button 
              type="button"
              @click="closeCategoryModal"
              class="px-4 py-1.5 rounded-xl bg-[#1b3b5f] text-white text-xs font-bold hover:bg-[#152e4a] cursor-pointer shadow-xs"
            >
              Done
            </button>
          </div>

        </div>
      </div>
    </Teleport>

    <!-- ========================================================================= -->
    <!-- CUSTOM NON-CATALOG ITEM MODAL -->
    <!-- ========================================================================= -->
    <Teleport to="body">
      <div 
        v-if="isCustomItemModalOpen"
        class="fixed inset-0 bg-slate-900/60 z-[900] flex items-center justify-center p-3.5 sm:p-5"
      >
        <div class="modal-enter-smooth custom-item-card bg-white rounded-3xl w-full max-w-md max-h-[85dvh] overflow-hidden shadow-2xl border border-slate-200 flex flex-col">
          
          <div class="p-3.5 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between shrink-0">
            <div class="flex items-center gap-2.5">
              <div class="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <Sparkles class="w-4 h-4" />
              </div>
              <h4 class="font-bold text-sm text-slate-900">Add Custom / Non-Catalog Item</h4>
            </div>
            <button @click="closeCustomItemModal" class="w-8 h-8 rounded-full bg-slate-200/70 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer transition">
              <X class="w-4 h-4" />
            </button>
          </div>

          <div class="p-4 space-y-4 overflow-y-auto text-xs">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-300">
                Not in BUSY
              </span>
              <span class="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                GST {{ customItemForm.taxRate }}%
              </span>
            </div>

            <div class="grid grid-cols-12 gap-2.5">
              <div class="col-span-8">
                <label class="text-[11px] font-bold text-slate-700 block mb-1">Item Title / Description *</label>
                <input 
                  v-model="customItemForm.name"
                  type="text" 
                  placeholder="e.g. 19mm Birch Plywood (Cut)" 
                  class="w-full h-10 bg-white border border-slate-300 rounded-xl px-3 text-xs sm:text-sm font-bold text-slate-900 focus:outline-hidden focus:border-[#1b3b5f]" 
                />
              </div>
              <div class="col-span-4">
                <label class="text-[11px] font-bold text-slate-700 block mb-1">Unit</label>
                <div class="relative">
                  <select 
                    v-model="customItemForm.unit" 
                    class="w-full h-10 bg-white border border-slate-300 rounded-xl px-2.5 text-xs font-bold text-slate-800 cursor-pointer focus:outline-hidden focus:border-[#1b3b5f] appearance-none pr-7"
                  >
                    <option>Sheets</option>
                    <option>Sq.ft</option>
                    <option>Pcs</option>
                    <option>Boxes</option>
                    <option>Rolls</option>
                  </select>
                  <div class="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-slate-500">
                    <ChevronDown class="w-3.5 h-3.5" />
                  </div>
                </div>
              </div>
            </div>

            <!-- Quantity + Rate Row (Inspired by Product Details) -->
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-[11px] font-bold text-slate-700 mb-1">
                  Quantity ({{ customItemForm.unit || 'Nos.' }})
                </label>
                <div class="flex items-center border border-slate-300 rounded-xl overflow-hidden bg-white h-10">
                  <button
                    type="button"
                    @click="customItemForm.qty > 1 ? customItemForm.qty-- : 1"
                    class="w-9 h-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center font-bold cursor-pointer"
                  >
                    <Minus class="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="number"
                    min="1"
                    v-model.number="customItemForm.qty"
                    class="w-full text-center font-mono font-bold text-sm text-slate-900 focus:outline-hidden"
                  />
                  <button
                    type="button"
                    @click="customItemForm.qty++"
                    class="w-9 h-full bg-[#1b3b5f] hover:bg-[#132c49] text-white flex items-center justify-center font-bold cursor-pointer"
                  >
                    <Plus class="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div>
                <label class="block text-[11px] font-bold text-slate-700 mb-1 truncate">
                  Rate (₹ / {{ customItemForm.unit || 'Unit' }})
                </label>
                <div class="relative">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    v-model.number="customItemForm.rate"
                    class="w-full h-10 pl-3 pr-10 border border-slate-300 rounded-xl font-mono font-bold text-sm text-slate-900 focus:outline-hidden focus:border-[#1b3b5f]"
                  />
                  <button
                    type="button"
                    @click="openRateCalc('custom_form', customItemForm.name || 'Custom Item Rate')"
                    title="Sq.ft Sheet Rate Calculator"
                    class="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg bg-slate-100 hover:bg-[#1b3b5f] text-[#1b3b5f] hover:text-white flex items-center justify-center transition cursor-pointer"
                  >
                    <Calculator class="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            <!-- Tax Mode + Updated GST % -->
            <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div class="flex items-center justify-between gap-2">
                <div>
                  <div class="font-bold text-slate-800">GST Tax Mode</div>
                  <div class="text-[10px] text-slate-500">Rate includes {{ customItemForm.taxRate }}% GST or is exclusive</div>
                </div>
                <div class="flex rounded-lg bg-slate-200/80 p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    @click="customItemForm.isTaxInclusive = false"
                    class="px-2.5 py-1 rounded-md cursor-pointer transition-all"
                    :class="!customItemForm.isTaxInclusive ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'"
                  >
                    Excl. GST
                  </button>
                  <button
                    type="button"
                    @click="customItemForm.isTaxInclusive = true"
                    class="px-2.5 py-1 rounded-md cursor-pointer transition-all"
                    :class="customItemForm.isTaxInclusive ? 'bg-[#1b3b5f] text-white shadow-2xs' : 'text-slate-600'"
                  >
                    Incl. GST
                  </button>
                </div>
              </div>
              <div class="grid grid-cols-4 gap-1.5 pt-1 border-t border-slate-200/70">
                <button
                  v-for="gstOpt in [0, 5, 18, 40]"
                  :key="gstOpt"
                  type="button"
                  @click="customItemForm.taxRate = gstOpt"
                  class="py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer"
                  :class="customItemForm.taxRate === gstOpt ? 'border-[#1b3b5f] bg-[#1b3b5f] text-white shadow-2xs' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'"
                >
                  {{ gstOpt }}%
                </button>
              </div>
            </div>

            <!-- Notes / Spec -->
            <div>
              <label class="block text-[11px] font-bold text-slate-700 mb-1">Specification / Item Notes (Optional)</label>
              <input
                v-model="customItemForm.spec"
                type="text"
                placeholder="e.g. 8x2 ft edge-banded strip..."
                class="w-full h-9 px-3 border border-slate-300 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-hidden focus:border-[#1b3b5f]"
              />
            </div>
          </div>

          <!-- Footer -->
          <div class="p-4 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between gap-2.5 shrink-0">
            <div class="min-w-0">
              <div class="text-[10px] font-semibold text-slate-500 uppercase">Line Total</div>
              <div class="text-base font-black font-mono text-blue-950 leading-tight">
                ₹{{ customItemLineSummary.total.toLocaleString('en-IN') }}
              </div>
              <div class="text-[10px] text-slate-500 font-medium tabular-nums truncate">
                {{ customItemLineSummary.isIncl
                  ? `Incl. ${customItemLineSummary.taxRate}% GST (₹${customItemLineSummary.gst.toLocaleString('en-IN')})`
                  : `₹${customItemLineSummary.base.toLocaleString('en-IN')} + ₹${customItemLineSummary.gst.toLocaleString('en-IN')} GST (${customItemLineSummary.taxRate}%)` }}
              </div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <button
                type="button"
                @click="closeCustomItemModal"
                class="px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                @click="addCustomItemToCart"
                class="px-4 py-2.5 rounded-xl bg-[#1b3b5f] hover:bg-[#132c49] text-white font-bold text-xs shadow-md active:scale-95 transition-all cursor-pointer flex items-center gap-1.5"
              >
                <Plus class="w-4 h-4" />
                <span>Add Item</span>
              </button>
            </div>
          </div>

        </div>
      </div>
    </Teleport>

    <!-- ========================================================================= -->
    <!-- SQ.FT RATE CALCULATOR MODAL -->
    <!-- ========================================================================= -->
    <Teleport to="body">
      <div 
        v-if="isRateCalcModalOpen"
        class="fixed inset-0 bg-slate-900/60 z-[920] flex items-center justify-center p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]"
        @click.self="closeRateCalcModal"
      >
        <div class="modal-enter-smooth rate-calc-card bg-white rounded-3xl w-full max-w-sm overflow-hidden shadow-2xl border border-slate-200 flex flex-col">
          
          <div class="p-3.5 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between shrink-0">
            <div class="flex items-center gap-2.5">
              <div class="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200/70 flex items-center justify-center shrink-0">
                <Calculator class="w-4 h-4" />
              </div>
              <div>
                <h4 class="font-bold text-sm text-slate-900">Sq.ft Sheet Rate Calculator</h4>
                <p class="text-[11px] text-slate-500 truncate max-w-[200px]">{{ rateCalcState.title }}</p>
              </div>
            </div>
            <button @click="closeRateCalcModal" class="w-8 h-8 rounded-full bg-slate-200/70 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer transition">
              <X class="w-4 h-4" />
            </button>
          </div>

          <div class="p-4 space-y-3.5 text-xs">
            <div>
              <label class="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">Standard Dimensions (Feet)</label>
              <div class="grid grid-cols-2 gap-2 font-bold text-center">
                <button 
                  v-for="preset in [[8,4], [7,4]]" 
                  :key="`${preset[0]}x${preset[1]}`"
                  type="button"
                  @click="rateCalcState.length = preset[0]; rateCalcState.width = preset[1]"
                  class="py-1.5 rounded-xl border transition-all cursor-pointer"
                  :class="rateCalcState.length === preset[0] && rateCalcState.width === preset[1] ? 'border-[#1b3b5f] bg-blue-50 text-[#1b3b5f]' : 'border-slate-200 hover:border-slate-300 text-slate-700'"
                >
                  {{ preset[0] }} × {{ preset[1] }} {{ preset[0] === 8 ? '★' : '' }}
                </button>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-2.5">
              <div>
                <label class="text-[10px] font-bold text-slate-600 block mb-1">Length (ft)</label>
                <input 
                  type="number" 
                  v-model.number="rateCalcState.length"
                  class="w-full bg-white border border-slate-300 rounded-xl py-2 pl-2.5 pr-2 font-bold text-sm sm:text-base text-slate-900 text-center" 
                />
              </div>
              <div>
                <label class="text-[10px] font-bold text-slate-600 block mb-1">Width (ft)</label>
                <input 
                  type="number" 
                  v-model.number="rateCalcState.width"
                  class="w-full bg-white border border-slate-300 rounded-xl py-2 pl-2.5 pr-2 font-bold text-sm sm:text-base text-slate-900 text-center" 
                />
              </div>
            </div>

            <div>
              <div class="flex items-center justify-between mb-1">
                <label class="text-[10px] font-bold text-slate-600">Rate per Sq.ft (₹)</label>
                <span class="text-[10px] font-mono font-bold bg-slate-100 text-slate-700 px-1.5 py-0.2 rounded">
                  {{ calculatedSheetArea }} sq.ft
                </span>
              </div>
              <div class="relative">
                <span class="absolute left-3 top-2 text-slate-400 font-mono text-sm font-bold">₹</span>
                <input 
                  type="number" 
                  v-model.number="rateCalcState.sqftRate"
                  class="w-full bg-white border border-slate-300 rounded-xl py-2 pl-7 pr-3 font-mono font-bold text-sm sm:text-base text-slate-900 focus:outline-hidden focus:border-blue-500" 
                />
              </div>
            </div>

            <div class="bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200/90 rounded-2xl p-3 text-center space-y-0.5">
              <span class="text-[10px] font-bold uppercase tracking-wider text-emerald-800">Calculated Sheet Rate</span>
              <div class="text-2xl font-black font-mono text-emerald-700">₹{{ calculatedSheetRate.toLocaleString('en-IN') }}.00</div>
              <div class="text-xs text-emerald-600/80 font-mono">{{ calculatedSheetArea }} sq.ft × ₹{{ rateCalcState.sqftRate }} / sq.ft</div>
            </div>

            <div class="flex items-center gap-2">
              <button 
                type="button"
                @click="closeRateCalcModal"
                class="py-3 px-4 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs sm:text-sm transition-all cursor-pointer shrink-0"
              >
                Back
              </button>
              <button 
                @click="applyCalculatedRate"
                class="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm transition-all shadow-md cursor-pointer active:scale-95 flex items-center justify-center gap-1.5"
              >
                <Check class="w-4 h-4" />
                <span>Apply Rate to Item</span>
              </button>
            </div>
          </div>

        </div>
      </div>
    </Teleport>

    <!-- ========================================================================= -->
    <!-- PRICE HISTORY MODAL (Reusing Existing Component) -->
    <!-- ========================================================================= -->
    <PriceHistoryModal
      v-model="isPriceHistoryOpen"
      :product-id="phProductId"
      :product-name="phProductName"
      :product-sku="phProductSku"
      :customer-id="selectedCustomerId"
      :customer-name="selectedCustomer?.company || selectedCustomer?.name"
      @apply-price="onApplyPriceHistory"
    />

    <!-- ========================================================================= -->
    <!-- STEP 2: DELIVERY & FINAL REVIEW MODAL -->
    <!-- ========================================================================= -->
    <Teleport to="body">
      <div 
        v-if="isCheckoutModalOpen" 
        class="fixed inset-0 bg-slate-900/60 z-[900] flex items-center justify-center p-3.5 sm:p-5 md:p-6"
        @click.self="backToCartFromCheckout"
      >
        <div class="modal-enter-smooth checkout-modal-card bg-white rounded-3xl max-w-3xl w-full mx-auto max-h-[88dvh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
          
          <!-- Header -->
          <div class="p-3.5 sm:p-4 border-b border-slate-200 flex items-center justify-between shrink-0 bg-slate-50/80">
            <div class="flex items-center gap-2.5">
              <button 
                @click="backToCartFromCheckout" 
                class="w-8 h-8 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 flex items-center justify-center text-xs cursor-pointer shadow-2xs transition-colors"
                title="Back to items"
              >
                <ArrowLeft class="w-4 h-4" />
              </button>
              <h3 class="font-bold text-slate-900 text-sm">Review & Confirm Order</h3>
            </div>
            <button 
              @click="backToCartFromCheckout" 
              class="w-8 h-8 rounded-xl bg-slate-100 text-slate-500 hover:bg-slate-200 flex items-center justify-center text-xs cursor-pointer transition-colors"
              title="Close"
            >
              <X class="w-4 h-4" />
            </button>
          </div>

          <!-- Read-Only Summary Body -->
          <div class="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          
            <!-- SECTION 1: Customer & Dispatch Summary (Clean 2-Col Key-Value Card) -->
            <div class="p-4 bg-white border border-slate-200 rounded-2xl text-xs space-y-3">
              <div class="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100">
                <div>
                  <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">CUSTOMER</div>
                  <div class="font-bold text-slate-900 text-sm mt-0.5">
                    {{ isCustomCustomer ? `${customCustomer.name} (Custom Party)` : (selectedCustomer?.company || selectedCustomer?.name) }}
                  </div>
                </div>
                <span
                  v-if="isUrgent"
                  class="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-600 text-white"
                >
                  <Zap class="w-3 h-3 fill-white" />
                  <span>URGENT</span>
                </span>
              </div>

              <div class="grid grid-cols-2 gap-x-4 gap-y-3">
                <div>
                  <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">DISPATCH MODE</div>
                  <div class="font-semibold text-slate-900 text-xs sm:text-[13px] mt-0.5">
                    {{ transportMode === 'OUR_FLEET' ? 'Our Vehicle' : (transportMode === 'PARTY_VEHICLE' ? 'Party Pickup' : 'Third Party (Porter)') }}
                  </div>
                </div>
                <div>
                  <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">PAYMENT TERMS</div>
                  <div class="font-semibold text-slate-900 text-xs sm:text-[13px] mt-0.5">
                    {{ paymentTermsLabel || '—' }}
                  </div>
                </div>
                <div>
                  <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">REQUIRED DATE</div>
                  <div class="font-semibold text-slate-900 text-xs sm:text-[13px] mt-0.5">
                    {{ requiredDeliveryDate || '—' }}
                  </div>
                </div>
                <div>
                  <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">PO NUMBER</div>
                  <div class="font-semibold text-slate-900 text-xs sm:text-[13px] mt-0.5">
                    {{ poNumber || '—' }}
                  </div>
                </div>
                <div class="col-span-2">
                  <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">ORDER CREATED BY</div>
                  <div class="font-semibold text-slate-900 text-xs sm:text-[13px] mt-0.5 flex items-center gap-1.5 flex-wrap">
                    <span>{{ selectedSalesPersonLabel }}</span>
                    <span
                      v-if="canCreateOnBehalf && salesPersonId && salesPersonId !== user?.id"
                      class="text-[10px] font-bold text-[#1b3b5f] bg-blue-50 border border-blue-200 px-1.5 py-0.2 rounded"
                    >
                      On Behalf
                    </span>
                  </div>
                </div>
              </div>

              <div class="pt-2.5 border-t border-slate-100">
                <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">DELIVERY ADDRESS</div>
                <div class="font-medium text-slate-800 text-xs mt-0.5 leading-snug">
                  {{ deliveryAddress || '—' }}
                </div>
              </div>

              <div v-if="orderNotes" class="pt-2.5 border-t border-slate-100">
                <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">ORDER NOTES</div>
                <div class="font-medium text-slate-800 text-xs mt-0.5 leading-snug">
                  {{ orderNotes }}
                </div>
              </div>
            </div>

            <!-- SECTION 2: EXCEL-STYLE ORDER ITEMS SUMMARY -->
            <div class="space-y-2.5">
              <div class="flex items-center justify-between">
                <h4 class="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <CheckCircle2 class="w-4 h-4 text-[#1b3b5f]" />
                  <span>Order Items Summary</span>
                </h4>
                <span class="text-[11px] font-bold bg-slate-100 text-slate-700 px-2.5 py-0.5 rounded-full font-mono">
                  {{ totalItemsCount }} items • {{ totalUnitsCount }} qty
                </span>
              </div>

              <div class="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-2xs">
                <div class="overflow-x-auto">
                  <table class="w-full min-w-[540px] border-collapse text-xs">
                    <thead>
                      <tr class="bg-slate-100 text-slate-600 text-[10px] font-bold uppercase tracking-wider border-b border-slate-200">
                        <th class="py-2 px-2.5 text-center border-r border-slate-200 w-9">#</th>
                        <th class="py-2 px-2.5 text-left border-r border-slate-200">Product</th>
                        <th class="py-2 px-2.5 text-center border-r border-slate-200 w-20">Qty</th>
                        <th class="py-2 px-2 text-center border-r border-slate-200 w-14">Tax</th>
                        <th class="py-2 px-2.5 text-right border-r border-slate-200 w-28">Rate</th>
                        <th class="py-2 px-2.5 text-right w-28">Total</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-200">
                      <tr
                        v-for="(c, idx) in cartItemsList"
                        :key="c.id"
                        class="hover:bg-slate-50/70 align-top"
                      >
                        <td class="py-2.5 px-2.5 text-center font-mono font-bold text-slate-500 border-r border-slate-200">
                          {{ idx + 1 }}
                        </td>
                        <td class="py-2.5 px-2.5 border-r border-slate-200 space-y-1">
                          <div class="font-bold text-slate-900 text-xs leading-snug break-words">
                            {{ c.isCustom ? c.customName : ((rawProducts || []).find(x => x.id === c.id)?.name || 'Product') }}
                          </div>
                          <div class="flex items-center gap-1 flex-wrap">
                            <span
                              v-if="c.isCustom"
                              class="text-[9.5px] font-bold px-1.5 py-0.2 rounded border"
                              :class="c.customUnit === 'SERVICE' ? 'bg-slate-100 text-slate-700 border-slate-200' : 'bg-amber-100 text-amber-800 border-amber-300'"
                            >
                              {{ c.customUnit === 'SERVICE' ? 'Service' : 'Not in BUSY' }}
                            </span>
                            <span
                              v-if="!c.isCustom && getCartSqftRate(c.id, c.customPrice)"
                              class="text-[9.5px] font-bold px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 border border-slate-200"
                            >
                              ₹{{ getCartSqftRate(c.id, c.customPrice)!.perSqft }}/sqft × {{ getCartSqftRate(c.id, c.customPrice)!.area }}
                            </span>
                            <span
                              v-if="getProductAlias(c.isCustom ? c : (rawProducts || []).find(x => x.id === c.id))"
                              class="text-[9.5px] font-mono font-semibold px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 border border-slate-200"
                            >
                              {{ getProductAlias(c.isCustom ? c : (rawProducts || []).find(x => x.id === c.id)) }}
                            </span>
                          </div>
                          <div
                            v-if="c.customSpec"
                            class="text-[10.5px] font-medium text-slate-600 bg-slate-50 border border-slate-200 px-1.5 py-0.5 rounded"
                          >
                            Note: {{ c.customSpec }}
                          </div>
                        </td>
                        <td class="py-2.5 px-2.5 text-center tabular-nums font-bold text-slate-900 border-r border-slate-200 whitespace-nowrap">
                          {{ c.qty }} <span class="text-[10px] font-semibold text-slate-500">{{ c.isCustom ? c.customUnit : ((rawProducts || []).find(x => x.id === c.id)?.unit || 'Sheet') }}</span>
                        </td>
                        <td class="py-2.5 px-2 text-center tabular-nums font-bold text-slate-700 border-r border-slate-200 whitespace-nowrap">
                          {{ getItemTaxRate(c) }}%
                        </td>
                        <td class="py-2.5 px-2.5 text-right border-r border-slate-200 space-y-1">
                          <div class="tabular-nums font-bold text-slate-900 whitespace-nowrap">
                            ₹{{ Number(c.customPrice || 0).toLocaleString('en-IN') }}
                          </div>
                          <div class="flex items-center justify-end gap-1 flex-wrap">
                            <span class="text-[9px] font-bold px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 border border-slate-200">
                              {{ c.isTaxInclusive ? 'Incl' : 'Excl' }}
                            </span>
                            <span
                              v-if="c.applyLastPrice"
                              class="text-[9px] font-bold px-1.5 py-0.2 rounded bg-purple-50 text-purple-800 border border-purple-200"
                            >
                              Last Price
                            </span>
                          </div>
                        </td>
                        <td class="py-2.5 px-2.5 text-right">
                          <div class="tabular-nums font-bold text-slate-900 whitespace-nowrap">
                            ₹{{ getCartLineTotal(c).toLocaleString('en-IN') }}
                          </div>
                          <div class="text-[9.5px] font-semibold text-slate-500 whitespace-nowrap">
                            ({{ c.isTaxInclusive ? 'Incl. GST' : 'Incl. GST' }})
                          </div>
                        </td>
                      </tr>
                    </tbody>
                    <tfoot>
                      <tr class="bg-slate-100/90 border-t-2 border-slate-300 font-bold text-slate-900">
                        <td colspan="2" class="py-2.5 px-2.5 text-right text-xs uppercase tracking-wider text-slate-600 border-r border-slate-200">
                          Total
                        </td>
                        <td class="py-2.5 px-2.5 text-center tabular-nums border-r border-slate-200 whitespace-nowrap">
                          {{ totalUnitsCount }}
                        </td>
                        <td colspan="2" class="py-2.5 px-2.5 text-right text-[10.5px] font-medium text-slate-600 border-r border-slate-200">
                          Taxable: <span class="tabular-nums font-bold text-slate-800">₹{{ cartTotals.taxableTotal.toLocaleString('en-IN') }}</span>
                          • GST: <span class="tabular-nums font-bold text-slate-800">₹{{ cartTotals.gstTotal.toLocaleString('en-IN') }}</span>
                        </td>
                        <td class="py-2.5 px-2.5 text-right tabular-nums text-sm font-black text-[#1b3b5f] whitespace-nowrap">
                          ₹{{ cartTotals.grandTotal.toLocaleString('en-IN') }}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>

          </div>

          <!-- Sticky Confirmation Footer -->
          <div class="p-3.5 sm:p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] border-t border-slate-200 bg-slate-50/80 shrink-0 flex items-center gap-2.5">
            <button 
              type="button"
              @click="backToCartFromCheckout"
              class="py-3.5 px-4 rounded-2xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-all shadow-2xs active:scale-95 cursor-pointer shrink-0"
            >
              <ArrowLeft class="w-4 h-4 text-slate-500" />
              <span>Back</span>
            </button>
            <button 
              @click="confirmAndPlaceOrder" 
              :disabled="isSubmitting"
              class="flex-1 py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-400 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg hover:shadow-xl transition-all cursor-pointer"
            >
              <Loader2 v-if="isSubmitting" class="w-4 h-4 animate-spin" />
              <CheckCircle2 v-else class="w-4 h-4" />
              <span>{{ isSubmitting ? 'Booking Order...' : 'Confirm Order' }}</span>
            </button>
          </div>

        </div>
      </div>
    </Teleport>

    <!-- ========================================================================= -->
    <!-- ADD / EDIT ITEM MODAL (Price, Tax Incl/Excl, Notes & Sq.Ft. Calculator)  -->
    <!-- ========================================================================= -->
    <Teleport to="body">
      <div
        v-if="isItemModalOpen && itemModalState.product"
        class="fixed inset-0 bg-slate-900/60 z-[900] flex items-center justify-center p-3.5 sm:p-5"
      >
        <div class="modal-enter-smooth item-config-card bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[85dvh] flex flex-col">
          <!-- Header -->
          <div class="p-4 border-b border-slate-100 flex items-start justify-between gap-3 bg-slate-50/70">
            <div class="min-w-0 flex-1 space-y-1.5">
              <div class="flex items-center gap-1.5 flex-wrap">
                <template v-if="isItemModalService">
                  <span class="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                    Service
                  </span>
                </template>
                <template v-else-if="itemModalState.isCustom">
                  <span class="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-300">
                    Not in BUSY
                  </span>
                </template>
                <template v-else>
                  <span class="text-[10px] font-bold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 uppercase">
                    {{ itemModalState.smart?.portalCategory || 'Item' }}
                  </span>
                  <span
                    class="text-[10px] font-semibold px-2 py-0.5 rounded-md border"
                    :class="itemModalState.product.stock > 0 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200'"
                  >
                    {{ itemModalState.product.stock > 0 ? `${itemModalState.product.stock} in stock` : 'Out of stock' }}
                  </span>
                </template>
                <span class="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                  GST {{ itemModalState.isCustom ? (itemModalState.customTaxRate ?? 18) : (itemModalState.product.taxRate ?? 18) }}%
                </span>
              </div>
              <div class="flex items-start justify-between gap-2.5">
                <div class="min-w-0 flex-1">
                  <template v-if="itemModalState.isCustom">
                    <input
                      v-model="itemModalState.customName"
                      type="text"
                      placeholder="Item title / description"
                      class="w-full bg-white border border-slate-300 rounded-xl px-2.5 py-1.5 font-bold text-slate-900 text-sm focus:outline-hidden focus:border-[#1b3b5f]"
                    />
                  </template>
                  <template v-else>
                    <h4 class="font-bold text-slate-900 text-sm leading-snug">
                      {{ itemModalState.smart?.displayTitle || itemModalState.product.name }}
                    </h4>
                    <p class="text-[11px] text-slate-500 mt-0.5">
                      {{ itemModalState.smart?.displaySubtitle }}
                    </p>
                    <p v-if="getProductAlias(itemModalState.product)" class="text-[10px] font-mono text-slate-500 mt-0.5 break-words">
                      Alias: {{ getProductAlias(itemModalState.product) }}
                    </p>
                  </template>
                </div>
                <button
                  type="button"
                  @click="isItemModalService ? openSwapServiceModal() : openSwapProductModal()"
                  class="shrink-0 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-[#1b3b5f] border border-slate-300 shadow-xs text-[11px] font-bold cursor-pointer transition active:scale-95"
                >
                  {{ isItemModalService ? 'Change Service' : 'Change Product' }}
                </button>
              </div>
            </div>
            <button
              type="button"
              @click="closeItemConfigModal"
              class="w-8 h-8 rounded-full bg-slate-200/70 hover:bg-slate-200 text-slate-600 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X class="w-4 h-4" />
            </button>
          </div>

          <!-- Body -->
          <div class="p-4 space-y-4 overflow-y-auto text-xs">
            <!-- Quantity + Rate Row -->
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-[11px] font-bold text-slate-700 mb-1">
                  Quantity ({{ itemModalState.product.unit || 'Nos.' }})
                </label>
                <div
                  class="flex items-center border border-slate-300 rounded-xl overflow-hidden h-10"
                  :class="isItemModalService ? 'bg-slate-100 opacity-75' : 'bg-white'"
                >
                  <button
                    type="button"
                    :disabled="isItemModalService"
                    @click="onModalQtyChange(itemModalState.qty - 1)"
                    class="w-9 h-full bg-slate-100 hover:bg-slate-200 disabled:pointer-events-none text-slate-700 flex items-center justify-center font-bold cursor-pointer"
                  >
                    <Minus class="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="number"
                    min="1"
                    :disabled="isItemModalService"
                    :value="itemModalState.qty"
                    @input="onModalQtyChange(Number(($event.target as HTMLInputElement).value))"
                    class="w-full text-center font-mono font-bold text-sm text-slate-900 bg-transparent focus:outline-hidden disabled:cursor-not-allowed"
                  />
                  <button
                    type="button"
                    :disabled="isItemModalService"
                    @click="onModalQtyChange(itemModalState.qty + 1)"
                    class="w-9 h-full bg-[#1b3b5f] hover:bg-[#132c49] disabled:bg-slate-300 disabled:pointer-events-none text-white flex items-center justify-center font-bold cursor-pointer"
                  >
                    <Plus class="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div>
                <label class="block text-[11px] font-bold text-slate-700 mb-1 truncate">
                  Rate (₹ / {{ itemModalState.product.unit || 'Unit' }})
                </label>
                <div class="relative">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    :value="itemModalState.rate"
                    @input="onModalRateInput(($event.target as HTMLInputElement).value)"
                    class="w-full h-10 pl-3 pr-10 border border-slate-300 rounded-xl font-mono font-bold text-sm text-slate-900 focus:outline-hidden focus:border-[#1b3b5f]"
                  />
                  <button
                    type="button"
                    @click="openRateCalc('item_modal', itemModalState.smart?.displayTitle || itemModalState.product.name || 'Sq.ft Calculator')"
                    title="Sq.ft Sheet Rate Calculator"
                    class="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg bg-slate-100 hover:bg-[#1b3b5f] text-[#1b3b5f] hover:text-white flex items-center justify-center transition cursor-pointer"
                  >
                    <Calculator class="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            <!-- Last Customer Price Helper + Price History (Catalog Items Only) -->
            <template v-if="!itemModalState.isCustom">
            <div
              v-if="customerLastPrices[itemModalState.product.id]?.unitPrice || customerLastPrices[itemModalState.product.id]?.lastPrice"
              class="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-purple-50 border border-purple-200/80 text-purple-900"
            >
              <div class="flex items-start gap-2 min-w-0">
                <Clock class="w-3.5 h-3.5 text-purple-600 shrink-0 mt-0.5" />
                <div class="min-w-0 space-y-0.5">
                  <div class="text-[11px] font-bold text-purple-900 flex items-center gap-1.5 flex-wrap">
                    <span>Last Billed</span>
                    <span
                      v-if="customerLastPrices[itemModalState.product.id].daysAgo !== undefined"
                      class="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-purple-100 text-purple-700"
                    >
                      {{ customerLastPrices[itemModalState.product.id].daysAgo }}d ago
                    </span>
                    <span
                      v-if="customerLastPrices[itemModalState.product.id].voucherNo"
                      class="text-[10px] font-mono text-purple-600"
                    >
                      • {{ customerLastPrices[itemModalState.product.id].voucherNo }}
                    </span>
                  </div>
                  <div
                    v-if="itemModalLastPriceBreakdown"
                    class="text-[11px] font-bold text-purple-800 tabular-nums leading-snug"
                  >
                    {{ itemModalLastPriceBreakdown.withoutTaxFormatted }} + GST {{ itemModalLastPriceBreakdown.gstAmountFormatted }} = {{ itemModalLastPriceBreakdown.finalRateFormatted }}
                  </div>
                  <div v-else class="text-[11px] font-bold text-purple-800 tabular-nums">
                    ₹{{ Number(customerLastPrices[itemModalState.product.id].unitPrice || customerLastPrices[itemModalState.product.id].lastPrice).toLocaleString('en-IN') }}
                  </div>
                </div>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  @click="openPriceHistory(itemModalState.product)"
                  class="text-[11px] font-bold px-2 py-1 rounded-lg bg-white border border-purple-200 text-purple-700 hover:bg-purple-100 cursor-pointer flex items-center gap-1"
                >
                  <History class="w-3 h-3" />
                  <span>History</span>
                </button>
                <button
                  type="button"
                  @click="
                    itemModalState.isTaxInclusive = Boolean(customerLastPrices[itemModalState.product.id]?.isTaxInclusive);
                    onModalRateInput(String(customerLastPrices[itemModalState.product.id].unitPrice || customerLastPrices[itemModalState.product.id].lastPrice))
                  "
                  class="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-purple-600 text-white hover:bg-purple-700 cursor-pointer"
                >
                  Use Last
                </button>
              </div>
            </div>
            <div
              v-else
              class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-700"
            >
              <span class="text-[11px] font-medium text-slate-500">No previous bill for this party</span>
              <button
                type="button"
                @click="openPriceHistory(itemModalState.product)"
                class="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[#1b3b5f] hover:bg-slate-100 cursor-pointer flex items-center gap-1 shrink-0"
              >
                <History class="w-3 h-3" />
                <span>View History</span>
              </button>
            </div>
            </template>

            <!-- Tax Mode Toggle (Incl / Excl) -->
            <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <div>
                <div class="font-bold text-slate-800">GST Tax Mode</div>
                <div class="text-[10px] text-slate-500">Rate includes {{ itemModalState.isCustom ? (itemModalState.customTaxRate ?? 18) : (itemModalState.product.taxRate ?? 18) }}% GST or is exclusive</div>
              </div>
              <div class="flex rounded-lg bg-slate-200/80 p-0.5 text-[11px] font-bold">
                <button
                  type="button"
                  @click="itemModalState.isTaxInclusive = false"
                  class="px-2.5 py-1 rounded-md cursor-pointer transition-all"
                  :class="!itemModalState.isTaxInclusive ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'"
                >
                  Excl. GST
                </button>
                <button
                  type="button"
                  @click="itemModalState.isTaxInclusive = true"
                  class="px-2.5 py-1 rounded-md cursor-pointer transition-all"
                  :class="itemModalState.isTaxInclusive ? 'bg-[#1b3b5f] text-white shadow-2xs' : 'text-slate-600'"
                >
                  Incl. GST
                </button>
              </div>
            </div>
            <div v-if="itemModalState.isCustom" class="grid grid-cols-4 gap-1.5 pt-1 border-t border-slate-200/70">
              <button
                v-for="gstOpt in [0, 5, 18, 40]"
                :key="gstOpt"
                type="button"
                @click="itemModalState.customTaxRate = gstOpt; if (itemModalState.product) itemModalState.product.taxRate = gstOpt"
                class="py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer"
                :class="(itemModalState.customTaxRate ?? 18) === gstOpt ? 'border-[#1b3b5f] bg-[#1b3b5f] text-white shadow-2xs' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'"
              >
                {{ gstOpt }}%
              </button>
            </div>
            </div>

            <!-- Item Notes -->
            <div>
              <label class="block text-[11px] font-bold text-slate-700 mb-1">Item Notes (Optional)</label>
              <input
                v-model="itemModalState.notes"
                type="text"
                placeholder="e.g. Cut to size, shade #3091, urgent..."
                class="w-full h-9 px-3 border border-slate-300 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-hidden focus:border-blue-600"
              />
            </div>
          </div>

          <!-- Footer -->
          <div class="p-4 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between gap-3">
            <div>
              <div class="text-[10px] font-semibold text-slate-500 uppercase">Line Total</div>
              <div class="text-base font-black font-mono text-blue-950 leading-tight">
                ₹{{ itemModalLineSummary.total.toLocaleString('en-IN') }}
              </div>
              <div class="text-[10px] text-slate-500 font-medium tabular-nums">
                {{ itemModalLineSummary.isIncl
                  ? `Incl. ${itemModalLineSummary.taxRate}% GST (₹${itemModalLineSummary.gst.toLocaleString('en-IN')})`
                  : `₹${itemModalLineSummary.base.toLocaleString('en-IN')} + ₹${itemModalLineSummary.gst.toLocaleString('en-IN')} GST (${itemModalLineSummary.taxRate}%)` }}
              </div>
            </div>
            <button
              type="button"
              @click="saveItemConfigModal"
              class="px-5 py-2.5 rounded-xl bg-[#1b3b5f] hover:bg-[#132c49] text-white font-bold text-xs sm:text-sm shadow-md active:scale-95 transition-all cursor-pointer flex items-center gap-1.5"
            >
              <Check class="w-4 h-4" />
              <span>{{ cart[itemModalState.product.id] ? 'Update Item' : 'Add to Order' }}</span>
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- ── Confirm Discard Quick Order Modal ───────────────────────────── -->
    <ConfirmDiscardModal
      :is-open="showDiscardModal"
      title="Leave quick order?"
      message="You have items in your quick order cart. Leaving now will discard your quick order selections."
      badge-text="Quick Cart"
      :item-count="totalItemsCount"
      confirm-text="Discard & Leave"
      cancel-text="Keep Editing"
      @confirm="handleConfirmDiscard"
      @cancel="handleCancelDiscard"
    />

  </div>
</template>

<style scoped>
@keyframes modalPopIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

.modal-enter-smooth {
  animation: modalPopIn 0.12s ease-out both;
  will-change: opacity;
}
</style>
