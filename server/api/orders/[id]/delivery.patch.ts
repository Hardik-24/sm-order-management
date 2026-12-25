import { requireRole, getUserFromEvent } from '~~/server/utils/auth'
import { prisma } from '~~/server/utils/prisma'
import { syncOrderTripState } from '~~/server/utils/tripSync'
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
  await requireRole(event, ['ADMIN', 'SUPERVISOR', 'DELIVERY'])
  
  const id = event.context.params?.id
  if (!id) throw createError({ statusCode: 400, message: 'Missing order ID' })
  
  const body = await readBody(event)
  const { status, driverName, dispatchDate, eta, deliveredAt, holdReason } = body

  const order = await prisma.order.findUnique({
    where: { id },
    include: { billingStatus: true, packingStatus: true, deliveryStatus: true }
  })

  if (!order) throw createError({ statusCode: 404, message: 'Order not found' })

  // Enforcement Gate for Dispatch and Delivery
  if (status === 'DISPATCHED' || status === 'DELIVERED') {
    if (!order.isApproved) {
      throw createError({
        statusCode: 400,
        message: 'Cannot dispatch or deliver: Order must be approved first.'
      })
    }

    if (order.packingStatus?.status !== 'PACKED') {
      throw createError({
        statusCode: 400,
        message: 'Cannot dispatch or deliver: Order must be packed first.'
      })
    }

    if (order.billingStatus?.status !== 'GENERATED') {
      throw createError({
        statusCode: 400,
        message: 'Cannot dispatch or deliver: Order must be billed (invoice generated) first.'
      })
    }
  }

  // Synchronize trip manifest and stops
  if (status) {
    await syncOrderTripState(prisma, id, status, {
      driverName,
      notes: holdReason,
      userId: user.id
    })
  }

  const deliveryData: any = { status }
  if (status === 'WAITING') {
    deliveryData.driverName = null
    deliveryData.dispatchDate = null
    deliveryData.eta = null
    deliveryData.deliveredAt = null
    deliveryData.holdReason = null
  } else {
    if (driverName !== undefined) deliveryData.driverName = driverName
    if (dispatchDate !== undefined) deliveryData.dispatchDate = dispatchDate ? new Date(dispatchDate) : null
    if (eta !== undefined) deliveryData.eta = eta ? new Date(eta) : null
    if (deliveredAt !== undefined) deliveryData.deliveredAt = deliveredAt ? new Date(deliveredAt) : null
    if (status === 'DELIVERED' && !deliveryData.deliveredAt) deliveryData.deliveredAt = new Date()
  }

  let action = 'Delivery Status Updated'
  let desc = `Delivery status updated to ${status}.`
  if (status === 'DELIVERED' && (order as any).vehicleMode === 'PARTY_VEHICLE') {
    action = 'Handed Over to Party Vehicle'
    desc = driverName ? `Goods handed over: ${driverName}` : 'Goods handed over to customer party vehicle'
  } else if (status === 'DELIVERED' && (order as any).vehicleMode === 'THIRD_PARTY') {
    action = 'Handed Over to Third Party'
    desc = driverName ? `Goods handed over: ${driverName}` : 'Goods handed over to third party transport (Porter/Rapido)'
  } else if (status === 'ON_HOLD') {
    deliveryData.holdReason = holdReason
    if (holdReason) desc += ` Reason: ${holdReason}`
  } else {
    deliveryData.holdReason = null
  }

  const overallStatus = order.overallStatus === 'CANCELLED' 
    ? 'CANCELLED' 
    : calculateOverallStatus(order.billingStatus?.status || 'PENDING', order.packingStatus?.status || 'PENDING', status)

  const updatedOrder = await prisma.order.update({
    where: { id },
    data: {
      overallStatus,
      deliveryStatus: { update: deliveryData },
      timeline: {
        create: {
          action,
          description: desc,
          performedById: user.id
        }
      }
    },
    include: { deliveryStatus: true }
  })

  await broadcastRealtimeEvent('sm_orders_realtime', 'ORDER_CHANGE', {
    type: 'ORDER_CHANGE',
    action: 'DELIVERY_UPDATED',
    orderId: id,
    order: updatedOrder
  })

  if (updatedOrder.parentOrderId) {
    await syncMasterOrderFromBatches(updatedOrder.parentOrderId)
  }

  return updatedOrder
})
