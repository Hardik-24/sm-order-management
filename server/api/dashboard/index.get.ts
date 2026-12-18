import { requireAuth } from '~~/server/utils/auth'
import { prisma } from '~~/server/utils/prisma'
import { getQuery } from 'h3'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  const query = getQuery(event)

  let targetSalesPersonId: string | undefined = undefined
  const canViewAllCompany = user.role === 'ADMIN' || (user.actionPermissions?.canViewAllCompanyOrders ?? true)

  if (!canViewAllCompany) {
    targetSalesPersonId = user.id
  } else if (user.role === 'ADMIN') {
    if (query.salesPersonId && query.salesPersonId !== 'all') {
      targetSalesPersonId = String(query.salesPersonId)
    }
  } else if (user.role === 'SALES') {
    if (query.salesPersonId === 'mine' || query.salesPersonId === user.id || query.scope === 'mine') {
      targetSalesPersonId = user.id
    }
  }

  const personFilter = targetSalesPersonId ? { salesPersonId: targetSalesPersonId } : {}

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const yesterday = new Date(today)
  yesterday.setDate(yesterday.getDate() - 1)
  const tomorrow = new Date(today)
  tomorrow.setDate(tomorrow.getDate() + 1)
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000)
  const thirtyDaysAgo = new Date(today)
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 29)
  thirtyDaysAgo.setHours(0, 0, 0, 0)

  // Scoping condition for active fulfillable units (unsplit master orders or child batches):
  // Master orders that have been split into batches are excluded from operational execution queues
  const fulfillableUnitCondition = {
    OR: [
      { parentOrderId: { not: null } },
      { batches: { none: {} } }
    ]
  }

  const [
    ordersToday,
    ordersYesterday,
    pendingApproval,
    awaitingBilling,
    packing,
    readyForDelivery,
    pendingAcknowledgement,
    delivered,
    dispatched,
    pendingApprovalOrders,
    billingPending,
    readyOrders,
    recentOrders
  ] = await Promise.all([
    // 1. Orders Placed Today (Master orders only to reflect actual customer intake, not batch count)
    prisma.order.count({ 
      where: { 
        parentOrderId: null,
        createdAt: { gte: today, lt: tomorrow }, 
        overallStatus: { not: 'CANCELLED' }, 
        ...personFilter 
      } 
    }),
    // Orders Placed Yesterday (Master orders only)
    prisma.order.count({ 
      where: { 
        parentOrderId: null,
        createdAt: { gte: yesterday, lt: today }, 
        overallStatus: { not: 'CANCELLED' }, 
        ...personFilter 
      } 
    }),
    // 2. Pending Approval (Master orders awaiting review)
    prisma.order.count({
      where: {
        parentOrderId: null,
        isApproved: false,
        overallStatus: { notIn: ['CANCELLED', 'DELIVERED'] },
        ...personFilter
      }
    }),
    // 3. Awaiting Billing (Fulfillable units packed by warehouse and awaiting invoice generation)
    prisma.order.count({ 
      where: { 
        isApproved: true,
        packingStatus: { status: 'PACKED' },
        billingStatus: { status: 'PENDING' },
        overallStatus: { notIn: ['DELIVERED', 'CANCELLED'] },
        ...fulfillableUnitCondition,
        ...personFilter
      } 
    }),
    // 4. In Packing (Fulfillable units currently in warehouse packing, excluding on-hold batches)
    prisma.order.count({ 
      where: { 
        isApproved: true,
        isBatchOnHold: false,
        packingStatus: { status: { in: ['PENDING', 'IN_PROGRESS'] } },
        overallStatus: { notIn: ['DELIVERED', 'CANCELLED'] },
        ...fulfillableUnitCondition,
        ...personFilter
      } 
    }),
    // 5. Ready for Delivery / Awaiting Dispatch (Fulfillable units packed + billed, waiting for transit)
    prisma.order.count({
      where: { 
        isApproved: true,
        deliveryStatus: { status: { in: ['WAITING', 'ASSIGNED'] } },
        billingStatus: { status: 'GENERATED' },
        packingStatus: { status: 'PACKED' },
        overallStatus: { notIn: ['DELIVERED', 'CANCELLED'] },
        ...fulfillableUnitCondition,
        ...personFilter
      }
    }),
    // 6. Pending Acknowledgement (Delivered orders/batches awaiting receipt acknowledgement)
    prisma.order.count({
      where: {
        isApproved: true,
        deliveryStatus: { status: 'DELIVERED', ackReceived: false },
        overallStatus: { not: 'CANCELLED' },
        ...fulfillableUnitCondition,
        ...personFilter
      }
    }),
    prisma.order.count({
      where: { 
        overallStatus: 'DELIVERED', 
        createdAt: { gte: today, lt: tomorrow }, 
        ...fulfillableUnitCondition,
        ...personFilter 
      }
    }),
    prisma.order.count({ 
      where: { 
        overallStatus: 'DISPATCHED', 
        ...fulfillableUnitCondition,
        ...personFilter 
      } 
    }),
    prisma.order.findMany({
      where: {
        parentOrderId: null,
        isApproved: false,
        overallStatus: { notIn: ['CANCELLED', 'DELIVERED'] },
        ...personFilter
      },
      include: { customer: true },
      take: 5
    }),
    prisma.order.findMany({
      where: { 
        isApproved: true, 
        packingStatus: { status: 'PACKED' },
        billingStatus: { status: 'PENDING' }, 
        overallStatus: { notIn: ['DELIVERED', 'CANCELLED'] }, 
        createdAt: { lt: oneHourAgo }, 
        ...fulfillableUnitCondition,
        ...personFilter 
      },
      include: { customer: true },
      take: 5
    }),
    prisma.order.findMany({
      where: { 
        isApproved: true, 
        deliveryStatus: { status: { in: ['WAITING', 'ASSIGNED'] } }, 
        billingStatus: { status: 'GENERATED' }, 
        packingStatus: { status: 'PACKED' }, 
        overallStatus: { notIn: ['DELIVERED', 'CANCELLED'] }, 
        ...fulfillableUnitCondition,
        ...personFilter 
      },
      include: { customer: true },
      take: 5
    }),
    // 30-Day Velocity & Trends (Master orders only so batch splitting never inflates revenue or order count)
    prisma.order.findMany({
      where: {
        parentOrderId: null,
        createdAt: { gte: thirtyDaysAgo },
        overallStatus: { not: 'CANCELLED' },
        ...personFilter
      },
      select: {
        id: true,
        createdAt: true,
        totalAmount: true
      }
    })
  ])

  let ordersTodayChange = 0
  if (ordersYesterday > 0) {
    ordersTodayChange = ((ordersToday - ordersYesterday) / ordersYesterday) * 100
  } else if (ordersToday > 0) {
    ordersTodayChange = 100
  }

  // 1. Last 7 Days (daily order counts & value)
  const last7Days = []
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today)
    d.setDate(d.getDate() - i)
    const nextD = new Date(d)
    nextD.setDate(nextD.getDate() + 1)

    const matches = recentOrders.filter(o => {
      const oDate = new Date(o.createdAt)
      return oDate >= d && oDate < nextD
    })

    const count = matches.length
    const totalAmount = matches.reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0)

    last7Days.push({
      key: d.toISOString().split('T')[0],
      dayName: d.toLocaleDateString('en-US', { weekday: 'short' }),
      shortDate: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
      count,
      totalAmount,
      isToday: i === 0
    })
  }

  // 2. Today Hourly (7 clean 2-hour buckets)
  const hourlySlots = [
    { start: 8, end: 10, label: '8-10 AM' },
    { start: 10, end: 12, label: '10-12 PM' },
    { start: 12, end: 14, label: '12-2 PM' },
    { start: 14, end: 16, label: '2-4 PM' },
    { start: 16, end: 18, label: '4-6 PM' },
    { start: 18, end: 20, label: '6-8 PM' },
    { start: 20, end: 24, label: 'Late' }
  ]

  const todayOrders = recentOrders.filter(o => {
    const oDate = new Date(o.createdAt)
    return oDate >= today && oDate < tomorrow
  })

  const todayHourly = hourlySlots.map(slot => {
    const matches = todayOrders.filter(o => {
      const h = new Date(o.createdAt).getHours()
      return h >= slot.start && h < slot.end
    })
    const count = matches.length
    const totalAmount = matches.reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0)
    return {
      label: slot.label,
      count,
      totalAmount
    }
  })

  // 3. Last 30 Days (daily intake)
  const last30Days = []
  for (let i = 29; i >= 0; i--) {
    const d = new Date(today)
    d.setDate(d.getDate() - i)
    const nextD = new Date(d)
    nextD.setDate(nextD.getDate() + 1)

    const matches = recentOrders.filter(o => {
      const oDate = new Date(o.createdAt)
      return oDate >= d && oDate < nextD
    })

    last30Days.push({
      label: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
      count: matches.length,
      totalAmount: matches.reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0),
      isToday: i === 0
    })
  }

  const orderTrends = {
    last7Days,
    todayHourly,
    last30Days
  }

  const orderFlow = {
    sales: ordersToday,
    approval: pendingApproval,
    packing: packing,
    billing: awaitingBilling,
    delivery: dispatched,
    delivered: delivered,
    total: ordersToday + pendingApproval + packing + awaitingBilling + dispatched
  }

  const needsAttention = [
    ...pendingApprovalOrders.map(o => ({ 
      id: o.id, 
      orderNumber: o.orderNumber, 
      customerName: o.customer.name, 
      statusText: 'Pending Approval',
      timeAgo: 'Action needed',
      actionText: 'Review'
    })),
    ...billingPending.map(o => ({ 
      id: o.id, 
      orderNumber: o.orderNumber, 
      customerName: o.customer.name, 
      statusText: 'Billing Pending',
      timeAgo: '1h+',
      actionText: 'Generate Bill'
    })),
    ...readyOrders.map(o => ({ 
      id: o.id, 
      orderNumber: o.orderNumber, 
      customerName: o.customer.name, 
      statusText: 'Ready for delivery',
      timeAgo: 'Now',
      actionText: 'Dispatch'
    }))
  ]

  return {
    ordersToday,
    ordersTodayChange,
    pendingApproval,
    packing,
    awaitingBilling,
    readyForDelivery,
    pendingAcknowledgement,
    delivered,
    orderFlow,
    orderTrends,
    needsAttention,
    filteredSalesPersonId: targetSalesPersonId || null
  }
})
