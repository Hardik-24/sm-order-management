import { requireRole } from '~~/server/utils/auth'
import { prisma } from '~~/server/utils/prisma'

function normalizeStr(val?: string | null): string {
  return String(val || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function getEndLocationKeys(stop: any) {
  if (!stop) return { party: '', address: '' }
  const party = normalizeStr(
    stop?.order?.customer?.company || stop?.order?.customer?.name || stop?.customerName
  )
  const address = normalizeStr([stop?.addressLine, stop?.city].filter(Boolean).join(' '))
  return { party, address }
}

export default defineEventHandler(async (event) => {
  requireRole(event, ['ADMIN', 'SUPERVISOR', 'DELIVERY', 'SALES'])
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Trip ID is required' })
  }

  const currentTrip = await prisma.trip.findUnique({
    where: { id },
    select: {
      id: true,
      driverId: true,
      stops: {
        orderBy: { stopSequence: 'asc' },
        select: {
          stopSequence: true,
          customerName: true,
          addressLine: true,
          city: true,
          order: {
            select: {
              customer: {
                select: { name: true, company: true }
              }
            }
          }
        }
      }
    }
  })

  if (!currentTrip) {
    throw createError({ statusCode: 404, statusMessage: 'Trip not found' })
  }

  const currentLastStop = currentTrip.stops[currentTrip.stops.length - 1]
  if (!currentLastStop) {
    return { success: true, estimatedHireCharges: null, matchedTrips: 0 }
  }

  const target = getEndLocationKeys(currentLastStop)

  const pastTrips = await prisma.trip.findMany({
    where: {
      id: { not: currentTrip.id },
      driverId: currentTrip.driverId,
      totalHireCharges: { not: null }
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
    select: {
      id: true,
      totalHireCharges: true,
      stops: {
        orderBy: { stopSequence: 'asc' },
        select: {
          stopSequence: true,
          customerName: true,
          addressLine: true,
          city: true,
          order: {
            select: {
              customer: {
                select: { name: true, company: true }
              }
            }
          }
        }
      }
    }
  })

  const matchedCharges: number[] = []
  for (const pt of pastTrips) {
    if (pt.totalHireCharges === null || pt.totalHireCharges === undefined) continue
    const lastStop = pt.stops[pt.stops.length - 1]
    if (!lastStop) continue
    const past = getEndLocationKeys(lastStop)
    const partyMatch = target.party && past.party && target.party === past.party
    const addressMatch = target.address && past.address && target.address === past.address
    if (partyMatch || addressMatch) {
      matchedCharges.push(Number(pt.totalHireCharges))
    }
  }

  if (matchedCharges.length === 0) {
    return { success: true, estimatedHireCharges: null, matchedTrips: 0 }
  }

  const avg = matchedCharges.reduce((sum, v) => sum + v, 0) / matchedCharges.length
  return {
    success: true,
    estimatedHireCharges: Math.round(avg * 100) / 100,
    matchedTrips: matchedCharges.length
  }
})
