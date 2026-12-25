import { requireRole, getUserFromEvent } from '~~/server/utils/auth'
import { prisma } from '~~/server/utils/prisma'
import { syncOrderHistoricalPrices } from '~~/server/utils/historicalPrice'
import { sendPushNotification } from '~~/server/utils/firebaseAdmin'
import { isNotificationEnabled } from '~~/server/utils/notificationSettings'
import { broadcastRealtimeEvent } from '~~/server/utils/realtimeBroadcast'
import { syncMasterOrderFromBatches } from '~~/server/utils/masterOrderSync'

function calculateOverallStatus(billing: string, packing: string, delivery: string) {
  if (delivery === 'DELIVERED') return 'DELIVERED';
  if (delivery === 'DISPATCHED' || delivery === 'ASSIGNED') return 'DISPATCHED';
  if (billing === 'GENERATED' && packing === 'PACKED') return 'READY';
  if (billing !== 'PENDING' || packing !== 'PENDING') return 'PROCESSING';
  return 'CONFIRMED';
}

export default defineEventHandler(async (event) => {
  const user = await getUserFromEvent(event)
  await requireRole(event, ['ADMIN', 'SUPERVISOR', 'BILLING'])
  
  const id = event.context.params?.id
  if (!id) throw createError({ statusCode: 400, message: 'Missing order ID' })
  
  const body = await readBody(event)
  const { status, invoiceNumber, invoiceDate, invoicePdfUrl, holdReason, items, totalAmount, freight } = body

  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      customer: true,
      billingStatus: true,
      packingStatus: true,
      deliveryStatus: true,
      items: {
        include: { product: true }
      }
    }
  })

  if (!order) throw createError({ statusCode: 404, message: 'Order not found' })

  // Enforcement Gate for Final Invoice Generation
  if (status === 'GENERATED' || invoiceNumber) {
    if (!order.isApproved) {
      throw createError({
        statusCode: 400,
        message: 'Cannot generate bill: Order must be approved first.'
      })
    }

    if (order.packingStatus?.status !== 'PACKED') {
      throw createError({
        statusCode: 400,
        message: 'Cannot generate bill: Order must be packed first.'
      })
    }

    if (order.customer?.isBusySynced === false) {
      throw createError({
        statusCode: 400,
        message: `Cannot generate bill: Please link customer with real Busy data first.`
      })
    }

    const unsyncedItem = order.items?.find((i: any) => i.isBusySynced === false || i.product?.isBusySynced === false)
    if (unsyncedItem) {
      throw createError({
        statusCode: 400,
        message: `Cannot generate bill: Please link product with real Busy data first.`
      })
    }
  }

  if (items && Array.isArray(items)) {
    for (const item of items) {
      if (item.id) {
        const updateData: any = {}
        if (item.billedQuantity !== undefined) updateData.billedQuantity = Number(item.billedQuantity)
        if (item.unitPrice !== undefined) updateData.unitPrice = Number(item.unitPrice)
        if (item.discount !== undefined) updateData.discount = Number(item.discount)
        if (item.taxRate !== undefined) updateData.taxRate = Number(item.taxRate)
        if (item.taxAmount !== undefined) updateData.taxAmount = Number(item.taxAmount)
        if (item.totalPrice !== undefined) updateData.totalPrice = Number(item.totalPrice)
        if (item.isTaxInclusive !== undefined) updateData.isTaxInclusive = Boolean(item.isTaxInclusive)
        await prisma.orderItem.update({
          where: { id: item.id },
          data: updateData
        })
      }
    }
  }

  // Handle Freight / Transport Charges
  if (freight && typeof freight === 'object') {
    const freightAmt = Math.max(0, Number(freight.amount) || 0)
    const freightTaxRate = Number(freight.taxRate ?? 18)
    const freightTaxInclusive = Boolean(freight.isTaxInclusive !== false)

    // Check if order already has an existing freight item
    const existingFreightItem = await prisma.orderItem.findFirst({
      where: {
        orderId: id,
        OR: [
          { productName: { contains: 'freight', mode: 'insensitive' } },
          { sku: { contains: 'freight', mode: 'insensitive' } }
        ]
      }
    })

    if (freightAmt > 0) {
      // Find matching freight product in catalog
      let freightProduct = await prisma.product.findFirst({
        where: {
          name: { contains: `Freight Charges @${freightTaxRate}%`, mode: 'insensitive' }
        }
      })

      if (!freightProduct) {
        freightProduct = await prisma.product.findFirst({
          where: { name: { contains: 'freight', mode: 'insensitive' } }
        })
      }

      if (!freightProduct) {
        let serviceCat = await prisma.category.findFirst({ where: { name: 'Services' } })
        if (!serviceCat) {
          serviceCat = await prisma.category.create({ data: { name: 'Services' } })
        }
        freightProduct = await prisma.product.create({
          data: {
            name: `Freight Charges @${freightTaxRate}%`,
            sku: `Freight Charges @${freightTaxRate}%`,
            categoryId: serviceCat.id,
            price: 0,
            taxRate: freightTaxRate,
            isBusySynced: true,
            hsnCode: '996511'
          }
        })
      }

      let lineTotal = 0
      let taxAmount = 0
      if (freightTaxInclusive) {
        lineTotal = Number(freightAmt.toFixed(2))
        const taxable = freightTaxRate > 0 ? Number((lineTotal / (1 + (freightTaxRate / 100))).toFixed(2)) : lineTotal
        taxAmount = Number((lineTotal - taxable).toFixed(2))
      } else {
        const taxable = Number(freightAmt.toFixed(2))
        taxAmount = Number((taxable * (freightTaxRate / 100)).toFixed(2))
        lineTotal = Number((taxable + taxAmount).toFixed(2))
      }

      if (existingFreightItem) {
        await prisma.orderItem.update({
          where: { id: existingFreightItem.id },
          data: {
            productId: freightProduct.id,
            sku: freightProduct.sku || `Freight Charges @${freightTaxRate}%`,
            productName: freightProduct.name || `Freight Charges @${freightTaxRate}%`,
            quantity: 1,
            approvedQuantity: 1,
            packedQuantity: 1,
            billedQuantity: 1,
            unitPrice: freightAmt,
            discount: 0,
            taxRate: freightTaxRate,
            taxAmount,
            totalPrice: lineTotal,
            isTaxInclusive: freightTaxInclusive,
            isPacked: true,
            isBusySynced: true
          }
        })
      } else {
        await prisma.orderItem.create({
          data: {
            orderId: id,
            productId: freightProduct.id,
            sku: freightProduct.sku || `Freight Charges @${freightTaxRate}%`,
            productName: freightProduct.name || `Freight Charges @${freightTaxRate}%`,
            quantity: 1,
            approvedQuantity: 1,
            packedQuantity: 1,
            billedQuantity: 1,
            unitPrice: freightAmt,
            discount: 0,
            taxRate: freightTaxRate,
            taxAmount,
            totalPrice: lineTotal,
            isTaxInclusive: freightTaxInclusive,
            isPacked: true,
            isBusySynced: true,
            itemNotes: 'Billed freight transport charge'
          }
        })
      }
    } else if (existingFreightItem) {
      // If freight was cleared / set to 0, delete the existing freight line
      await prisma.orderItem.delete({
        where: { id: existingFreightItem.id }
      })
    }
  }

  const billingData: any = { status, invoiceNumber }
  if (invoiceDate) billingData.invoiceDate = new Date(invoiceDate)
  if (invoicePdfUrl) billingData.invoicePdfUrl = invoicePdfUrl
  if (status === 'GENERATED') {
    billingData.generatedById = user.id
    billingData.generatedAt = new Date()
  }
  
  let desc = `Billing status updated to ${status}.`
  if (status === 'ON_HOLD') {
    billingData.holdReason = holdReason
    if (holdReason) desc += ` Reason: ${holdReason}`
  } else {
    billingData.holdReason = null
  }

  const overallStatus = order.overallStatus === 'CANCELLED'
    ? 'CANCELLED'
    : calculateOverallStatus(status, order.packingStatus?.status || 'PENDING', order.deliveryStatus?.status || 'WAITING')

  const orderUpdateData: any = {
    overallStatus,
    billingStatus: { update: billingData },
    timeline: {
      create: {
        action: 'Billing Status Updated',
        description: desc,
        performedById: user.id
      }
    }
  }

  if (totalAmount !== undefined && totalAmount !== null && !isNaN(Number(totalAmount))) {
    orderUpdateData.totalAmount = Number(totalAmount)
  }

  const updatedOrder = await prisma.order.update({
    where: { id },
    data: orderUpdateData,
    include: { billingStatus: true }
  })

  if (status === 'GENERATED') {
    if (await isNotificationEnabled('orders')) {
      try {
        await sendPushNotification({
          title: `🧾 Bill Generated: ${order.orderNumber}`,
          body: `${order.customer?.company || order.customer?.name || 'Customer'} • Invoice #${invoiceNumber || 'Generated'}`,
          userIds: [order.salesPersonId].filter(Boolean),
          data: {
            orderNumber: order.orderNumber,
            orderId: order.id,
            invoiceNumber: String(invoiceNumber || ''),
            type: 'ORDER_BILLED'
          }
        })
      } catch (pushErr) {
        console.warn('[FCM] Order billing push failed:', pushErr)
      }
    }
  }

  await broadcastRealtimeEvent('sm_orders_realtime', 'ORDER_CHANGE', {
    type: 'ORDER_CHANGE',
    action: 'BILLING_UPDATED',
    orderId: id,
    order: updatedOrder
  })

  if (updatedOrder.parentOrderId) {
    await syncMasterOrderFromBatches(updatedOrder.parentOrderId)
  }

  return updatedOrder
})
