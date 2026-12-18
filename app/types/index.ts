// Shared TypeScript types for Silicon Marketing OMS

export type UserRole = 'ADMIN' | 'SUPERVISOR' | 'SALES' | 'BILLING' | 'PACKING' | 'DELIVERY'

export type OrderStatus = 'CONFIRMED' | 'PROCESSING' | 'READY' | 'DISPATCHED' | 'DELIVERED'
export type BillingState = 'PENDING' | 'IN_PROGRESS' | 'GENERATED'
export type PackingState = 'PENDING' | 'IN_PROGRESS' | 'PACKED'
export type DeliveryState = 'WAITING' | 'ASSIGNED' | 'DISPATCHED' | 'DELIVERED'
export type ProductUnit = 'SHEET' | 'PIECE' | 'SQFT' | 'BOX' | 'KG' | 'METER'

export interface UserActionPermissions {
  canEditOrders: boolean
  canEditOrderStatus: boolean
  canCancelOrders: boolean
  canEditCustomers: boolean
  canEditProducts: boolean
  canDeleteQuotations: boolean
  canViewAllCompanyOrders: boolean
  canLinkBusyData: boolean
  canEditConvertedQuotationOrders: boolean
  canManageBatches?: boolean
  canDownloadPartyLedger?: boolean
  canPostBusyToTally?: boolean
  canViewAdminCustomers?: boolean
}

export interface SessionUser {
  id: string
  name: string
  email: string
  role: UserRole
  avatar?: string
  allowedPages?: string[] | null
  actionPermissions?: UserActionPermissions | null
}

export interface AppPageDef {
  key: string
  path: string
  label: string
  category: 'Dashboard' | 'Operations' | 'Data' | 'Administration'
  description?: string
}

export interface Category {
  id: string
  name: string
  description?: string | null
  isActive: boolean
  createdAt: string
}

export interface Product {
  id: string
  sku: string
  name: string
  categoryId: string
  category?: Category
  unit: ProductUnit
  price: number
  stock: number
  isBusySynced?: boolean
  isActive: boolean
}

export interface Customer {
  id: string
  name: string
  company: string
  alias?: string | null
  phone: string
  email?: string | null
  address: string
  city: string
  state: string
  pincode: string
  gstNumber?: string | null
  customerCode?: string | null
  paymentTerms: string
  isBusySynced?: boolean
  isActive: boolean
}

export interface OrderItem {
  id: string
  orderId: string
  productId: string
  sku: string
  productName: string
  quantity: number
  unitPrice: number
  packedQuantity: number
  remainingQuantity?: number
  isBusySynced?: boolean
  product?: Product
}

export interface BillingStatus {
  id: string
  orderId: string
  status: BillingState
  invoiceNumber?: string | null
  generatedById?: string | null
  generatedBy?: { name: string } | null
  generatedAt?: string | null
}

export interface PackingStatus {
  id: string
  orderId: string
  status: PackingState
  assignedToId?: string | null
  assignedTo?: { name: string } | null
}

export interface DeliveryStatus {
  id: string
  orderId: string
  status: DeliveryState
  driverName?: string | null
  dispatchDate?: string | null
  eta?: string | null
  deliveredAt?: string | null
}

export interface TimelineEntry {
  id: string
  orderId: string
  action: string
  description: string
  performedBy: { name: string }
  timestamp: string
}

export interface Order {
  id: string
  orderNumber: string
  customerId: string
  salesPersonId: string
  customer: Customer
  salesPerson: { id: string; name: string }
  orderDate: string
  deliveryAddress: string
  vehicleMode?: 'OUR_FLEET' | 'PARTY_VEHICLE' | 'THIRD_PARTY' | string
  paymentTerms: string
  notes?: string | null
  totalAmount: number
  overallStatus: OrderStatus
  items: OrderItem[]
  hasUnsyncedBusyItems?: boolean
  isConvertedFromQuotation?: boolean
  convertedQuotationNumber?: string | null
  billingStatus?: BillingStatus | null
  packingStatus?: PackingStatus | null
  deliveryStatus?: DeliveryStatus | null
  timeline?: TimelineEntry[]
  deliveryDriver?: string | null
  assignedTrip?: any
  createdAt: string
  updatedAt: string
}

export interface OrderTrendItem {
  key?: string
  label: string
  fullDate?: string
  count: number
  totalAmount: number
  isToday?: boolean
}

export interface DashboardStats {
  ordersToday: number
  ordersTodayChange: number
  pendingApproval: number
  packing: number
  awaitingBilling: number
  readyForDelivery: number
  pendingAcknowledgement?: number
  delivered: number
  orderFlow?: {
    sales: number
    approval: number
    packing: number
    billing: number
    delivery: number
    total: number
  }
  orderTrends?: {
    last7Days: OrderTrendItem[]
    todayHourly: OrderTrendItem[]
    last30Days: OrderTrendItem[]
  }
  needsAttention: NeedsAttentionItem[]
}

export interface NeedsAttentionItem {
  orderId: string
  orderNumber: string
  customerName: string
  issue: string
  issueType: 'pending_approval' | 'billing_pending' | 'packing_shortage' | 'ready_for_delivery' | 'delayed'
  timeAgo: string
}

export interface Quotation {
  id: string
  quoteNumber: string
  customerName: string
  customerPlace?: string | null
  customerPhone?: string | null
  validityDays: number
  taxMode: string
  quoteNotes?: string | null
  items: any[]
  totalItems: number
  totalMrp: number
  subtotal: number
  discountAmount: number
  gstAmount: number
  grandTotal: number
  createdById?: string | null
  createdByName?: string | null
  createdByRole?: string | null
  requestedById?: string | null
  requestedByName?: string | null
  requestedByRole?: string | null
  signature?: string | null
  status: 'PENDING' | 'CONVERTED' | string
  convertedOrderId?: string | null
  convertedOrderNumber?: string | null
  convertedAt?: string | null
  createdAt: string
  updatedAt: string
}

