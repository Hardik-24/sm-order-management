import { requireAuth } from '~~/server/utils/auth'
import { prisma } from '~~/server/utils/prisma'
import { buildMultiTokenPrismaOr, rankServerItems } from '~~/server/utils/search'

export default defineEventHandler(async (event) => {
  await requireAuth(event)
  const query = getQuery(event)
  const categoryId = query.categoryId as string
  const search = typeof query.search === 'string' ? query.search.trim() : ''
  
  const includeNonTrade = query.includeNonTrade === 'true'
  const isLite = query.lite === '1' || query.lite === 'true'
  const clientVersion = typeof query.v === 'string' ? query.v.trim() : ''
  let catalogVersion = ''

  // Lightweight 1-row version check when fetching full unfiltered catalog
  if (!search && !categoryId) {
    try {
      const [verRow] = await prisma.$queryRawUnsafe<Array<{ v: string }>>(
        `SELECT COALESCE((SELECT MAX("updatedAt")::text FROM products), '') || '|' || (SELECT COUNT(*) FROM products) || '|' || COALESCE((SELECT MAX("updatedAt")::text FROM categories), '') AS v`
      )
      catalogVersion = `${verRow?.v || ''}|${includeNonTrade ? '1' : '0'}|${isLite ? '1' : '0'}`
      setHeader(event, 'X-Catalog-Version', catalogVersion)
      if (clientVersion && clientVersion === catalogVersion) {
        return { unchanged: true, version: catalogVersion }
      }
    } catch {
      // Fallback to normal query if version check fails
    }
  }

  const where: any = {}
  if (categoryId) where.categoryId = categoryId

  // Exclude non-trade internal categories (vehicles, expenses, showroom displays) from standard trade catalog
  if (!includeNonTrade && !categoryId) {
    const nonTradeCategories = ['GENERAL', 'Services', 'DISPLAY SHOWROOM', 'MACHINE']
    if (!where.AND) where.AND = []
    where.AND.push({
      category: {
        name: { notIn: nonTradeCategories }
      }
    })
  }
  
  if (search) {
    const multiTokenFilter = buildMultiTokenPrismaOr(search, (token) => [
      { name: { contains: token, mode: 'insensitive' } },
      { sku: { contains: token, mode: 'insensitive' } },
      { category: { name: { contains: token, mode: 'insensitive' } } },
      { category: { parent: { name: { contains: token, mode: 'insensitive' } } } },
      { category: { parent: { parent: { name: { contains: token, mode: 'insensitive' } } } } },
      ...(token.length >= 4 ? [{ hsnCode: { contains: token, mode: 'insensitive' } }] : [{ hsnCode: { startsWith: token, mode: 'insensitive' } }])
    ])
    if (multiTokenFilter) {
      where.AND = multiTokenFilter.AND
    }
  }

  const products = await prisma.product.findMany({
    where,
    ...(isLite
      ? {
          select: {
            id: true,
            name: true,
            sku: true,
            unit: true,
            price: true,
            taxRate: true,
            stock: true,
            hsnCode: true,
            isActive: true,
            isBusySynced: true,
            categoryId: true,
            category: {
              select: {
                id: true,
                name: true,
                parent: {
                  select: {
                    id: true,
                    name: true,
                    parent: {
                      select: { id: true, name: true }
                    }
                  }
                }
              }
            }
          }
        }
      : {
          include: {
            category: {
              select: {
                id: true,
                name: true,
                parent: {
                  select: {
                    id: true,
                    name: true,
                    parent: {
                      select: { id: true, name: true }
                    }
                  }
                }
              }
            }
          }
        }),
    orderBy: { name: 'asc' }
  })

  if (search) {
    return rankServerItems(products, search, {
      primary: p => p.name,
      secondary: p => p.sku,
      meta: (p: any) => [p.category?.name, p.category?.parent?.name, p.category?.parent?.parent?.name].filter(Boolean),
      code: p => p.hsnCode
    })
  }

  return products
})
