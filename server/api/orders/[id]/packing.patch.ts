import { requireRole, getUserFromEvent } from '~~/server/utils/auth'
import { prisma } from '~~/server/utils/prisma'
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
  await requireRole(event, ['ADMIN', 'SUPERVISOR', 'PACKING'])
  
  const id = event.context.params?.id
  if (!id) throw createError({ statusCode: 400, message: 'Missing order ID' })
  
  const body = await readBody(event)
  const { status, assignedToId, items, holdReason } = body

  const order = await prisma.order.findUnique({
    where: { id },
    include: { billingStatus: true, packingStatus: true, deliveryStatus: true }
  })

  if (!order) throw createError({ statusCode: 404, message: 'Order not found' })

  if (!order.isApproved) {
    throw createError({
      statusCode: 400,
      message: 'Cannot pack: Order must be approved first.'
    })
  }

  if (items && items.length > 0) {
    for (const item of items) {
      const updateData: any = { packedQuantity: Number(item.packedQuantity ?? 0) }
      if (item.isPacked !== undefined) {
        updateData.isPacked = Boolean(item.isPacked)
      }
      await prisma.orderItem.update({
        where: { id: item.id },
        data: updateData
      })
    }
  }

  const packingData: any = { status }
  if (assignedToId) packingData.assignedToId = assignedToId

  let desc = `Packing status updated to ${status}.`
  if (status === 'ON_HOLD') {
    packingData.holdReason = holdReason
    if (holdReason) desc += ` Reason: ${holdReason}`
  } else {
    packingData.holdReason = null
  }

  const overallStatus = order.overallStatus === 'CANCELLED'
    ? 'CANCELLED'
    : calculateOverallStatus(order.billingStatus?.status || 'PENDING', status, order.deliveryStatus?.status || 'WAITING')

  const updatedOrder = await prisma.order.update({
    where: { id },
    data: {
      overallStatus,
      packingStatus: { update: packingData },
      timeline: {
        create: {
          action: 'Packing Status Updated',
          description: desc,
          performedById: user.id
        }
      }
    },
    include: {
      packingStatus: true,
      items: { include: { product: true } },
      billingStatus: true,
      deliveryStatus: true,
      customer: true
    }
  })

  // Non-blocking Push Notification dispatch with await for Serverless container safety
  if (status === 'PACKED' && await isNotificationEnabled('packing')) {
    try {
      const relatedUserIds = [updatedOrder.salesPersonId, updatedOrder.packingStatus?.assignedToId].filter(Boolean) as string[]
      await sendPushNotification({
        title: `📦 Order Packed: ${updatedOrder.orderNumber}`,
        body: `${updatedOrder.customer?.company || updatedOrder.customer?.name || 'Customer'} • Packed & ready for dispatch`,
        userIds: relatedUserIds,
        data: {
          orderNumber: updatedOrder.orderNumber,
          orderId: updatedOrder.id,
          type: 'ORDER_PACKED'
        }
      })
    } catch (pushErr) {
      console.warn('[FCM] Order packed push failed:', pushErr)
    }
  }

  await broadcastRealtimeEvent('sm_orders_realtime', 'ORDER_CHANGE', {
    type: 'ORDER_CHANGE',
    action: 'PACKING_UPDATED',
    orderId: id,
    order: updatedOrder
  })

  if (updatedOrder.parentOrderId) {
    await syncMasterOrderFromBatches(updatedOrder.parentOrderId)
  }

  return updatedOrder
})
