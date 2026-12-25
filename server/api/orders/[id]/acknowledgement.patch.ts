import { requireRole, getUserFromEvent } from '~~/server/utils/auth'
import { prisma } from '~~/server/utils/prisma'
import { broadcastRealtimeEvent } from '~~/server/utils/realtimeBroadcast'
import { syncMasterOrderFromBatches } from '~~/server/utils/masterOrderSync'

export default defineEventHandler(async (event) => {
  const user = await getUserFromEvent(event)
  await requireRole(event, ['ADMIN', 'SUPERVISOR', 'DELIVERY', 'BILLING'])

  const id = event.context.params?.id
  if (!id) throw createError({ statusCode: 400, message: 'Missing order ID' })

  const body = (await readBody(event)) || {}
  const ackReceived = Boolean(body.ackReceived)
  const ackNotes = typeof body.ackNotes === 'string' ? body.ackNotes.trim() || null : undefined

  const order = await prisma.order.findUnique({
    where: { id },
    include: { deliveryStatus: true }
  })

  if (!order) {
    throw createError({ statusCode: 404, message: 'Order not found' })
  }

  const isDelivered = order.deliveryStatus?.status === 'DELIVERED' || order.overallStatus === 'DELIVERED'
  if (!isDelivered) {
    throw createError({
      statusCode: 400,
      message: 'Acknowledgement receipt can only be updated after the order is Delivered.'
    })
  }

  let actorName = user?.name || user?.email || 'Team member'
  if (user?.id) {
    const dbUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: { name: true }
    })
    if (dbUser?.name) actorName = dbUser.name
  }

  const now = new Date()
  const updatedDelivery = await prisma.deliveryStatus.upsert({
    where: { orderId: id },
    update: {
      ackReceived,
      ackReceivedAt: ackReceived ? now : null,
      ackReceivedById: ackReceived ? (user?.id || null) : null,
      ackReceivedBy: ackReceived ? actorName : null,
      ...(ackNotes !== undefined ? { ackNotes } : (!ackReceived ? { ackNotes: null } : {}))
    },
    create: {
      orderId: id,
      status: 'DELIVERED',
      deliveredAt: now,
      ackReceived,
      ackReceivedAt: ackReceived ? now : null,
      ackReceivedById: ackReceived ? (user?.id || null) : null,
      ackReceivedBy: ackReceived ? actorName : null,
      ackNotes: ackNotes ?? null
    }
  })

  await prisma.orderTimeline.create({
    data: {
      orderId: id,
      action: ackReceived ? 'Acknowledgement Received' : 'Acknowledgement Pending',
      description: ackReceived
        ? `Signed delivery acknowledgement receipt marked as received by ${actorName}${ackNotes ? ` (${ackNotes})` : ''}.`
        : `Delivery acknowledgement receipt marked back as pending by ${actorName}.`,
      performedById: user.id
    }
  })

  await broadcastRealtimeEvent({
    type: 'ORDER_UPDATED',
    orderId: id,
    orderNumber: order.orderNumber,
    source: 'delivery-acknowledgement'
  })

  if (order.parentOrderId) {
    await syncMasterOrderFromBatches(order.parentOrderId)
  }

  return {
    success: true,
    deliveryStatus: updatedDelivery
  }
})
