import { defineEventHandler, getQuery } from 'h3'
import { requireActionPermission } from '~~/server/utils/auth'
import { prisma } from '~~/server/utils/prisma'
import fs from 'fs'
import path from 'path'

export interface FormattedTallyEntry {
  ledgerName: string
  amount: number
  isDeemedPositive: boolean
  type: 'DEBTOR' | 'CREDITOR' | 'SALES' | 'PURCHASE' | 'TAX' | 'ROUNDOFF'
}

export interface PreparedVoucherItem {
  id: string
  voucherNo: string
  supplierInvoiceNo?: string
  voucherType: 'Sales' | 'Purchase'
  voucherDate: string // YYYYMMDD
  displayDate: string // DD-MM-YYYY
  series: string
  customerName: string // Customer for sales, Supplier for purchase
  reference?: string // Supplier invoice no for purchase, or reference
  tallyReference?: string // Matched Tally reference number if live in Tally
  totalAmount: number
  taxableAmount: number
  cgstAmount: number
  sgstAmount: number
  igstAmount: number
  roundOffAmount: number
  itemCount: number
  items: any[]
  isPosted: boolean
  isVerifiedInTally: boolean
  isJustPosted: boolean
  isManualPosted?: boolean
  postStatus: 'verified' | 'just_posted' | 'manual' | 'unposted'
  postedAt?: string
  isMapped: boolean
  mappedTallyParty?: string
  suggestedTallyParty?: string
  defaultTallyEntries: FormattedTallyEntry[]
  narration: string
}

export default defineEventHandler(async (event) => {
  await requireActionPermission(event, 'canPostBusyToTally')
  const query = getQuery(event)
  const search = ((query.search as string) || '').trim().toLowerCase()
  const filterType = ((query.type as string) || (query.series as string) || 'sales').trim().toLowerCase() // 'sales' | 'purchase' | 'all'
  const status = ((query.status as string) || 'all').trim().toLowerCase() // all | unposted | posted
  const limit = parseInt((query.limit as string) || '200', 10)

  // 1. Fetch party mappings, manual posted settings, and Tally sync data
  const [mapSetting, postedSetting, receivablesSetting, payablesSetting, masterLedgersSetting] = await Promise.all([
    prisma.systemSetting.findUnique({ where: { key: 'BUSY_TALLY_PARTY_MAPPINGS' } }),
    prisma.systemSetting.findUnique({ where: { key: 'BUSY_TALLY_POSTED_VOUCHERS' } }),
    prisma.systemSetting.findUnique({ where: { key: 'tally_receivables_data' } }),
    prisma.systemSetting.findUnique({ where: { key: 'tally_payables_data' } }),
    prisma.systemSetting.findUnique({ where: { key: 'tally_master_ledgers' } }),
  ])

  const partyMappings: Record<string, string> = mapSetting?.value ? JSON.parse(mapSetting.value) : {}
  const postedVouchers: Record<string, { postedAt: string; tallyVchNo?: string }> = postedSetting?.value ? JSON.parse(postedSetting.value) : {}

  function parseTallyDateToYmd(tallyDateStr: string): string {
    if (!tallyDateStr) return ''
    const clean = tallyDateStr.trim()
    if (/^\d{8}$/.test(clean)) return clean
    const parts = clean.split(/[-/\s]/)
    if (parts.length === 3) {
      let day = parts[0].padStart(2, '0')
      let month = parts[1]
      let year = parts[2]
      if (year.length === 2) year = '20' + year
      const monthMap: Record<string, string> = {
        jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
        jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12'
      }
      const mLower = month.toLowerCase().slice(0, 3)
      month = monthMap[mLower] || month.padStart(2, '0')
      return `${year}${month}${day}`
    }
    return clean.replace(/[^0-9]/g, '')
  }

  // Parse Tally synced sales vouchers
  const tallySalesSet = new Set<string>()
  const allTallySalesVouchers: Array<{ date: string; voucherNo: string; ref: string; party: string; amount: number }> = []
  const allTallyDebtors: string[] = []
  if (receivablesSetting?.value) {
    try {
      const rec = JSON.parse(receivablesSetting.value)
      if (Array.isArray(rec.vouchers)) {
        for (const tv of rec.vouchers) {
          if (tv.voucherNo) tallySalesSet.add(tv.voucherNo.trim().toUpperCase())
          if (tv.ref) tallySalesSet.add(tv.ref.trim().toUpperCase())
          allTallySalesVouchers.push({
            date: parseTallyDateToYmd(tv.date),
            voucherNo: (tv.voucherNo || '').trim().toUpperCase(),
            ref: (tv.ref || '').trim().toUpperCase(),
            party: tv.party || '',
            amount: Math.abs(Number(tv.amount) || 0)
          })
        }
      }
      if (Array.isArray(rec.parties)) {
        for (const p of rec.parties) {
          if (p.party) allTallyDebtors.push(p.party.trim())

          // Extract ONLY actual sales transactions from current financial year (exclude old multi-year bills)
          if (Array.isArray(p.transactions)) {
            for (const tx of p.transactions) {
              const num = (tx.vchNo || '').trim().toUpperCase()
              const isSales = (tx.vchType || '').toLowerCase().includes('sales') || !tx.vchType
              if (num && isSales) {
                tallySalesSet.add(num)
                allTallySalesVouchers.push({
                  date: parseTallyDateToYmd(tx.date),
                  voucherNo: num,
                  ref: num,
                  party: p.party || '',
                  amount: Math.abs(Number(tx.debit || tx.amount) || 0)
                })
              }
            }
          }
        }
      }
    } catch {}
  }

  // Parse Tally synced purchase vouchers
  const tallyPurchSet = new Set<string>()
  const allTallyPurchVouchers: Array<{ date: string; voucherNo: string; ref: string; party: string; amount: number }> = []
  const allTallyCreditors: string[] = []
  if (payablesSetting?.value) {
    try {
      const pay = JSON.parse(payablesSetting.value)
      if (Array.isArray(pay.vouchers)) {
        for (const pv of pay.vouchers) {
          if (pv.voucherNo) tallyPurchSet.add(pv.voucherNo.trim().toUpperCase())
          if (pv.ref) tallyPurchSet.add(pv.ref.trim().toUpperCase())
          allTallyPurchVouchers.push({
            date: parseTallyDateToYmd(pv.date),
            voucherNo: (pv.voucherNo || '').trim().toUpperCase(),
            ref: (pv.ref || '').trim().toUpperCase(),
            party: pv.party || '',
            amount: Math.abs(Number(pv.amount) || 0)
          })
        }
      }
      if (Array.isArray(pay.parties)) {
        for (const p of pay.parties) {
          if (p.party) allTallyCreditors.push(p.party.trim())

          // Extract ONLY actual purchase transactions from current financial year (exclude old multi-year bills)
          if (Array.isArray(p.transactions)) {
            for (const tx of p.transactions) {
              const num = (tx.vchNo || '').trim().toUpperCase()
              const isPurch = (tx.vchType || '').toLowerCase().includes('purchase') || !tx.vchType
              if (num && isPurch) {
                tallyPurchSet.add(num)
                allTallyPurchVouchers.push({
                  date: parseTallyDateToYmd(tx.date),
                  voucherNo: num,
                  ref: num,
                  party: p.party || '',
                  amount: Math.abs(Number(tx.credit || tx.amount) || 0)
                })
              }
            }
          }
        }
      }
    } catch {}
  }

  // Also include all master debtors & creditors if available
  if (masterLedgersSetting?.value) {
    try {
      const master = JSON.parse(masterLedgersSetting.value)
      if (Array.isArray(master.debtors)) {
        for (const d of master.debtors) {
          const trimmed = d.trim()
          if (!allTallyDebtors.includes(trimmed)) allTallyDebtors.push(trimmed)
        }
      }
      if (Array.isArray(master.creditors)) {
        for (const c of master.creditors) {
          const trimmed = c.trim()
          if (!allTallyCreditors.includes(trimmed)) allTallyCreditors.push(trimmed)
        }
      }
    } catch {}
  }

  // Smart party normalization for robust matching
  function cleanParty(name: string): string {
    return (name || '')
      .toLowerCase()
      .replace(/\b(cr|dr|pvt|ltd|private|limited|llp|inc|co|company|enterprises|agency|agencies)\b/gi, '')
      .replace(/[^a-z0-9]/g, '')
  }

  function isSmartPartyMatch(p1: string, p2: string): boolean {
    if (!p1 || !p2) return false
    const c1 = cleanParty(p1)
    const c2 = cleanParty(p2)
    if (!c1 || !c2) return false
    if (c1 === c2) return true
    if (c1.length >= 4 && c2.length >= 4 && (c1.includes(c2) || c2.includes(c1))) return true
    return false
  }

  // Helper for fuzzy match
  function findBestMatch(busyName: string, candidates: string[]): string | undefined {
    const clean = busyName.toLowerCase().replace(/[^a-z0-9]/g, '')
    // Exact match (case insensitive)
    const exact = candidates.find(t => t.toLowerCase() === busyName.toLowerCase())
    if (exact) return exact

    // Substring or token match
    const tokens = busyName.toLowerCase().split(/\s+/).filter(t => t.length > 2)
    let bestCandidate: string | undefined
    let maxMatches = 0

    for (const td of candidates) {
      const tdLower = td.toLowerCase()
      let count = 0
      for (const token of tokens) {
        if (tdLower.includes(token)) count++
      }
      if (count > maxMatches) {
        maxMatches = count
        bestCandidate = td
      }
    }

    return maxMatches >= 1 ? bestCandidate : undefined
  }

  const result: PreparedVoucherItem[] = []

  // 2. Fetch Sales Vouchers if requested
  const shouldFetchSales = filterType === 'sales' || filterType === 'all' || filterType === 'smg' || filterType === 'retail'
  let rawSales: any[] = []
  if (shouldFetchSales) {
    try {
      rawSales = await prisma.busyVoucher.findMany({
        orderBy: { voucherDate: 'desc' },
        take: 500,
      })
    } catch (_) {}

    // Fallback if DB has 0 sales vouchers
    if (!rawSales || rawSales.length === 0) {
      try {
        const payloadPath = path.resolve(process.cwd(), 'busy_sync_payload.json')
        if (fs.existsSync(payloadPath)) {
          let text = fs.readFileSync(payloadPath, 'utf8')
          if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1)
          const parsed = JSON.parse(text)
          if (Array.isArray(parsed.vouchers)) {
            rawSales = parsed.vouchers.slice(0, 500)
          }
        }
      } catch (_) {}
    }

    for (const v of rawSales) {
      const vchNo = (v.voucherNo || '').trim()
      const normNo = vchNo.toUpperCase()
      const customer = (v.customerName || '').trim()
      const vDateStr = v.voucherDate ? new Date(v.voucherDate).toISOString() : new Date().toISOString()
      const d = new Date(vDateStr)
      const yyyy = d.getFullYear()
      const mm = String(d.getMonth() + 1).padStart(2, '0')
      const dd = String(d.getDate()).padStart(2, '0')
      const tallyDate = `${yyyy}${mm}${dd}`
      const displayDate = `${dd}-${mm}-${yyyy}`

      const vSeries = (v.series || (v.voucherType === 2 ? 'RETAIL' : 'SMG')).toUpperCase()

      // Search filtering
      if (search) {
        const matchesSearch = vchNo.toLowerCase().includes(search) || customer.toLowerCase().includes(search)
        if (!matchesSearch) continue
      }

      const mappedTallyParty = partyMappings[customer]
      const suggestedTallyParty = mappedTallyParty || findBestMatch(customer, allTallyDebtors) || customer
      const totalAmt = Number(v.totalAmount) || 0

      const postedInfo = postedVouchers[vchNo]
      const isManuallyUnmarked = Boolean(postedInfo?.unmarked)

      // Two-Tier Synchronized Check: Live Tally Register vs Just Posted from OMS
      let isVerifiedInTally = tallySalesSet.has(normNo)
      let matchedTallyRef = ''
      if (!isVerifiedInTally && allTallySalesVouchers.length > 0) {
        const found = allTallySalesVouchers.find(tv => 
          tv.date === tallyDate &&
          Math.abs(tv.amount - totalAmt) < 1.0 &&
          (isSmartPartyMatch(tv.party, customer) || (mappedTallyParty && isSmartPartyMatch(tv.party, mappedTallyParty)) || (suggestedTallyParty && isSmartPartyMatch(tv.party, suggestedTallyParty)))
        )
        if (found) {
          isVerifiedInTally = true
          matchedTallyRef = found.ref || found.voucherNo || ''
        }
      }

      const isManualPosted = !isManuallyUnmarked && Boolean(postedInfo?.manual)
      const isJustPosted = !isManuallyUnmarked && Boolean(postedInfo && !postedInfo.unmarked)
      const isPosted = isVerifiedInTally || isJustPosted
      const postStatus: 'verified' | 'just_posted' | 'manual' | 'unposted' = isVerifiedInTally
        ? 'verified'
        : (isManualPosted ? 'manual' : (isJustPosted ? 'just_posted' : 'unposted'))

      // Status filtering
      if (status === 'unposted' && isPosted) continue
      if (status === 'posted' && !isPosted) continue
      const taxableAmt = Number(v.taxableAmount) || 0
      const cgstAmt = Number(v.cgstAmount) || 0
      const sgstAmt = Number(v.sgstAmount) || 0
      const igstAmt = Number(v.igstAmount) || 0

      const computedSum = taxableAmt + cgstAmt + sgstAmt + igstAmt
      const roundOff = Math.round((totalAmt - computedSum) * 100) / 100

      const items = typeof v.items === 'string' ? JSON.parse(v.items) : (Array.isArray(v.items) ? v.items : [])

      // Construct default entries for Sales
      const defaultEntries: FormattedTallyEntry[] = []

      // 1. Debtor Debit
      defaultEntries.push({
        ledgerName: mappedTallyParty || suggestedTallyParty,
        amount: -Math.abs(totalAmt),
        isDeemedPositive: true,
        type: 'DEBTOR'
      })

      // 2. Group items by tax rate or default to 18% (with per-item sanity check against item.amount)
      const rateGroups = new Map<number, { taxable: number; cgst: number; sgst: number; igst: number }>()
      if (items.length > 0) {
        for (const item of items) {
          const rate = Number(item.taxRate) || (igstAmt > 0 ? 18 : (cgstAmt > 0 ? 18 : 18))
          const existing = rateGroups.get(rate) || { taxable: 0, cgst: 0, sgst: 0, igst: 0 }

          const itemAmt = Number(item.amount) || 0
          let itemTaxable = Number(item.taxableAmount ?? item.amount ?? 0)
          let itemCgst = Number(item.cgstAmount) || 0
          let itemSgst = Number(item.sgstAmount) || 0
          let itemIgst = Number(item.igstAmount) || 0

          // Guard: if BUSY sync duplicated/corrupted an item's tax breakdown so (taxable + tax) != amount,
          // re-derive the line's taxable & tax cleanly from item.amount and item.taxRate.
          const itemLineTax = itemCgst + itemSgst + itemIgst
          if (itemAmt > 0 && Math.abs((itemTaxable + itemLineTax) - itemAmt) > 1.0) {
            const isInc = item.isTaxInclusive !== false
            itemTaxable = isInc && rate > 0
              ? Math.round((itemAmt / (1 + rate / 100)) * 100) / 100
              : itemAmt
            const rederivedTax = Math.round((itemAmt - itemTaxable) * 100) / 100
            if (igstAmt > 0 || itemIgst > 0) {
              itemIgst = rederivedTax
              itemCgst = 0
              itemSgst = 0
            } else {
              itemCgst = Math.round((rederivedTax / 2) * 100) / 100
              itemSgst = Math.round((rederivedTax - itemCgst) * 100) / 100
              itemIgst = 0
            }
          }

          existing.taxable += itemTaxable
          existing.cgst += itemCgst
          existing.sgst += itemSgst
          existing.igst += itemIgst
          rateGroups.set(rate, existing)
        }
      }

      if (rateGroups.size === 1 && taxableAmt > 0) {
        // Single tax-rate invoice: use exact voucher header totals so Sales + GST + RoundOff === Grand Total
        const singleRate = Array.from(rateGroups.keys())[0]!
        const singleGroup = rateGroups.get(singleRate)!
        const isInterstate = igstAmt > 0 || singleGroup.igst > 0
        const salesLedger = isInterstate ? `Sales IGST@${singleRate}%` : `Sales GST@${singleRate}%`

        defaultEntries.push({
          ledgerName: salesLedger,
          amount: Math.round(taxableAmt * 100) / 100,
          isDeemedPositive: false,
          type: 'SALES'
        })

        if (isInterstate) {
          defaultEntries.push({
            ledgerName: `Output IGST@${singleRate}%`,
            amount: Math.round(igstAmt * 100) / 100,
            isDeemedPositive: false,
            type: 'TAX'
          })
        } else {
          const halfRate = singleRate / 2
          defaultEntries.push({
            ledgerName: `Output CGST@${halfRate}%`,
            amount: Math.round(cgstAmt * 100) / 100,
            isDeemedPositive: false,
            type: 'TAX'
          })
          defaultEntries.push({
            ledgerName: `Output SGST@${halfRate}%`,
            amount: Math.round(sgstAmt * 100) / 100,
            isDeemedPositive: false,
            type: 'TAX'
          })
        }
      } else if (rateGroups.size > 0) {
        for (const [rate, g] of rateGroups.entries()) {
          const isInterstate = igstAmt > 0 || g.igst > 0
          const salesLedger = isInterstate ? `Sales IGST@${rate}%` : `Sales GST@${rate}%`
          defaultEntries.push({
            ledgerName: salesLedger,
            amount: Math.round(g.taxable * 100) / 100,
            isDeemedPositive: false,
            type: 'SALES'
          })

          if (isInterstate) {
            defaultEntries.push({
              ledgerName: `Output IGST@${rate}%`,
              amount: Math.round((g.igst || (g.taxable * rate / 100)) * 100) / 100,
              isDeemedPositive: false,
              type: 'TAX'
            })
          } else {
            const halfRate = rate / 2
            const cgstVal = g.cgst > 0 ? g.cgst : (g.taxable * halfRate / 100)
            const sgstVal = g.sgst > 0 ? g.sgst : (g.taxable * halfRate / 100)
            defaultEntries.push({
              ledgerName: `Output CGST@${halfRate}%`,
              amount: Math.round(cgstVal * 100) / 100,
              isDeemedPositive: false,
              type: 'TAX'
            })
            defaultEntries.push({
              ledgerName: `Output SGST@${halfRate}%`,
              amount: Math.round(sgstVal * 100) / 100,
              isDeemedPositive: false,
              type: 'TAX'
            })
          }
        }
      } else {
        const isInterstate = igstAmt > 0
        const salesLedger = isInterstate ? 'Sales IGST@18%' : 'Sales GST@18%'
        defaultEntries.push({
          ledgerName: salesLedger,
          amount: Math.round(taxableAmt * 100) / 100,
          isDeemedPositive: false,
          type: 'SALES'
        })
        if (isInterstate) {
          defaultEntries.push({
            ledgerName: 'Output IGST@18%',
            amount: Math.round(igstAmt * 100) / 100,
            isDeemedPositive: false,
            type: 'TAX'
          })
        } else {
          defaultEntries.push({
            ledgerName: 'Output CGST@9%',
            amount: Math.round(cgstAmt * 100) / 100,
            isDeemedPositive: false,
            type: 'TAX'
          })
          defaultEntries.push({
            ledgerName: 'Output SGST@9%',
            amount: Math.round(sgstAmt * 100) / 100,
            isDeemedPositive: false,
            type: 'TAX'
          })
        }
      }

      // Round Off
      if (Math.abs(roundOff) > 0.001) {
        defaultEntries.push({
          ledgerName: 'Sales Rounding Off',
          amount: Math.round(roundOff * 100) / 100,
          isDeemedPositive: roundOff < 0,
          type: 'ROUNDOFF'
        })
      }

      result.push({
        id: v.id || vchNo,
        voucherNo: vchNo,
        voucherType: 'Sales',
        voucherDate: tallyDate,
        displayDate,
        series: vSeries,
        customerName: customer,
        reference: vchNo,
        tallyReference: matchedTallyRef || undefined,
        totalAmount: totalAmt,
        taxableAmount: taxableAmt,
        cgstAmount: cgstAmt,
        sgstAmount: sgstAmt,
        igstAmount: igstAmt,
        roundOffAmount: roundOff,
        itemCount: items.length || v.itemCount || 1,
        items,
        isPosted,
        isVerifiedInTally,
        isJustPosted,
        isManualPosted,
        postStatus,
        postedAt: postedInfo?.postedAt,
        isMapped: Boolean(mappedTallyParty),
        mappedTallyParty,
        suggestedTallyParty,
        defaultTallyEntries: defaultEntries,
        narration: `Sales to ${customer} against BUSY Inv #${vchNo}`
      })

      if (result.length >= limit) break
    }
  }

  // 3. Fetch Purchase Vouchers if requested
  const shouldFetchPurchase = filterType === 'purchase' || filterType === 'all'
  if (shouldFetchPurchase && result.length < limit) {
    let rawPurchases: any[] = []
    try {
      rawPurchases = await prisma.busyPurchase.findMany({
        orderBy: { voucherDate: 'desc' },
        take: 500,
      })
    } catch (_) {}

    // Fallback if DB has 0 purchases
    if (!rawPurchases || rawPurchases.length === 0) {
      try {
        const payloadPath = path.resolve(process.cwd(), 'busy_sync_payload.json')
        if (fs.existsSync(payloadPath)) {
          let text = fs.readFileSync(payloadPath, 'utf8')
          if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1)
          const parsed = JSON.parse(text)
          if (Array.isArray(parsed.purchases)) {
            rawPurchases = parsed.purchases.slice(0, 500)
          }
        }
      } catch (_) {}
    }

    for (const p of rawPurchases) {
      const vchNo = (p.voucherNo || '').trim()
      const normNo = vchNo.toUpperCase()
      const supplier = (p.supplierName || '').trim()
      const isoDatePart = p.voucherDate ? new Date(p.voucherDate).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10)
      const [yyyy, mm, dd] = isoDatePart.split('-')
      const tallyDate = `${yyyy}${mm}${dd}`
      const displayDate = `${dd}-${mm}-${yyyy}`

      // Search filtering
      if (search) {
        const matchesSearch = vchNo.toLowerCase().includes(search) || supplier.toLowerCase().includes(search)
        if (!matchesSearch) continue
      }

      const mappedTallyParty = partyMappings[supplier]
      const suggestedTallyParty = mappedTallyParty || findBestMatch(supplier, allTallyCreditors) || supplier
      const totalAmt = Number(p.totalAmount) || 0

      const postedInfo = postedVouchers[vchNo]
      const isManuallyUnmarked = Boolean(postedInfo?.unmarked)

      // Two-Tier Synchronized Check: Live Tally Register vs Just Posted from OMS
      // Require BOTH voucher/ref (or date+amount) AND party match (or amount match if Tally party is blank)
      // so a colliding voucher number from another supplier never falsely marks a purchase as Verified.
      const normSupInv = ((p as any).supplierInvoiceNo || '').trim().toUpperCase()
      const partyMatchesTally = (tvParty: string) => {
        if (!tvParty) return false
        return (
          isSmartPartyMatch(tvParty, supplier) ||
          (mappedTallyParty ? isSmartPartyMatch(tvParty, mappedTallyParty) : false) ||
          (suggestedTallyParty ? isSmartPartyMatch(tvParty, suggestedTallyParty) : false)
        )
      }

      let isVerifiedInTally = false
      let matchedTallyRef = ''
      if (allTallyPurchVouchers.length > 0) {
        const byNoAndParty = allTallyPurchVouchers.find((pv) => {
          const noMatch =
            (pv.voucherNo && (pv.voucherNo === normNo || (normSupInv && pv.voucherNo === normSupInv))) ||
            (pv.ref && (pv.ref === normNo || (normSupInv && pv.ref === normSupInv)))
          if (!noMatch) return false
          if (pv.party) return partyMatchesTally(pv.party)
          return Math.abs(pv.amount - totalAmt) < 1.0
        })
        const found = byNoAndParty || allTallyPurchVouchers.find((pv) =>
          pv.date === tallyDate &&
          Math.abs(pv.amount - totalAmt) < 1.0 &&
          partyMatchesTally(pv.party)
        )
        if (found) {
          isVerifiedInTally = true
          matchedTallyRef = found.ref || found.voucherNo || ''
        }
      }

      const isManualPosted = !isManuallyUnmarked && Boolean(postedInfo?.manual)
      const isJustPosted = !isManuallyUnmarked && Boolean(postedInfo && !postedInfo.unmarked)
      const isPosted = isVerifiedInTally || isJustPosted
      const postStatus: 'verified' | 'just_posted' | 'manual' | 'unposted' = isVerifiedInTally
        ? 'verified'
        : (isManualPosted ? 'manual' : (isJustPosted ? 'just_posted' : 'unposted'))

      // Status filtering
      if (status === 'unposted' && isPosted) continue
      if (status === 'posted' && !isPosted) continue
      const taxableAmt = Number(p.taxableAmount) || 0
      const cgstAmt = Number(p.cgstAmount) || 0
      const sgstAmt = Number(p.sgstAmount) || 0
      const igstAmt = Number(p.igstAmount) || 0

      const computedSum = taxableAmt + cgstAmt + sgstAmt + igstAmt
      const roundOff = Math.round((totalAmt - computedSum) * 100) / 100

      const items = typeof p.items === 'string' ? JSON.parse(p.items) : (Array.isArray(p.items) ? p.items : [])

      // Construct default entries for Purchase:
      // In Tally Purchase: Creditor is Credited (isDeemedPositive: false, positive amount)
      // Purchase Account & Input Tax are Debited (isDeemedPositive: true, negative amount)
      const defaultEntries: FormattedTallyEntry[] = []

      // 1. Creditor Credit
      defaultEntries.push({
        ledgerName: mappedTallyParty || suggestedTallyParty,
        amount: Math.abs(totalAmt),
        isDeemedPositive: false,
        type: 'CREDITOR'
      })

      // 2. Group items by tax rate (handling mixed-rate bills like 5% + 18%) or infer from totals
      const inferRateFromTotals = () => {
        if (taxableAmt <= 0) return 18
        const rawPct = ((igstAmt > 0 ? igstAmt : (cgstAmt + sgstAmt)) / taxableAmt) * 100
        for (const std of [5, 12, 18, 28, 0]) {
          if (Math.abs(rawPct - std) < 1.5) return std
        }
        return 18
      }

      const purchRateGroups = new Map<number, { taxable: number; cgst: number; sgst: number; igst: number }>()
      if (Array.isArray(items) && items.length > 0) {
        const fallbackRate = inferRateFromTotals()
        for (const item of items) {
          const rawItemRate = Number(item.taxRate)
          const rate = Number.isFinite(rawItemRate) && rawItemRate > 0 ? rawItemRate : fallbackRate
          const existing = purchRateGroups.get(rate) || { taxable: 0, cgst: 0, sgst: 0, igst: 0 }

          const itemTaxable = Number(item.taxableAmount) || Number(item.amount) || 0
          let itemCgst = Number(item.cgstAmount) || 0
          let itemSgst = Number(item.sgstAmount) || 0
          let itemIgst = Number(item.igstAmount) || 0

          if (itemCgst + itemSgst + itemIgst === 0 && itemTaxable > 0 && rate > 0) {
            const taxVal = Math.round(itemTaxable * (rate / 100) * 100) / 100
            if (igstAmt > 0) {
              itemIgst = taxVal
            } else {
              itemCgst = Math.round((taxVal / 2) * 100) / 100
              itemSgst = Math.round((taxVal - itemCgst) * 100) / 100
            }
          }

          existing.taxable += itemTaxable
          existing.cgst += itemCgst
          existing.sgst += itemSgst
          existing.igst += itemIgst
          purchRateGroups.set(rate, existing)
        }
      }

      if (purchRateGroups.size <= 1) {
        const singleRate = purchRateGroups.size === 1 ? Array.from(purchRateGroups.keys())[0] : inferRateFromTotals()
        const isInterstate = igstAmt > 0
        const purchaseLedger = isInterstate ? `InterstatePurchaseGST@${singleRate}%` : `PurchaseGST@${singleRate}%`
        defaultEntries.push({
          ledgerName: purchaseLedger,
          amount: -Math.abs(taxableAmt),
          isDeemedPositive: true,
          type: 'PURCHASE'
        })

        if (isInterstate) {
          defaultEntries.push({
            ledgerName: `Input IGST @${singleRate}%`,
            amount: -Math.abs(igstAmt),
            isDeemedPositive: true,
            type: 'TAX'
          })
        } else {
          const halfRate = singleRate / 2
          defaultEntries.push({
            ledgerName: `Input CGST@${halfRate}%`,
            amount: -Math.abs(cgstAmt),
            isDeemedPositive: true,
            type: 'TAX'
          })
          defaultEntries.push({
            ledgerName: `Input SGST@${halfRate}%`,
            amount: -Math.abs(sgstAmt),
            isDeemedPositive: true,
            type: 'TAX'
          })
        }
      } else {
        for (const [rate, g] of purchRateGroups.entries()) {
          const isInterstate = igstAmt > 0 || g.igst > 0
          const purchaseLedger = isInterstate ? `InterstatePurchaseGST@${rate}%` : `PurchaseGST@${rate}%`
          defaultEntries.push({
            ledgerName: purchaseLedger,
            amount: -Math.abs(Math.round(g.taxable * 100) / 100),
            isDeemedPositive: true,
            type: 'PURCHASE'
          })

          if (isInterstate) {
            defaultEntries.push({
              ledgerName: `Input IGST @${rate}%`,
              amount: -Math.abs(Math.round((g.igst || (g.taxable * rate / 100)) * 100) / 100),
              isDeemedPositive: true,
              type: 'TAX'
            })
          } else {
            const halfRate = rate / 2
            const cgstVal = g.cgst || Math.round((g.taxable * halfRate / 100) * 100) / 100
            const sgstVal = g.sgst || Math.round((g.taxable * halfRate / 100) * 100) / 100
            defaultEntries.push({
              ledgerName: `Input CGST@${halfRate}%`,
              amount: -Math.abs(Math.round(cgstVal * 100) / 100),
              isDeemedPositive: true,
              type: 'TAX'
            })
            defaultEntries.push({
              ledgerName: `Input SGST@${halfRate}%`,
              amount: -Math.abs(Math.round(sgstVal * 100) / 100),
              isDeemedPositive: true,
              type: 'TAX'
            })
          }
        }
      }

      // Round Off
      if (Math.abs(roundOff) > 0.001) {
        defaultEntries.push({
          ledgerName: 'Purchase Rounding Off',
          amount: roundOff,
          isDeemedPositive: roundOff > 0,
          type: 'ROUNDOFF'
        })
      }

      result.push({
        id: p.id || vchNo,
        voucherNo: vchNo,
        supplierInvoiceNo: (p as any).supplierInvoiceNo || undefined,
        voucherType: 'Purchase',
        voucherDate: tallyDate,
        displayDate,
        series: p.series || 'Main',
        customerName: supplier,
        reference: (p as any).supplierInvoiceNo || vchNo,
        tallyReference: matchedTallyRef || undefined,
        totalAmount: totalAmt,
        taxableAmount: taxableAmt,
        cgstAmount: cgstAmt,
        sgstAmount: sgstAmt,
        igstAmount: igstAmt,
        roundOffAmount: roundOff,
        itemCount: items.length || p.itemCount || 1,
        items,
        isPosted,
        isVerifiedInTally,
        isJustPosted,
        isManualPosted,
        postStatus,
        postedAt: postedInfo?.postedAt,
        isMapped: Boolean(mappedTallyParty),
        mappedTallyParty,
        suggestedTallyParty,
        defaultTallyEntries: defaultEntries,
        narration: 'Purchase of goods.'
      })

      if (result.length >= limit) break
    }
  }

  return {
    total: result.length,
    vouchers: result
  }
})
