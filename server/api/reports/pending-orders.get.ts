import { requireAuth } from '~~/server/utils/auth'
import { prisma } from '~~/server/utils/prisma'
import { getRestrictedAdminCustomers } from '~~/server/utils/adminCustomers'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  const query = getQuery(event)
  const customerId = typeof query.customerId === 'string' ? query.customerId.trim() : ''
  const restricted = await getRestrictedAdminCustomers(event)

  const where: any = {
    parentOrderId: null,
    overallStatus: { not: 'CANCELLED' }
  }
  if (user.role === 'SALES') {
    where.salesPersonId = user.id
  }
  if (customerId) {
    if (restricted && restricted.ids.includes(customerId)) {
      return { success: true, rows: [] }
    }
    where.customerId = customerId
  } else if (restricted && restricted.ids.length > 0) {
    where.customerId = { notIn: restricted.ids }
  }

  const orders = await prisma.order.findMany({
    where,
    take: 300,
    orderBy: [{ orderDate: 'desc' }, { createdAt: 'desc' }],
    select: {
      id: true,
      orderNumber: true,
      orderDate: true,
      approvedAt: true,
      createdAt: true,
      poNumber: true,
      requiredDeliveryDate: true,
      overallStatus: true,
      customer: {
        select: {
          id: true,
          name: true,
          company: true
        }
      },
      billingStatus: {
        select: {
          status: true,
          invoiceNumber: true,
          generatedAt: true
        }
      },
      packingStatus: {
        select: { status: true }
      },
      deliveryStatus: {
        select: {
          status: true,
          driverName: true,
          deliveredAt: true
        }
      },
      items: {
        select: {
          id: true,
          productId: true,
          productName: true,
          sku: true,
          quantity: true,
          approvedQuantity: true,
          packedQuantity: true,
          billedQuantity: true,
          itemNotes: true,
          isShortClosed: true,
          product: {
            select: { stock: true }
          }
        }
      },
      batches: {
        where: { overallStatus: { not: 'CANCELLED' } },
        orderBy: { batchNumber: 'asc' },
        select: {
          id: true,
          orderNumber: true,
          batchNumber: true,
          batchCount: true,
          orderDate: true,
          createdAt: true,
          overallStatus: true,
          billingStatus: {
            select: {
              status: true,
              invoiceNumber: true,
              generatedAt: true
            }
          },
          packingStatus: {
            select: { status: true }
          },
          deliveryStatus: {
            select: {
              status: true,
              driverName: true,
              deliveredAt: true
            }
          },
          items: {
            select: {
              productId: true,
              productName: true,
              quantity: true,
              approvedQuantity: true,
              packedQuantity: true,
              billedQuantity: true
            }
          }
        }
      }
    }
  })

  const rows: any[] = []

  for (const order of orders) {
    const partyName = order.customer?.company?.trim() || order.customer?.name?.trim() || 'Walk-in Customer'
    const confirmDate = order.approvedAt || order.orderDate || order.createdAt
    const hasBatches = Array.isArray(order.batches) && order.batches.length > 0

    for (const item of order.items) {
      const orderQty = Number(item.approvedQuantity ?? item.quantity ?? 0)
      let suppliedQty = 0
      const batchBreakdown: any[] = []

      if (hasBatches) {
        for (let bIdx = 0; bIdx < order.batches.length; bIdx++) {
          const b = order.batches[bIdx]
          const bItem = b.items.find(
            (bi) =>
              bi.productId === item.productId ||
              (bi.productName && item.productName && bi.productName === item.productName)
          )
          if (!bItem) continue

          const isSuppliedBatch =
            b.billingStatus?.status === 'GENERATED' ||
            b.deliveryStatus?.status === 'DELIVERED' ||
            b.overallStatus === 'DELIVERED'

          const batchQty = Number(
            bItem.billedQuantity ?? bItem.packedQuantity ?? bItem.approvedQuantity ?? bItem.quantity ?? 0
          )

          if (isSuppliedBatch) {
            suppliedQty += batchQty
          }

          const batchStatus =
            b.deliveryStatus?.status === 'DELIVERED' || b.overallStatus === 'DELIVERED'
              ? 'DELIVERED'
              : b.billingStatus?.status === 'GENERATED'
                ? 'BILLED'
                : b.packingStatus?.status === 'PACKED'
                  ? 'PACKED'
                  : b.overallStatus

          batchBreakdown.push({
            id: b.id,
            batchLabel: `Batch ${b.batchNumber || bIdx + 1}/${b.batchCount || order.batches.length}`,
            orderNumber: b.orderNumber,
            date: isSuppliedBatch
              ? (b.deliveryStatus?.deliveredAt || b.billingStatus?.generatedAt || b.orderDate || b.createdAt)
              : null,
            qty: batchQty,
            invoiceNumber: b.billingStatus?.invoiceNumber || null,
            driverName: b.deliveryStatus?.driverName || null,
            status: batchStatus
          })
        }
      } else {
        const isSupplied =
          order.billingStatus?.status === 'GENERATED' ||
          order.deliveryStatus?.status === 'DELIVERED' ||
          order.overallStatus === 'DELIVERED'
        if (isSupplied) {
          suppliedQty = Number(
            item.billedQuantity ?? item.packedQuantity ?? item.approvedQuantity ?? item.quantity ?? 0
          )
        }
      }

      const rawPendingQty = Math.max(0, orderQty - suppliedQty)
      const isShortClosed = Boolean(item.isShortClosed)
      const pendingQty = isShortClosed ? 0 : rawPendingQty

      rows.push({
        id: item.id,
        orderId: order.id,
        orderNumber: order.orderNumber,
        confirmDate,
        poNumber: order.poNumber || '',
        requiredDeliveryDate: order.requiredDeliveryDate
          ? new Date(order.requiredDeliveryDate).toISOString().slice(0, 10)
          : '',
        partyId: order.customer?.id || '',
        partyName,
        description: item.productName,
        sku: item.sku && item.sku !== item.productName ? item.sku : '',
        itemNotes: item.itemNotes || '',
        orderQty,
        suppliedQty,
        rawPendingQty,
        pendingQty,
        currentStock: typeof item.product?.stock === 'number' ? item.product.stock : null,
        isShortClosed,
        batches: batchBreakdown
      })
    }
  }

  return {
    success: true,
    rows
  }
})
