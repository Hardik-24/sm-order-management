import { requireAuth } from '~~/server/utils/auth'
import { prisma } from '~~/server/utils/prisma'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  const itemId = getRouterParam(event, 'itemId')
  if (!itemId) {
    throw createError({ statusCode: 400, statusMessage: 'Item ID is required' })
  }

  const existing = await prisma.orderItem.findUnique({
    where: { id: itemId },
    select: {
      id: true,
      orderId: true,
      productName: true,
      sku: true,
      isShortClosed: true,
      order: {
        select: {
          salesPersonId: true
        }
      }
    }
  })

  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: 'Order item not found' })
  }

  if (user.role === 'SALES' && existing.order.salesPersonId !== user.id) {
    throw createError({ statusCode: 403, statusMessage: 'You can only update items on your own orders' })
  }

  const body = await readBody(event)
  const isShortClosed = Boolean(body?.isShortClosed)

  const updated = await prisma.orderItem.update({
    where: { id: itemId },
    data: { isShortClosed },
    select: {
      id: true,
      isShortClosed: true
    }
  })

  if (existing.isShortClosed !== isShortClosed) {
    const cleanName = (existing.productName || '').trim()
    const cleanSku = (existing.sku || '').trim()
    const skuSuffix = cleanSku && cleanSku.toLowerCase() !== cleanName.toLowerCase() ? ` (${cleanSku})` : ''
    await prisma.orderTimeline.create({
      data: {
        orderId: existing.orderId,
        action: isShortClosed ? 'Item Short Closed' : 'Item Reopened',
        description: isShortClosed
          ? `${cleanName}${skuSuffix} marked as Short Closed`
          : `${cleanName}${skuSuffix} reopened as Pending`,
        performedById: user.id
      }
    })
  }

  return {
    success: true,
    item: updated
  }
})
