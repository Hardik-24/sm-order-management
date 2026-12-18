import { requireRole } from '~~/server/utils/auth'
import { prisma } from '~~/server/utils/prisma'

const VALID_MODES = new Set(['CASH', 'UPI', 'BANK'])

function parseOptionalAmount(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null
  const num = Number(val)
  if (!Number.isFinite(num) || num < 0) return null
  return Math.round(num * 100) / 100
}

function parseOptionalMode(val: unknown): string | null {
  if (!val || typeof val !== 'string') return null
  const upper = val.trim().toUpperCase()
  return VALID_MODES.has(upper) ? upper : null
}

function parseOptionalText(val: unknown): string | null {
  if (val === null || val === undefined) return null
  const trimmed = String(val).trim()
  return trimmed.length ? trimmed : null
}

export default defineEventHandler(async (event) => {
  requireRole(event, ['ADMIN', 'SUPERVISOR', 'DELIVERY', 'SALES'])
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Trip ID is required' })
  }

  const body = await readBody(event)

  const existing = await prisma.trip.findUnique({ where: { id }, select: { id: true } })
  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: 'Trip not found' })
  }

  const trip = await prisma.trip.update({
    where: { id },
    data: {
      startLocationName: parseOptionalText(body?.startLocationName),
      startLocationAddress: parseOptionalText(body?.startLocationAddress),
      notes: parseOptionalText(body?.notes),
      totalHireCharges: parseOptionalAmount(body?.totalHireCharges),
      paidByCompany: parseOptionalAmount(body?.paidByCompany),
      paidByCompanyMode: parseOptionalMode(body?.paidByCompanyMode),
      paidByPartyName: parseOptionalText(body?.paidByPartyName),
      paidByParty: parseOptionalAmount(body?.paidByParty),
      paidByPartyMode: parseOptionalMode(body?.paidByPartyMode)
    }
  })

  return {
    success: true,
    trip
  }
})
