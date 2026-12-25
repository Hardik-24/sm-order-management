import type { BillingState, DeliveryState, OrderStatus, PackingState } from '@prisma/client'
import { prisma } from '~~/server/utils/prisma'
import { broadcastRealtimeEvent } from '~~/server/utils/realtimeBroadcast'

/**
 * Recomputes and syncs a master order's overallStatus, packingStatus, billingStatus,
 * deliveryStatus, and ackReceived from its active child batches and remaining pending pool.
 * Safe to call repeatedly (no-op if not a master order, cancelled, or no changes needed).
 */
export async function syncMasterOrderFromBatches(masterOrderId: string | null | undefined) {
  if (!masterOrderId) return null

  const master = await prisma.order.findUnique({
    where: { id: masterOrderId },
    include: {
      items: true,
      packingStatus: true,
      billingStatus: true,
      deliveryStatus: true,
      batches: {
        include: {
          items: true,
          packingStatus: true,
          billingStatus: true,
          deliveryStatus: true
        }
      }
    }
  })

  if (!master || master.parentOrderId) return null
  if (master.overallStatus === 'CANCELLED') return null
  if (!master.batches || master.batches.length === 0) return null

  const activeBatches = master.batches.filter(b => b.overallStatus !== 'CANCELLED')
  if (activeBatches.length === 0) return null

  // Check if any ordered units remain unallocated in the master pending pool
  const alreadyBatchedMap = new Map<string, number>()
  for (const b of activeBatches) {
    for (const bItm of b.items) {
      const cur = alreadyBatchedMap.get(bItm.productId) || 0
      alreadyBatchedMap.set(bItm.productId, cur + Number(bItm.quantity || 0))
    }
  }

  let hasPendingPool = false
  for (const itm of master.items) {
    const orderedQty = Number(itm.approvedQuantity ?? itm.quantity ?? 0)
    const batchedQty = alreadyBatchedMap.get(itm.productId) || 0
    if (orderedQty - batchedQty > 0.0001) {
      hasPendingPool = true
      break
    }
  }

  // 1. Packing rollup
  let targetPacking: PackingState = 'PENDING'
  if (!hasPendingPool && activeBatches.every(b => b.packingStatus?.status === 'PACKED')) {
    targetPacking = 'PACKED'
  } else if (activeBatches.some(b => b.packingStatus?.status === 'IN_PROGRESS' || b.packingStatus?.status === 'PACKED')) {
    targetPacking = 'IN_PROGRESS'
  } else if (activeBatches.every(b => b.packingStatus?.status === 'ON_HOLD')) {
    targetPacking = 'ON_HOLD'
  }

  // 2. Billing rollup
  let targetBilling: BillingState = 'PENDING'
  if (!hasPendingPool && activeBatches.every(b => b.billingStatus?.status === 'GENERATED')) {
    targetBilling = 'GENERATED'
  } else if (activeBatches.some(b => b.billingStatus?.status === 'ERROR')) {
    targetBilling = 'ERROR'
  } else if (activeBatches.every(b => b.billingStatus?.status === 'ON_HOLD')) {
    targetBilling = 'ON_HOLD'
  }

  // 3. Delivery & Acknowledgement rollup
  let targetDelivery: DeliveryState = 'WAITING'
  let targetAckReceived = false
  let latestDeliveredAt: Date | null = null
  let latestAckAt: Date | null = null
  let latestAckBy: string | null = null
  let latestAckById: string | null = null

  if (!hasPendingPool && activeBatches.every(b => b.deliveryStatus?.status === 'DELIVERED')) {
    targetDelivery = 'DELIVERED'
    targetAckReceived = activeBatches.every(b => Boolean(b.deliveryStatus?.ackReceived))

    for (const b of activeBatches) {
      const dAt = b.deliveryStatus?.deliveredAt
      if (dAt && (!latestDeliveredAt || dAt > latestDeliveredAt)) {
        latestDeliveredAt = dAt
      }
      if (targetAckReceived && b.deliveryStatus?.ackReceivedAt) {
        const aAt = b.deliveryStatus.ackReceivedAt
        if (!latestAckAt || aAt > latestAckAt) {
          latestAckAt = aAt
          latestAckBy = b.deliveryStatus.ackReceivedBy || null
          latestAckById = b.deliveryStatus.ackReceivedById || null
        }
      }
    }
  } else if (activeBatches.some(b => b.deliveryStatus?.status === 'DISPATCHED' || b.deliveryStatus?.status === 'DELIVERED')) {
    targetDelivery = 'DISPATCHED'
  } else if (activeBatches.some(b => b.deliveryStatus?.status === 'ASSIGNED')) {
    targetDelivery = 'ASSIGNED'
  } else if (activeBatches.every(b => b.deliveryStatus?.status === 'ON_HOLD')) {
    targetDelivery = 'ON_HOLD'
  }

  // 4. Overall status rollup
  let targetOverall: OrderStatus = 'CONFIRMED'
  if (targetDelivery === 'DELIVERED') {
    targetOverall = 'DELIVERED'
  } else if (targetDelivery === 'DISPATCHED' || targetDelivery === 'ASSIGNED') {
    targetOverall = 'DISPATCHED'
  } else if (targetBilling === 'GENERATED' && targetPacking === 'PACKED') {
    targetOverall = 'READY'
  } else if (targetBilling !== 'PENDING' || targetPacking !== 'PENDING') {
    targetOverall = 'PROCESSING'
  }

  const currentPacking = master.packingStatus?.status || 'PENDING'
  const currentBilling = master.billingStatus?.status || 'PENDING'
  const currentDelivery = master.deliveryStatus?.status || 'WAITING'
  const currentAck = Boolean(master.deliveryStatus?.ackReceived)

  const changed =
    master.overallStatus !== targetOverall ||
    currentPacking !== targetPacking ||
    currentBilling !== targetBilling ||
    currentDelivery !== targetDelivery ||
    currentAck !== targetAckReceived

  if (!changed) return master

  const now = new Date()
  const updated = await prisma.order.update({
    where: { id: master.id },
    data: {
      overallStatus: targetOverall,
      packingStatus: {
        upsert: {
          create: {
            status: targetPacking,
            packedAt: targetPacking === 'PACKED' ? now : null
          },
          update: {
            status: targetPacking,
            packedAt: targetPacking === 'PACKED' ? (master.packingStatus?.packedAt || now) : null
          }
        }
      },
      billingStatus: {
        upsert: {
          create: {
            status: targetBilling,
            generatedAt: targetBilling === 'GENERATED' ? now : null
          },
          update: {
            status: targetBilling,
            generatedAt: targetBilling === 'GENERATED' ? (master.billingStatus?.generatedAt || now) : null
          }
        }
      },
      deliveryStatus: {
        upsert: {
          create: {
            status: targetDelivery,
            deliveredAt: targetDelivery === 'DELIVERED' ? (latestDeliveredAt || now) : null,
            ackReceived: targetAckReceived,
            ackReceivedAt: targetAckReceived ? (latestAckAt || now) : null,
            ackReceivedBy: targetAckReceived ? latestAckBy : null,
            ackReceivedById: targetAckReceived ? latestAckById : null
          },
          update: {
            status: targetDelivery,
            deliveredAt: targetDelivery === 'DELIVERED' ? (master.deliveryStatus?.deliveredAt || latestDeliveredAt || now) : null,
            ackReceived: targetAckReceived,
            ackReceivedAt: targetAckReceived ? (master.deliveryStatus?.ackReceivedAt || latestAckAt || now) : null,
            ackReceivedBy: targetAckReceived ? (master.deliveryStatus?.ackReceivedBy || latestAckBy) : null,
            ackReceivedById: targetAckReceived ? (master.deliveryStatus?.ackReceivedById || latestAckById) : null
          }
        }
      }
    }
  })

  await broadcastRealtimeEvent('sm_orders_realtime', 'ORDER_CHANGE', {
    type: 'ORDER_CHANGE',
    action: 'ORDER_UPDATED',
    orderId: master.id,
    order: updated
  })

  return updated
}
