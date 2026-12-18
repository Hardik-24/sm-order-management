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
  const user = await requireRole(event, ['ADMIN', 'SUPERVISOR'])
  const tripId = getRouterParam(event, 'tripId')
  if (!tripId) {
    throw createError({ statusCode: 400, statusMessage: 'Trip ID is required' })
  }

  const body = await readBody(event)
  const action = typeof body?.action === 'string' ? body.action.trim().toUpperCase() : 'APPROVE'

  const existing = await prisma.trip.findUnique({
    where: { id: tripId },
    select: { id: true, isSettled: true, settlementId: true }
  })
  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: 'Trip not found' })
  }

  if (action === 'REOPEN') {
    if (existing.isSettled) {
      throw createError({
        statusCode: 400,
        statusMessage: 'This trip is already part of a settled batch. Edit the settlement entry to remove it first.'
      })
    }
    const trip = await prisma.trip.update({
      where: { id: tripId },
      data: {
        isApprovedForSettlement: false,
        approvedAt: null,
        approvedById: null,
        approvedByName: null
      }
    })
    return { success: true, trip }
  }

  const totalHireCharges = parseOptionalAmount(body?.totalHireCharges)
  const paidByCompany = parseOptionalAmount(body?.paidByCompany)
  const paidByParty = parseOptionalAmount(body?.paidByParty)

  if (totalHireCharges === null) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Please enter the final total hire charges before approving'
    })
  }

  const splitSum = (paidByCompany ?? 0) + (paidByParty ?? 0)
  if (Math.abs(splitSum - totalHireCharges) > 0.01) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Paid by Company + Paid by Party must equal Total Hire Charges'
    })
  }

  const paidByCompanyMode = parseOptionalMode(body?.paidByCompanyMode)
  const paidByPartyMode = parseOptionalMode(body?.paidByPartyMode)

  if ((paidByCompany ?? 0) > 0 && !paidByCompanyMode) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Please select payment mode (CASH / UPI / BANK) for Payable by Company'
    })
  }

  if ((paidByParty ?? 0) > 0 && !paidByPartyMode) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Please select payment mode (CASH / UPI / BANK) for Paid by Party'
    })
  }

  const trip = await prisma.trip.update({
    where: { id: tripId },
    data: {
      totalHireCharges,
      paidByCompany,
      paidByCompanyMode,
      paidByPartyName: parseOptionalText(body?.paidByPartyName),
      paidByParty,
      paidByPartyMode,
      settlementNotes: parseOptionalText(body?.settlementNotes),
      isApprovedForSettlement: true,
      approvedAt: new Date(),
      approvedById: user.id,
      approvedByName: user.name
    }
  })

  return {
    success: true,
    trip
  }
})
