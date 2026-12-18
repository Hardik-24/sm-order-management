const FONT_SANS = 'Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'

export const DEFAULT_TRIP_START = {
  party: 'SLP Warehouse 1',
  address: '34F / 34F2, Akkamahadevi Road, 2nd Stage Industrial Suburb (Vishweshwara Nagar), Mysuru, Karnataka 570008'
}

export type PaymentMode = 'CASH' | 'UPI' | 'BANK' | null

export interface TripRoutePoint {
  party: string
  address: string
  subtext?: string
  invNo?: string | null
}

export interface TripSheetData {
  tripNumber: string
  createdAt: string
  slipGeneratedAt: string
  driverName: string
  driverPhone?: string | null
  vehicleNumber?: string | null
  start: TripRoutePoint
  stops: TripRoutePoint[]
  end: TripRoutePoint
  remarks?: string | null
  estimatedHireCharges?: number | null
  totalHireCharges?: number | null
  paidByCompany?: number | null
  paidByCompanyMode?: PaymentMode
  paidByPartyName?: string | null
  paidByParty?: number | null
  paidByPartyMode?: PaymentMode
  isSettled?: boolean
  settledAt?: string | null
  settledByName?: string | null
}

export function formatSlipDate(dateInput?: string | Date | null): string {
  const d = dateInput ? new Date(dateInput) : new Date()
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  })
}

export function formatSlipTimestamp(dateInput?: string | Date | null): string {
  const d = dateInput ? new Date(dateInput) : new Date()
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  })
}

const formatINR = (num: number): string =>
  Number(num || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean)
  if (!words.length) return []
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
  fill?: string | null,
  stroke?: string | null,
  lineWidth = 1
) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  if (fill) {
    ctx.fillStyle = fill
    ctx.fill()
  }
  if (stroke) {
    ctx.lineWidth = lineWidth
    ctx.strokeStyle = stroke
    ctx.stroke()
    ctx.lineWidth = 1
  }
}

function drawCheckbox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  checked: boolean
): number {
  drawRoundRect(
    ctx,
    x,
    y,
    13,
    13,
    2.5,
    checked ? '#1b3b5f' : '#ffffff',
    checked ? '#1b3b5f' : '#475569',
    1.2
  )
  if (checked) {
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 1.8
    ctx.beginPath()
    ctx.moveTo(x + 3, y + 6.8)
    ctx.lineTo(x + 5.6, y + 9.4)
    ctx.lineTo(x + 10.2, y + 3.8)
    ctx.stroke()
    ctx.lineWidth = 1
  }
  ctx.fillStyle = checked ? '#111827' : '#1f2937'
  ctx.font = `${checked ? 700 : 500} 11px ${FONT_SANS}`
  ctx.fillText(label, x + 17, y + 10)
  return x + 17 + ctx.measureText(label).width + 12
}

/**
 * Converts a Trip DB record + optional modal overrides into TripSheetData.
 * Rule: START = warehouse/start location, STOP 1..N = earlier delivery stops (max 5),
 * END = the last delivery party (never the godown; if only 1 party, it is END).
 */
export function buildTripSheetDataFromTrip(
  trip: any,
  overrides?: Partial<{
    startLocationName: string
    startLocationAddress: string
    remarks: string
    estimatedHireCharges: number | null
    totalHireCharges: number | null
    paidByCompany: number | null
    paidByCompanyMode: PaymentMode
    paidByPartyName: string | null
    paidByParty: number | null
    paidByPartyMode: PaymentMode
  }>
): TripSheetData {
  const orderedStops = Array.isArray(trip?.stops)
    ? [...trip.stops].sort((a, b) => (a.stopSequence || 0) - (b.stopSequence || 0))
    : []

  const mappedPoints: TripRoutePoint[] = orderedStops.map((s: any) => {
    const party =
      s?.order?.customer?.company?.trim() ||
      s?.order?.customer?.name?.trim() ||
      s?.customerName?.trim() ||
      'Party'
    const address = [s?.addressLine, s?.city]
      .map((v) => String(v || '').trim())
      .filter(Boolean)
      .join(', ')
    const invRaw = s?.order?.billingStatus?.invoiceNumber
    const invNo = invRaw ? String(invRaw).trim() : null
    return {
      party,
      address: address || '—',
      invNo
    }
  })

  const endPoint: TripRoutePoint =
    mappedPoints.length > 0
      ? mappedPoints[mappedPoints.length - 1]
      : { party: '—', address: 'No delivery stops assigned', invNo: null }

  const intermediateStops =
    mappedPoints.length > 1 ? mappedPoints.slice(0, mappedPoints.length - 1).slice(0, 5) : []

  const startParty =
    overrides?.startLocationName?.trim() ||
    trip?.startLocationName?.trim() ||
    DEFAULT_TRIP_START.party
  const startAddress =
    overrides?.startLocationAddress?.trim() ||
    trip?.startLocationAddress?.trim() ||
    DEFAULT_TRIP_START.address

  return {
    tripNumber: String(trip?.tripNumber || 'TRP'),
    createdAt: formatSlipDate(trip?.createdAt),
    slipGeneratedAt: formatSlipTimestamp(new Date()),
    driverName: String(trip?.driverName || '—'),
    driverPhone: trip?.driverPhone || null,
    vehicleNumber: trip?.vehicleNumber || null,
    start: { party: startParty, address: startAddress, subtext: 'Loading Point' },
    stops: intermediateStops,
    end: endPoint,
    remarks: overrides?.remarks !== undefined ? overrides.remarks : (trip?.notes ?? ''),
    estimatedHireCharges:
      overrides?.estimatedHireCharges !== undefined
        ? overrides.estimatedHireCharges
        : null,
    totalHireCharges:
      overrides?.totalHireCharges !== undefined
        ? overrides.totalHireCharges
        : (trip?.totalHireCharges ?? null),
    paidByCompany:
      overrides?.paidByCompany !== undefined
        ? overrides.paidByCompany
        : (trip?.paidByCompany ?? null),
    paidByCompanyMode:
      overrides?.paidByCompanyMode !== undefined
        ? overrides.paidByCompanyMode
        : ((trip?.paidByCompanyMode as PaymentMode) ?? null),
    paidByPartyName:
      overrides?.paidByPartyName !== undefined
        ? overrides.paidByPartyName
        : (trip?.paidByPartyName ?? null),
    paidByParty:
      overrides?.paidByParty !== undefined
        ? overrides.paidByParty
        : (trip?.paidByParty ?? null),
    paidByPartyMode:
      overrides?.paidByPartyMode !== undefined
        ? overrides.paidByPartyMode
        : ((trip?.paidByPartyMode as PaymentMode) ?? null),
    isSettled: Boolean(trip?.isSettled),
    settledAt: trip?.settledAt ? formatSlipDate(trip.settledAt) : null,
    settledByName: trip?.settledByName ?? null
  }
}

export function renderTripSheetCanvas(
  canvas: HTMLCanvasElement,
  trip: TripSheetData
): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  // Exact A5 Portrait (148 x 210 mm = 1 : 1.4142)
  const W = 600
  const H = 848
  const PAD = 22
  const INNER_W = W - PAD * 2
  const SCALE = 2

  canvas.width = W * SCALE
  canvas.height = H * SCALE
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.scale(SCALE, SCALE)

  // Clean white A5 sheet background
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, W, H)

  let y = 18

  // 1. White Header Card with Dark Navy Top Accent Bar (No QR)
  const headerH = 70
  drawRoundRect(ctx, PAD, y, INNER_W, headerH, 0, '#ffffff', '#94a3b8', 1)
  ctx.save()
  ctx.beginPath()
  ctx.rect(PAD, y, INNER_W, headerH)
  ctx.clip()
  ctx.fillStyle = '#1b3b5f'
  ctx.fillRect(PAD, y, INNER_W, 4)
  ctx.restore()

  ctx.fillStyle = '#0f172a'
  ctx.font = `800 21px ${FONT_SANS}`
  ctx.fillText('Trip Sheet', PAD + 16, y + 34)
  const titleW = ctx.measureText('Trip Sheet').width

  ctx.font = `700 12px ${FONT_SANS}`
  const numW = ctx.measureText(trip.tripNumber).width + 18
  drawRoundRect(ctx, PAD + 16 + titleW + 10, y + 16, numW, 22, 5, '#ffffff', '#1b3b5f', 1.2)
  ctx.fillStyle = '#1b3b5f'
  ctx.textAlign = 'center'
  ctx.fillText(trip.tripNumber, PAD + 16 + titleW + 10 + numW / 2, y + 31)
  ctx.textAlign = 'left'

  if (trip.isSettled) {
    const settledLabel = '✓ SETTLED'
    ctx.font = `800 10.5px ${FONT_SANS}`
    const settledW = ctx.measureText(settledLabel).width + 16
    const settledX = PAD + 16 + titleW + 10 + numW + 8
    drawRoundRect(ctx, settledX, y + 16, settledW, 22, 5, '#ecfdf5', '#10b981', 1.2)
    ctx.fillStyle = '#047857'
    ctx.textAlign = 'center'
    ctx.fillText(settledLabel, settledX + settledW / 2, y + 31)
    ctx.textAlign = 'left'
  }

  ctx.fillStyle = '#64748b'
  ctx.font = `500 10px ${FONT_SANS}`
  ctx.fillText('Silicon Marketing  •  Original Copy', PAD + 16, y + 54)

  ctx.textAlign = 'right'
  ctx.fillStyle = '#64748b'
  ctx.font = `700 9px ${FONT_SANS}`
  ctx.fillText('TRIP CREATED', W - PAD - 16, y + 29)
  ctx.fillStyle = '#0f172a'
  ctx.font = `700 11.5px ${FONT_SANS}`
  ctx.fillText(trip.createdAt, W - PAD - 16, y + 47)
  ctx.textAlign = 'left'

  y += headerH + 12

  // 2. Driver & Vehicle Card (No Dispatch Time / ODO row)
  const rawVeh = String(trip.vehicleNumber || '—').trim()
  const vehMatch = rawVeh.match(/^(.+?)\s*\(([^)]+)\)\s*$/)
  const regNoText = vehMatch ? vehMatch[1].trim() : rawVeh

  const drvCardH = 62
  drawRoundRect(ctx, PAD, y, INNER_W, drvCardH, 0, '#ffffff', '#94a3b8', 1)

  ctx.fillStyle = '#64748b'
  ctx.font = `700 9px ${FONT_SANS}`
  ctx.fillText("DRIVER'S NAME", PAD + 16, y + 21)
  ctx.fillStyle = '#0f172a'
  ctx.font = `700 14.5px ${FONT_SANS}`
  ctx.fillText(trip.driverName, PAD + 16, y + 44)

  const divX = PAD + INNER_W * 0.45
  ctx.strokeStyle = '#cbd5e1'
  ctx.beginPath()
  ctx.moveTo(divX, y + 12)
  ctx.lineTo(divX, y + drvCardH - 12)
  ctx.stroke()

  const vehX = divX + 18
  ctx.fillStyle = '#64748b'
  ctx.font = `700 9px ${FONT_SANS}`
  ctx.fillText('VEHICLE REGISTRATION NO.', vehX, y + 21)

  ctx.font = `700 12.5px ${FONT_SANS}`
  const plateW = Math.max(46, ctx.measureText(regNoText).width + 20)
  drawRoundRect(ctx, vehX, y + 28, plateW, 23, 5, '#ffffff', '#1b3b5f', 1.2)
  ctx.fillStyle = '#0f172a'
  ctx.fillText(regNoText, vehX + 10, y + 43.5)

  y += drvCardH + 12

  // 3. Measure bottom blocks so Route & Stops table fills wisely
  const remarksText = (trip.remarks || '').trim()
  ctx.font = `500 11px ${FONT_SANS}`
  const remarkLines = remarksText ? wrapText(ctx, remarksText, INNER_W - 28) : []
  const remarksCardH = remarksText ? Math.max(54, 28 + remarkLines.length * 15 + 10) : 54

  const hasPartyPill = Boolean(trip.paidByPartyName && trip.paidByPartyName.trim())
  const payCardH = hasPartyPill ? 194 : 178
  const sigAreaH = 72
  const footerH = 22
  const gaps = 12 + 12 + 16 + 6
  const availableRouteH = H - y - remarksCardH - payCardH - sigAreaH - footerH - gaps

  const stops = (trip.stops || []).slice(0, 6)
  const routeRows = [
    { kind: 'start' as const, tag: 'START', color: '#15803d', bg: '#f0fdf4', border: '#16a34a', ...trip.start },
    ...stops.map((s, idx) => ({
      kind: 'stop' as const,
      tag: `STOP ${idx + 1}`,
      color: '#1b3b5f',
      bg: '#eff6ff',
      border: '#1b3b5f',
      ...s
    })),
    { kind: 'end' as const, tag: 'END', color: '#b91c1c', bg: '#fef2f2', border: '#dc2626', ...trip.end }
  ]

  const COL_SPINE_X = PAD + 16
  const COL_STAGE_X = PAD + 28
  const COL_PARTY_X = PAD + 94
  const COL_PARTY_W = 178
  const COL_ADDR_X = PAD + 282
  const COL_ADDR_W = INNER_W - (282 + 14)
  const tableHdrH = 30

  const ROUTE_PRESETS = [
    { partyFont: 11.5, addrFont: 11, subFont: 10, lineH: 14.5, rowPad: 18, minRowH: 42, pillH: 18, topOffset: 20 },
    { partyFont: 10.5, addrFont: 10, subFont: 9.5, lineH: 13, rowPad: 12, minRowH: 34, pillH: 16.5, topOffset: 17 },
    { partyFont: 9.5, addrFont: 9.2, subFont: 9, lineH: 11.5, rowPad: 9, minRowH: 29, pillH: 15, topOffset: 15 },
    { partyFont: 8.8, addrFont: 8.5, subFont: 8.2, lineH: 10.5, rowPad: 7, minRowH: 25, pillH: 14, topOffset: 13.5 }
  ]

  let chosenPreset = ROUTE_PRESETS[ROUTE_PRESETS.length - 1]
  let routeLayouts: Array<typeof routeRows[number] & { partyLines: string[]; addrLines: string[]; minH: number }> = []
  let minTableH = 0

  for (const preset of ROUTE_PRESETS) {
    const candidateLayouts = routeRows.map((r) => {
      ctx.font = `700 ${preset.partyFont}px ${FONT_SANS}`
      const partyLines = wrapText(ctx, r.party, COL_PARTY_W)
      ctx.font = `500 ${preset.addrFont}px ${FONT_SANS}`
      const addrLines = wrapText(ctx, r.address, COL_ADDR_W)
      const partyBlockH = partyLines.length * preset.lineH + (r.kind === 'start' ? preset.lineH * 0.9 : 0)
      const addrBlockH = addrLines.length * preset.lineH
      const contentH = Math.max(partyBlockH, addrBlockH)
      return { ...r, partyLines, addrLines, minH: Math.max(preset.minRowH, contentH + preset.rowPad) }
    })
    const candidateTotalH = tableHdrH + candidateLayouts.reduce((s, r) => s + r.minH, 0)
    chosenPreset = preset
    routeLayouts = candidateLayouts
    minTableH = candidateTotalH
    if (candidateTotalH <= availableRouteH) {
      break
    }
  }

  const routeCardH = Math.max(minTableH, Math.min(availableRouteH, Math.max(185, minTableH + 32)))
  const extraPerRow = Math.max(0, (routeCardH - minTableH) / routeLayouts.length)

  // Route & Stops Card
  drawRoundRect(ctx, PAD, y, INNER_W, routeCardH, 0, '#ffffff', '#94a3b8', 1)

  ctx.fillStyle = '#f1f5f9'
  ctx.fillRect(PAD + 0.5, y + 0.5, INNER_W - 1, tableHdrH)

  ctx.strokeStyle = '#cbd5e1'
  ctx.beginPath()
  ctx.moveTo(PAD, y + tableHdrH)
  ctx.lineTo(W - PAD, y + tableHdrH)
  ctx.stroke()

  ctx.fillStyle = '#334155'
  ctx.font = `700 9px ${FONT_SANS}`
  ctx.fillText('ROUTE / STAGE', PAD + 14, y + 18.5)
  ctx.fillText('PARTY NAME & DETAILS', COL_PARTY_X, y + 18.5)
  ctx.fillText('ADDRESS', COL_ADDR_X, y + 18.5)

  let ry = y + tableHdrH
  const rowCenters: number[] = []
  routeLayouts.forEach((r) => {
    const rowH = r.minH + extraPerRow
    rowCenters.push(ry + chosenPreset.topOffset - 2)
    ry += rowH
  })

  // Dashed vertical route spine
  if (rowCenters.length >= 2) {
    ctx.save()
    ctx.setLineDash([3, 3])
    ctx.strokeStyle = '#94a3b8'
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.moveTo(COL_SPINE_X, rowCenters[0])
    ctx.lineTo(COL_SPINE_X, rowCenters[rowCenters.length - 1])
    ctx.stroke()
    ctx.restore()
  }

  ry = y + tableHdrH
  routeLayouts.forEach((r, idx) => {
    const rowH = r.minH + extraPerRow

    if (idx < routeLayouts.length - 1) {
      ctx.strokeStyle = '#e2e8f0'
      ctx.beginPath()
      ctx.moveTo(COL_STAGE_X, ry + rowH)
      ctx.lineTo(W - PAD, ry + rowH)
      ctx.stroke()
    }

    const cy = ry + chosenPreset.topOffset - 2

    if (r.kind === 'start') {
      ctx.beginPath()
      ctx.arc(COL_SPINE_X, cy, 4, 0, Math.PI * 2)
      ctx.fillStyle = '#15803d'
      ctx.fill()
    } else if (r.kind === 'end') {
      drawRoundRect(ctx, COL_SPINE_X - 4, cy - 4, 8, 8, 1.5, '#0f172a', null)
    } else {
      ctx.beginPath()
      ctx.arc(COL_SPINE_X, cy, 3.8, 0, Math.PI * 2)
      ctx.fillStyle = '#ffffff'
      ctx.fill()
      ctx.strokeStyle = '#1b3b5f'
      ctx.lineWidth = 1.5
      ctx.stroke()
      ctx.lineWidth = 1
    }

    // Stage pill
    const pillTop = cy - chosenPreset.pillH / 2
    drawRoundRect(ctx, COL_STAGE_X, pillTop, 48, chosenPreset.pillH, 4, r.bg, r.border, 1)
    ctx.fillStyle = r.color
    ctx.font = `700 ${chosenPreset.pillH <= 15 ? 7.8 : 8.5}px ${FONT_SANS}`
    ctx.textAlign = 'center'
    ctx.fillText(r.tag, COL_STAGE_X + 24, pillTop + chosenPreset.pillH * 0.67)
    ctx.textAlign = 'left'

    // Party Name
    ctx.fillStyle = '#0f172a'
    ctx.font = `700 ${chosenPreset.partyFont}px ${FONT_SANS}`
    r.partyLines.forEach((ln, li) => {
      ctx.fillText(ln, COL_PARTY_X, ry + chosenPreset.topOffset + li * chosenPreset.lineH)
    })

    // Subtext under Party Name: Loading Point (START only)
    if (r.kind === 'start') {
      const subY = ry + chosenPreset.topOffset + r.partyLines.length * chosenPreset.lineH
      ctx.fillStyle = '#64748b'
      ctx.font = `500 ${chosenPreset.subFont}px ${FONT_SANS}`
      ctx.fillText(r.subtext || 'Loading Point', COL_PARTY_X, subY)
    }

    // Address
    ctx.fillStyle = '#334155'
    ctx.font = `500 ${chosenPreset.addrFont}px ${FONT_SANS}`
    r.addrLines.forEach((ln, li) => {
      ctx.fillText(ln, COL_ADDR_X, ry + chosenPreset.topOffset + li * chosenPreset.lineH)
    })

    ry += rowH
  })

  y += routeCardH + 12

  // 4. Remarks / Notes Card (1 dotted line when empty)
  drawRoundRect(ctx, PAD, y, INNER_W, remarksCardH, 0, '#ffffff', '#94a3b8', 1)
  ctx.fillStyle = '#64748b'
  ctx.font = `700 9px ${FONT_SANS}`
  ctx.fillText('REMARKS / NOTES', PAD + 14, y + 18)

  if (remarksText) {
    ctx.fillStyle = '#1e293b'
    ctx.font = `500 11px ${FONT_SANS}`
    remarkLines.forEach((ln, i) => {
      ctx.fillText(ln, PAD + 14, y + 36 + i * 15)
    })
  } else {
    ctx.save()
    ctx.setLineDash([3, 3])
    ctx.strokeStyle = '#94a3b8'
    ctx.beginPath()
    ctx.moveTo(PAD + 14, y + 38)
    ctx.lineTo(W - PAD - 14, y + 38)
    ctx.stroke()
    ctx.restore()
  }

  y += remarksCardH + 12

  // 5. Trip Hire Charges & Payment Details Card
  drawRoundRect(ctx, PAD, y, INNER_W, payCardH, 0, '#ffffff', '#94a3b8', 1)

  ctx.fillStyle = '#f1f5f9'
  ctx.fillRect(PAD + 0.5, y + 0.5, INNER_W - 1, 28)

  ctx.strokeStyle = '#cbd5e1'
  ctx.beginPath()
  ctx.moveTo(PAD, y + 28)
  ctx.lineTo(W - PAD, y + 28)
  ctx.stroke()

  ctx.fillStyle = '#1e293b'
  ctx.font = `700 10px ${FONT_SANS}`
  ctx.fillText('TRIP HIRE CHARGES & PAYMENT DETAILS', PAD + 14, y + 18)

  const drawPayRow = (
    rowY: number,
    label: string,
    amountVal: number | null | undefined,
    modeVal: PaymentMode | undefined,
    opts: {
      badgeSuffix?: string
      badgeBorder?: string
      badgeBelow?: boolean
    } = {}
  ) => {
    if (opts.badgeSuffix) {
      ctx.fillStyle = '#1e293b'
      ctx.font = `600 11.5px ${FONT_SANS}`
      ctx.fillText(label, PAD + 14, rowY)
      const prefixW = ctx.measureText(label).width
      ctx.font = `700 10.5px ${FONT_SANS}`
      const maxBadgeTextW = opts.badgeBelow ? 188 : 150
      let badgeLabel = opts.badgeSuffix
      while (ctx.measureText(badgeLabel).width > maxBadgeTextW && badgeLabel.length > 4) {
        badgeLabel = badgeLabel.slice(0, -2) + '…'
      }
      const badgeW = ctx.measureText(badgeLabel).width + 14
      const bx = opts.badgeBelow ? PAD + 14 : PAD + 14 + prefixW + 6
      const by = opts.badgeBelow ? rowY + 6 : rowY - 13
      drawRoundRect(
        ctx,
        bx,
        by,
        badgeW,
        18.5,
        4.5,
        '#ffffff',
        opts.badgeBorder || '#0f172a',
        1.1
      )
      ctx.fillStyle = '#0f172a'
      ctx.fillText(badgeLabel, bx + 7, by + 12.5)
    } else {
      ctx.fillStyle = '#0f172a'
      ctx.font = `600 11.5px ${FONT_SANS}`
      ctx.fillText(label, PAD + 14, rowY)
    }

    ctx.fillStyle = '#0f172a'
    ctx.font = `700 12px ${FONT_SANS}`
    if (amountVal !== null && amountVal !== undefined && !Number.isNaN(Number(amountVal))) {
      ctx.fillText(`₹ ${formatINR(Number(amountVal))}`, PAD + 224, rowY)
    } else {
      ctx.fillText('₹', PAD + 224, rowY)
      ctx.strokeStyle = '#475569'
      ctx.beginPath()
      ctx.moveTo(PAD + 236, rowY + 2)
      ctx.lineTo(PAD + 332, rowY + 2)
      ctx.stroke()
    }

    if (modeVal !== undefined) {
      let cx = PAD + 372
      cx = drawCheckbox(ctx, cx, rowY - 10, 'Cash', modeVal === 'CASH')
      cx = drawCheckbox(ctx, cx, rowY - 10, 'UPI', modeVal === 'UPI')
      drawCheckbox(ctx, cx, rowY - 10, 'Bank', modeVal === 'BANK')
    }
  }

  drawPayRow(y + 54, 'Estimated Hire Charges', trip.estimatedHireCharges, undefined)
  ctx.strokeStyle = '#e2e8f0'
  ctx.beginPath()
  ctx.moveTo(PAD + 14, y + 66)
  ctx.lineTo(W - PAD - 14, y + 66)
  ctx.stroke()

  drawPayRow(y + 90, 'Final Hire Charges', trip.totalHireCharges, undefined)
  ctx.strokeStyle = '#e2e8f0'
  ctx.beginPath()
  ctx.moveTo(PAD + 14, y + 102)
  ctx.lineTo(W - PAD - 14, y + 102)
  ctx.stroke()

  drawPayRow(y + 126, 'Payable by', trip.paidByCompany, trip.paidByCompanyMode, {
    badgeSuffix: 'Shri Lakshmi Plywoods',
    badgeBorder: '#0f172a'
  })
  ctx.strokeStyle = '#e2e8f0'
  ctx.beginPath()
  ctx.moveTo(PAD + 14, y + 138)
  ctx.lineTo(W - PAD - 14, y + 138)
  ctx.stroke()

  if (hasPartyPill) {
    drawPayRow(y + 162, 'Partial Charges Paid by', trip.paidByParty, trip.paidByPartyMode, {
      badgeSuffix: trip.paidByPartyName!.trim(),
      badgeBorder: '#475569',
      badgeBelow: true
    })
  } else {
    drawPayRow(y + 162, 'Partial Charges Paid by Party', trip.paidByParty, trip.paidByPartyMode)
  }

  // 6. Signature Lines centered with labels
  const sigY = H - 28 - 44
  ctx.strokeStyle = '#334155'
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.moveTo(PAD + 6, sigY)
  ctx.lineTo(PAD + 224, sigY)
  ctx.moveTo(W - PAD - 224, sigY)
  ctx.lineTo(W - PAD - 6, sigY)
  ctx.stroke()
  ctx.lineWidth = 1

  ctx.fillStyle = '#334155'
  ctx.font = `600 10.5px ${FONT_SANS}`
  ctx.textAlign = 'center'
  ctx.fillText('Driver Signature', PAD + 115, sigY + 16)
  ctx.fillText('Authorized Signature', W - PAD - 115, sigY + 16)
  ctx.textAlign = 'left'

  // Footer
  ctx.strokeStyle = '#e2e8f0'
  ctx.beginPath()
  ctx.moveTo(PAD, H - 28)
  ctx.lineTo(W - PAD, H - 28)
  ctx.stroke()

  ctx.fillStyle = '#64748b'
  ctx.font = `500 9.5px ${FONT_SANS}`
  ctx.fillText('Silicon Marketing • Trip Sheet', PAD, H - 12)
  ctx.textAlign = 'right'
  ctx.fillText(trip.tripNumber, W - PAD, H - 12)
  ctx.textAlign = 'left'
}

export function downloadTripSheetPng(canvas: HTMLCanvasElement, tripNumber: string): void {
  const link = document.createElement('a')
  link.download = `${tripNumber || 'TripSheet'}.png`
  link.href = canvas.toDataURL('image/png')
  link.click()
}

export function printTripSheetA5(canvas: HTMLCanvasElement, tripNumber: string): void {
  const dataUrl = canvas.toDataURL('image/png')
  const win = window.open('', '_blank', 'width=720,height=960')
  if (!win) return
  win.document.write(`<!DOCTYPE html>
<html>
<head>
  <title>Trip Sheet - ${tripNumber}</title>
  <style>
    @page { size: A5 portrait; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 148mm; height: 210mm; background: #ffffff; }
    body { display: flex; align-items: center; justify-content: center; }
    img { width: 148mm; height: 210mm; object-fit: contain; display: block; }
  </style>
</head>
<body>
  <img src="${dataUrl}" alt="Trip Sheet ${tripNumber}" onload="setTimeout(() => { window.print(); }, 150);" />
</body>
</html>`)
  win.document.close()
}
