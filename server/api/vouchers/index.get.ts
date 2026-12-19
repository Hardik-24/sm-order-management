import { requirePagePermission } from '~~/server/utils/auth'
import { prisma } from '~~/server/utils/prisma'
import { buildMultiTokenPrismaOr } from '~~/server/utils/search'
import {
  normalizeVoucherItems,
  loadCostMapsForItems,
  computeVoucherProfitability
} from '~~/server/utils/voucherProfitability'
import { getRestrictedAdminCustomers } from '~~/server/utils/adminCustomers'

export default defineEventHandler(async (event) => {
  await requirePagePermission(event, 'VOUCHERS')
  const query = getQuery(event)
  const restricted = await getRestrictedAdminCustomers(event)

  const search = typeof query.search === 'string' ? query.search.trim() : ''
  const series = typeof query.series === 'string' ? query.series.trim().toUpperCase() : 'ALL'
  const dateFrom = typeof query.dateFrom === 'string' ? query.dateFrom.trim() : ''
  const dateTo = typeof query.dateTo === 'string' ? query.dateTo.trim() : ''
  const customerCode = typeof query.customerCode === 'string' ? query.customerCode.trim() : ''

  const page = Math.max(1, parseInt(query.page as string) || 1)
  const limit = Math.min(100, Math.max(1, parseInt(query.limit as string) || 25))
  const skip = (page - 1) * limit

  const where: any = { voucherType: 9 }
  const extraAnd: any[] = []
  if (restricted && restricted.ids.length > 0) {
    const codes = Array.from(restricted.codesLower)
    if (codes.length > 0) {
      extraAnd.push({ OR: [{ customerCode: null }, { customerCode: { notIn: codes, mode: 'insensitive' } }] })
    }
    const names = Array.from(restricted.namesLower)
    if (names.length > 0) {
      extraAnd.push({ customerName: { notIn: names, mode: 'insensitive' } })
    }
  }

  if (series && series !== 'ALL') {
    where.series = series
  }

  if (customerCode) {
    where.customerCode = customerCode
  }

  if (search) {
    const multiTokenFilter = buildMultiTokenPrismaOr(search, (token) => [
      { voucherNo: { contains: token, mode: 'insensitive' } },
      { customerName: { contains: token, mode: 'insensitive' } },
      { customerCode: { contains: token, mode: 'insensitive' } },
    ])
    if (multiTokenFilter) {
      where.AND = [...extraAnd, ...(Array.isArray(multiTokenFilter.AND) ? multiTokenFilter.AND : [multiTokenFilter.AND])]
    }
  } else if (extraAnd.length > 0) {
    where.AND = extraAnd
  }

  if (dateFrom || dateTo) {
    where.voucherDate = {}
    if (dateFrom) {
      where.voucherDate.gte = new Date(dateFrom.includes('T') ? dateFrom : `${dateFrom}T00:00:00.000Z`)
    }
    if (dateTo) {
      where.voucherDate.lte = new Date(dateTo.includes('T') ? dateTo : `${dateTo}T23:59:59.999Z`)
    }
  }

  // Determine sort field and direction
  const allowedSorts = ['voucherDate', 'totalAmount', 'voucherNo', 'customerName']
  const sortBy = typeof query.sortBy === 'string' && allowedSorts.includes(query.sortBy)
    ? query.sortBy
    : 'voucherDate'
  const sortOrder = query.sortOrder === 'asc' ? 'asc' : 'desc'

  try {
    const tasks: Promise<any>[] = [
      prisma.busyVoucher.findMany({
        where,
        skip,
        take: limit,
        orderBy: [
          { [sortBy]: sortOrder },
          { id: 'desc' }
        ]
      }),
      prisma.busyVoucher.count({ where }),
      prisma.busyVoucher.aggregate({
        where,
        _sum: {
          totalAmount: true,
          taxableAmount: true,
          taxAmount: true,
          cgstAmount: true,
          sgstAmount: true,
          igstAmount: true,
          grossProfit: true
        }
      }),
      prisma.systemSetting.findUnique({
        where: { key: 'last_synced' }
      })
    ]

    const results = await Promise.all(tasks)
    const vouchers = results[0]
    const total = results[1]
    const summary = results[2]
    const lastSyncedSetting = results[3]

    const totalTaxable = Number(summary._sum.taxableAmount || 0)
    let totalGrossProfit = Number(summary._sum.grossProfit || 0)

    // Self-heal any matching sales vouchers whose grossProfit is still 0 after Busy sync
    const zeroWhere = {
      AND: [
        where,
        { taxableAmount: { gt: 0 } },
        { OR: [{ grossProfit: 0 }, { grossProfit: null }] }
      ]
    }
    const zeroVouchers = await prisma.busyVoucher.findMany({
      where: zeroWhere,
      take: 60,
      orderBy: { voucherDate: 'desc' },
      select: { id: true, taxAmount: true, items: true }
    })

    const healedMap = new Map<string, { grossProfit: number; marginPercent: number }>()
    if (zeroVouchers.length > 0) {
      const allNames: string[] = []
      const allSkus: string[] = []
      const normalizedByVoucher = zeroVouchers.map((zv) => {
        const items = normalizeVoucherItems(zv.items)
        for (const it of items) {
          if (it.name) allNames.push(it.name)
          if (it.sku) allSkus.push(it.sku)
        }
        return { zv, items }
      })

      if (allNames.length > 0 || allSkus.length > 0) {
        const { prodMap, purMap } = await loadCostMapsForItems(allNames, allSkus)
        const updates: Promise<any>[] = []

        for (const { zv, items } of normalizedByVoucher) {
          if (items.length === 0) continue
          const { profitability } = computeVoucherProfitability(zv, items, prodMap, purMap)
          if (profitability.hasCostData) {
            healedMap.set(zv.id, {
              grossProfit: profitability.grossProfit,
              marginPercent: profitability.marginPercent
            })
            totalGrossProfit += profitability.grossProfit
            updates.push(
              prisma.busyVoucher.update({
                where: { id: zv.id },
                data: {
                  grossProfit: profitability.grossProfit,
                  marginPercent: profitability.marginPercent
                }
              }).catch(() => {})
            )
          }
        }

        if (updates.length > 0) {
          await Promise.all(updates)
        }
      }
    }

    totalGrossProfit = Math.round(totalGrossProfit * 100) / 100
    const overallMargin = totalTaxable > 0 ? Math.round(((totalGrossProfit / totalTaxable) * 100) * 100) / 100 : 0

    const stats = {
      totalCount: total,
      totalAmount: Number(summary._sum.totalAmount || 0),
      totalTaxable,
      totalTax: Number(summary._sum.taxAmount || 0),
      totalCgst: Number(summary._sum.cgstAmount || 0),
      totalSgst: Number(summary._sum.sgstAmount || 0),
      totalIgst: Number(summary._sum.igstAmount || 0),
      totalGrossProfit,
      marginPercent: overallMargin
    }

    const normalizedVouchers = vouchers.map((v: any) => {
      const healed = healedMap.get(v.id)
      const items = normalizeVoucherItems(v.items)
      return {
        ...v,
        grossProfit: healed ? healed.grossProfit : v.grossProfit,
        marginPercent: healed ? healed.marginPercent : v.marginPercent,
        items,
        itemCount: items.length
      }
    })

    return {
      success: true,
      vouchers: normalizedVouchers,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      },
      summary: {
        totalAmount: Number(summary._sum.totalAmount || 0),
        taxableAmount: Number(summary._sum.taxableAmount || 0),
        taxAmount: Number(summary._sum.taxAmount || 0),
        cgstAmount: Number(summary._sum.cgstAmount || 0),
        sgstAmount: Number(summary._sum.sgstAmount || 0),
        igstAmount: Number(summary._sum.igstAmount || 0),
        grossProfit: totalGrossProfit,
        marginPercent: overallMargin,
        totalCount: total
      },
      stats,
      lastSynced: lastSyncedSetting?.value || null
    }
  } catch (err: any) {
    console.error('Error fetching vouchers:', err)
    throw createError({
      statusCode: 500,
      statusMessage: err.message || 'Failed to fetch vouchers'
    })
  }
})
