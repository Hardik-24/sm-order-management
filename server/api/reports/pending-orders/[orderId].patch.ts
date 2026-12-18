import { requireAuth } from '~~/server/utils/auth'
import { prisma } from '~~/server/utils/prisma'

export default defineEventHandler(async (event) => {
  const user = await requireAuth(event)
  const orderId = getRouterParam(event, 'orderId')
  if (!orderId) {
    throw createError({ statusCode: 400, statusMessage: 'Order ID is required' })
  }

  if (user.role === 'SALES') {
    const existing = await prisma.order.findUnique({
      where: { id: orderId },
      select: { salesPersonId: true }
    })
    if (!existing) {
      throw createError({ statusCode: 404, statusMessage: 'Order not found' })
    }
    if (existing.salesPersonId !== user.id) {
      throw createError({ statusCode: 403, statusMessage: 'You can only update your own orders' })
    }
  }

  const body = await readBody(event)
  const data: any = {}

  if (body?.poNumber !== undefined) {
    const trimmed = String(body.poNumber || '').trim()
    data.poNumber = trimmed.length ? trimmed : null
  }

  if (body?.requiredDeliveryDate !== undefined) {
    const rawDate = String(body.requiredDeliveryDate || '').trim()
    if (!rawDate) {
      data.requiredDeliveryDate = null
    } else {
      const parsed = new Date(`${rawDate}T00:00:00.000Z`)
      if (Number.isNaN(parsed.getTime())) {
        throw createError({ statusCode: 400, statusMessage: 'Invalid required delivery date' })
      }
      data.requiredDeliveryDate = parsed
    }
  }

  const updated = await prisma.order.update({
    where: { id: orderId },
    data,
    select: {
      id: true,
      poNumber: true,
      requiredDeliveryDate: true
    }
  })

  return {
    success: true,
    order: updated
  }
})
