import { requireAuth } from '~~/server/utils/auth'
import { prisma } from '~~/server/utils/prisma'
import { loadCustomerPins } from '~~/server/utils/customerPins'
import { buildMultiTokenPrismaOr, rankServerItems } from '~~/server/utils/search'
import { getRestrictedAdminCustomers } from '~~/server/utils/adminCustomers'

export default defineEventHandler(async (event) => {
  await requireAuth(event)
  const query = getQuery(event)
  const search = typeof query.search === 'string' ? query.search.trim() : ''
  const restricted = await getRestrictedAdminCustomers(event)
  
  const isLite = query.lite === '1' || query.lite === 'true'
  const includeInactive = query.includeInactive === 'true'
  const clientVersion = typeof query.v === 'string' ? query.v.trim() : ''

  // Lightweight 1-row version check when fetching full unfiltered customer list
  if (!search) {
    try {
      const versionSql = isLite
        ? `SELECT COALESCE((SELECT MAX("updatedAt")::text FROM customers), '') || '|' || (SELECT COUNT(*) FROM customers) AS v`
        : `SELECT COALESCE((SELECT MAX("updatedAt")::text FROM customers), '') || '|' || (SELECT COUNT(*) FROM customers) || '|' || COALESCE((SELECT MAX("updatedAt")::text FROM customer_addresses), '') || '|' || (SELECT COUNT(*) FROM orders) AS v`
      const [verRow] = await prisma.$queryRawUnsafe<Array<{ v: string }>>(versionSql)
      const restrictedSig = restricted?.ids?.length ? restricted.ids.join(',') : ''
      const catalogVersion = `${verRow?.v || ''}|${isLite ? '1' : '0'}|${includeInactive ? '1' : '0'}|${restrictedSig}`
      setHeader(event, 'X-Catalog-Version', catalogVersion)
      if (clientVersion && clientVersion === catalogVersion) {
        return { unchanged: true, version: catalogVersion }
      }
    } catch {
      // Fallback to normal query if version check fails
    }
  }

  const where: any = {}
  if (!includeInactive) {
    where.isActive = true
  }
  if (restricted && restricted.ids.length > 0) {
    where.id = { notIn: restricted.ids }
  }
  if (search) {
    const multiTokenFilter = buildMultiTokenPrismaOr(search, (token) => [
      { name: { contains: token, mode: 'insensitive' } },
      { company: { contains: token, mode: 'insensitive' } },
      { alias: { contains: token, mode: 'insensitive' } },
      { customerCode: { contains: token, mode: 'insensitive' } },
      { email: { contains: token, mode: 'insensitive' } },
      { phone: { contains: token, mode: 'insensitive' } },
      { gstNumber: { contains: token, mode: 'insensitive' } }
    ])
    if (multiTokenFilter) {
      where.AND = multiTokenFilter.AND
    }
  }

  if (isLite) {
    const liteCustomers = await prisma.customer.findMany({
      where,
      select: {
        id: true,
        name: true,
        company: true,
        alias: true,
        customerCode: true,
        email: true,
        phone: true,
        city: true,
        gstNumber: true,
        paymentTerms: true,
        privilegeTier: true,
        isPriorityClient: true,
        isBusySynced: true,
      },
      orderBy: { name: 'asc' }
    })

    if (search) {
      return rankServerItems(liteCustomers, search, {
        primary: c => c.company || c.name,
        secondary: c => c.customerCode || c.alias,
        meta: c => c.city || c.email,
        code: c => c.phone || c.gstNumber
      })
    }

    return liteCustomers
  }

  const customers = await prisma.customer.findMany({
    where,
    include: {
      customerManager: {
        select: { id: true, name: true, email: true, role: true }
      },
      addresses: {
        orderBy: { createdAt: 'asc' }
      },
      _count: {
        select: { orders: true }
      }
    },
    orderBy: { name: 'asc' }
  })

  // Load legacy file/memory pins (latitude, longitude, landmark are already fetched above)
  const pins = loadCustomerPins()

  const mapped = customers.map(c => {
    const idKey = (c.id || '').toLowerCase().trim()
    const nameKey = (c.name || '').toLowerCase().trim()
    const compKey = (c.company || '').toLowerCase().trim()

    const savedPin = (idKey ? pins[idKey] : null) || (nameKey ? pins[nameKey] : null) || (compKey ? pins[compKey] : null)

    const lat = c.latitude ?? savedPin?.lat ?? null
    const lng = c.longitude ?? savedPin?.lng ?? null
    const landmark = c.landmark ?? savedPin?.landmark ?? savedPin?.areaName ?? null

    const mappedAddresses = (c.addresses || []).map((a: any) => {
      const aKey = (a.id || '').toLowerCase().trim()
      const aSavedPin = aKey ? pins[aKey] : null
      const aLat = a.latitude ?? aSavedPin?.lat ?? (a.isDefault ? lat : null)
      const aLng = a.longitude ?? aSavedPin?.lng ?? (a.isDefault ? lng : null)
      const aLandmark = a.landmark ?? aSavedPin?.landmark ?? (a.isDefault ? landmark : null)

      return {
        ...a,
        latitude: aLat,
        longitude: aLng,
        landmark: aLandmark,
      }
    })

    return {
      ...c,
      latitude: lat,
      longitude: lng,
      landmark: landmark,
      addresses: mappedAddresses,
      orderCount: (c as any)._count?.orders ?? 0,
    }
  })

  if (search) {
    return rankServerItems(mapped, search, {
      primary: c => c.company || c.name,
      secondary: c => c.customerCode || c.alias,
      meta: c => c.city || c.email,
      code: c => c.phone || c.gstNumber
    })
  }

  return mapped
})
