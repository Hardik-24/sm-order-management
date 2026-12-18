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
  requireRole(event, ['ADMIN', 'SUPERVISOR'])
  const query = getQuery(event)
  const driverId = typeof query.driverId === 'string' ? query.driverId.trim() : ''

  const where: any = {}
  if (driverId) {
    where.driverId = driverId
  }

  const [deliveryUsers, trips, settlements] = await Promise.all([
    prisma.user.findMany({
      where: { role: 'DELIVERY' },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        phone: true,
        isActive: true
      }
    }),
    prisma.trip.findMany({
      where,
      take: 500,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        tripNumber: true,
        driverId: true,
        driverName: true,
        driverPhone: true,
        vehicleNumber: true,
        status: true,
        startTime: true,
        endTime: true,
        startLocationName: true,
        startLocationAddress: true,
        notes: true,
        totalHireCharges: true,
        paidByCompany: true,
        paidByCompanyMode: true,
        paidByPartyName: true,
        paidByParty: true,
        paidByPartyMode: true,
        isApprovedForSettlement: true,
        approvedAt: true,
        approvedById: true,
        approvedByName: true,
        isSettled: true,
        settledAt: true,
        settledById: true,
        settledByName: true,
        settlementNotes: true,
        settlementId: true,
        settlement: {
          select: {
            id: true,
            settlementNumber: true
          }
        },
        createdAt: true,
        stops: {
          orderBy: { stopSequence: 'asc' },
          select: {
            id: true,
            stopSequence: true,
            customerName: true,
            addressLine: true,
            city: true,
            status: true,
            order: {
              select: {
                id: true,
                orderNumber: true,
                billingStatus: {
                  select: { invoiceNumber: true }
                },
                customer: {
                  select: {
                    id: true,
                    name: true,
                    company: true
                  }
                }
              }
            }
          }
        }
      }
    }),
    prisma.driverSettlement.findMany({
      ...(driverId ? { where: { trips: { some: { driverId } } } } : {}),
      orderBy: { settledAt: 'desc' },
      take: 200,
      include: {
        trips: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            tripNumber: true,
            driverId: true,
            driverName: true,
            driverPhone: true,
            vehicleNumber: true,
            startTime: true,
            endTime: true,
            startLocationName: true,
            totalHireCharges: true,
            paidByCompany: true,
            paidByCompanyMode: true,
            paidByPartyName: true,
            paidByParty: true,
            paidByPartyMode: true,
            settlementNotes: true,
            createdAt: true,
            stops: {
              orderBy: { stopSequence: 'asc' },
              select: {
                id: true,
                stopSequence: true,
                customerName: true,
                city: true,
                order: {
                  select: {
                    orderNumber: true,
                    billingStatus: { select: { invoiceNumber: true } },
                    customer: { select: { name: true, company: true } }
                  }
                }
              }
            }
          }
        }
      }
    })
  ])

  // Build driver options from DELIVERY users + any historical driverIds found in trips
  const driverMap = new Map<string, { id: string; name: string; phone: string | null; tripCount: number }>()
  for (const u of deliveryUsers) {
    driverMap.set(u.id, {
      id: u.id,
      name: u.name,
      phone: u.phone || null,
      tripCount: 0
    })
  }
  for (const t of trips) {
    const existing = driverMap.get(t.driverId)
    if (existing) {
      existing.tripCount++
    } else {
      driverMap.set(t.driverId, {
        id: t.driverId,
        name: t.driverName,
        phone: t.driverPhone || null,
        tripCount: 1
      })
    }
  }

  // Compute estimatedHireCharges for each trip using historical trips of the same driver & end location
  const tripsWithHistory = trips.filter((t) => t.totalHireCharges !== null && t.totalHireCharges !== undefined)

  const enrichedTrips = trips.map((t) => {
    const lastStop = t.stops[t.stops.length - 1]
    let estimatedHireCharges: number | null = null

    if (lastStop) {
      const target = getEndLocationKeys(lastStop)
      const matched: number[] = []
      for (const pt of tripsWithHistory) {
        if (pt.id === t.id || pt.driverId !== t.driverId) continue
        const ptLast = pt.stops[pt.stops.length - 1]
        if (!ptLast) continue
        const past = getEndLocationKeys(ptLast)
        const partyMatch = Boolean(target.party && past.party && target.party === past.party)
        const addressMatch = Boolean(
          target.address &&
            past.address &&
            (target.address === past.address ||
              target.address.includes(past.address) ||
              past.address.includes(target.address))
        )
        if (partyMatch || addressMatch) {
          matched.push(Number(pt.totalHireCharges))
        }
      }
      if (matched.length > 0) {
        estimatedHireCharges = Math.round(matched.reduce((a, b) => a + b, 0) / matched.length)
      }
    }

    const parties = Array.from(
      new Set(
        t.stops
          .map((s) => String(s?.order?.customer?.company || s?.order?.customer?.name || s?.customerName || '').trim())
          .filter(Boolean)
      )
    )

    return {
      ...t,
      estimatedHireCharges,
      parties
    }
  })

  return {
    success: true,
    drivers: Array.from(driverMap.values()).sort((a, b) => a.name.localeCompare(b.name)),
    trips: enrichedTrips,
    settlements
  }
})
