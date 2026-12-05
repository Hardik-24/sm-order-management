import { defineEventHandler, getQuery } from 'h3'
import { requireActionPermission } from '~~/server/utils/auth'
import { prisma } from '~~/server/utils/prisma'

export default defineEventHandler(async (event) => {
  await requireActionPermission(event, 'canPostBusyToTally')

  const query = getQuery(event)
  const voucherNo = String(query.voucherNo || '').trim()
  const voucherType = String(query.voucherType || '').trim() // 'Sales' | 'Purchase'
  const reference = String(query.reference || '').trim()

  if (!voucherNo && !reference) {
    return { found: false }
  }

  // 1. Check synced tally_vouchers table first (ground-truth from Tally)
  try {
    const typeFilter = voucherType.toLowerCase()
    const candidates = await prisma.tallyVoucher.findMany({
      where: {
        OR: [
          ...(voucherNo ? [{ voucherNo }] : []),
          ...(reference ? [{ reference }] : []),
          ...(reference ? [{ voucherNo: reference }] : [])
        ]
      },
      orderBy: { updatedAt: 'desc' },
      take: 10
    })

    const matched = candidates.find(c => {
      if (!typeFilter) return true
      return c.voucherType.toLowerCase().includes(typeFilter)
    }) || candidates[0]

    if (matched) {
      return {
        found: true,
        source: 'tally',
        voucherNo: matched.voucherNo,
        voucherType: matched.voucherType,
        date: matched.voucherDate || undefined,
        reference: matched.reference || undefined,
        referenceDate: matched.referenceDate || matched.voucherDate || undefined,
        partyLedgerName: matched.partyLedgerName || undefined,
        narration: matched.narration || undefined,
        ledgerEntries: Array.isArray(matched.ledgerEntries)
          ? (matched.ledgerEntries as any[]).map((e: any) => ({
              ledgerName: e.name || e.ledgerName || '',
              amount: Number(e.amount || 0),
              isDeemedPositive: Boolean(e.isDeemedPositive)
            }))
          : undefined
      }
    }
  } catch (err) {
    console.error('[GET /api/tally/voucher-detail] tally_vouchers lookup error:', err)
  }

  // 2. Fallback to latest SUCCESS job in tally_voucher_queue (for newly posted vouchers before next Tally sync)
  try {
    const queueJob = await prisma.tallyVoucherQueue.findFirst({
      where: {
        status: 'SUCCESS',
        OR: [
          ...(voucherNo ? [{ voucherNo }] : []),
          ...(voucherNo ? [{ tallyVchNo: voucherNo }] : []),
          ...(reference ? [{ tallyVchNo: reference }] : [])
        ]
      },
      orderBy: { updatedAt: 'desc' }
    })

    if (queueJob && queueJob.payload && typeof queueJob.payload === 'object') {
      const p: any = queueJob.payload
      return {
        found: true,
        source: 'queue',
        voucherNo: queueJob.tallyVchNo || p.voucherNo || queueJob.voucherNo,
        voucherType: p.voucherType || queueJob.voucherType,
        date: p.date || undefined,
        reference: p.reference || undefined,
        referenceDate: p.referenceDate || p.date || undefined,
        partyLedgerName: p.partyLedgerName || undefined,
        narration: p.narration || undefined,
        ledgerEntries: Array.isArray(p.ledgerEntries) ? p.ledgerEntries : undefined
      }
    }
  } catch (err) {
    console.error('[GET /api/tally/voucher-detail] queue lookup error:', err)
  }

  return { found: false }
})
