import { requireRole } from '~~/server/utils/auth'
import { prisma } from '~~/server/utils/prisma'
import { broadcastRealtimeEvent } from '~~/server/utils/realtimeBroadcast'

export default defineEventHandler(async (event) => {
  const user = requireRole(event, ['ADMIN', 'SUPERVISOR', 'DELIVERY', 'SALES'])
  const tripId = getRouterParam(event, 'id')
  if (!tripId) {
    throw createError({ statusCode: 400, message: 'Missing trip ID' })
  }

  const trip = await prisma.trip.findUnique({
    where: { id: tripId },
    include: {
      stops: {
        include: {
          order: {
            include: { deliveryStatus: true }
          }
        }
      }
    }
  })

  if (!trip) {
    throw createError({ statusCode: 404, message: 'Trip not found' })
  }

  const now = new Date()

  await prisma.$transaction(async (tx) => {
    await tx.trip.update({
      where: { id: tripId },
      data: {
        status: 'COMPLETED',
        endTime: trip.endTime || now
      }
    })

    await tx.tripStop.updateMany({
      where: {
        tripId,
        status: { not: 'DELIVERED' }
      },
      data: {
        status: 'DELIVERED',
        deliveredAt: now
      }
    })

    for (const stop of trip.stops) {
      if (!stop.order) continue
      const currentDeliveryStatus = stop.order.deliveryStatus?.status
      if (currentDeliveryStatus === 'DELIVERED') continue

      await tx.order.update({
        where: { id: stop.orderId },
        data: {
          overallStatus: 'DELIVERED',
          deliveryStatus: {
            upsert: {
              create: {
                status: 'DELIVERED',
                driverName: trip.driverName,
                deliveredAt: now
              },
              update: {
                status: 'DELIVERED',
                driverName: trip.driverName,
                deliveredAt: now
              }
            }
          },
          timeline: {
            create: {
              action: 'Delivered',
              description: `Trip ${trip.tripNumber} was marked completed by ${user.name || 'Staff'}. Order marked Delivered.`,
              performedById: user.id
            }
          }
        }
      })
    }
  })

  await Promise.allSettled([
    broadcastRealtimeEvent('sm_orders_realtime', 'TRIP_CHANGE', {
      type: 'TRIP_CHANGE',
      action: 'TRIP_COMPLETED',
      tripId,
      tripNumber: trip.tripNumber
    }),
    broadcastRealtimeEvent('sm_orders_realtime', 'ORDER_CHANGE', {
      type: 'ORDER_CHANGE',
      action: 'DELIVERY_UPDATED',
      tripId,
      orderIds: trip.stops.map((s) => s.orderId).filter(Boolean)
    })
  ])

  return {
    success: true,
    tripId
  }
})
