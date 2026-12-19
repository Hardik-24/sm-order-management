<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { useRouter, onBeforeRouteLeave } from 'vue-router'
import gsap from 'gsap'
import { 
  ArrowLeft, X, Plus, Minus, Trash2, Zap, Calculator, Clock, Check, 
  Truck, Car, AlertCircle, Package, Loader2, Tag, ChevronDown, ChevronUp, 
  ShoppingBag, Search, Sparkles, Building2, User, Phone, MapPin, 
  ShieldCheck, ShieldAlert, CheckCircle2, History
} from 'lucide-vue-next'
import { formatCurrency, formatPriceExact } from '~/lib/utils'
import AccessDenied from '~/components/ui/AccessDenied.vue'
import PriceHistoryModal from '~/components/orders/PriceHistoryModal.vue'
import ConfirmDiscardModal from '~/components/ui/ConfirmDiscardModal.vue'
import { useSnackbar } from '~/composables/useSnackbar'
import { useMasters } from '~/composables/useMasters'
import { fetchWithVersionCache } from '~/composables/useCatalogCache'
import { transformProductToSmart, matchesSmartQuery, type SmartProduct } from '~/composables/useSmartCatalog'

definePageMeta({ layout: 'dashboard' })

const router = useRouter()
const { user } = useAuth()
const { showSaving, showSaved, hide } = useSnackbar()
const { paymentTermsOptions } = useMasters()

const isOrderCompleted = ref(false)

// Guard against non-admin direct access
onMounted(() => {
  if (user.value && user.value.role !== 'ADMIN') {
    router.replace('/dashboard/orders')
  }
})

// Prevent accidental exit when cart has active items
const showDiscardModal = ref(false)
const isDiscardConfirmed = ref(false)
let pendingNavigationTarget: any = null

onBeforeRouteLeave((to, from, next) => {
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

// ── DATA FETCHING (Version-Cached for 0 Extra Egress) ──────────
const { data: rawCustomers, pending: loadingCustomers } = await useAsyncData<any[]>(
  'quick_order_customers',
  () => fetchWithVersionCache('customers_all', '/api/customers', user.value?.id),
  { default: () => [] }
)
const { data: rawProducts, pending: loadingProducts } = await useAsyncData<any[]>(
  'quick_order_products',
  () => fetchWithVersionCache('products_all', '/api/products?includeNonTrade=true', user.value?.id),
  { default: () => [] }
)

// Fetch Tally Receivables Data (Admin Only) for live credit status
const { data: tallyReceivablesRes } = await useFetch<any>('/api/admin/tally/receivables')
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

// Initialize with first available customer
onMounted(() => {
  if (rawCustomers.value && rawCustomers.value.length > 0 && !selectedCustomerId.value) {
    selectedCustomerId.value = rawCustomers.value[0].id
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

const syncCustomerPaymentTerms = (cust: any) => {
  if (!cust) return
  const isFirst = (cust.orderCount ?? cust._count?.orders ?? 0) === 0
  if (isFirst) {
    paymentTerms.value = cust.paymentTerms && cust.paymentTerms !== '30 Days' ? cust.paymentTerms : (cust.paymentTerms || '30 Days')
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
const selectedCategory = ref('Usual Items')
const activeQuickChip = ref<string>('')
const stockFilter = ref<'all' | 'in_stock' | 'out_of_stock'>('all')

const PORTAL_PILLS = ['Usual Items', 'All', 'Plywood', 'MDF / HDHMR', 'Laminates', 'Doors', 'Hardware', 'Adhesives', 'Appliances'] as const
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

const usualItemsCount = computed(() => {
  return portalVisibleProducts.value.filter(p => Boolean(customerLastPrices.value[p.id])).length
})

watch(usualItemsCount, (cnt) => {
  if (cnt === 0 && selectedCategory.value === 'Usual Items') {
    selectedCategory.value = 'All'
  } else if (cnt > 0 && selectedCategory.value === 'All' && !searchQuery.value && !activeQuickChip.value) {
    selectedCategory.value = 'Usual Items'
  }
})

// Category Counts & Sorted List (for "All Groups" modal + Option B Pills)
const categoryCounts = computed(() => {
  const counts: Record<string, number> = {
    All: portalVisibleProducts.value.length,
    'Usual Items': usualItemsCount.value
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
    pills.splice(2, 0, selectedCategory.value)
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

    // 2. Category / Group / Usual Items filter (search overrides Usual Items so search covers full catalog)
    if (cat === 'Usual Items') {
      if (!combinedQuery && !customerLastPrices.value[p.id]) return false
    } else if (cat !== 'All') {
      const rawCat = p.category?.name || p.categoryName || ''
      const matchPortalCat = s?.portalCategory === cat
      const matchRawCat = rawCat === cat
      if (!matchPortalCat && !matchRawCat) return false
    }

    // 3. Smart shorthand + raw ERP fallback search
    if (!combinedQuery) return true
    if (s) return matchesSmartQuery(s, combinedQuery)
    return (p.name || '').toLowerCase().includes(combinedQuery) || (p.sku || '').toLowerCase().includes(combinedQuery)
  })

  // Sort Usual Items by most recently billed first
  if (cat === 'Usual Items' && !combinedQuery) {
    return [...list].sort((a, b) => {
      const da = customerLastPrices.value[a.id]?.daysAgo ?? 9999
      const db = customerLastPrices.value[b.id]?.daysAgo ?? 9999
      return da - db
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
  if (c.isCustom) return 18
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
      const totalWithTax = rate * qty
      const base = taxRate > 0 ? totalWithTax / (1 + (taxRate / 100)) : totalWithTax
      const gst = totalWithTax - base
      taxableTotal += base
      gstTotal += gst
      grandTotal += totalWithTax
    } else {
      const base = rate * qty
      const gst = base * (taxRate / 100)
      taxableTotal += base
      gstTotal += gst
      grandTotal += (base + gst)
    }
  }

  return {
    taxableTotal: Math.round(taxableTotal),
    gstTotal: Math.round(gstTotal),
    grandTotal: Math.round(grandTotal)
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
    cart.value[id].qty += change
    if (cart.value[id].qty <= 0) {
      delete cart.value[id]
    }
  }
}

const setDirectCartQty = (id: string, val: string | number) => {
  const num = parseInt(String(val)) || 0
  if (num <= 0) {
    delete cart.value[id]
  } else if (cart.value[id]) {
    cart.value[id].qty = num
  } else {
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

const animateModalEntry = (cardSelector: string, isDrawer = false) => {
  nextTick(() => {
    const card = document.querySelector(cardSelector)
    if (!card) return
    if (isDrawer && typeof window !== 'undefined' && window.innerWidth < 640) {
      gsap.fromTo(card,
        { y: '100%', opacity: 0 },
        { y: '0%', opacity: 1, duration: 0.32, ease: 'power3.out' }
      )
    } else {
      gsap.fromTo(card,
        { scale: 0.92, opacity: 0, y: 14 },
        { scale: 1, opacity: 1, y: 0, duration: 0.26, ease: 'back.out(1.2)' }
      )
    }
  })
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
    window.history.pushState({ quickOrderModal: name }, '')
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
    // Stepping back from Step 2: return to Cart Drawer
    isCheckoutModalOpen.value = false
    isCartDrawerOpen.value = true
    animateModalEntry('.cart-drawer-card', true)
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
    backToCartFromCheckout()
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
const customItemForm = ref({
  name: '',
  spec: '',
  qty: 25,
  unit: 'Sheets',
  rate: 1850,
  isTaxInclusive: false
})

const openCustomItemModal = (prefillTitle: string = '') => {
  customItemForm.value = {
    name: prefillTitle || '',
    spec: '',
    qty: 25,
    unit: 'Sheets',
    rate: 1850,
    isTaxInclusive: false
  }
  isCustomItemModalOpen.value = true
  pushModalHistory('custom-item')
  animateModalEntry('.custom-item-card', false)
}

const closeCustomItemModal = () => {
  isCustomItemModalOpen.value = false
  popModalHistory()
}

const addCustomItemToCart = () => {
  if (!customItemForm.value.name.trim()) {
    alert('Please enter an item title / description')
    return
  }

  const cid = `custom_${customItemCounter++}`
  cart.value[cid] = {
    id: cid,
    isCustom: true,
    customName: customItemForm.value.name.trim(),
    customSpec: customItemForm.value.spec.trim(),
    customUnit: customItemForm.value.unit,
    qty: Math.max(1, Number(customItemForm.value.qty) || 1),
    customPrice: Number(customItemForm.value.rate) || 0,
    isTaxInclusive: customItemForm.value.isTaxInclusive,
    applyLastPrice: false,
    isExpanded: false
  }

  isCustomItemModalOpen.value = false
  popModalHistory()
  openCartDrawer()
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
  } else if (rateCalcTargetId.value && cart.value[rateCalcTargetId.value]) {
    cart.value[rateCalcTargetId.value].customPrice = rate
    cart.value[rateCalcTargetId.value].applyLastPrice = false
  }
  closeRateCalcModal()
}

// ── ITEM CONFIGURATOR MODAL (+ ADD / EDIT WITH SQ.FT. CALCULATOR) ──
const isItemModalOpen = ref(false)
const itemModalState = ref<{
  product: any
  smart: SmartProduct | null
  qty: number
  rate: number
  isTaxInclusive: boolean
  notes: string
  sqftRequired: string
  sqftRateInput: string
}>({
  product: null,
  smart: null,
  qty: 1,
  rate: 0,
  isTaxInclusive: false,
  notes: '',
  sqftRequired: '',
  sqftRateInput: ''
})

const getCartSqftRate = (productId: string, price: number): { perSqft: string; area: number } | null => {
  const area = smartProductsMap.value[productId]?.sqftPerUnit
  if (!area || area <= 0 || !price) return null
  return {
    perSqft: (price / area).toFixed(2),
    area
  }
}

const openItemConfigModal = (product: any) => {
  if (!product) return
  const existing = cart.value[product.id]
  const smart = smartProductsMap.value[product.id] || null
  const hp = customerLastPrices.value[product.id]
  const lastPrice = hp ? Number(hp.unitPrice || hp.lastPrice || 0) : 0

  const qty = existing ? existing.qty : 1
  const rate = existing ? existing.customPrice : (lastPrice > 0 ? lastPrice : Number(product.price || 0))
  const isTaxInclusive = existing ? existing.isTaxInclusive : Boolean(hp?.isTaxInclusive)
  const notes = existing ? (existing.customSpec || '') : ''

  const area = smart?.sqftPerUnit || 0
  itemModalState.value = {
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
  const hp = customerLastPrices.value[p.id]
  const lastPrice = hp ? Number(hp.unitPrice || hp.lastPrice || 0) : 0
  const rate = Math.max(0, Number(itemModalState.value.rate) || 0)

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
  if (phProductId.value && rate > 0) {
    if (!cart.value[phProductId.value]) {
      const p = (rawProducts.value || []).find(x => x.id === phProductId.value)
      if (p) addToCart(p, 1)
    }
    if (cart.value[phProductId.value]) {
      cart.value[phProductId.value].customPrice = rate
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
  const q = customerSearchQuery.value.trim().toLowerCase()
  if (!q) return rawCustomers.value || []

  return (rawCustomers.value || []).filter(c => {
    const nameMatch = (c.name || '').toLowerCase().includes(q)
    const compMatch = (c.company || '').toLowerCase().includes(q)
    const cityMatch = (c.city || '').toLowerCase().includes(q)
    const phoneMatch = (c.phone || '').includes(q)
    return nameMatch || compMatch || cityMatch || phoneMatch
  })
})

const selectDbCustomer = (cust: any) => {
  isCustomCustomer.value = false
  selectedCustomerId.value = cust.id
  deliveryAddress.value = cust.address || cust.city || ''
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
  deliveryAddress.value = customCustomer.value.city ? `${customCustomer.value.city} (Site Delivery)` : 'Counter Pickup'
  paymentTerms.value = 'Due on Receipt'
  closeCustomerModal()
}

// ── STEP 2: DELIVERY & CHECKOUT ────────────────────────────────
const isCheckoutModalOpen = ref(false)
const transportMode = ref<'OUR_FLEET' | 'PARTY_VEHICLE' | 'THIRD_PARTY'>('OUR_FLEET')
const isUrgent = ref(false)
const orderNotes = ref('')
const isSubmitting = ref(false)

const proceedToCheckout = () => {
  if (totalItemsCount.value === 0) {
    alert('Your cart is empty. Please add items to proceed.')
    return
  }
  isCartDrawerOpen.value = false
  isCheckoutModalOpen.value = true
  pushModalHistory('checkout')
  animateModalEntry('.checkout-modal-card', false)
}

const backToCartFromCheckout = () => {
  isCheckoutModalOpen.value = false
  isCartDrawerOpen.value = true
  animateModalEntry('.cart-drawer-card', true)
}

const handleAddToCart = (product: any, change: number = 1, event?: MouseEvent) => {
  if (event?.currentTarget) animateButtonTap(event.currentTarget)
  addToCart(product, change)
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
        taxRate: 18,
        isTaxInclusive: c.isTaxInclusive,
        notes: c.customSpec || undefined
      }
    } else {
      const p = (rawProducts.value || []).find(x => x.id === id)
      return {
        productId: id,
        quantity: c.qty,
        unitPrice: c.customPrice,
        taxRate: p?.taxRate ?? 18,
        isTaxInclusive: c.isTaxInclusive,
        notes: c.customSpec || undefined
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
      vehicleMode: transportMode.value,
      paymentTerms: paymentTerms.value || '30 Days',
      isUrgent: isUrgent.value,
      notes: orderNotes.value || undefined,
      items
    }

    const res = await $fetch<any>('/api/orders', {
      method: 'POST',
      body: payload
    })

    isOrderCompleted.value = true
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
  <!-- Access Denied Guard for Non-Admin -->
  <div v-if="user?.role !== 'ADMIN'" class="p-6 md:p-12 flex flex-col items-center justify-center min-h-[60vh]">
    <AccessDenied pageName="Quick Stock Order (Admin Only Beta)" />
  </div>

  <div v-else class="max-w-4xl mx-auto space-y-4 pb-36 sm:pb-32">
    
    <!-- Pinned Sticky Top Search Bar on Scroll -->
    <Transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="-translate-y-full opacity-0"
      enter-to-class="translate-y-0 opacity-100"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="translate-y-0 opacity-100"
      leave-to-class="-translate-y-full opacity-0"
    >
      <div 
        v-if="isSearchPinned" 
        class="fixed top-0 left-0 right-0 z-40 bg-[#1b3b5f]/95 backdrop-blur-md shadow-md border-b border-blue-400/30 px-3 sm:px-6 py-2 pt-[max(0.5rem,env(safe-area-inset-top,0px))] transition-all"
      >
        <div class="max-w-4xl mx-auto flex items-center gap-2">
          <!-- Compact Search Input -->
          <div class="relative flex-1">
            <Search class="w-4 h-4 text-blue-300 absolute left-3 top-2.5" />
            <input 
              v-model="searchQuery"
              type="text" 
              placeholder="Search catalog products..." 
              class="w-full bg-blue-950/70 border border-blue-400/40 rounded-xl py-1.5 pl-9 pr-8 text-xs text-white placeholder-blue-300/60 focus:outline-hidden focus:border-blue-300 font-medium"
            />
            <button 
              v-if="searchQuery" 
              @click="searchQuery = ''"
              class="absolute right-2.5 top-2.5 text-blue-300 hover:text-white cursor-pointer"
              title="Clear search"
            >
              <X class="w-3.5 h-3.5" />
            </button>
          </div>

          <!-- Quick Stock Filter Pill in Pinned Bar -->
          <button 
            type="button"
            @click="openCategoryModal"
            class="h-8 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-blue-100 border border-white/20 text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer shrink-0"
          >
            <span class="max-w-[80px] sm:max-w-none truncate">{{ selectedCategory === 'All' ? 'All Groups' : selectedCategory }}</span>
            <ChevronDown class="w-3 h-3 text-blue-300" />
          </button>

          <!-- Quick Custom Item -->
          <button 
            @click="openCustomItemModal(searchQuery)"
            class="h-8 px-2.5 sm:px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 cursor-pointer shadow-2xs"
            title="Add Non-Catalog / Custom Item"
          >
            <Plus class="w-3.5 h-3.5 text-amber-300" />
            <span class="hidden sm:inline">Custom Item</span>
            <span class="sm:hidden">Custom</span>
          </button>

          <!-- Quick Back to Top -->
          <button 
            @click="scrollToTop"
            class="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            title="Scroll to Top"
          >
            <ChevronUp class="w-4 h-4" />
          </button>
        </div>
      </div>
    </Transition>

    <!-- Top Action / Back Navigation Bar -->
    <div class="quick-top-nav flex items-center justify-between gap-3 pt-1">
      <button 
        @click="handlePageBack" 
        class="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold transition-all shadow-2xs cursor-pointer active:scale-95"
        title="Back to Orders List"
      >
        <ArrowLeft class="w-4 h-4 text-slate-500" />
        <span>Back to Orders</span>
      </button>

      <div class="flex items-center gap-2">
        <span class="text-[11px] font-bold bg-blue-50 text-blue-800 border border-blue-200 px-2.5 py-0.5 rounded-full">
          Admin Beta
        </span>
      </div>
    </div>

    <!-- Customer & Catalog Search Bar -->
    <div class="quick-order-header bg-[#1b3b5f] text-white rounded-2xl p-3 sm:p-4 shadow-lg space-y-3">
      
      <!-- Customer / Party Context Banner -->
      <div class="customer-context-banner bg-blue-950/70 border border-blue-400/30 rounded-xl p-2.5 sm:p-3 flex items-center justify-between gap-3 text-xs">
        <div class="flex items-center gap-3 min-w-0 flex-1 cursor-pointer" @click="openCustomerModal">
          <div class="w-10 h-10 rounded-xl bg-blue-500/20 text-amber-400 border border-blue-400/30 flex items-center justify-center shrink-0 shadow-inner">
            <User class="w-5 h-5" />
          </div>
          <div class="min-w-0 flex-1">
            <h2 class="font-bold text-white text-xs sm:text-sm md:text-base break-words leading-snug">
              {{ isCustomCustomer ? customCustomer.name : (selectedCustomer?.company || selectedCustomer?.name || 'Select Customer') }}
            </h2>
            <div class="flex items-center gap-2 text-[10px] text-blue-200 mt-0.5 flex-wrap">
              <span v-if="selectedCustomer?.city || customCustomer.city" class="flex items-center gap-1">
                <MapPin class="w-3 h-3 text-blue-300 shrink-0" />
                <span>{{ isCustomCustomer ? customCustomer.city : selectedCustomer?.city }}</span>
              </span>
              <span v-if="!isCustomCustomer && customerCreditInfo.status === 'OVERDUE'" class="text-amber-300 font-bold">
                • Overdue
              </span>
            </div>
          </div>
        </div>

        <!-- Right Side: Badge ABOVE Change Button -->
        <div class="flex flex-col items-end gap-1.5 shrink-0">
          <span 
            class="text-[9px] font-bold px-2 py-0.5 rounded-full shrink-0 whitespace-nowrap"
            :class="isCustomCustomer ? 'bg-amber-400 text-amber-950' : 'bg-blue-400/20 text-blue-200 border border-blue-400/30'"
          >
            {{ isCustomCustomer ? 'Custom / New' : 'BUSY Customer' }}
          </span>

          <button 
            @click="openCustomerModal"
            class="h-7 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 active:bg-white/30 text-blue-100 border border-white/20 text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
          >
            <span>Change</span>
            <ChevronDown class="w-3.5 h-3.5 text-blue-300" />
          </button>
        </div>
      </div>

      <!-- Search & Custom Item Quick Bar -->
      <div class="flex items-center gap-2">
        <div class="relative flex-1">
          <Search class="w-4 h-4 text-blue-300 absolute left-3 top-2.5" />
          <input 
            v-model="searchQuery"
            type="text" 
            placeholder='Try "710 18", "tesa bsl", "0 crank", "fevicol"...' 
            class="w-full bg-blue-950/60 border border-blue-400/30 rounded-xl py-2 pl-9 pr-8 text-xs text-white placeholder-blue-300/60 focus:outline-hidden focus:border-blue-400"
          />
          <button 
            v-if="searchQuery" 
            @click="searchQuery = ''"
            class="absolute right-2.5 top-2.5 text-blue-300 hover:text-white cursor-pointer"
            title="Clear search"
          >
            <X class="w-3.5 h-3.5" />
          </button>
        </div>

        <button 
          @click="openCustomItemModal(searchQuery)"
          class="h-9 px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 cursor-pointer shadow-2xs"
          title="Add Non-Catalog / Custom Item"
        >
          <Plus class="w-3.5 h-3.5 text-amber-300" />
          <span class="whitespace-nowrap">Custom Item</span>
        </button>
      </div>

      <!-- Category Filter Chips (Option A: Top Quick Chips + More Groups) -->
      <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 text-xs">
        <button 
          v-for="cat in topCategories" 
          :key="cat"
          @click="selectedCategory = cat"
          class="px-3 py-1.5 rounded-lg font-bold whitespace-nowrap transition-all cursor-pointer flex items-center gap-1"
          :class="selectedCategory === cat ? 'bg-white text-slate-900 shadow-xs' : 'bg-blue-900/50 text-blue-200 hover:bg-blue-900'"
        >
          <span>{{ cat }}</span>
          <span 
            v-if="cat !== 'All' && categoryCounts[cat]" 
            class="text-[9px] font-mono opacity-70"
          >
            ({{ categoryCounts[cat] }})
          </span>
        </button>

        <!-- All Groups Modal Button -->
        <button 
          type="button"
          @click="openCategoryModal"
          class="px-3 py-1.5 rounded-lg font-bold whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 border border-white/20"
          :class="!topCategories.includes(selectedCategory) && selectedCategory !== 'All' ? 'bg-amber-400 text-amber-950 shadow-xs' : 'bg-white/10 text-white hover:bg-white/20'"
        >
          <span>All Groups ({{ allCategories.length - 1 }})</span>
          <ChevronDown class="w-3.5 h-3.5" />
        </button>
      </div>

      <!-- Contextual Quick Filter Chips -->
      <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5 text-[11px]">
        <span class="text-[10px] font-semibold text-blue-300/80 uppercase tracking-wider shrink-0 mr-0.5">Quick:</span>
        <button
          v-for="chip in CONTEXTUAL_CHIPS"
          :key="chip.token"
          type="button"
          @click="activeQuickChip = activeQuickChip === chip.token ? '' : chip.token"
          class="px-2.5 py-0.5 rounded-full font-semibold whitespace-nowrap transition-all cursor-pointer border"
          :class="activeQuickChip === chip.token
            ? 'bg-amber-400 text-amber-950 border-amber-300 shadow-xs'
            : 'bg-blue-950/50 text-blue-200 border-blue-400/25 hover:bg-blue-900/70'"
        >
          {{ chip.label }}
        </button>
      </div>
    </div>

    <!-- Stock Availability Filter Pills (All / In Stock / Out of Stock) -->
    <div class="flex items-center gap-1.5 p-1 bg-slate-200/70 rounded-2xl border border-slate-300/80 text-xs select-none">
      <button 
        type="button"
        @click="stockFilter = 'all'"
        class="flex-1 py-1.5 px-3 rounded-xl font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
        :class="stockFilter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'"
      >
        <span>All</span>
        <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full font-semibold" :class="stockFilter === 'all' ? 'bg-slate-100 text-slate-700' : 'bg-slate-300/60 text-slate-600'">
          {{ stockCounts.all }}
        </span>
      </button>

      <button 
        type="button"
        @click="stockFilter = 'in_stock'"
        class="flex-1 py-1.5 px-3 rounded-xl font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
        :class="stockFilter === 'in_stock' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:text-emerald-800'"
      >
        <span class="w-1.5 h-1.5 rounded-full" :class="stockFilter === 'in_stock' ? 'bg-white' : 'bg-emerald-500'"></span>
        <span>In Stock</span>
        <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full font-semibold" :class="stockFilter === 'in_stock' ? 'bg-emerald-700 text-emerald-100' : 'bg-emerald-100 text-emerald-800'">
          {{ stockCounts.inStock }}
        </span>
      </button>

      <button 
        type="button"
        @click="stockFilter = 'out_of_stock'"
        class="flex-1 py-1.5 px-3 rounded-xl font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
        :class="stockFilter === 'out_of_stock' ? 'bg-rose-600 text-white shadow-xs' : 'text-slate-600 hover:text-rose-800'"
      >
        <span class="w-1.5 h-1.5 rounded-full" :class="stockFilter === 'out_of_stock' ? 'bg-white' : 'bg-rose-500'"></span>
        <span>Out of Stock</span>
        <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full font-semibold" :class="stockFilter === 'out_of_stock' ? 'bg-rose-700 text-rose-100' : 'bg-rose-100 text-rose-800'">
          {{ stockCounts.outOfStock }}
        </span>
      </button>
    </div>

    <!-- Product List View (Stock Catalog) -->
    <div class="space-y-2.5">
      <div v-if="loadingProducts" class="py-16 text-center text-slate-400 space-y-2">
        <Loader2 class="w-6 h-6 animate-spin mx-auto text-blue-600" />
        <p class="text-xs">Loading live warehouse inventory...</p>
      </div>

      <div v-else-if="filteredProducts.length === 0" class="py-12 bg-white rounded-2xl border border-slate-200 text-center text-slate-400 space-y-3 p-6">
        <Package class="w-10 h-10 mx-auto text-slate-300" />
        <p class="text-xs text-slate-600">No catalog products match "{{ searchQuery }}"</p>
        <button 
          @click="openCustomItemModal(searchQuery)"
          class="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 px-4 py-2 rounded-xl transition cursor-pointer"
        >
          <Plus class="w-4 h-4 text-amber-700" />
          <span>Add "{{ searchQuery }}" as Custom Item</span>
        </button>
      </div>

      <div v-else class="space-y-2">
        <div 
          v-for="item in displayedProducts" 
          :key="item.id"
          class="quick-product-card bg-white rounded-2xl p-3 sm:p-4 border border-slate-200/90 shadow-2xs hover:border-slate-300 transition-all flex items-center justify-between gap-3"
        >
          <div class="flex-1 min-w-0">
            <!-- Line 1: Group Name Badge next to Stock Badge -->
            <div class="flex items-center gap-1.5 flex-wrap">
              <!-- Group Name Badge -->
              <span 
                v-if="item.category?.name || item.categoryName || item.brand" 
                class="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 uppercase tracking-wide"
              >
                {{ item.category?.name || item.categoryName || item.brand }}
              </span>

              <!-- Stock Badge -->
              <span 
                class="text-[10px] font-semibold px-2 py-0.5 rounded-md border"
                :class="item.stock > 30 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : (item.stock > 0 ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-rose-50 text-rose-700 border-rose-200')"
              >
                {{ item.stock > 0 ? `${item.stock} in stock` : 'Out of stock' }}
              </span>

              <!-- Customer Last Price pill -->
              <button 
                v-if="customerLastPrices[item.id]?.unitPrice || customerLastPrices[item.id]?.lastPrice"
                @click="openPriceHistory(item)"
                class="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200/80 inline-flex items-center gap-1 cursor-pointer transition-colors max-w-full truncate"
                title="View full customer price history"
              >
                <Clock class="w-3 h-3 text-purple-600 shrink-0" />
                <span v-if="getBilledBreakdown(customerLastPrices[item.id])" class="tabular-nums truncate">
                  Last: {{ getBilledBreakdown(customerLastPrices[item.id])!.withoutTaxFormatted }} + GST {{ getBilledBreakdown(customerLastPrices[item.id])!.gstAmountFormatted }} = {{ getBilledBreakdown(customerLastPrices[item.id])!.finalRateFormatted }}
                </span>
                <span v-else>
                  Last: ₹{{ Number(customerLastPrices[item.id].lastPrice || customerLastPrices[item.id].unitPrice).toLocaleString('en-IN') }}
                </span>
              </button>
            </div>

            <!-- Option B Line 1: Clean Modular Display Title -->
            <h4 class="font-bold text-slate-900 text-xs sm:text-sm mt-1.5 break-words leading-snug">
              {{ smartProductsMap[item.id]?.displayTitle || item.name }}
            </h4>

            <!-- Option B Line 2: Grey Sub-tags + Subtle Raw ERP Reference for Beta Verification -->
            <div class="mt-0.5 flex items-center gap-2 flex-wrap text-[11px] text-slate-500 font-medium">
              <span>{{ smartProductsMap[item.id]?.displaySubtitle }}</span>
              <span
                v-if="smartProductsMap[item.id]?.displayTitle && smartProductsMap[item.id]?.displayTitle !== item.name"
                class="text-[10px] font-mono text-slate-400 truncate max-w-full"
                :title="'Raw Busy ERP Name: ' + item.name"
              >
                • ERP: {{ item.name }}
              </span>
            </div>

            <!-- Price & Tax -->
            <div class="flex items-center gap-2 mt-1.5">
              <div class="text-sm sm:text-base font-mono font-bold text-blue-950">
                ₹{{ (cart[item.id] ? cart[item.id].customPrice : Number(item.price)).toLocaleString('en-IN') }}
                <span class="text-xs font-normal text-slate-500 font-sans">/ {{ item.unit || 'Sheet' }}</span>
              </div>
              <span 
                v-if="cart[item.id]?.isTaxInclusive" 
                class="text-[9px] font-bold px-1.5 py-0.5 rounded bg-blue-100 text-blue-800"
              >
                Incl. Tax
              </span>
              <span v-else class="text-[10px] font-medium text-slate-400">
                + {{ item.taxRate != null ? Number(item.taxRate) : 18 }}% GST
              </span>
            </div>
          </div>

          <!-- Quantity Stepper with Direct Keyboard Typing & Modal Edit -->
          <div class="shrink-0">
            <div 
              v-if="cart[item.id] && cart[item.id].qty > 0"
              class="flex items-center gap-1"
            >
              <div class="flex items-center bg-emerald-50 border border-emerald-300 rounded-xl p-1 gap-1 shadow-2xs">
                <button 
                  @click="handleAddToCart(item, -1, $event)" 
                  class="w-8 h-8 rounded-lg bg-white text-emerald-800 hover:bg-emerald-100 flex items-center justify-center text-sm font-bold transition-colors cursor-pointer"
                >
                  <Minus class="w-4 h-4" />
                </button>
                
                <input 
                  type="number" 
                  min="1"
                  :value="cart[item.id].qty"
                  @change="setDirectCartQty(item.id, ($event.target as HTMLInputElement).value)"
                  class="w-12 sm:w-14 h-8 text-center font-mono font-bold text-sm sm:text-base text-emerald-950 bg-white border border-emerald-300 rounded-md focus:outline-hidden focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600"
                  title="Type any quantity directly"
                />

                <button 
                  @click="handleAddToCart(item, 1, $event)" 
                  class="w-8 h-8 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 flex items-center justify-center text-sm font-bold transition-colors cursor-pointer"
                >
                  <Plus class="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                @click="openItemConfigModal(item)"
                class="h-10 px-2.5 rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-blue-700 border border-slate-200 hover:border-blue-300 text-[11px] font-bold flex items-center justify-center cursor-pointer transition-colors"
                title="Edit rate, tax, notes & sq.ft."
              >
                <Calculator class="w-3.5 h-3.5" />
              </button>
            </div>

            <button 
              v-else
              @click="openItemConfigModal(item)"
              class="h-9 px-4 rounded-xl bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white border border-blue-200 hover:border-blue-600 text-xs sm:text-sm font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs active:scale-95"
            >
              <Plus class="w-4 h-4" />
              <span>Add</span>
            </button>
          </div>
        </div>

        <!-- Progressive Infinite Scroll Sentinel -->
        <div v-if="hasMoreProducts" ref="infiniteScrollSentinel" class="py-4 text-center">
          <button 
            type="button" 
            @click="loadMoreProducts"
            class="px-4 py-2 text-xs font-semibold text-slate-600 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl shadow-2xs cursor-pointer inline-flex items-center gap-2 active:scale-95 transition-all"
          >
            <span class="w-2 h-2 rounded-full bg-blue-600 animate-ping"></span>
            <span>Loading more products ({{ displayedProducts.length }} of {{ filteredProducts.length }})...</span>
          </button>
        </div>

        <div v-else-if="filteredProducts.length > 30" class="py-3 text-center text-xs text-slate-400 font-medium">
          ✓ Showing all {{ filteredProducts.length }} products
        </div>

        <!-- Custom Item Card at bottom of catalog -->
        <div class="pt-3 text-center">
          <button 
            @click="openCustomItemModal()"
            class="text-xs font-bold text-slate-500 hover:text-blue-700 inline-flex items-center gap-1.5 py-2.5 px-4 rounded-xl border border-dashed border-slate-300 hover:border-blue-400 bg-slate-50/60 hover:bg-blue-50/50 transition-all cursor-pointer"
          >
            <Sparkles class="w-3.5 h-3.5 text-amber-500" />
            <span>Item not in warehouse stock? Add Custom Item</span>
          </button>
        </div>
      </div>
    </div>

    <!-- ========================================================================= -->
    <!-- FLOATING CART PILL -->
    <!-- ========================================================================= -->
    <div 
      v-if="totalItemsCount > 0"
      class="floating-cart-pill fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] md:bottom-6 inset-x-4 max-w-lg mx-auto z-[450]"
    >
      <div class="bg-slate-900 text-white rounded-2xl p-3 shadow-2xl border border-slate-700/80 flex items-center justify-between gap-3 backdrop-blur-md animate-in slide-in-from-bottom-3 duration-200">
        
        <div class="flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer" @click="openCartDrawer">
          <div class="relative">
            <div class="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-md">
              <ShoppingBag class="w-5 h-5" />
            </div>
            <span class="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-emerald-500 text-white text-[11px] font-bold flex items-center justify-center border-2 border-slate-900 shadow-xs">
              {{ totalUnitsCount }}
            </span>
          </div>

          <div class="min-w-0">
            <div class="text-[10px] text-slate-400 font-medium leading-none">ORDER TOTAL</div>
            <div class="cart-pill-total text-base sm:text-lg font-black font-mono text-emerald-400 tracking-tight">
              ₹{{ cartTotals.grandTotal.toLocaleString('en-IN') }}
            </div>
          </div>
        </div>

        <div class="flex items-center gap-2 shrink-0">
          <button 
            @click="openCartDrawer"
            class="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer"
          >
            Review Cart
          </button>
          <button 
            @click="proceedToCheckout"
            class="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-black text-xs sm:text-sm flex items-center gap-1.5 transition-all shadow-md active:scale-95 cursor-pointer"
          >
            <span>Proceed</span>
            <ChevronDown class="w-3.5 h-3.5 rotate-270" />
          </button>
        </div>

      </div>
    </div>

    <!-- ========================================================================= -->
    <!-- CART DRAWER (Slide-up Item Configurator) -->
    <!-- ========================================================================= -->
    <Teleport to="body">
      <div 
        v-if="isCartDrawerOpen" 
        class="fixed inset-0 bg-slate-900/60 z-[850] backdrop-blur-xs flex flex-col justify-end sm:justify-center sm:items-center p-0 sm:p-4"
        @click.self="closeCartDrawer"
      >
        <div class="cart-drawer-card bg-white rounded-t-3xl sm:rounded-3xl max-w-xl w-full mx-auto max-h-[85vh] sm:max-h-[88vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
          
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
                      class="w-7 h-7 rounded-lg bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center text-sm font-bold cursor-pointer transition-colors"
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
                        :class="c.isTaxInclusive ? 'bg-blue-600 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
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
                class="flex-1 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all shadow-md active:scale-95 cursor-pointer"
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
        class="fixed inset-0 bg-slate-900/60 z-[900] backdrop-blur-xs flex items-center justify-center p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]"
        @click.self="closeCustomerModal"
      >
        <div class="customer-modal-card bg-white rounded-3xl w-full max-w-md overflow-hidden shadow-2xl border border-slate-200 flex flex-col max-h-[85vh]">
          
          <!-- Header -->
          <div class="p-3.5 bg-[#1b3b5f] text-white flex items-center justify-between shrink-0">
            <div class="flex items-center gap-2">
              <button 
                v-if="customerModalTab === 'custom'" 
                @click="customerModalTab = 'db'" 
                class="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center text-xs cursor-pointer transition-colors mr-0.5"
                title="Back to Database list"
              >
                <ArrowLeft class="w-3.5 h-3.5" />
              </button>
              <Building2 class="w-4 h-4 text-amber-400" />
              <div>
                <h4 class="font-bold text-xs text-white">Select Customer / Party</h4>
                <p class="text-[10px] text-blue-200">Choose from BUSY or enter custom / new party</p>
              </div>
            </div>
            <button @click="closeCustomerModal" class="w-7 h-7 rounded-full bg-white/10 text-white hover:bg-white/20 flex items-center justify-center text-xs cursor-pointer">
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
        class="fixed inset-0 bg-slate-900/60 z-[900] backdrop-blur-xs flex items-center justify-center p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]"
        @click.self="closeCategoryModal"
      >
        <div class="category-modal-card bg-white rounded-3xl w-full max-w-md overflow-hidden shadow-2xl border border-slate-200 flex flex-col max-h-[85vh]">
          
          <!-- Header -->
          <div class="p-3.5 bg-[#1b3b5f] text-white flex items-center justify-between shrink-0">
            <div class="flex items-center gap-2">
              <Package class="w-4 h-4 text-amber-400" />
              <div>
                <h4 class="font-bold text-xs text-white">Select Product Group</h4>
                <p class="text-[10px] text-blue-200">Filter catalog by category ({{ allCategories.length - 1 }} groups)</p>
              </div>
            </div>
            <button @click="closeCategoryModal" class="w-7 h-7 rounded-full bg-white/10 text-white hover:bg-white/20 flex items-center justify-center text-xs cursor-pointer">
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
        class="fixed inset-0 bg-slate-900/60 z-[900] backdrop-blur-xs flex items-center justify-center p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]"
        @click.self="closeCustomItemModal"
      >
        <div class="custom-item-card bg-white rounded-3xl w-full max-w-sm overflow-hidden shadow-2xl border border-slate-200 flex flex-col">
          
          <div class="p-3.5 bg-amber-600 text-white flex items-center justify-between shrink-0">
            <div class="flex items-center gap-2">
              <Sparkles class="w-4 h-4 text-amber-200" />
              <div>
                <h4 class="font-bold text-xs text-white">+ Add Non-Catalog / Custom Item</h4>
                <p class="text-[10px] text-amber-100">Special sizes, cut pieces, or manual billing</p>
              </div>
            </div>
            <button @click="closeCustomItemModal" class="w-7 h-7 rounded-full bg-white/10 text-white hover:bg-white/20 flex items-center justify-center text-xs cursor-pointer">
              <X class="w-4 h-4" />
            </button>
          </div>

          <div class="p-4 space-y-3.5 text-xs sm:text-sm">
            <div>
              <label class="text-[11px] font-bold text-slate-700 block mb-1">Item Title / Description *</label>
              <input 
                v-model="customItemForm.name"
                type="text" 
                placeholder="e.g. 19mm Calibrated Birch Plywood (Cut Size)" 
                class="w-full bg-white border border-slate-300 rounded-xl p-2.5 text-xs sm:text-sm font-bold text-slate-900 focus:outline-hidden focus:border-amber-600" 
              />
            </div>

            <div>
              <label class="text-[11px] font-bold text-slate-700 block mb-1">Specification / Size Remarks</label>
              <input 
                v-model="customItemForm.spec"
                type="text" 
                placeholder="e.g. 8x2 ft edge-banded strip" 
                class="w-full bg-white border border-slate-300 rounded-xl p-2.5 text-xs sm:text-sm text-slate-700 focus:outline-hidden focus:border-amber-600" 
              />
            </div>

            <div class="grid grid-cols-2 gap-2.5">
              <div>
                <label class="text-[11px] font-bold text-slate-700 block mb-1">Quantity</label>
                <div class="flex items-center bg-slate-100 border border-slate-300 rounded-xl p-1 gap-1">
                  <button 
                    @click="customItemForm.qty > 1 ? customItemForm.qty-- : 1" 
                    class="w-8 h-8 rounded-lg bg-white text-slate-800 flex items-center justify-center font-bold text-sm cursor-pointer shadow-2xs"
                  >
                    <Minus class="w-3.5 h-3.5" />
                  </button>
                  <input 
                    type="number" 
                    v-model.number="customItemForm.qty"
                    min="1" 
                    class="w-full text-center font-mono font-bold text-sm sm:text-base text-slate-900 bg-transparent border-0 focus:outline-hidden" 
                  />
                  <button 
                    @click="customItemForm.qty++" 
                    class="w-8 h-8 rounded-lg bg-amber-600 text-white flex items-center justify-center font-bold text-sm cursor-pointer shadow-2xs"
                  >
                    <Plus class="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div>
                <label class="text-[11px] font-bold text-slate-700 block mb-1">Unit</label>
                <div class="relative">
                  <select 
                    v-model="customItemForm.unit" 
                    class="w-full bg-white border border-slate-300 rounded-xl p-2.5 text-xs sm:text-sm font-bold text-slate-800 cursor-pointer focus:outline-hidden focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 appearance-none pr-8 shadow-2xs transition-all hover:border-slate-400"
                  >
                    <option>Sheets</option>
                    <option>Sq.ft</option>
                    <option>Pcs</option>
                    <option>Boxes</option>
                    <option>Rolls</option>
                  </select>
                  <div class="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2.5 text-slate-500">
                    <ChevronDown class="w-3.5 h-3.5" />
                  </div>
                </div>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-2.5">
              <div>
                <div class="flex items-center justify-between mb-1">
                  <label class="text-[11px] font-bold text-slate-700">Billing Rate (₹)</label>
                  <button 
                    @click="openRateCalc('custom_form', customItemForm.name || 'Custom Item Rate')"
                    class="text-[10px] font-bold text-amber-700 hover:underline flex items-center gap-0.5 cursor-pointer"
                  >
                    <Calculator class="w-3 h-3" />
                    <span>Calc</span>
                  </button>
                </div>
                <div class="relative">
                  <span class="absolute left-2.5 top-2.5 text-slate-400 font-mono text-sm font-bold">₹</span>
                  <input 
                    type="number" 
                    v-model.number="customItemForm.rate"
                    class="w-full bg-white border border-slate-300 rounded-xl py-2 pl-6 pr-2 font-mono font-bold text-sm sm:text-base text-slate-900 focus:outline-hidden focus:border-amber-600" 
                  />
                </div>
              </div>

              <div>
                <label class="text-[11px] font-bold text-slate-700 block mb-1">Tax Mode</label>
                <div class="grid grid-cols-2 bg-slate-200/80 p-0.5 rounded-xl text-[10px] sm:text-[11px] font-bold text-center h-[42px] items-center">
                  <button 
                    type="button"
                    @click="customItemForm.isTaxInclusive = false"
                    class="py-1.5 rounded-lg transition-all cursor-pointer"
                    :class="!customItemForm.isTaxInclusive ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
                  >
                    +18% GST
                  </button>
                  <button 
                    type="button"
                    @click="customItemForm.isTaxInclusive = true"
                    class="py-1.5 rounded-lg transition-all cursor-pointer"
                    :class="customItemForm.isTaxInclusive ? 'bg-amber-600 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
                  >
                    Incl. Tax
                  </button>
                </div>
              </div>
            </div>

            <div class="flex items-center gap-2 mt-2">
              <button 
                type="button"
                @click="closeCustomItemModal"
                class="py-2.5 px-4 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs sm:text-sm transition-all cursor-pointer shrink-0"
              >
                Back
              </button>
              <button 
                @click="addCustomItemToCart"
                class="flex-1 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs sm:text-sm shadow-md transition-all cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Plus class="w-4 h-4" />
                <span>Add Custom Item</span>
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
        class="fixed inset-0 bg-slate-900/60 z-[920] backdrop-blur-xs flex items-center justify-center p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]"
        @click.self="closeRateCalcModal"
      >
        <div class="rate-calc-card bg-white rounded-3xl w-full max-w-sm overflow-hidden shadow-2xl border border-slate-200 flex flex-col">
          
          <div class="p-3.5 bg-[#1b3b5f] text-white flex items-center justify-between shrink-0">
            <div class="flex items-center gap-2">
              <Calculator class="w-4 h-4 text-emerald-400" />
              <div>
                <h4 class="font-bold text-xs text-white">Sq.ft Sheet Rate Calculator</h4>
                <p class="text-[10px] text-blue-200 truncate max-w-[200px]">{{ rateCalcState.title }}</p>
              </div>
            </div>
            <button @click="closeRateCalcModal" class="w-7 h-7 rounded-full bg-white/10 text-white hover:bg-white/20 flex items-center justify-center text-xs cursor-pointer">
              <X class="w-4 h-4" />
            </button>
          </div>

          <div class="p-4 space-y-3.5 text-xs">
            <div>
              <label class="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">Standard Dimensions (Feet)</label>
              <div class="grid grid-cols-4 gap-1.5 font-bold text-center">
                <button 
                  v-for="preset in [[8,4], [7,4], [7,3], [6,4]]" 
                  :key="`${preset[0]}x${preset[1]}`"
                  type="button"
                  @click="rateCalcState.length = preset[0]; rateCalcState.width = preset[1]"
                  class="py-1.5 rounded-xl border transition-all cursor-pointer"
                  :class="rateCalcState.length === preset[0] && rateCalcState.width === preset[1] ? 'border-blue-500 bg-blue-50 text-blue-900' : 'border-slate-200 hover:border-slate-300 text-slate-700'"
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
        class="fixed inset-0 bg-slate-900/60 z-[900] backdrop-blur-xs flex flex-col justify-end sm:justify-center sm:items-center p-0 sm:p-4 md:p-6"
        @click.self="backToCartFromCheckout"
      >
        <div class="checkout-modal-card bg-white rounded-t-3xl sm:rounded-3xl max-w-2xl w-full mx-auto max-h-[92vh] sm:max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
          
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
              <div>
                <h3 class="font-bold text-slate-900 text-sm">Step 2: Dispatch & Review</h3>
                <p class="text-[10px] text-slate-500">Customer terms, logistics, and itemized confirmation</p>
              </div>
            </div>
            <div class="flex items-center gap-2">
              <span class="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                Ready to Book
              </span>
              <button 
                @click="backToCartFromCheckout" 
                class="w-8 h-8 rounded-xl bg-slate-100 text-slate-500 hover:bg-slate-200 flex items-center justify-center text-xs cursor-pointer transition-colors sm:flex hidden"
                title="Close"
              >
                <X class="w-4 h-4" />
              </button>
            </div>
          </div>

          <!-- Scrollable Body -->
          <div class="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          
          <!-- SECTION 1: Customer Card with Live Credit Balance -->
          <div class="p-3 bg-blue-50/70 border border-blue-200 rounded-2xl text-xs space-y-1">
            <div class="font-bold text-blue-950 flex items-center justify-between">
              <span>{{ isCustomCustomer ? `${customCustomer.name} (CUSTOM PARTY)` : (selectedCustomer?.company || selectedCustomer?.name) }}</span>
              <span 
                class="text-[10px] px-2 py-0.5 rounded-full font-bold border"
                :class="customerCreditInfo.badgeClass"
              >
                {{ customerCreditInfo.badgeText }}
              </span>
            </div>
            <div class="text-[11px] text-slate-600">
              {{ customerCreditInfo.description }}
            </div>
          </div>

          <!-- SECTION 2: Transport Mode -->
          <div class="space-y-1.5">
            <label class="text-xs font-bold text-slate-800">Dispatch & Transport Mode</label>
            <div class="grid grid-cols-3 gap-2 text-center text-xs">
              <div 
                @click="transportMode = 'OUR_FLEET'"
                class="p-2.5 rounded-xl border-2 transition-all cursor-pointer"
                :class="transportMode === 'OUR_FLEET' ? 'border-blue-600 bg-blue-50/60 text-blue-950 font-bold' : 'border-slate-200 hover:border-slate-300 text-slate-700 font-semibold'"
              >
                <Truck class="w-4 h-4 mx-auto mb-1" :class="transportMode === 'OUR_FLEET' ? 'text-blue-600' : 'text-slate-400'" />
                <span>Our Truck</span>
              </div>

              <div 
                @click="transportMode = 'PARTY_VEHICLE'"
                class="p-2.5 rounded-xl border-2 transition-all cursor-pointer"
                :class="transportMode === 'PARTY_VEHICLE' ? 'border-blue-600 bg-blue-50/60 text-blue-950 font-bold' : 'border-slate-200 hover:border-slate-300 text-slate-700 font-semibold'"
              >
                <User class="w-4 h-4 mx-auto mb-1" :class="transportMode === 'PARTY_VEHICLE' ? 'text-blue-600' : 'text-slate-400'" />
                <span>Self Pickup</span>
              </div>

              <div 
                @click="transportMode = 'THIRD_PARTY'"
                class="p-2.5 rounded-xl border-2 transition-all cursor-pointer"
                :class="transportMode === 'THIRD_PARTY' ? 'border-blue-600 bg-blue-50/60 text-blue-950 font-bold' : 'border-slate-200 hover:border-slate-300 text-slate-700 font-semibold'"
              >
                <Car class="w-4 h-4 mx-auto mb-1" :class="transportMode === 'THIRD_PARTY' ? 'text-blue-600' : 'text-slate-400'" />
                <span>Transporter</span>
              </div>
            </div>
          </div>

          <!-- Delivery Address -->
          <div class="space-y-1">
            <label class="text-xs font-bold text-slate-800 flex items-center justify-between">
              <span>Delivery Destination Address</span>
              <span class="text-[10px] text-blue-600 font-medium">Site / Destination</span>
            </label>
            <textarea 
              v-model="deliveryAddress"
              rows="2" 
              placeholder="Delivery address, site, or landmark..."
              class="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-xs sm:text-sm text-slate-800 focus:outline-hidden focus:border-blue-500 font-medium resize-none"
            ></textarea>
          </div>

          <!-- SECTION 3: Payment Terms (Aligned with Create Order form & System Masters) -->
          <div class="space-y-1.5 text-xs">
            <div class="flex items-center justify-between">
              <label class="text-[10px] font-bold text-slate-600 uppercase tracking-wider block">Payment Terms *</label>
              <span v-if="isFirstOrderForCustomer" class="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                ★ 1st Order (Saves as Customer Default)
              </span>
              <span v-else-if="selectedCustomer && selectedCustomer.paymentTerms" class="text-[10px] text-slate-500">
                Profile Default: <strong class="text-slate-800">{{ selectedCustomer.paymentTerms }}</strong>
              </span>
            </div>
            
            <div class="relative">
              <select 
                v-model="paymentTerms"
                class="w-full bg-white border border-slate-300 rounded-xl p-3 text-xs sm:text-sm text-slate-800 font-bold cursor-pointer focus:outline-hidden focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 appearance-none pr-10 shadow-2xs transition-all hover:border-slate-400"
              >
                <option v-for="opt in availablePaymentTerms" :key="opt.value" :value="opt.value">
                  {{ opt.label }}{{ opt.subtitle ? ` (${opt.subtitle})` : '' }}
                </option>
              </select>
              <div class="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-slate-500">
                <ChevronDown class="w-4 h-4" />
              </div>
            </div>

            <p v-if="isFirstOrderForCustomer" class="text-[11px] text-amber-700 mt-1 flex items-center gap-1 font-medium">
              💡 First order for this customer: the chosen terms will be saved to their master profile.
            </p>
            <p v-else-if="selectedCustomer && paymentTerms && paymentTerms !== selectedCustomer.paymentTerms" class="text-[11px] text-sky-700 mt-1 flex items-center gap-1 font-medium">
              ℹ Tweak for this order only — customer profile default remains "{{ selectedCustomer.paymentTerms }}".
            </p>
          </div>

          <!-- Urgent Priority Flag -->
          <div class="flex items-center gap-2 p-2.5 bg-amber-50/70 border border-amber-200 rounded-xl text-xs sm:text-sm">
            <input 
              type="checkbox" 
              id="urgent-check-modal" 
              v-model="isUrgent"
              class="rounded text-amber-600 cursor-pointer w-4 h-4" 
            />
            <label for="urgent-check-modal" class="font-bold text-amber-950 flex items-center gap-1.5 cursor-pointer">
              <Zap class="w-4 h-4 text-amber-500 fill-amber-500" />
              <span>Mark as High-Priority / Urgent Dispatch</span>
            </label>
          </div>

          <!-- Order Notes -->
          <div class="space-y-1">
            <label class="text-[10px] font-bold text-slate-600 block">Internal Order Remarks (Optional)</label>
            <input 
              v-model="orderNotes"
              type="text" 
              placeholder="e.g. Call before loading / Handle sheets with care..."
              class="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs sm:text-sm text-slate-800 focus:outline-hidden focus:border-blue-500"
            />
          </div>

          <!-- SECTION 4: FULL ITEMIZED SUMMARY ON DELIVERY PAGE -->
          <div class="pt-2 border-t border-slate-200 space-y-2.5">
            <div class="flex items-center justify-between">
              <h4 class="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <CheckCircle2 class="w-4 h-4 text-blue-600" />
                <span>Order Items Summary</span>
              </h4>
              <span class="text-[11px] font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full font-mono">
                {{ totalItemsCount }} items
              </span>
            </div>

            <div class="bg-slate-50 border border-slate-200 rounded-2xl p-3 sm:p-4 space-y-2.5">
              <div class="space-y-2 divide-y divide-slate-200/70 text-xs">
                <div 
                  v-for="(c, idx) in cartItemsList" 
                  :key="c.id"
                  class="py-2 flex items-start justify-between gap-3"
                >
                  <div class="flex-1 min-w-0">
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <span class="text-[10px] font-bold text-slate-400 font-mono">#{{ idx + 1 }}</span>
                      <span class="font-bold text-slate-900 text-xs sm:text-sm break-words leading-snug">
                        {{ c.isCustom ? c.customName : ((rawProducts || []).find(x => x.id === c.id)?.name || 'Product') }}
                      </span>
                      <span v-if="c.isCustom" class="text-[9px] font-bold px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 border border-amber-300">
                        Custom
                      </span>
                    </div>

                    <!-- Unique Alias in Step 2 Review -->
                    <div v-if="getProductAlias(c.isCustom ? c : (rawProducts || []).find(x => x.id === c.id))" class="mt-0.5">
                      <span class="inline-flex items-center gap-1 text-[10px] font-mono font-semibold px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 border border-slate-200">
                        <span class="text-slate-400 font-sans">Alias:</span>
                        <span>{{ getProductAlias(c.isCustom ? c : (rawProducts || []).find(x => x.id === c.id)) }}</span>
                      </span>
                    </div>

                    <div class="text-xs text-slate-600 font-mono mt-0.5">
                      {{ c.qty }} {{ c.isCustom ? c.customUnit : ((rawProducts || []).find(x => x.id === c.id)?.unit || 'Sheet') }} × ₹{{ c.customPrice.toLocaleString('en-IN') }} 
                      <span v-if="c.isTaxInclusive" class="text-blue-700 font-bold">(Tax Incl)</span>
                      <span v-else class="text-slate-400">+ {{ getItemTaxRate(c) }}% GST</span>
                    </div>
                  </div>
                  <div class="font-mono font-bold text-sm sm:text-base text-blue-950 text-right shrink-0">
                    ₹{{ (c.qty * c.customPrice).toLocaleString('en-IN') }}
                  </div>
                </div>
              </div>

              <!-- Subtotal Breakdown -->
              <div class="pt-2.5 border-t border-slate-200 space-y-1.5 text-xs sm:text-sm">
                <div class="flex justify-between text-slate-600">
                  <span>Taxable Amount</span>
                  <span class="font-mono font-medium text-slate-800">₹{{ cartTotals.taxableTotal.toLocaleString('en-IN') }}</span>
                </div>
                <div class="flex justify-between text-slate-600">
                  <span>GST</span>
                  <span class="font-mono font-medium text-slate-800">₹{{ cartTotals.gstTotal.toLocaleString('en-IN') }}</span>
                </div>
                <div class="flex justify-between text-sm sm:text-base font-bold text-slate-900 pt-1.5 border-t border-slate-200">
                  <span>Grand Total (Payable)</span>
                  <span class="font-mono text-base sm:text-lg text-blue-950 font-black">₹{{ cartTotals.grandTotal.toLocaleString('en-IN') }}</span>
                </div>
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
              title="Return to Cart Review"
            >
              <ArrowLeft class="w-4 h-4 text-slate-500" />
              <span>Back to Cart</span>
            </button>
            <button 
              @click="confirmAndPlaceOrder" 
              :disabled="isSubmitting"
              class="flex-1 py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-400 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg hover:shadow-xl transition-all cursor-pointer"
            >
              <Loader2 v-if="isSubmitting" class="w-4 h-4 animate-spin" />
              <CheckCircle2 v-else class="w-4 h-4" />
              <span>{{ isSubmitting ? 'Booking Order...' : 'Confirm & Book Order' }}</span>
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
        class="fixed inset-0 bg-slate-900/60 z-[900] backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        @click.self="closeItemConfigModal"
      >
        <div class="item-config-card bg-white rounded-t-3xl sm:rounded-3xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col">
          <!-- Header -->
          <div class="p-4 border-b border-slate-100 flex items-start justify-between gap-3 bg-slate-50/70">
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="text-[10px] font-bold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 uppercase">
                  {{ itemModalState.smart?.portalCategory || 'Item' }}
                </span>
                <span
                  class="text-[10px] font-semibold px-2 py-0.5 rounded-md border"
                  :class="itemModalState.product.stock > 0 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200'"
                >
                  {{ itemModalState.product.stock > 0 ? `${itemModalState.product.stock} in stock` : 'Out of stock' }}
                </span>
              </div>
              <h4 class="font-bold text-slate-900 text-sm mt-1.5 leading-snug">
                {{ itemModalState.smart?.displayTitle || itemModalState.product.name }}
              </h4>
              <p class="text-[11px] text-slate-500 mt-0.5">
                {{ itemModalState.smart?.displaySubtitle }}
              </p>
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
                <div class="flex items-center border border-slate-300 rounded-xl overflow-hidden bg-white h-10">
                  <button
                    type="button"
                    @click="onModalQtyChange(itemModalState.qty - 1)"
                    class="w-9 h-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center font-bold cursor-pointer"
                  >
                    <Minus class="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="number"
                    min="1"
                    :value="itemModalState.qty"
                    @input="onModalQtyChange(Number(($event.target as HTMLInputElement).value))"
                    class="w-full text-center font-mono font-bold text-sm text-slate-900 focus:outline-hidden"
                  />
                  <button
                    type="button"
                    @click="onModalQtyChange(itemModalState.qty + 1)"
                    class="w-9 h-full bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center font-bold cursor-pointer"
                  >
                    <Plus class="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div>
                <label class="block text-[11px] font-bold text-slate-700 mb-1">
                  Rate (₹ / {{ itemModalState.product.unit || 'Unit' }})
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  :value="itemModalState.rate"
                  @input="onModalRateInput(($event.target as HTMLInputElement).value)"
                  class="w-full h-10 px-3 border border-slate-300 rounded-xl font-mono font-bold text-sm text-slate-900 focus:outline-hidden focus:border-blue-600"
                />
              </div>
            </div>

            <!-- Last Customer Price Helper -->
            <div
              v-if="customerLastPrices[itemModalState.product.id]?.unitPrice || customerLastPrices[itemModalState.product.id]?.lastPrice"
              class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-purple-50 border border-purple-200/80 text-purple-900"
            >
              <div class="flex items-center gap-1.5 min-w-0">
                <Clock class="w-3.5 h-3.5 text-purple-600 shrink-0" />
                <span class="font-semibold truncate">
                  Last Billed: ₹{{ Number(customerLastPrices[itemModalState.product.id].unitPrice || customerLastPrices[itemModalState.product.id].lastPrice).toLocaleString('en-IN') }}
                </span>
              </div>
              <button
                type="button"
                @click="onModalRateInput(String(customerLastPrices[itemModalState.product.id].unitPrice || customerLastPrices[itemModalState.product.id].lastPrice))"
                class="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-purple-600 text-white hover:bg-purple-700 cursor-pointer shrink-0"
              >
                Use Last
              </button>
            </div>

            <!-- Tax Mode Toggle (Incl / Excl) -->
            <div class="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <div>
                <div class="font-bold text-slate-800">GST Tax Mode</div>
                <div class="text-[10px] text-slate-500">Rate includes {{ itemModalState.product.taxRate ?? 18 }}% GST or is exclusive</div>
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
                  :class="itemModalState.isTaxInclusive ? 'bg-blue-600 text-white shadow-2xs' : 'text-slate-600'"
                >
                  Incl. GST
                </button>
              </div>
            </div>

            <!-- Live Sq.Ft. Calculator (for Sheet Goods & Doors) -->
            <div
              v-if="itemModalState.smart?.sqftPerUnit"
              class="p-3 rounded-2xl bg-teal-50/70 border border-teal-200 space-y-2.5"
            >
              <div class="flex items-center justify-between">
                <span class="font-bold text-teal-900 flex items-center gap-1.5">
                  <Calculator class="w-3.5 h-3.5 text-teal-700" />
                  <span>Sq.Ft. Calculator</span>
                </span>
                <span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-teal-100 text-teal-800">
                  {{ itemModalState.smart.sqftPerUnit }} sq.ft. / sheet
                </span>
              </div>

              <div class="grid grid-cols-2 gap-2.5">
                <div>
                  <label class="block text-[10px] font-bold text-teal-800 mb-1">Required Sq.Ft. → Sheets</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    :value="itemModalState.sqftRequired"
                    @input="onModalSqftRequiredInput(($event.target as HTMLInputElement).value)"
                    placeholder="e.g. 320"
                    class="w-full h-9 px-2.5 bg-white border border-teal-300 rounded-xl font-mono font-bold text-slate-900 focus:outline-hidden focus:border-teal-600"
                  />
                </div>
                <div>
                  <label class="block text-[10px] font-bold text-teal-800 mb-1">Rate / Sq.Ft. (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    :value="itemModalState.sqftRateInput"
                    @input="onModalSqftRateInput(($event.target as HTMLInputElement).value)"
                    placeholder="e.g. 50"
                    class="w-full h-9 px-2.5 bg-white border border-teal-300 rounded-xl font-mono font-bold text-slate-900 focus:outline-hidden focus:border-teal-600"
                  />
                </div>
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
              <div class="text-base font-black font-mono text-blue-950">
                ₹{{ ((Number(itemModalState.rate) || 0) * (Number(itemModalState.qty) || 1)).toLocaleString('en-IN') }}
              </div>
            </div>
            <button
              type="button"
              @click="saveItemConfigModal"
              class="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs sm:text-sm shadow-md active:scale-95 transition-all cursor-pointer flex items-center gap-1.5"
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
