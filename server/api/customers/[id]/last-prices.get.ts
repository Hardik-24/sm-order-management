import { requireAuth } from '~~/server/utils/auth'
import { prisma } from '~~/server/utils/prisma'
import { getRestrictedAdminCustomers } from '~~/server/utils/adminCustomers'

export default defineEventHandler(async (event) => {
  requireAuth(event)

  const customerId = event.context.params?.id
  if (!customerId) {
    throw createError({ statusCode: 400, message: 'Missing customer ID' })
  }

  const restricted = await getRestrictedAdminCustomers(event)
  if (restricted && restricted.ids.includes(customerId)) {
    throw createError({ statusCode: 403, message: 'You do not have permission to view this Admin-managed customer.' })
  }

  const query = getQuery(event)
  const limit = Math.min(parseInt(query.limit as string) || 50, 200)

  const historicalPrices = await prisma.historicalPrice.findMany({
    where: { customerId, source: { not: 'OMS' } },
    take: limit,
    orderBy: { voucherDate: 'desc' },
    include: {
      product: {
        select: {
          id: true,
          name: true,
          sku: true,
          price: true,
          unit: true,
          category: { select: { id: true, name: true } }
        }
      }
    }
  })

  return {
    success: true,
    count: historicalPrices.length,
    historicalPrices
  }
})
