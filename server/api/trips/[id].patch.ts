import { requireRole } from '~~/server/utils/auth'
import { prisma } from '~~/server/utils/prisma'
import { broadcastRealtimeEvent } from '~~/server/utils/realtimeBroadcast'

export default defineEventHandler(async (event) => {
  const user = requireRole(event, ['ADMIN', 'SUPERVISOR', 'DELIVERY', 'SALES'])
  const tripId = getRouterParam(event, 'id')
  if (!tripId) {
    throw createError({ statusCode: 400, message: 'Missing trip ID' })
  }

  const body = await readBody(event)
  const { driverId, driverName, driverPhone, vehicleNumber, notes, stops } = body || {}

  if (!driverId || !driverName) {
    throw createError({ statusCode: 400, message: 'Please select a driver for this trip' })
  }

  if (!Array.isArray(stops) || stops.length === 0) {
    throw createError({ statusCode: 400, message: 'Please keep at least one order in the trip manifest' })
  }

  for (let i = 0; i < stops.length; i++) {
    const s = stops[i]
    if (!s.orderId) {
      throw createError({ statusCode: 400, message: `Stop #${i + 1} is missing an order ID` })
    }
    const lat = Number(s.latitude)
    const lng = Number(s.longitude)
    if (isNaN(lat) || isNaN(lng) || lat === 0 || lng === 0) {
      throw createError({
        statusCode: 400,
        message: `Stop #${i + 1} (${s.customerName || 'Order'}) is missing a GPS delivery pin. Please set a location pin before saving.`
      })
    }
  }

  const existingTrip = await prisma.trip.findUnique({
    where: { id: tripId },
    include: {
      stops: {
        include: {
          order: {
            include: {
              billingStatus: true,
              packingStatus: true,
              deliveryStatus: true
            }
          }
        }
      }
    }
  })

  if (!existingTrip) {
    throw createError({ statusCode: 404, message: 'Trip not found' })
  }

  const existingByOrderId = new Map(existingTrip.stops.map((s) => [s.orderId, s]))
  const incomingOrderIds = new Set(stops.map((s: any) => String(s.orderId)))

  const updatedTrip = await prisma.$transaction(async (tx) => {
    await tx.trip.update({
      where: { id: tripId },
      data: {
        driverId,
        driverName,
        driverPhone: driverPhone || null,
        vehicleNumber: vehicleNumber || null,
        notes: notes || null
      }
    })

    // 1. Remove stops that were dropped from the trip
    for (const oldStop of existingTrip.stops) {
      if (!incomingOrderIds.has(oldStop.orderId)) {
        await tx.tripStop.delete({ where: { id: oldStop.id } })
        const currentDeliveryStatus = oldStop.order?.deliveryStatus?.status
        if (oldStop.order && currentDeliveryStatus !== 'DELIVERED') {
          const bStatus = oldStop.order.billingStatus?.status || 'PENDING'
          const pStatus = oldStop.order.packingStatus?.status || 'PENDING'
          const revertedOverallStatus =
            bStatus === 'GENERATED' && pStatus === 'PACKED'
              ? 'READY'
              : oldStop.order.overallStatus === 'DISPATCHED'
                ? 'PROCESSING'
                : oldStop.order.overallStatus

          await tx.order.update({
            where: { id: oldStop.orderId },
            data: {
              overallStatus: revertedOverallStatus,
              deliveryStatus: {
                update: {
                  status: 'WAITING',
                  driverName: null,
                  dispatchDate: null,
                  eta: null
                }
              },
              timeline: {
                create: {
                  action: 'Removed from Trip',
                  description: `Removed from Trip ${existingTrip.tripNumber} during trip edit by ${user.name || 'Staff'}.`,
                  performedById: user.id
                }
              }
            }
          })
        }
      }
    }

    // 2. Update existing stops or create newly added stops
    for (let idx = 0; idx < stops.length; idx++) {
      const s = stops[idx]
      const seq = idx + 1
      const existingStop = existingByOrderId.get(String(s.orderId))

      if (existingStop) {
        await tx.tripStop.update({
          where: { id: existingStop.id },
          data: {
            stopSequence: seq,
            customerAddressId: s.customerAddressId || null,
            customerName: s.customerName || existingStop.customerName,
            customerPhone: s.customerPhone || null,
            addressLine: s.addressLine || '',
            city: s.city || null,
            landmark: s.landmark || null,
            latitude: Number(s.latitude),
            longitude: Number(s.longitude)
          }
        })

        const delivStatus = existingStop.order?.deliveryStatus?.status
        if (delivStatus && delivStatus !== 'DELIVERED') {
          await tx.order.update({
            where: { id: existingStop.orderId },
            data: {
              deliveryAddress: s.addressLine || undefined,
              deliveryAddressId: s.customerAddressId || undefined,
              deliveryStatus: {
                update: {
                  driverName
                }
              }
            }
          })
        }
      } else {
        await tx.tripStop.create({
          data: {
            tripId,
            orderId: s.orderId,
            stopSequence: seq,
            customerAddressId: s.customerAddressId || null,
            customerName: s.customerName || 'Customer',
            customerPhone: s.customerPhone || null,
            addressLine: s.addressLine || '',
            city: s.city || null,
            landmark: s.landmark || null,
            latitude: Number(s.latitude),
            longitude: Number(s.longitude),
            status: 'PENDING'
          }
        })

        const ord = await tx.order.findUnique({
          where: { id: s.orderId },
          include: { billingStatus: true, packingStatus: true }
        })
        const bStatus = ord?.billingStatus?.status || 'PENDING'
        const pStatus = ord?.packingStatus?.status || 'PENDING'
        const newOverallStatus =
          bStatus === 'GENERATED' && pStatus === 'PACKED'
            ? 'READY'
            : ord?.overallStatus || 'PROCESSING'

        await tx.order.update({
          where: { id: s.orderId },
          data: {
            overallStatus: newOverallStatus,
            deliveryAddress: s.addressLine || undefined,
            deliveryAddressId: s.customerAddressId || undefined,
            deliveryStatus: {
              upsert: {
                create: { status: 'ASSIGNED', driverName },
                update: { status: 'ASSIGNED', driverName }
              }
            },
            timeline: {
              create: {
                action: 'Trip Assigned',
                description: `Added to Trip ${existingTrip.tripNumber} (Stop #${seq}) with driver ${driverName}.`,
                performedById: user.id
              }
            }
          }
        })
      }
    }

    return await tx.trip.findUnique({
      where: { id: tripId },
      include: {
        stops: {
          orderBy: { stopSequence: 'asc' },
          include: { order: true }
        }
      }
    })
  })

  const affectedOrderIds = Array.from(
    new Set([
      ...existingTrip.stops.map((s) => s.orderId),
      ...stops.map((s: any) => String(s.orderId))
    ])
  ).filter(Boolean)

  await Promise.allSettled([
    broadcastRealtimeEvent('sm_orders_realtime', 'TRIP_CHANGE', {
      type: 'TRIP_CHANGE',
      action: 'TRIP_UPDATED',
      tripId,
      tripNumber: existingTrip.tripNumber
    }),
    broadcastRealtimeEvent('sm_orders_realtime', 'ORDER_CHANGE', {
      type: 'ORDER_CHANGE',
      action: 'DELIVERY_UPDATED',
      tripId,
      orderIds: affectedOrderIds
    })
  ])

  return {
    success: true,
    trip: updatedTrip
  }
})
