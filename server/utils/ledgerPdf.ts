import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import type { LedgerReportData, LedgerTransaction } from './ledger'
import { INTER_REGULAR_B64, INTER_BOLD_B64 } from './fonts/inter'

function formatIndianNumber(num: number | null | undefined): string {
  if (num === null || num === undefined || isNaN(num)) return ''
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
}

interface LedgerPdfPage {
  pageNumber: number
  totalPages: number
  isFirstPage: boolean
  isLastPage: boolean
  rows: LedgerTransaction[]
  broughtForwardDebit: number
  broughtForwardCredit: number
  carriedOverDebit: number
  carriedOverCredit: number
}

function paginateLedger(
  doc: jsPDF,
  transactions: LedgerTransaction[],
  style: 'classic' | 'sm'
): LedgerPdfPage[] {
  const txs = transactions || []
  if (txs.length === 0) {
    return [{
      pageNumber: 1,
      totalPages: 1,
      isFirstPage: true,
      isLastPage: true,
      rows: [],
      broughtForwardDebit: 0,
      broughtForwardCredit: 0,
      carriedOverDebit: 0,
      carriedOverCredit: 0
    }]
  }

  const isSm = style === 'sm'
  const fontName = isSm ? 'Inter' : 'times'
  const particularsWidth = isSm ? 215 : 225
  const vchTypeWidth = isSm ? 57 : 48
  const vchNoWidth = isSm ? 45 : 46
  const baseRowH = isSm ? 15.2 : 13.8
  const paddingH = isSm ? 5.8 : 5.2

  doc.setFont(fontName, 'normal')
  doc.setFontSize(8)

  const txHeights = txs.map(tx => {
    const pLines = doc.splitTextToSize(tx.particulars || '', particularsWidth).length
    const vtLines = doc.splitTextToSize(tx.vchType || '', vchTypeWidth).length
    const vnLines = doc.splitTextToSize(tx.vchNo || '', vchNoWidth).length
    const maxLines = Math.max(pLines, vtLines, vnLines)
    return Math.max(baseRowH, maxLines * 9.8 + paddingH)
  })

  // Foot heights & reserves
  const headH = isSm ? 20 : 18
  const broughtForwardH = isSm ? 16 : 14
  const intermediateBottomReserve = isSm ? 30 : 28 // Carried Over row + continued note
  const lastPageBottomReserve = isSm ? 68 : 58 // Totals + Closing + Balanced Total + note

  // Available vertical heights on A4 (841.89 pt)
  // AutoTable bottom margin is 35 pt (cutoff at 806.89 pt)
  // Page 1: SM startY ~146-150 pt => 800 - 150 = 650 pt.
  const page1MaxAvailable = isSm ? 640 : 638

  // Subpages: startY ~44 pt => 800 - 44 = 756 pt.
  const subPageMaxAvailable = isSm ? 740 : 732

  // Check if ALL transactions fit on Page 1 as a single page
  const totalTxHeight = txHeights.reduce((sum, h) => sum + h, 0)
  if (headH + totalTxHeight + lastPageBottomReserve <= page1MaxAvailable) {
    return [{
      pageNumber: 1,
      totalPages: 1,
      isFirstPage: true,
      isLastPage: true,
      rows: txs,
      broughtForwardDebit: 0,
      broughtForwardCredit: 0,
      carriedOverDebit: 0,
      carriedOverCredit: 0
    }]
  }

  const pages: LedgerPdfPage[] = []
  let currentIndex = 0
  let pageNum = 1
  let runningDebit = 0
  let runningCredit = 0

  while (currentIndex < txs.length) {
    const isFirst = pageNum === 1
    const maxAvailable = isFirst ? page1MaxAvailable : subPageMaxAvailable

    // Reserve for header & top Brought Forward row (on page > 1)
    let currentHeight = headH + (!isFirst ? broughtForwardH : 0)

    const chunk: LedgerTransaction[] = []
    const bfDebit = runningDebit
    const bfCredit = runningCredit

    while (currentIndex < txs.length) {
      const nextRowH = txHeights[currentIndex]
      const isCandidateLast = (currentIndex === txs.length - 1)
      const reserveAtBottom = isCandidateLast ? lastPageBottomReserve : intermediateBottomReserve

      // Check if adding this row would exceed available height
      if (chunk.length > 0 && (currentHeight + nextRowH + reserveAtBottom > maxAvailable)) {
        break
      }

      const row = txs[currentIndex]
      chunk.push(row)
      currentHeight += nextRowH
      if (row.debit) runningDebit += row.debit
      if (row.credit) runningCredit += row.credit
      currentIndex++
    }

    const isLast = currentIndex >= txs.length

    pages.push({
      pageNumber: pageNum,
      totalPages: 0,
      isFirstPage: isFirst,
      isLastPage: isLast,
      rows: chunk,
      broughtForwardDebit: bfDebit,
      broughtForwardCredit: bfCredit,
      carriedOverDebit: runningDebit,
      carriedOverCredit: runningCredit
    })

    pageNum++
  }

  pages.forEach(p => { p.totalPages = pages.length })
  return pages
}

export function generateLedgerVectorPdf(
  ledgerData: LedgerReportData,
  style: 'sm' | 'classic' = 'sm'
): Buffer {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
    compress: true
  })

  // Register modern Inter vector font
  doc.addFileToVFS('Inter-Regular.ttf', INTER_REGULAR_B64)
  doc.addFont('Inter-Regular.ttf', 'Inter', 'normal')
  doc.addFileToVFS('Inter-Bold.ttf', INTER_BOLD_B64)
  doc.addFont('Inter-Bold.ttf', 'Inter', 'bold')

  const pageWidth = doc.internal.pageSize.getWidth() // 595.28 pt
  const pageHeight = doc.internal.pageSize.getHeight() // 841.89 pt
  const margin = 28 // 28 pt (~9.8 mm) margins for generous modern layout
  const contentWidth = pageWidth - (margin * 2) // 539.28 pt

  const pages = paginateLedger(doc, ledgerData.transactions, style)

  if (style === 'classic') {
    // ═══════════════════════════════════════════════════════════════
    // CLASSIC TALLY PRIME LOOK (Traditional serif, double rules)
    // ═══════════════════════════════════════════════════════════════
    pages.forEach((page, pageIdx) => {
      if (pageIdx > 0) {
        doc.addPage('a4', 'portrait')
      }

      let startY = 24

      if (page.isFirstPage) {
        // Top Right: Page indicator
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(8.5)
        doc.setTextColor(40, 40, 40)
        doc.text(`Page 1 of ${page.totalPages}`, pageWidth - margin, startY, { align: 'right' })
        startY += 12

        // Centered Company Header
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(13)
        doc.setTextColor(0, 0, 0)
        doc.text(ledgerData.company.name.toUpperCase(), pageWidth / 2, startY, { align: 'center' })
        startY += 12

        doc.setFont('times', 'italic')
        doc.setFontSize(8.5)
        doc.setTextColor(60, 60, 60)
        doc.text(ledgerData.company.tradeName, pageWidth / 2, startY, { align: 'center' })
        startY += 10

        doc.setFont('times', 'normal')
        doc.setFontSize(7.5)
        doc.setTextColor(70, 70, 70)
        const compAddressLines = ledgerData.company.address.split('\n')
        compAddressLines.forEach(line => {
          doc.text(line.trim().toUpperCase(), pageWidth / 2, startY, { align: 'center' })
          startY += 9
        })
        startY += 4

        // Centered Party Details
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(11.5)
        doc.setTextColor(0, 0, 0)
        doc.text(ledgerData.party.name.toUpperCase(), pageWidth / 2, startY, { align: 'center' })
        startY += 12

        doc.setFont('times', 'normal')
        doc.setFontSize(8)
        doc.setTextColor(60, 60, 60)
        doc.text('Ledger Account', pageWidth / 2, startY, { align: 'center' })
        startY += 10

        if (ledgerData.party.addressLines && ledgerData.party.addressLines.length > 0) {
          doc.setFontSize(7.5)
          doc.setTextColor(70, 70, 70)
          ledgerData.party.addressLines.forEach(line => {
            doc.text(line.trim().toUpperCase(), pageWidth / 2, startY, { align: 'center' })
            startY += 9
          })
        }
        if (ledgerData.party.phone) {
          doc.setFontSize(7.5)
          doc.setTextColor(70, 70, 70)
          doc.text(ledgerData.party.phone, pageWidth / 2, startY, { align: 'center' })
          startY += 9
        }
        startY += 4

        // Period Centered Directly Above Table
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(8.5)
        doc.setTextColor(0, 0, 0)
        doc.text(ledgerData.period.display, pageWidth / 2, startY, { align: 'center' })
        startY += 12
      } else {
        // Subsequent Pages (Page 2+) Short Header
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(8.5)
        doc.setTextColor(0, 0, 0)
        doc.text(ledgerData.company.name.toUpperCase(), margin, 24)

        doc.setFont('helvetica', 'normal')
        doc.setFontSize(8)
        doc.text(`Page ${page.pageNumber} of ${page.totalPages}`, pageWidth - margin, 24, { align: 'right' })

        doc.setFont('helvetica', 'bold')
        doc.setFontSize(8.5)
        doc.text(ledgerData.party.name.toUpperCase(), margin, 34)

        doc.setFont('times', 'normal')
        doc.setFontSize(8)
        doc.setTextColor(70, 70, 70)
        doc.text(`Ledger Account : ${ledgerData.period.display}`, pageWidth - margin, 34, { align: 'right' })

        doc.setDrawColor(0, 0, 0)
        doc.setLineWidth(0.5)
        doc.line(margin, 38, pageWidth - margin, 38)
        startY = 44
      }

      // Build Table Body Rows for this page
      const tableBody: any[] = []

      // 1. Brought Forward row (if page > 1)
      if (!page.isFirstPage) {
        tableBody.push([
          '',
          'Brought Forward',
          '',
          '',
          page.broughtForwardDebit > 0 ? formatIndianNumber(page.broughtForwardDebit) : '',
          page.broughtForwardCredit > 0 ? formatIndianNumber(page.broughtForwardCredit) : ''
        ])
      }

      // 2. Transaction rows for this chunk
      for (const tx of page.rows) {
        tableBody.push([
          tx.date,
          tx.particulars,
          tx.vchType || '',
          tx.vchNo || '',
          tx.debit !== null ? formatIndianNumber(tx.debit) : '',
          tx.credit !== null ? formatIndianNumber(tx.credit) : ''
        ])
      }

      // Build Table Foot Rows for this page
      const tableFoot: any[] = []

      if (!page.isLastPage) {
        // Intermediate page: Carried Over
        tableFoot.push([
          '',
          'Carried Over',
          '',
          '',
          formatIndianNumber(page.carriedOverDebit),
          formatIndianNumber(page.carriedOverCredit)
        ])
      } else {
        // Last page: Totals, Closing Balance, Balanced Total
        tableFoot.push([
          '',
          '',
          '',
          '',
          formatIndianNumber(ledgerData.totals.totalDebit),
          formatIndianNumber(ledgerData.totals.totalCredit)
        ])

        if (ledgerData.totals.closingBalance > 0) {
          const isDr = ledgerData.totals.closingBalanceType === 'Dr'
          tableFoot.push([
            '',
            isDr ? 'By Closing Balance' : 'To Closing Balance',
            '',
            '',
            isDr ? '' : formatIndianNumber(ledgerData.totals.closingBalance),
            isDr ? formatIndianNumber(ledgerData.totals.closingBalance) : ''
          ])
        }

        tableFoot.push([
          '',
          '',
          '',
          '',
          formatIndianNumber(ledgerData.totals.balancedTotal),
          formatIndianNumber(ledgerData.totals.balancedTotal)
        ])
      }

      autoTable(doc, {
        startY,
        head: [['Date', 'Particulars', 'Vch Type', 'Vch No.', 'Debit', 'Credit']],
        body: tableBody,
        foot: tableFoot,
        showFoot: 'lastPage',
        margin: { left: margin, right: margin, top: 40, bottom: 35 },
        theme: 'plain',
        styles: {
          font: 'times',
          fontSize: 8,
          textColor: [0, 0, 0],
          cellPadding: { top: 2.4, bottom: 2.4, left: 3, right: 3 },
          lineColor: [0, 0, 0],
          lineWidth: 0
        },
        headStyles: {
          fontStyle: 'bold',
          fontSize: 8.5,
          lineWidth: { top: 0.75, bottom: 0.75 },
          lineColor: [0, 0, 0]
        },
        footStyles: {
          fontStyle: 'bold',
          fontSize: 8,
          lineWidth: { top: 0.75, bottom: 0.75 },
          lineColor: [0, 0, 0]
        },
        columnStyles: {
          0: { cellWidth: 58, halign: 'left' },
          1: { cellWidth: 'auto', halign: 'left' },
          2: { cellWidth: 58, halign: 'center' },
          3: { cellWidth: 52, halign: 'center' },
          4: { cellWidth: 72, halign: 'right' },
          5: { cellWidth: 72, halign: 'right' }
        },
        didParseCell: (data) => {
          // Explicit column alignments for ALL sections: head, body, foot
          if (data.column.index === 0 || data.column.index === 1) {
            data.cell.styles.halign = 'left'
          } else if (data.column.index === 2 || data.column.index === 3) {
            data.cell.styles.halign = 'center'
          } else if (data.column.index === 4 || data.column.index === 5) {
            data.cell.styles.halign = 'right'
          }

          const rowRaw = data.row.raw as any[]
          if (rowRaw && (rowRaw[1] === 'Brought Forward' || rowRaw[1] === 'Carried Over')) {
            data.cell.styles.fontStyle = 'bold'
          }
        }
      })

      // Intermediate page: "continued ..." indicator
      if (!page.isLastPage) {
        const finalY = (doc as any).lastAutoTable?.finalY || startY
        doc.setFont('times', 'italic')
        doc.setFontSize(8)
        doc.setTextColor(60, 60, 60)
        doc.text('continued ...', pageWidth - margin, finalY + 11, { align: 'right' })
      }
    })

  } else {
    // ═══════════════════════════════════════════════════════════════
    // SM LOOK (MODERN EXECUTIVE BRANDED WITH INTER VECTOR FONT)
    // ═══════════════════════════════════════════════════════════════
    pages.forEach((page, pageIdx) => {
      if (pageIdx > 0) {
        doc.addPage('a4', 'portrait')
      }

      let startY = 18

      if (page.isFirstPage) {
        // Top Brand Gradient Bar
        doc.setFillColor(27, 59, 95) // #1b3b5f
        doc.rect(margin, startY, contentWidth * 0.72, 3.5, 'F')
        doc.setFillColor(217, 37, 70) // #d92546 accent
        doc.rect(margin + contentWidth * 0.72, startY, contentWidth * 0.28, 3.5, 'F')
        startY += 21 // 8.5 pt clearance below the 3.5 pt bar (21.5 pt to 30 pt)

        // Row 1: Company Header (Left) & Document Meta Badge (Right)
        doc.setFont('Inter', 'bold')
        doc.setFontSize(13)
        doc.setTextColor(27, 59, 95)
        doc.text(ledgerData.company.name.toUpperCase(), margin, startY)

        // Document Meta Badge (Right)
        const metaBoxW = 142
        const metaBoxH = 17
        const metaBoxY = startY - 9
        doc.setFillColor(27, 59, 95)
        doc.roundedRect(pageWidth - margin - metaBoxW, metaBoxY, metaBoxW, metaBoxH, 2.5, 2.5, 'F')
        doc.setFont('Inter', 'bold')
        doc.setFontSize(7.5)
        doc.setTextColor(255, 255, 255)
        doc.text('STATEMENT OF ACCOUNT', pageWidth - margin - (metaBoxW / 2), metaBoxY + 11.5, { align: 'center' })

        startY += 13
        doc.setFont('Inter', 'bold')
        doc.setFontSize(8)
        doc.setTextColor(217, 37, 70) // Crimson accent
        doc.text(ledgerData.company.tradeName || 'Trade Name : Silicon Marketing', margin, startY)

        // Right: Period Row with proper vertical clearance
        const periodY = metaBoxY + metaBoxH + 11
        doc.setFont('Inter', 'normal')
        doc.setFontSize(7.5)
        doc.setTextColor(100, 116, 139) // slate-500
        const pVal = ledgerData.period.display
        const pValW = doc.getTextWidth(pVal)
        doc.text('Period: ', pageWidth - margin - pValW - 4, periodY, { align: 'right' })
        doc.setFont('Inter', 'bold')
        doc.setTextColor(27, 59, 95)
        doc.text(pVal, pageWidth - margin, periodY, { align: 'right' })

        startY += 10
        // Left: Only Address (wrapped to 2 lines within left 65% ~350pt)
        doc.setFont('Inter', 'normal')
        doc.setFontSize(7.2)
        doc.setTextColor(71, 85, 105)
        const leftMaxW = contentWidth * 0.65
        const rawCompAddr = (ledgerData.company.address || '')
          .split('\n')
          .map((s: string) => s.trim().replace(/,+$/, ''))
          .filter(Boolean)
          .join(', ')
        const compAddrLines = doc.splitTextToSize(rawCompAddr, leftMaxW)
        compAddrLines.forEach((line: string) => {
          doc.text(line, margin, startY)
          startY += 9
        })

        // Right: Page Indicator
        const pageMetaY = periodY + 9.5
        doc.setFont('Inter', 'normal')
        doc.setFontSize(7.2)
        doc.setTextColor(148, 163, 184)
        doc.text(`Page 1 of ${page.totalPages}`, pageWidth - margin, pageMetaY, { align: 'right' })

        startY += 2
        doc.setDrawColor(226, 232, 240)
        doc.setLineWidth(0.5)
        doc.line(margin, startY, pageWidth - margin, startY)
        startY += 9

        // 3. Customer Box: Two-Column Split Card
        const custBoxY = startY
        const halfW = (contentWidth - 14) / 2

        // Set font & size to Inter bold 10.5 BEFORE measuring party name so wrapping is 100% accurate!
        doc.setFont('Inter', 'bold')
        doc.setFontSize(10.5)
        const partyNameUpper = ledgerData.party.name.toUpperCase()
        const partyLines = doc.splitTextToSize(partyNameUpper, halfW - 24)
        const hasPhone = !!ledgerData.party.phone
        const partyGstin = ledgerData.party.gstin

        // Prepare & wrap Party Address Info (filter out phone numbers so only pure address lines appear)
        doc.setFont('Inter', 'normal')
        doc.setFontSize(7.5)
        const cleanAddrLines = (ledgerData.party.addressLines && ledgerData.party.addressLines.length > 0)
          ? ledgerData.party.addressLines
              .map((s: string) => s.trim().replace(/,+$/, ''))
              .filter((s: string) => s && !/^[\d\s+-]{6,}$/.test(s))
          : []

        const wrappedAddrLines: string[] = []
        cleanAddrLines.forEach((l: string) => {
          const split = doc.splitTextToSize(l, halfW - 24)
          wrappedAddrLines.push(...split)
        })

        // Calculate height dynamically
        const leftContentH = 14 + (partyLines.length * 13) + (hasPhone ? 11 : 0) + (partyGstin ? 10 : 0) + 8
        const rightContentH = 14 + (wrappedAddrLines.length * 9.5) + 8
        const custBoxH = Math.max(50, Math.max(leftContentH, rightContentH))

        // Card Background
        doc.setFillColor(248, 250, 252) // slate-50
        doc.setDrawColor(226, 232, 240) // slate-200
        doc.roundedRect(margin, custBoxY, contentWidth, custBoxH, 4, 4, 'FD')

        // Vertical Divider in Middle
        const dividerX = margin + halfW + 7
        doc.setDrawColor(226, 232, 240)
        doc.setLineWidth(0.5)
        doc.line(dividerX, custBoxY + 7, dividerX, custBoxY + custBoxH - 7)

        // --- LEFT COLUMN: Party Info ---
        const leftX = margin + 12
        let cY = custBoxY + 12
        doc.setFont('Inter', 'bold')
        doc.setFontSize(6.8)
        doc.setTextColor(148, 163, 184) // slate-400
        doc.text('PARTY DETAILS', leftX, cY)

        cY += 12
        doc.setFont('Inter', 'bold')
        doc.setFontSize(10.5)
        doc.setTextColor(27, 59, 95) // Deep Navy
        partyLines.forEach((line: string) => {
          doc.text(line, leftX, cY)
          cY += 13
        })

        if (hasPhone) {
          doc.setFont('Inter', 'normal')
          doc.setFontSize(7.5)
          doc.setTextColor(100, 116, 139)
          doc.text('Contact No: ', leftX, cY)
          doc.setFont('Inter', 'bold')
          doc.setTextColor(30, 41, 59)
          doc.text(ledgerData.party.phone, leftX + doc.getTextWidth('Contact No: '), cY)
          cY += 10
        }

        if (partyGstin) {
          doc.setFont('Inter', 'normal')
          doc.setFontSize(7.2)
          doc.setTextColor(100, 116, 139)
          doc.text('GSTIN: ', leftX, cY)
          doc.setFont('Inter', 'bold')
          doc.setTextColor(27, 59, 95)
          doc.text(partyGstin, leftX + doc.getTextWidth('GSTIN: '), cY)
        }

        // --- RIGHT COLUMN: Party Address ---
        const rightX = dividerX + 12
        let rY = custBoxY + 12
        doc.setFont('Inter', 'bold')
        doc.setFontSize(6.8)
        doc.setTextColor(148, 163, 184)
        doc.text('PARTY ADDRESS', rightX, rY)

        rY += 12
        doc.setFont('Inter', 'normal')
        doc.setFontSize(7.5)
        doc.setTextColor(51, 65, 85)
        if (wrappedAddrLines.length > 0) {
          wrappedAddrLines.forEach((line: string) => {
            doc.text(line, rightX, rY)
            rY += 9.5
          })
        } else {
          doc.text('—', rightX, rY)
        }

        startY = custBoxY + custBoxH + 8
      } else {
        // Subsequent Pages (Page 2+) Clean Strip Header
        doc.setFillColor(27, 59, 95)
        doc.rect(margin, 18, contentWidth * 0.7, 2, 'F')
        doc.setFillColor(217, 37, 70)
        doc.rect(margin + contentWidth * 0.7, 18, contentWidth * 0.3, 2, 'F')

        doc.setFont('Inter', 'bold')
        doc.setFontSize(8)
        doc.setTextColor(27, 59, 95)
        const compUpper = ledgerData.company.name.toUpperCase()
        doc.text(compUpper, margin, 30)
        let currX = margin + doc.getTextWidth(compUpper)

        doc.setFont('Inter', 'normal')
        doc.setTextColor(148, 163, 184)
        doc.text('  •  ', currX, 30)
        currX += doc.getTextWidth('  •  ')

        doc.setFont('Inter', 'bold')
        doc.setTextColor(30, 41, 59)
        const partyUpper = ledgerData.party.name.toUpperCase()
        const maxPartyWidth = (pageWidth - margin - 170) - currX
        let partyDisplay = partyUpper
        if (doc.getTextWidth(partyDisplay) > maxPartyWidth) {
          while (partyDisplay.length > 0 && doc.getTextWidth(partyDisplay + '...') > maxPartyWidth) {
            partyDisplay = partyDisplay.slice(0, -1).trim()
          }
          partyDisplay = partyDisplay + '...'
        }
        doc.text(partyDisplay, currX, 30)
        currX += doc.getTextWidth(partyDisplay)

        doc.setFont('Inter', 'normal')
        doc.setTextColor(100, 116, 139)
        doc.text('  •  Statement of Account', currX, 30)

        doc.setFont('Inter', 'normal')
        doc.setFontSize(7.5)
        doc.setTextColor(148, 163, 184)
        doc.text(`Page ${page.pageNumber} of ${page.totalPages}`, pageWidth - margin, 30, { align: 'right' })

        doc.setDrawColor(226, 232, 240)
        doc.setLineWidth(0.5)
        doc.line(margin, 34, pageWidth - margin, 34)
        startY = 42
      }

      // Build Table Body Rows for this page
      const tableBody: any[] = []

      // 1. Brought Forward row (if page > 1)
      if (!page.isFirstPage) {
        tableBody.push([
          '',
          'Brought Forward',
          '-',
          '-',
          page.broughtForwardDebit > 0 ? formatIndianNumber(page.broughtForwardDebit) : '',
          page.broughtForwardCredit > 0 ? formatIndianNumber(page.broughtForwardCredit) : ''
        ])
      }

      // 2. Transaction rows for this chunk
      for (const tx of page.rows) {
        tableBody.push([
          tx.date,
          tx.particulars,
          tx.vchType || '-',
          tx.vchNo || '-',
          tx.debit !== null ? formatIndianNumber(tx.debit) : '',
          tx.credit !== null ? formatIndianNumber(tx.credit) : ''
        ])
      }

      // Build Table Foot Rows for this page
      const tableFoot: any[] = []

      if (!page.isLastPage) {
        // Intermediate page: Carried Over
        tableFoot.push([
          '',
          'Carried Over',
          '-',
          '-',
          formatIndianNumber(page.carriedOverDebit),
          formatIndianNumber(page.carriedOverCredit)
        ])
      } else {
        // Last page: Totals, Closing Balance, Balanced Total
        tableFoot.push([
          '',
          'Totals',
          '',
          '',
          formatIndianNumber(ledgerData.totals.totalDebit),
          formatIndianNumber(ledgerData.totals.totalCredit)
        ])

        if (ledgerData.totals.closingBalance > 0) {
          const isDr = ledgerData.totals.closingBalanceType === 'Dr'
          tableFoot.push([
            ledgerData.period.to,
            isDr ? 'By Closing Balance (Dr)' : 'To Closing Balance (Cr)',
            '',
            '',
            isDr ? '' : formatIndianNumber(ledgerData.totals.closingBalance),
            isDr ? formatIndianNumber(ledgerData.totals.closingBalance) : ''
          ])
        }

        tableFoot.push([
          '',
          '',
          '',
          '',
          formatIndianNumber(ledgerData.totals.balancedTotal),
          formatIndianNumber(ledgerData.totals.balancedTotal)
        ])
      }

      autoTable(doc, {
        startY,
        head: [['Date', 'Particulars', 'Vch Type', 'Vch No.', 'Debit (Rs.)', 'Credit (Rs.)']],
        body: tableBody,
        foot: tableFoot,
        showFoot: 'lastPage',
        margin: { left: margin, right: margin, top: 40, bottom: 35 },
        theme: 'grid',
        styles: {
          font: 'Inter',
          fontSize: 7.8,
          textColor: [15, 23, 42], // slate-900
          cellPadding: { top: 2.8, bottom: 2.8, left: 3.5, right: 3.5 },
          lineColor: [226, 232, 240],
          lineWidth: 0.4
        },
        headStyles: {
          fillColor: [27, 59, 95], // Navy #1b3b5f
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 7.8,
          cellPadding: { top: 4.0, bottom: 4.0, left: 3.5, right: 3.5 }
        },
        footStyles: {
          fillColor: [241, 245, 249], // slate-100
          textColor: [27, 59, 95],
          fontStyle: 'bold',
          fontSize: 7.8,
          cellPadding: { top: 3.5, bottom: 3.5, left: 3.5, right: 3.5 }
        },
        alternateRowStyles: {
          fillColor: [250, 252, 255]
        },
        columnStyles: {
          0: { cellWidth: 58, halign: 'left' },
          1: { cellWidth: 'auto', halign: 'left' },
          2: { cellWidth: 64, halign: 'center' },
          3: { cellWidth: 52, halign: 'center' },
          4: { cellWidth: 74, halign: 'right' },
          5: { cellWidth: 74, halign: 'right' }
        },
        didParseCell: (data) => {
          // Explicit column alignments for ALL sections: head, body, foot
          if (data.column.index === 0 || data.column.index === 1) {
            data.cell.styles.halign = 'left'
          } else if (data.column.index === 2 || data.column.index === 3) {
            data.cell.styles.halign = 'center'
          } else if (data.column.index === 4 || data.column.index === 5) {
            data.cell.styles.halign = 'right'
          }

          const rowRaw = data.row.raw as any[]
          if (rowRaw && (rowRaw[1] === 'Brought Forward' || rowRaw[1] === 'Carried Over')) {
            data.cell.styles.fontStyle = 'bold'
            data.cell.styles.fillColor = [241, 245, 249] // slate-100
            if (data.column.index === 4) {
              data.cell.styles.textColor = [27, 59, 95] // Navy
            } else if (data.column.index === 5) {
              data.cell.styles.textColor = [4, 120, 87] // Emerald
            }
          }
          if (data.section === 'foot' && rowRaw && typeof rowRaw[1] === 'string' && rowRaw[1].includes('Closing Balance')) {
            data.cell.styles.fillColor = [254, 243, 199] // amber-100 highlight
            data.cell.styles.textColor = [146, 64, 14] // amber-800
          }
        }
      })

      const finalY = (doc as any).lastAutoTable?.finalY || startY

      // Intermediate page: "continued ..." note
      if (!page.isLastPage) {
        doc.setFont('Inter', 'normal')
        doc.setFontSize(7)
        doc.setTextColor(148, 163, 184)
        doc.text('continued ...', pageWidth - margin, finalY + 10, { align: 'right' })
      }

      // Running Footer on every page
      const footerY = pageHeight - 16
      doc.setDrawColor(226, 232, 240)
      doc.setLineWidth(0.4)
      doc.line(margin, footerY - 6, pageWidth - margin, footerY - 6)

      doc.setFont('Inter', 'normal')
      doc.setFontSize(7)
      doc.setTextColor(148, 163, 184)
      doc.text(
        'Computer generated statement • Sri Lakshmi Plywoods (Silicon Marketing)',
        margin,
        footerY
      )
      doc.text(
        `Page ${page.pageNumber} of ${page.totalPages}`,
        pageWidth - margin,
        footerY,
        { align: 'right' }
      )

      // Balance Confirmation Note on Last Page
      if (page.isLastPage && finalY <= pageHeight - 45) {
        doc.setFont('Inter', 'normal')
        doc.setFontSize(7)
        doc.setTextColor(100, 116, 139)
        doc.text(
          'Note: Please verify this statement. If no discrepancy is reported within 7 days, this balance will be deemed confirmed.',
          margin,
          finalY + 12
        )
      }
    })
  }

  return Buffer.from(doc.output('arraybuffer'))
}
