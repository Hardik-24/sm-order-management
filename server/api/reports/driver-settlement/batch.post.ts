import { requireRole } from '~~/server/utils/auth'
import { prisma } from '~~/server/utils/prisma'

const VALID_MODES = new Set(['CASH', 'UPI', 'BANK'])

function summarizeDriver(trips: Array<{ driverId: string; driverName: string }>) {
  const uniqueIds = Array.from(new Set(trips.map(t => t.driverId).filter(Boolean)))
  const uniqueNames = Array.from(new Set(trips.map(t => t.driverName).filter(Boolean)))
  if (uniqueIds.length === 1) {
    return { driverId: uniqueIds[0], driverName: uniqueNames[0] || null }
  }
  return {
    driverId: null,
    driverName: uniqueNames.length > 0 ? `Multiple (${uniqueNames.join(', ')})` : 'Multiple Drivers'
  }
}

function derivePaymentMode(trips: Array<{ paidByCompanyMode?: string | null; paidByPartyMode?: string | null }>) {
  const modes = Array.from(
    new Set(
      trips
        .map(t => (t.paidByCompanyMode || t.paidByPartyMode || '').trim().toUpperCase())
        .filter(Boolean)
    )
  )
  return modes.length > 0 ? modes.join(' / ') : null
}

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, ['ADMIN', 'SUPERVISOR'])
  const body = await readBody(event)

  const tripIds: string[] = Array.isArray(body?.tripIds)
    ? Array.from(new Set(body.tripIds.map((id: any) => String(id).trim()).filter(Boolean)))
    : []

  if (tripIds.length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'Please select at least one trip to settle' })
  }

  const rawMode = typeof body?.paymentMode === 'string' ? body.paymentMode.trim().toUpperCase() : ''
  const explicitMode = VALID_MODES.has(rawMode) ? rawMode : null
  const notes = typeof body?.notes === 'string' && body.notes.trim() ? body.notes.trim() : null

  const settlement = await prisma.$transaction(async (tx) => {
    const trips = await tx.trip.findMany({
      where: { id: { in: tripIds } },
      select: {
        id: true,
        tripNumber: true,
        driverId: true,
        driverName: true,
        totalHireCharges: true,
        paidByCompany: true,
        paidByCompanyMode: true,
        paidByParty: true,
        paidByPartyMode: true,
        isApprovedForSettlement: true,
        isSettled: true
      }
    })

    if (trips.length !== tripIds.length) {
      throw createError({ statusCode: 404, statusMessage: 'One or more selected trips were not found' })
    }

    const notApproved = trips.filter(t => !t.isApprovedForSettlement)
    if (notApproved.length > 0) {
      throw createError({
        statusCode: 400,
        statusMessage: `Trip ${notApproved[0]?.tripNumber} must be approved before settling`
      })
    }

    const alreadySettled = trips.filter(t => t.isSettled)
    if (alreadySettled.length > 0) {
      throw createError({
        statusCode: 400,
        statusMessage: `Trip ${alreadySettled[0]?.tripNumber} is already settled`
      })
    }

    const uniqueDriverIds = new Set(trips.map(t => t.driverId).filter(Boolean))
    if (uniqueDriverIds.size > 1) {
      throw createError({
        statusCode: 400,
        statusMessage: 'All trips in a settlement must belong to the same driver'
      })
    }

    const now = new Date()
    const yy = String(now.getFullYear()).slice(-2)
    const mm = String(now.getMonth() + 1).padStart(2, '0')
    const prefix = `SET-${yy}${mm}-`

    const latest = await tx.driverSettlement.findFirst({
      where: { settlementNumber: { startsWith: prefix } },
      orderBy: { settlementNumber: 'desc' },
      select: { settlementNumber: true }
    })

    let seq = 1
    if (latest?.settlementNumber) {
      const lastPart = latest.settlementNumber.split('-').pop()
      const parsed = Number(lastPart)
      if (Number.isFinite(parsed) && parsed >= 1) seq = parsed + 1
    }
    const settlementNumber = `${prefix}${String(seq).padStart(4, '0')}`

    const totalHireCharges = Math.round(trips.reduce((s, t) => s + Number(t.totalHireCharges || 0), 0) * 100) / 100
    const totalPaidByCompany = Math.round(trips.reduce((s, t) => s + Number(t.paidByCompany || 0), 0) * 100) / 100
    const totalPaidByParty = Math.round(trips.reduce((s, t) => s + Number(t.paidByParty || 0), 0) * 100) / 100
    const { driverId, driverName } = summarizeDriver(trips)
    const paymentMode = explicitMode || derivePaymentMode(trips)

    const created = await tx.driverSettlement.create({
      data: {
        settlementNumber,
        driverId,
        driverName,
        totalHireCharges,
        totalPaidByCompany,
        totalPaidByParty,
        paymentMode,
        notes,
        settledAt: now,
        settledById: user.id,
        settledByName: user.name
      }
    })

    await tx.trip.updateMany({
      where: { id: { in: tripIds } },
      data: {
        isSettled: true,
        settledAt: now,
        settledById: user.id,
        settledByName: user.name,
        settlementId: created.id
      }
    })

    return created
  })

  return {
    success: true,
    settlement
  }
})
