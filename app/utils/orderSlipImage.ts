/**
 * Client-side HTML5 Canvas generator for Silicon Marketing Order Summary Slip PNGs.
 * Uses a 600px logical width (1200px at 2x scale) with high-contrast typography so
 * typical orders stay under WhatsApp's 1600px downscale threshold and remain sharp.
 */

const FONT_SANS = 'Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'

const formatINR = (num: number): string =>
  Number(num || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return []
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const test = line ? `${line} ${word}` : word
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line)
      line = word
    } else {
      line = test
    }
  }
  if (line) lines.push(line)
  return lines
}

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number | number[],
  fill?: string,
  stroke?: string,
) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  if (fill) {
    ctx.fillStyle = fill
    ctx.fill()
  }
  if (stroke) {
    ctx.strokeStyle = stroke
    ctx.stroke()
  }
}

interface ComputedItem {
  name: string
  uniqueAlias: string
  itemNotes: string
  qty: number
  unitPrice: number
  taxRate: number
  isTaxInclusive: boolean
  applyLastPrice: boolean
  lineTotal: number
}

function computeOrderData(order: any) {
  const rawItems = Array.isArray(order?.items) ? order.items : []
  let taxableTotal = 0
  let totalGst = 0
  let grandTotal = 0

  const computedItems: ComputedItem[] = rawItems.map((item: any) => {
    const name = String(item.product?.name || item.productName || item.name || 'Unnamed Item').trim()
    const rawAlias = String(item.product?.alias || item.alias || item.product?.sku || item.sku || '').trim()
    const uniqueAlias = rawAlias && rawAlias.toLowerCase() !== name.toLowerCase() ? rawAlias : ''

    const qty = Number(item.approvedQuantity ?? item.quantity ?? 0)
    const unitPrice = Number(item.unitPrice ?? 0)
    const taxRate = Number(item.taxRate ?? 18)
    const isTaxInclusive = item.isTaxInclusive !== false

    let lineTaxable = 0
    let lineGst = 0
    let lineTotal = 0

    if (item.totalPrice !== undefined && item.totalPrice !== null && !Number.isNaN(Number(item.totalPrice))) {
      lineTotal = Number(item.totalPrice)
      if (!isTaxInclusive && taxRate > 0) {
        const expectedPreTax = qty * unitPrice
        if (Math.abs(lineTotal - expectedPreTax) < 0.5) {
          lineTaxable = lineTotal
          lineGst = lineTaxable * (taxRate / 100)
          lineTotal = lineTaxable + lineGst
        } else {
          lineTaxable = lineTotal / (1 + taxRate / 100)
          lineGst = lineTotal - lineTaxable
        }
      } else {
        lineTaxable = taxRate > 0 ? lineTotal / (1 + taxRate / 100) : lineTotal
        lineGst = lineTotal - lineTaxable
      }
    } else if (!isTaxInclusive) {
      lineTaxable = qty * unitPrice
      lineGst = lineTaxable * (taxRate / 100)
      lineTotal = lineTaxable + lineGst
    } else {
      lineTotal = qty * unitPrice
      lineTaxable = taxRate > 0 ? lineTotal / (1 + taxRate / 100) : lineTotal
      lineGst = lineTotal - lineTaxable
    }

    taxableTotal += lineTaxable
    totalGst += lineGst
    grandTotal += lineTotal

    const itemNotes = String(item?.itemNotes ?? item?.notes ?? '').trim()

    return {
      name,
      uniqueAlias,
      itemNotes,
      qty,
      unitPrice,
      taxRate,
      isTaxInclusive,
      applyLastPrice: Boolean(item.applyLastPrice),
      lineTotal,
    }
  })

  if (computedItems.length === 0 && order?.totalAmount) {
    grandTotal = Number(order.totalAmount || 0)
  }

  return { computedItems, taxableTotal, totalGst, grandTotal }
}

function extractCustomerPhones(cust: any, maxCount = 2): string {
  const seen = new Set<string>()
  const result: string[] = []
  const rawSources = [cust?.phone, cust?.mobile, cust?.alternatePhone].filter(Boolean)

  for (const raw of rawSources) {
    const parts = String(raw).split(/[,;/|\n]+/).map((p) => p.trim()).filter(Boolean)
    for (const part of parts) {
      const normalized = part.replace(/[^\d+]/g, '')
      const dedupeKey = normalized.length >= 5 ? normalized : part
      if (!seen.has(dedupeKey)) {
        seen.add(dedupeKey)
        result.push(part)
        if (result.length >= maxCount) {
          return result.join(', ')
        }
      }
    }
  }

  return result.length > 0 ? result.join(', ') : '—'
}

export async function generateOrderSlipImage(
  order: any,
  formatDateFn: (d: any) => string,
): Promise<{ blob: Blob; dataUrl: string }> {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable')
  }

  const W = 600
  const PAD = 20
  const INNER_W = W - PAD * 2
  const SCALE = 2

  const { computedItems, taxableTotal, totalGst, grandTotal } = computeOrderData(order)

  const cust = order?.customer || {}
  const companyName = String(cust.company || cust.name || order?.customerName || 'Customer').trim()
  const gstNumber = String(cust.gstNumber || '').trim()
  const rawAddr =
    order?.deliveryAddress ||
    [cust.address, cust.city, cust.state, cust.pincode].filter(Boolean).join(', ')
  const cleanAddr = rawAddr
    ? String(rawAddr).replace(/,\s*,+/g, ',').replace(/\s+/g, ' ').trim()
    : ''
  const phone = extractCustomerPhones(cust, 2)
  const salesperson = String(
    order?.salesPerson?.name || order?.parentOrder?.salesPerson?.name || '—',
  ).trim()
  const paymentTerms = String(
    order?.paymentTerms || order?.parentOrder?.paymentTerms || cust.paymentTerms || '—',
  ).trim()
  const rawDate = order?.orderDate || order?.createdAt
  const orderDateText = rawDate ? formatDateFn(rawDate) : '—'
  const notesText = order?.notes ? String(order.notes).trim() : ''
  const vehicleModeRaw = String(order?.vehicleMode || 'OUR_FLEET').toUpperCase()
  const vehicleBadge =
    vehicleModeRaw === 'PARTY_VEHICLE'
      ? { label: 'Party Vehicle / Pickup', bg: '#fffbeb', border: '#fde68a', fg: '#92400e' }
      : vehicleModeRaw === 'THIRD_PARTY'
        ? { label: 'Third Party (Porter/Rapido)', bg: '#eef2ff', border: '#c7d2fe', fg: '#3730a3' }
        : { label: 'Our Vehicle', bg: '#eff6ff', border: '#bfdbfe', fg: '#1b3b5f' }
  const isCancelled = String(order?.overallStatus || '').toUpperCase() === 'CANCELLED'
  const isRevised = Array.isArray(order?.timeline) && order.timeline.some((t: any) =>
    t?.action === 'Order Edited' ||
    t?.action === 'Batch Edited' ||
    t?.action === 'Master Order Updated' ||
    String(t?.description || '').toLowerCase().includes('modified')
  )
  const slipCreatedAt = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  })

  // Column X positions inside items table (600px layout — crisp & large on mobile)
  const COL_IDX_X = PAD + 12
  const COL_ITEM_X = PAD + 36
  const COL_QTY_R = PAD + 340
  const COL_RATE_R = PAD + 435
  const COL_TOTAL_R = W - PAD - 12

  ctx.font = `500 12.5px ${FONT_SANS}`
  const addrLines = cleanAddr ? wrapText(ctx, cleanAddr, INNER_W - 28) : []

  const itemLayouts = computedItems.map((item) => {
    ctx.font = `600 13px ${FONT_SANS}`
    const nameLines = wrapText(ctx, item.name, 260)
    ctx.font = `500 11px ${FONT_SANS}`
    const aliasLines = item.uniqueAlias ? wrapText(ctx, `Alias: ${item.uniqueAlias}`, 260) : []
    const noteItemLines = item.itemNotes ? wrapText(ctx, `Note: ${item.itemNotes}`, 260) : []
    const baseH =
      18 +
      nameLines.length * 18 +
      (aliasLines.length ? aliasLines.length * 15 + 4 : 0) +
      (noteItemLines.length ? noteItemLines.length * 15 + 4 : 0) +
      26
    return { item, nameLines, aliasLines, noteItemLines, rowH: Math.max(52, baseH) }
  })

  ctx.font = `600 14.5px ${FONT_SANS}`
  const noteLines = notesText ? wrapText(ctx, notesText, INNER_W - 32) : []

  const topHeaderH = 66
  const subHeaderH = gstNumber ? 86 : 72
  const metaCardH = 54
  const custCardH = addrLines.length ? 56 + addrLines.length * 18 : 40
  const tableHeaderH = 40
  const tableFooterH = 34
  const itemsH = itemLayouts.reduce((s, it) => s + it.rowH, 0)
  const totalQty = computedItems.reduce((s, it) => s + (Number(it.qty) || 0), 0)
  const totalsBlockH = 98
  const notesH = noteLines.length ? 38 + noteLines.length * 21 + 14 : 0
  const footerH = 44

  const H =
    topHeaderH +
    subHeaderH +
    14 +
    metaCardH +
    (custCardH ? 12 + custCardH : 0) +
    14 +
    tableHeaderH +
    itemsH +
    tableFooterH +
    totalsBlockH +
    (notesH ? 14 + notesH : 0) +
    14 +
    footerH

  canvas.width = W * SCALE
  canvas.height = H * SCALE
  ctx.scale(SCALE, SCALE)

  // OMS Warm Ivory Background (#faf8f5)
  ctx.fillStyle = '#faf8f5'
  ctx.fillRect(0, 0, W, H)

  // 1. Primary Brand Header (#1b3b5f -> #132c49)
  const headerGrad = ctx.createLinearGradient(0, 0, W, topHeaderH)
  headerGrad.addColorStop(0, '#1b3b5f')
  headerGrad.addColorStop(1, '#132c49')
  ctx.fillStyle = headerGrad
  ctx.fillRect(0, 0, W, topHeaderH)

  // Order Number + Slip Created On + Brand Subtitle / REVISED badge
  const orderNoLabel = String(order?.orderNumber || 'ORDER')
  ctx.fillStyle = '#ffffff'
  ctx.font = `700 18px ${FONT_SANS}`
  ctx.fillText(orderNoLabel, PAD, 31)
  const orderNoWidth = ctx.measureText(orderNoLabel).width

  ctx.fillStyle = '#93c5fd'
  ctx.font = `500 10.5px ${FONT_SANS}`
  ctx.fillText(`• Slip: ${slipCreatedAt}`, PAD + orderNoWidth + 8, 30)

  const subText = 'Silicon Marketing • Order Summary Slip'
  ctx.fillStyle = '#cbd5e1'
  ctx.font = `500 11.5px ${FONT_SANS}`
  ctx.fillText(subText, PAD, 50)

  let headerBadgeX = PAD + ctx.measureText(subText).width + 8
  if (isRevised) {
    ctx.font = `800 9.5px ${FONT_SANS}`
    const revText = 'REVISED'
    const revW = ctx.measureText(revText).width + 12
    drawRoundRect(ctx, headerBadgeX, 38, revW, 16, 4, '#f59e0b')
    ctx.fillStyle = '#111827'
    ctx.fillText(revText, headerBadgeX + 6, 49.5)
    headerBadgeX += revW + 6
  }
  if (isCancelled) {
    ctx.font = `800 9.5px ${FONT_SANS}`
    const cancelText = 'CANCELLED'
    const cancelW = ctx.measureText(cancelText).width + 12
    drawRoundRect(ctx, headerBadgeX, 38, cancelW, 16, 4, '#dc2626')
    ctx.fillStyle = '#ffffff'
    ctx.fillText(cancelText, headerBadgeX + 6, 49.5)
  }

  // Right side of header: Order Date
  ctx.textAlign = 'right'
  ctx.fillStyle = '#cbd5e1'
  ctx.font = `600 10px ${FONT_SANS}`
  ctx.fillText('ORDER DATE', W - PAD, 26)
  ctx.fillStyle = '#ffffff'
  ctx.font = `600 12.5px ${FONT_SANS}`
  ctx.fillText(orderDateText, W - PAD, 44)
  ctx.textAlign = 'left'

  // 2. OMS Sub-Header Quick Snapshot
  let y = topHeaderH
  const subGrad = ctx.createLinearGradient(0, y, 0, y + subHeaderH)
  subGrad.addColorStop(0, '#ffffff')
  subGrad.addColorStop(1, '#f3f4f6')
  ctx.fillStyle = subGrad
  ctx.fillRect(0, y, W, subHeaderH)
  ctx.strokeStyle = '#e5e2dc'
  ctx.beginPath()
  ctx.moveTo(0, y + subHeaderH)
  ctx.lineTo(W, y + subHeaderH)
  ctx.stroke()

  // Left: "CUSTOMER NAME" label at top + Party Name
  ctx.fillStyle = '#9ca3af'
  ctx.font = `700 9.5px ${FONT_SANS}`
  ctx.fillText('CUSTOMER NAME', PAD, y + 24)

  ctx.fillStyle = '#111827'
  ctx.font = `700 15.5px ${FONT_SANS}`
  ctx.fillText(companyName, PAD, y + 47)

  if (gstNumber) {
    ctx.fillStyle = '#4b5563'
    ctx.font = `600 11px ${FONT_SANS}`
    ctx.fillText(`GSTIN: ${gstNumber}`, PAD, y + 66)
  }

  // Right: Grand Total + items pill
  ctx.textAlign = 'right'
  ctx.fillStyle = '#1b3b5f'
  ctx.font = `700 17px ${FONT_SANS}`
  ctx.fillText(`₹${formatINR(grandTotal)}`, W - PAD, y + 30)

  const itemCountText = `${computedItems.length} ${computedItems.length === 1 ? 'item' : 'items'}`
  ctx.font = `600 10.5px ${FONT_SANS}`
  const pillW = ctx.measureText(itemCountText).width + 16
  drawRoundRect(ctx, W - PAD - pillW, y + 39, pillW, 20, 10, '#e5e7eb')
  ctx.fillStyle = '#374151'
  ctx.fillText(itemCountText, W - PAD - 8, y + 52.5)
  ctx.textAlign = 'left'

  y += subHeaderH + 14

  // 3. Meta Strip Card (Salesperson, Payment Terms, Customer Phone)
  drawRoundRect(ctx, PAD, y, INNER_W, metaCardH, 10, '#ffffff', '#e5e2dc')
  const metaCols = [
    { label: 'SALESPERSON', val: salesperson },
    { label: 'PAYMENT TERMS', val: paymentTerms },
    { label: 'CUSTOMER PHONE', val: phone },
  ]
  const mColW = INNER_W / metaCols.length
  metaCols.forEach((c, idx) => {
    const cx = PAD + idx * mColW + 16
    if (idx > 0) {
      ctx.strokeStyle = '#f1efe9'
      ctx.beginPath()
      ctx.moveTo(PAD + idx * mColW, y + 10)
      ctx.lineTo(PAD + idx * mColW, y + metaCardH - 10)
      ctx.stroke()
    }
    ctx.fillStyle = '#9ca3af'
    ctx.font = `700 9.5px ${FONT_SANS}`
    ctx.fillText(c.label, cx, y + 20)
    ctx.fillStyle = '#111827'
    ctx.font = `600 12.5px ${FONT_SANS}`
    ctx.fillText(c.val, cx, y + 39, mColW - 24)
  })

  y += metaCardH

  // 4. Delivery Address & Transport Mode Card
  if (custCardH > 0) {
    y += 12
    drawRoundRect(ctx, PAD, y, INNER_W, custCardH, 10, '#ffffff', '#e5e2dc')
    ctx.fillStyle = '#9ca3af'
    ctx.font = `700 9.5px ${FONT_SANS}`
    ctx.fillText(addrLines.length ? 'DELIVERY ADDRESS' : 'DELIVERY MODE', PAD + 16, y + 23)

    // Delivery / Vehicle Mode Pill on top-right
    ctx.font = `700 10.5px ${FONT_SANS}`
    const vW = ctx.measureText(vehicleBadge.label).width + 18
    const vX = W - PAD - 14 - vW
    drawRoundRect(ctx, vX, y + 10, vW, 20, 6, vehicleBadge.bg, vehicleBadge.border)
    ctx.fillStyle = vehicleBadge.fg
    ctx.fillText(vehicleBadge.label, vX + 9, y + 23.5)

    if (addrLines.length) {
      ctx.fillStyle = '#374151'
      ctx.font = `500 12.5px ${FONT_SANS}`
      addrLines.forEach((ln, i) => {
        ctx.fillText(ln, PAD + 16, y + 43 + i * 18)
      })
    }
    y += custCardH
  }

  y += 14

  // 5. Order Items + Totals Card
  const itemsCardH = tableHeaderH + itemsH + tableFooterH + totalsBlockH
  drawRoundRect(ctx, PAD, y, INNER_W, itemsCardH, 10, '#ffffff', '#e5e2dc')

  // Table Header
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(PAD, y, INNER_W, tableHeaderH, [10, 10, 0, 0])
  ctx.clip()
  ctx.fillStyle = '#f8fafc'
  ctx.fillRect(PAD, y, INNER_W, tableHeaderH)
  ctx.restore()

  ctx.strokeStyle = '#e5e2dc'
  ctx.beginPath()
  ctx.moveTo(PAD, y + tableHeaderH)
  ctx.lineTo(W - PAD, y + tableHeaderH)
  ctx.stroke()

  ctx.fillStyle = '#6b7280'
  ctx.font = `700 10.5px ${FONT_SANS}`
  ctx.fillText('#', COL_IDX_X, y + 24)
  ctx.fillText('ITEM DESCRIPTION', COL_ITEM_X, y + 24)
  ctx.textAlign = 'right'
  ctx.fillText('QTY', COL_QTY_R, y + 24)
  ctx.fillText('RATE', COL_RATE_R, y + 24)
  ctx.fillText('TOTAL', COL_TOTAL_R, y + 18)
  ctx.fillStyle = '#9ca3af'
  ctx.font = `600 8.5px ${FONT_SANS}`
  ctx.fillText('(Incl. GST)', COL_TOTAL_R, y + 30)
  ctx.textAlign = 'left'

  y += tableHeaderH

  // Item Rows
  itemLayouts.forEach(({ item, nameLines, aliasLines, noteItemLines, rowH }, idx) => {
    if (idx % 2 === 1) {
      ctx.fillStyle = '#fcfbf9'
      ctx.fillRect(PAD + 1, y, INNER_W - 2, rowH)
    }
    ctx.strokeStyle = '#f1efe9'
    ctx.beginPath()
    ctx.moveTo(PAD, y + rowH)
    ctx.lineTo(W - PAD, y + rowH)
    ctx.stroke()

    // Index
    ctx.fillStyle = '#9ca3af'
    ctx.font = `600 12px ${FONT_SANS}`
    ctx.fillText(String(idx + 1).padStart(2, '0'), COL_IDX_X, y + 23)

    // Full Product Name
    ctx.fillStyle = '#111827'
    ctx.font = `600 13px ${FONT_SANS}`
    nameLines.forEach((ln, li) => {
      ctx.fillText(ln, COL_ITEM_X, y + 23 + li * 18)
    })

    let nextY = y + 23 + nameLines.length * 18

    // Unique Alias (when different from product name)
    if (aliasLines.length) {
      ctx.fillStyle = '#475569'
      ctx.font = `500 11px ${FONT_SANS}`
      aliasLines.forEach((al, ai) => {
        ctx.fillText(al, COL_ITEM_X, nextY + ai * 15)
      })
      nextY += aliasLines.length * 15 + 3
    }

    // Item-level Notes (when present)
    if (noteItemLines.length) {
      ctx.fillStyle = '#92400e'
      ctx.font = `500 11px ${FONT_SANS}`
      noteItemLines.forEach((nl, ni) => {
        ctx.fillText(nl, COL_ITEM_X, nextY + ni * 15)
      })
      nextY += noteItemLines.length * 15 + 3
    }

    // Pill Badges: GST Label + Last Price Label
    let badgeX = COL_ITEM_X
    const badgeY = nextY - 10

    const gstText =
      item.isTaxInclusive === false
        ? item.taxRate > 0
          ? `+${item.taxRate}% GST`
          : 'Excl. GST'
        : item.taxRate > 0
          ? `Incl. ${item.taxRate}% GST`
          : 'Incl. GST'
    ctx.font = `600 10px ${FONT_SANS}`
    const gstW = ctx.measureText(gstText).width + 12
    drawRoundRect(
      ctx,
      badgeX,
      badgeY,
      gstW,
      17,
      4,
      item.isTaxInclusive === false ? '#fff7ed' : '#ecfdf5',
      item.isTaxInclusive === false ? '#fed7aa' : '#a7f3d0',
    )
    ctx.fillStyle = item.isTaxInclusive === false ? '#9a3412' : '#065f46'
    ctx.fillText(gstText, badgeX + 6, badgeY + 12)
    badgeX += gstW + 6

    if (item.applyLastPrice) {
      const lpText = 'Last Price'
      const lpW = ctx.measureText(lpText).width + 12
      drawRoundRect(ctx, badgeX, badgeY, lpW, 17, 4, '#eff6ff', '#bfdbfe')
      ctx.fillStyle = '#1e40af'
      ctx.fillText(lpText, badgeX + 6, badgeY + 12)
    }

    // Qty, Rate, Line Total (Inter sans-serif)
    ctx.textAlign = 'right'
    ctx.fillStyle = '#111827'
    ctx.font = `600 13px ${FONT_SANS}`
    ctx.fillText(String(item.qty), COL_QTY_R, y + 23)

    ctx.fillStyle = '#4b5563'
    ctx.font = `500 13px ${FONT_SANS}`
    ctx.fillText(`₹${formatINR(item.unitPrice)}`, COL_RATE_R, y + 23)

    ctx.fillStyle = '#111827'
    ctx.font = `700 13px ${FONT_SANS}`
    ctx.fillText(`₹${formatINR(item.lineTotal)}`, COL_TOTAL_R, y + 23)
    ctx.textAlign = 'left'

    y += rowH
  })

  // Table Total Row (matches sum of TOTAL Incl. GST column = Grand Total)
  ctx.fillStyle = '#f1f5f9'
  ctx.fillRect(PAD + 1, y, INNER_W - 2, tableFooterH)
  ctx.strokeStyle = '#cbd5e1'
  ctx.beginPath()
  ctx.moveTo(PAD, y + tableFooterH)
  ctx.lineTo(W - PAD, y + tableFooterH)
  ctx.stroke()

  ctx.fillStyle = '#1b3b5f'
  ctx.font = `700 12px ${FONT_SANS}`
  ctx.fillText('TOTAL', COL_ITEM_X, y + 21)

  ctx.textAlign = 'right'
  ctx.font = `700 13px ${FONT_SANS}`
  ctx.fillText(String(totalQty), COL_QTY_R, y + 21)
  ctx.fillText(`₹${formatINR(grandTotal)}`, COL_TOTAL_R, y + 21)
  ctx.textAlign = 'left'

  y += tableFooterH

  // 6. Totals Section — Uniform 13px font size & exact COL_TOTAL_R right alignment
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(PAD + 1, y, INNER_W - 2, totalsBlockH - 1, [0, 0, 10, 10])
  ctx.clip()
  ctx.fillStyle = '#f8fafc'
  ctx.fillRect(PAD + 1, y, INNER_W - 2, totalsBlockH - 1)
  ctx.restore()

  const LABEL_R = COL_RATE_R + 12

  // Row 1: Taxable Total
  ctx.textAlign = 'right'
  ctx.fillStyle = '#6b7280'
  ctx.font = `600 12.5px ${FONT_SANS}`
  ctx.fillText('Taxable Total', LABEL_R, y + 26)

  ctx.fillStyle = '#111827'
  ctx.font = `600 13px ${FONT_SANS}`
  ctx.fillText(`₹${formatINR(taxableTotal)}`, COL_TOTAL_R, y + 26)

  // Row 2: Total GST
  ctx.fillStyle = '#6b7280'
  ctx.font = `600 12.5px ${FONT_SANS}`
  ctx.fillText('Total GST', LABEL_R, y + 48)

  ctx.fillStyle = '#065f46'
  ctx.font = `600 13px ${FONT_SANS}`
  ctx.fillText(`₹${formatINR(totalGst)}`, COL_TOTAL_R, y + 48)

  // Divider above Grand Total
  ctx.strokeStyle = '#d1d5db'
  ctx.beginPath()
  ctx.moveTo(COL_QTY_R - 10, y + 60)
  ctx.lineTo(COL_TOTAL_R, y + 60)
  ctx.stroke()

  // Row 3: Grand Total (Same 13px size, bold, aligned with COL_TOTAL_R)
  ctx.fillStyle = '#1b3b5f'
  ctx.font = `700 13px ${FONT_SANS}`
  ctx.fillText('Grand Total (Incl. GST)', LABEL_R, y + 81)

  ctx.fillStyle = '#1b3b5f'
  ctx.font = `700 13px ${FONT_SANS}`
  ctx.fillText(`₹${formatINR(grandTotal)}`, COL_TOTAL_R, y + 81)
  ctx.textAlign = 'left'

  y += totalsBlockH

  // 7. Optional Notes Card
  if (noteLines.length) {
    y += 14
    drawRoundRect(ctx, PAD, y, INNER_W, notesH, 10, '#fef2f2', '#fecaca')
    ctx.fillStyle = '#991b1b'
    ctx.font = `700 11px ${FONT_SANS}`
    ctx.fillText('ORDER NOTES / INSTRUCTIONS', PAD + 16, y + 21)
    ctx.fillStyle = '#b91c1c'
    ctx.font = `600 14.5px ${FONT_SANS}`
    noteLines.forEach((ln, i) => {
      ctx.fillText(ln, PAD + 16, y + 43 + i * 21)
    })
    y += notesH
  }

  // 8. Footer
  y += 14
  ctx.fillStyle = '#9ca3af'
  ctx.font = `500 11px ${FONT_SANS}`
  ctx.fillText('Silicon Marketing • Order Management System', PAD, y + 22)
  ctx.textAlign = 'right'
  ctx.fillText('Order Summary Slip', W - PAD, y + 22)
  ctx.textAlign = 'left'

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b)
      else reject(new Error('Failed to export order slip image'))
    }, 'image/png')
  })

  return { blob, dataUrl: canvas.toDataURL('image/png') }
}
