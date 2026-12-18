import { Prisma } from '@prisma/client'
import { prisma } from '~~/server/utils/prisma'

export interface ProductCostInfo {
  cost: number
  price: number
  unit?: string
}

export interface PurchaseRateInfo {
  rate: number
  voucherNo: string
}

export function isFreightItem(name?: string | null, sku?: string | null, hsn?: string | null): boolean {
  const n = (name || '').toLowerCase()
  const s = (sku || '').toLowerCase()
  const h = (hsn || '').trim()
  return (
    n.includes('freight') ||
    n.includes('transport') ||
    n.includes('cartage') ||
    n.includes('shipping') ||
    s.includes('freight') ||
    s.includes('transport') ||
    h === '996511'
  )
}

function isSheetOrPanel(name: string): boolean {
  const n = (name || '').toLowerCase()
  return (
    n.includes('ply') || n.includes('relw') || n.includes('mdf') || n.includes('mdp') ||
    n.includes('laminate') || n.includes('pvc') || n.includes('door') || n.includes('acrylic') ||
    n.includes('charcoal') || n.includes('louver') || n.includes('wig') || n.includes('board') ||
    n.includes('veneer') || n.includes('sheet')
  )
}

function isSmallHardware(name: string): boolean {
  const n = (name || '').toLowerCase()
  return n.includes('screw') || n.includes('nail') || n.includes('fastener') || n.includes('washer') || n.includes('rivet')
}

export function normalizeVoucherItems(rawItems: unknown): any[] {
  let items = rawItems
  if (!Array.isArray(items)) {
    items = items && typeof items === 'object' ? [items] : []
  }
  return (items as any[]).filter((it) => it && typeof it === 'object' && Object.keys(it).length > 0 && it.name)
}

/**
 * Batch-fetches Item Master cost prices and latest Purchase rates for a list of item names/SKUs.
 */
export async function loadCostMapsForItems(namesInput: string[], skusInput: string[]) {
  const names = Array.from(new Set(namesInput.map((n) => String(n || '').trim()).filter(Boolean)))
  const skus = Array.from(new Set(skusInput.map((s) => String(s || '').trim()).filter(Boolean)))

  const prodMap = new Map<string, ProductCostInfo>()
  if (names.length > 0 || skus.length > 0) {
    try {
      const matchingProds = await prisma.product.findMany({
        where: {
          OR: [
            ...(names.length > 0 ? [{ name: { in: names, mode: 'insensitive' as const } }] : []),
            ...(skus.length > 0 ? [{ sku: { in: skus, mode: 'insensitive' as const } }] : [])
          ]
        },
        select: { name: true, sku: true, costPrice: true, price: true, unit: true }
      })
      for (const p of matchingProds) {
        if (p.costPrice && Number(p.costPrice) > 0) {
          const prodData: ProductCostInfo = {
            cost: Number(p.costPrice),
            price: Number(p.price || 0),
            unit: p.unit || ''
          }
          if (p.name) prodMap.set(p.name.toLowerCase().trim(), prodData)
          if (p.sku) prodMap.set(p.sku.toLowerCase().trim(), prodData)
        }
      }
    } catch (prodErr) {
      console.error('Error fetching matching products for cost lookup:', prodErr)
    }
  }

  const purMap = new Map<string, PurchaseRateInfo>()
  const lowerNames = Array.from(new Set(names.map((n) => n.toLowerCase())))
  if (lowerNames.length > 0) {
    try {
      const rawPurchases = await prisma.$queryRaw<any[]>`
        SELECT DISTINCT ON (LOWER(TRIM(item->>'name')))
          LOWER(TRIM(item->>'name')) as item_name,
          COALESCE((item->>'rate')::numeric, 0) as "purchaseRate",
          p."voucherNo",
          p."voucherDate"
        FROM busy_purchases p,
             jsonb_array_elements(p.items) AS item
        WHERE LOWER(TRIM(item->>'name')) IN (${Prisma.join(lowerNames)})
        ORDER BY LOWER(TRIM(item->>'name')), p."voucherDate" DESC;
      `
      for (const r of rawPurchases) {
        if (Number(r.purchaseRate) > 0) {
          purMap.set(r.item_name, {
            rate: Number(r.purchaseRate),
            voucherNo: r.voucherNo
          })
        }
      }
    } catch (purErr) {
      console.error('Error matching purchase history for voucher items:', purErr)
    }
  }

  return { prodMap, purMap }
}

/**
 * Computes item-level and voucher-level pre-tax gross profit & margin using shared OMS rules.
 */
export function computeVoucherProfitability(
  voucher: { taxAmount?: any },
  items: any[],
  prodMap: Map<string, ProductCostInfo>,
  purMap: Map<string, PurchaseRateInfo>
) {
  let totalSalesTaxable = 0
  let totalSalesInclusive = 0
  let totalCost = 0
  let totalTax = 0
  let totalFreightTaxable = 0
  let totalFreightTax = 0
  let totalFreightInclusive = 0
  let resolvedCount = 0

  const enrichedItems = items.map((item: any) => {
    const isFreight = isFreightItem(item.name, item.sku, item.hsn)
    const qty = Number(item.qty) || 0
    const rate = Number(item.rate) || 0
    const itemTotal = Number(item.amount) || (qty * rate)

    const taxRate = Number(item.taxRate) > 0 ? Number(item.taxRate) : (Number(voucher.taxAmount) > 0 ? 18 : 0)
    const isTaxInclusive =
      item.isTaxInclusive !== false && (Number(voucher.taxAmount) > 0 || item.isTaxInclusive === true)

    const lineTaxable =
      isTaxInclusive && taxRate > 0
        ? Math.round((itemTotal / (1 + taxRate / 100)) * 100) / 100
        : (Number(item.taxableAmount) || itemTotal)
    const lineTax = Math.round((itemTotal - lineTaxable) * 100) / 100

    if (isFreight) {
      totalFreightTaxable += lineTaxable
      totalFreightTax += lineTax
      totalFreightInclusive += itemTotal

      return {
        ...item,
        costPrice: null,
        costSource: 'Freight (Pass-through)',
        lineTaxable,
        lineTax,
        lineCost: null,
        lineProfit: null,
        lineMargin: null,
        isFreight: true
      }
    }

    const normName = (item.name || '').toLowerCase().trim()
    const normSku = (item.sku || '').toLowerCase().trim()

    const purMatch = purMap.get(normName) || (normSku ? purMap.get(normSku) : undefined)
    const prodInfo = prodMap.get(normName) || (normSku ? prodMap.get(normSku) : undefined)
    const prodCost = prodInfo?.cost

    let costPrice: number | null = null
    let costSource: string | null = null

    if (purMatch && purMatch.rate > 0) {
      costPrice = purMatch.rate
      costSource = `Purchase #${purMatch.voucherNo}`
    } else if (prodCost && prodCost > 0) {
      costPrice = prodCost
      costSource = 'Item Master'
    }

    let lineCost: number | null = null
    let lineProfit: number | null = null
    let lineMargin: number | null = null

    if (costPrice !== null && costPrice > 0) {
      if (rate > 0 && costPrice / rate > 3) {
        if (isSheetOrPanel(item.name) || (prodInfo && prodInfo.price > 100)) {
          // Never scale sheet goods or high-value items
        } else if (isSmallHardware(item.name)) {
          if (costPrice / rate > 500) {
            costPrice = Math.round((costPrice / 1000) * 100) / 100
          } else if (costPrice / rate > 50) {
            costPrice = Math.round((costPrice / 100) * 100) / 100
          } else {
            costPrice = null
          }
        } else if (costPrice / rate > 50) {
          costPrice = null
        }
      }
    }

    if (costPrice !== null && costPrice > 0) {
      lineCost = Math.round(qty * costPrice * 100) / 100
      lineProfit = Math.round((lineTaxable - lineCost) * 100) / 100
      lineMargin = lineTaxable > 0 ? Math.round(((lineProfit / lineTaxable) * 100) * 100) / 100 : 0

      totalSalesTaxable += lineTaxable
      totalSalesInclusive += itemTotal
      totalCost += lineCost
      totalTax += lineTax
      resolvedCount++
    }

    return {
      ...item,
      costPrice,
      costSource,
      lineTaxable,
      lineTax,
      lineCost,
      lineProfit,
      lineMargin,
      isFreight: false
    }
  })

  const grossProfit = Math.round((totalSalesTaxable - totalCost) * 100) / 100
  const rawMargin = totalSalesTaxable > 0 ? Math.round(((grossProfit / totalSalesTaxable) * 100) * 100) / 100 : 0
  const marginPercent = Math.min(999.99, Math.max(-999.99, rawMargin))

  const productItemsCount = items.filter((it: any) => !isFreightItem(it.name, it.sku, it.hsn)).length

  const profitability = {
    totalSales: Math.round(totalSalesTaxable * 100) / 100,
    totalSalesInclusive: Math.round(totalSalesInclusive * 100) / 100,
    totalCost: Math.round(totalCost * 100) / 100,
    totalTax: Math.round(totalTax * 100) / 100,
    freightTaxable: Math.round(totalFreightTaxable * 100) / 100,
    freightTax: Math.round(totalFreightTax * 100) / 100,
    freightInclusive: Math.round(totalFreightInclusive * 100) / 100,
    grossProfit,
    marginPercent,
    resolvedCount,
    totalCount: productItemsCount,
    hasCostData: resolvedCount > 0
  }

  return { enrichedItems, profitability }
}
