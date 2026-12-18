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
  const settlementId = getRouterParam(event, 'settlementId')
  if (!settlementId) {
    throw createError({ statusCode: 400, statusMessage: 'Settlement ID is required' })
  }

  const body = await readBody(event)
  const tripIds: string[] = Array.isArray(body?.tripIds)
    ? Array.from(new Set(body.tripIds.map((id: any) => String(id).trim()).filter(Boolean)))
    : []

  if (tripIds.length === 0) {
    throw createError({
      statusCode: 400,
      statusMessage: 'A settlement must include at least one trip'
    })
  }

  const rawMode = typeof body?.paymentMode === 'string' ? body.paymentMode.trim().toUpperCase() : ''
  const explicitMode = VALID_MODES.has(rawMode) ? rawMode : null
  const notes = typeof body?.notes === 'string' && body.notes.trim() ? body.notes.trim() : null
  const rawTripModes = body?.tripModes && typeof body.tripModes === 'object' ? body.tripModes : {}

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.driverSettlement.findUnique({
      where: { id: settlementId },
      include: {
        trips: { select: { id: true } }
      }
    })
    if (!existing) {
      throw createError({ statusCode: 404, statusMessage: 'Settlement entry not found' })
    }

    const currentIds = new Set(existing.trips.map(t => t.id))
    const nextIds = new Set(tripIds)

    const removedIds = Array.from(currentIds).filter(id => !nextIds.has(id))
    const addedIds = tripIds.filter(id => !currentIds.has(id))

    const targetTrips = await tx.trip.findMany({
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
        isSettled: true,
        settlementId: true
      }
    })

    if (targetTrips.length !== tripIds.length) {
      throw createError({ statusCode: 404, statusMessage: 'One or more selected trips were not found' })
    }

    const uniqueDriverIds = new Set(targetTrips.map(t => t.driverId).filter(Boolean))
    if (uniqueDriverIds.size > 1) {
      throw createError({
        statusCode: 400,
        statusMessage: 'All trips in a settlement must belong to the same driver'
      })
    }

    for (const t of targetTrips) {
      if (addedIds.includes(t.id)) {
        if (!t.isApprovedForSettlement) {
          throw createError({ statusCode: 400, statusMessage: `Trip ${t.tripNumber} is not approved yet` })
        }
        if (t.isSettled && t.settlementId !== settlementId) {
          throw createError({ statusCode: 400, statusMessage: `Trip ${t.tripNumber} belongs to another settlement` })
        }
      }
    }

    if (removedIds.length > 0) {
      await tx.trip.updateMany({
        where: { id: { in: removedIds } },
        data: {
          isSettled: false,
          settledAt: null,
          settledById: null,
          settledByName: null,
          settlementId: null
        }
      })
    }

    if (addedIds.length > 0) {
      await tx.trip.updateMany({
        where: { id: { in: addedIds } },
        data: {
          isSettled: true,
          settledAt: existing.settledAt,
          settledById: user.id,
          settledByName: user.name,
          settlementId: existing.id
        }
      })
    }

    for (const t of targetTrips) {
      const requested = typeof rawTripModes[t.id] === 'string' ? rawTripModes[t.id].trim().toUpperCase() : ''
      if (VALID_MODES.has(requested)) {
        const useParty = Number(t.paidByCompany || 0) === 0 && Number(t.paidByParty || 0) > 0
        if (useParty) {
          if (t.paidByPartyMode !== requested) {
            await tx.trip.update({ where: { id: t.id }, data: { paidByPartyMode: requested } })
            t.paidByPartyMode = requested
          }
        } else if (t.paidByCompanyMode !== requested) {
          await tx.trip.update({ where: { id: t.id }, data: { paidByCompanyMode: requested } })
          t.paidByCompanyMode = requested
        }
      }
    }

    const totalHireCharges = Math.round(targetTrips.reduce((s, t) => s + Number(t.totalHireCharges || 0), 0) * 100) / 100
    const totalPaidByCompany = Math.round(targetTrips.reduce((s, t) => s + Number(t.paidByCompany || 0), 0) * 100) / 100
    const totalPaidByParty = Math.round(targetTrips.reduce((s, t) => s + Number(t.paidByParty || 0), 0) * 100) / 100
    const { driverId, driverName } = summarizeDriver(targetTrips)
    const paymentMode = explicitMode || derivePaymentMode(targetTrips)

    return tx.driverSettlement.update({
      where: { id: settlementId },
      data: {
        driverId,
        driverName,
        totalHireCharges,
        totalPaidByCompany,
        totalPaidByParty,
        paymentMode,
        notes
      }
    })
  })

  return {
    success: true,
    settlement: updated
  }
})
