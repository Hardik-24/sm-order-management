import { defineEventHandler, getQuery } from 'h3'
import { requireRole } from '~~/server/utils/auth'
import { prisma } from '~~/server/utils/prisma'

const cleanAddress = (raw: string) =>
  raw
    .replace(/,\s*,+/g, ',')
    .replace(/\s+,/g, ',')
    .replace(/,+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()

export default defineEventHandler(async (event) => {
  await requireRole(event, ['ADMIN'])

  const query = getQuery(event)
  const search = typeof query.search === 'string' ? query.search.trim().toLowerCase() : ''

  const [busySuppSetting, purchaseAggs, recentPurchaseRows] = await Promise.all([
    prisma.systemSetting.findUnique({ where: { key: 'busy_suppliers_data' } }),
    prisma.busyPurchase.groupBy({
      by: ['supplierName'],
      _count: { id: true },
      _sum: { totalAmount: true },
      _max: { voucherDate: true }
    }),
    prisma.busyPurchase.findMany({
      select: {
        id: true,
        voucherNo: true,
        supplierInvoiceNo: true,
        voucherDate: true,
        supplierName: true,
        totalAmount: true,
        itemCount: true
      },
      orderBy: { voucherDate: 'desc' }
    })
  ])

  const busyPurchaseMap = new Map<string, { rawName: string; invoiceCount: number; busyTotal: number; lastBillDate: Date | null }>()
  for (const agg of purchaseAggs) {
    const rawName = (agg.supplierName || '').trim()
    if (!rawName) continue
    busyPurchaseMap.set(rawName.toLowerCase(), {
      rawName,
      invoiceCount: agg._count.id || 0,
      busyTotal: Number(agg._sum.totalAmount || 0),
      lastBillDate: agg._max.voucherDate || null
    })
  }

  const recentBySupplier = new Map<string, any[]>()
  for (const row of recentPurchaseRows) {
    const key = (row.supplierName || '').trim().toLowerCase()
    if (!key) continue
    const list = recentBySupplier.get(key) || []
    if (list.length < 15) {
      list.push({
        id: row.id,
        voucherNo: row.voucherNo,
        supplierInvoiceNo: row.supplierInvoiceNo || '',
        voucherDate: row.voucherDate,
        totalAmount: Number(row.totalAmount || 0),
        itemCount: row.itemCount || 0
      })
      recentBySupplier.set(key, list)
    }
  }

  let busyMasterSuppliers: any[] = []
  if (busySuppSetting?.value) {
    try {
      const parsed = JSON.parse(busySuppSetting.value)
      if (Array.isArray(parsed?.suppliers)) {
        busyMasterSuppliers = parsed.suppliers
      }
    } catch {}
  }

  const seenLower = new Set<string>()
  let suppliers = busyMasterSuppliers.map((bs: any, idx: number) => {
    const name = String(bs.name || '').trim()
    const lower = name.toLowerCase()
    seenLower.add(lower)

    const busyInfo = busyPurchaseMap.get(lower)
    const rawAddr = String(bs.address || '')
    const city = String(bs.city || '').trim()
    const addrWithCity = rawAddr
      ? (city && !rawAddr.toLowerCase().includes(city.toLowerCase()) ? `${rawAddr}, ${city}` : rawAddr)
      : city

    return {
      id: bs.supplierCode || `sup_${idx}_${lower.replace(/[^a-z0-9]+/g, '_').slice(0, 24)}`,
      name,
      busySupplierName: name,
      parent: bs.parentGroup || 'Sundry Creditors',
      phone: String(bs.phone || '').trim(),
      email: String(bs.email || '').trim(),
      gstin: String(bs.gstin || '').trim(),
      city,
      pincode: String(bs.pincode || '').trim(),
      address: cleanAddress(addrWithCity),
      busyInvoiceCount: busyInfo?.invoiceCount || 0,
      busyTotalSpend: busyInfo?.busyTotal || 0,
      lastBillDate: busyInfo?.lastBillDate || null,
      recentPurchases: recentBySupplier.get(lower) || []
    }
  })

  // Include any BUSY purchase voucher suppliers not in Sundry Creditors master
  for (const [lower, busyInfo] of busyPurchaseMap.entries()) {
    if (seenLower.has(lower)) continue
    suppliers.push({
      id: `sup_vch_${lower.replace(/[^a-z0-9]+/g, '_').slice(0, 24)}`,
      name: busyInfo.rawName,
      busySupplierName: busyInfo.rawName,
      parent: 'Purchase Account',
      phone: '',
      email: '',
      gstin: '',
      city: '',
      pincode: '',
      address: '',
      busyInvoiceCount: busyInfo.invoiceCount,
      busyTotalSpend: busyInfo.busyTotal,
      lastBillDate: busyInfo.lastBillDate,
      recentPurchases: recentBySupplier.get(lower) || []
    })
  }

  if (search) {
    suppliers = suppliers.filter(s =>
      s.name.toLowerCase().includes(search) ||
      s.phone.toLowerCase().includes(search) ||
      s.gstin.toLowerCase().includes(search) ||
      s.city.toLowerCase().includes(search) ||
      s.address.toLowerCase().includes(search) ||
      s.parent.toLowerCase().includes(search)
    )
  }

  suppliers.sort((a, b) => (b.busyTotalSpend - a.busyTotalSpend) || a.name.localeCompare(b.name))

  return {
    success: true,
    suppliers,
    total: suppliers.length
  }
})
