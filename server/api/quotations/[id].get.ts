import { defineEventHandler, getRouterParam, createError } from 'h3'
import { getPrisma, resetPrisma } from '~~/server/utils/prisma'
import { requireAuth } from '~~/server/utils/auth'
import { getRestrictedAdminCustomers } from '~~/server/utils/adminCustomers'

export default defineEventHandler(async (event) => {
  const user = requireAuth(event)
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Quotation ID required' })
  }

  const restricted = await getRestrictedAdminCustomers(event)
  const canViewAllCompany = user.role === 'ADMIN' || (user.actionPermissions?.canViewAllCompanyOrders ?? true)
  const p = getPrisma()

  const runQuery = async (prismaClient: typeof p) => {
    const quotation = await prismaClient.quotation.findUnique({
      where: { id }
    })

    if (!quotation) {
      throw createError({ statusCode: 404, statusMessage: 'Quotation not found' })
    }

    if (restricted && restricted.namesLower.size > 0) {
      if (restricted.namesLower.has(String(quotation.customerName || '').trim().toLowerCase())) {
        throw createError({ statusCode: 403, statusMessage: 'Access denied' })
      }
    }

    if (!canViewAllCompany) {
      const userNameLower = String(user.name || '').trim().toLowerCase()
      const matchesUser =
        quotation.createdById === user.id ||
        quotation.requestedById === user.id ||
        (userNameLower && String(quotation.createdByName || '').trim().toLowerCase() === userNameLower) ||
        (userNameLower && String(quotation.requestedByName || '').trim().toLowerCase() === userNameLower)
      if (!matchesUser) {
        throw createError({ statusCode: 403, statusMessage: 'Access denied' })
      }
    }

    return quotation
  }

  try {
    return await runQuery(p)
  } catch (err: any) {
    if (err?.statusCode) throw err
    if (err?.code === 'P2024' || err?.message?.includes('connection') || err?.message?.includes('Closed')) {
      const freshPrisma = await resetPrisma()
      return await runQuery(freshPrisma)
    }
    throw err
  }
})
