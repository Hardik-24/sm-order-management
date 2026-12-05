const fs = require('fs');
const path = require('path');
const { jsPDF } = require('jspdf');
const autoTable = require('jspdf-autotable').default || require('jspdf-autotable');
const { createCanvas } = require('@napi-rs/canvas');
const { PrismaClient } = require('@prisma/client');

const { createJiti } = require('jiti');
const jiti = createJiti(__filename, {
  alias: {
    '~~': path.resolve(__dirname, '..'),
    '~': path.resolve(__dirname, '..')
  }
});
const { INTER_REGULAR_B64, INTER_BOLD_B64 } = jiti('../server/utils/fonts/inter.ts');

const prisma = new PrismaClient();
const artifactDir = 'C:/Users/hdpat/.gemini/antigravity/brain/3524798d-b98f-4577-b47b-92b49b7e7dda';

function formatIndianNumber(num) {
  if (num === null || num === undefined || isNaN(num)) return '0.00';
  return Number(num).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function formatDateDisplay(d) {
  const date = new Date(d);
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

async function generateExactQuotationVectorPdf(quote) {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
    compress: true
  });

  // Embed Inter Vector Fonts
  doc.addFileToVFS('Inter-Regular.ttf', INTER_REGULAR_B64);
  doc.addFont('Inter-Regular.ttf', 'Inter', 'normal');
  doc.addFileToVFS('Inter-Bold.ttf', INTER_BOLD_B64);
  doc.addFont('Inter-Bold.ttf', 'Inter', 'bold');

  const pageWidth = doc.internal.pageSize.getWidth(); // 595.28 pt
  const pageHeight = doc.internal.pageSize.getHeight(); // 841.89 pt
  const margin = 28;
  const contentWidth = pageWidth - (margin * 2); // 539.28 pt

  let startY = 20;

  // 1. Top Gradient Bar (Navy -> Crimson -> Navy)
  // Matching: class="h-1.5 w-full bg-gradient-to-r from-[#1b3b5f] via-[#d92546] to-[#1b3b5f] rounded-full"
  doc.setFillColor(27, 59, 95); // #1b3b5f Navy (left 40%)
  doc.rect(margin, startY, contentWidth * 0.40, 3.5, 'F');
  doc.setFillColor(217, 37, 70); // #d92546 Crimson (middle 20%)
  doc.rect(margin + contentWidth * 0.40, startY, contentWidth * 0.20, 3.5, 'F');
  doc.setFillColor(27, 59, 95); // #1b3b5f Navy (right 40%)
  doc.rect(margin + contentWidth * 0.60, startY, contentWidth * 0.40, 3.5, 'F');
  startY += 16;

  // 2. Header: Official Silicon Marketing Logo (Left) & Price Quotation Metadata (Right)
  const logoPath = path.resolve(__dirname, '../public/images/logo-original.png');
  const logoW = 75;
  const logoH = 50; // Aspect ratio ~1.5

  if (fs.existsSync(logoPath)) {
    const logoBase64 = fs.readFileSync(logoPath).toString('base64');
    doc.addImage(`data:image/png;base64,${logoBase64}`, 'PNG', margin, startY, logoW, logoH);
  } else {
    doc.setFont('Inter', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(27, 59, 95);
    doc.text('SILICON MARKETING', margin, startY + 20);
  }

  // Right Header Meta
  // 2a. PRICE QUOTATION Pill Badge
  const metaBoxW = 118;
  const metaBoxH = 17;
  const metaBoxX = pageWidth - margin - metaBoxW;
  const metaBoxY = startY;

  doc.setFillColor(27, 59, 95); // Deep Navy
  doc.roundedRect(metaBoxX, metaBoxY, metaBoxW, metaBoxH, 3, 3, 'F');
  doc.setFont('Inter', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(255, 255, 255);
  doc.text('PRICE QUOTATION', metaBoxX + (metaBoxW / 2), metaBoxY + 11.5, { align: 'center' });

  // 2b. Quote Number
  const quoteNoY = metaBoxY + metaBoxH + 12;
  doc.setFont('Inter', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(27, 59, 95);
  doc.text(quote.quoteNumber, pageWidth - margin, quoteNoY, { align: 'right' });

  // 2c. Date
  const dateY = quoteNoY + 11;
  doc.setFont('Inter', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184); // slate-400
  const dateVal = formatDateDisplay(quote.createdAt);
  const dateValW = doc.getTextWidth(dateVal);
  doc.text('Date: ', pageWidth - margin - dateValW - 4, dateY, { align: 'right' });
  doc.setFont('Inter', 'bold');
  doc.setTextColor(30, 41, 59);
  doc.text(dateVal, pageWidth - margin, dateY, { align: 'right' });

  // 2d. Validity Badge (matching bg-emerald-50 border-emerald-200)
  const valBadgeW = 86;
  const valBadgeH = 13.5;
  const valBadgeX = pageWidth - margin - valBadgeW;
  const valBadgeY = dateY + 4;
  doc.setFillColor(236, 253, 245); // emerald-50
  doc.setDrawColor(167, 243, 208); // emerald-200
  doc.setLineWidth(0.6);
  doc.roundedRect(valBadgeX, valBadgeY, valBadgeW, valBadgeH, 2.5, 2.5, 'FD');

  doc.setFont('Inter', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(27, 59, 95);
  doc.text(`Valid for ${quote.validityDays || 7} days`, valBadgeX + (valBadgeW / 2), valBadgeY + 9.5, { align: 'center' });

  startY = Math.max(startY + logoH + 6, valBadgeY + valBadgeH + 8);

  // Subtle Header Divider
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.5);
  doc.line(margin, startY, pageWidth - margin, startY);
  startY += 8;

  // 3. Customer Details & Issued By Card (matching bg-slate-50 border-slate-200 rounded-xl)
  const custBoxY = startY;
  const halfW = (contentWidth - 14) / 2;
  const custBoxH = 48;

  doc.setFillColor(248, 250, 252); // slate-50
  doc.setDrawColor(226, 232, 240); // slate-200
  doc.setLineWidth(0.5);
  doc.roundedRect(margin, custBoxY, contentWidth, custBoxH, 4, 4, 'FD');

  const dividerX = margin + halfW + 7;
  doc.line(dividerX, custBoxY + 6, dividerX, custBoxY + custBoxH - 6);

  // Left Column: Customer Details
  const leftX = margin + 12;
  let cY = custBoxY + 11;
  doc.setFont('Inter', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(148, 163, 184); // slate-400
  doc.text('CUSTOMER DETAILS:', leftX, cY);

  cY += 12;
  doc.setFont('Inter', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(27, 59, 95); // Deep Navy
  doc.text(quote.customerName.toUpperCase(), leftX, cY);

  cY += 11;
  doc.setFont('Inter', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  const custParts = [];
  if (quote.customerPhone) custParts.push(`+91 ${quote.customerPhone}`);
  if (quote.customerPlace) custParts.push(quote.customerPlace);
  doc.text(custParts.join('   •   ') || 'Valued Customer', leftX, cY);

  // Right Column: Issued By
  const rightX = dividerX + 12;
  let rY = custBoxY + 11;
  doc.setFont('Inter', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(148, 163, 184);
  doc.text('ISSUED BY:', rightX, rY);

  rY += 12;
  doc.setFont('Inter', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(27, 59, 95);
  doc.text('Silicon Marketing', rightX, rY);

  rY += 11;
  doc.setFont('Inter', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  const repName = quote.requestedByName || quote.createdByName || 'Sales Desk';
  doc.text('Rep: ', rightX, rY);
  doc.setFont('Inter', 'bold');
  doc.setTextColor(30, 41, 59);
  doc.text(repName, rightX + doc.getTextWidth('Rep: '), rY);

  startY = custBoxY + custBoxH + 10;

  // 4. Items Table
  const items = Array.isArray(quote.items) ? quote.items : [];
  const hasDiscounts = items.some(it => it.discount && Number(it.discount) > 0);

  const headRow = [
    '#',
    'Article No.',
    'Product Description',
    'Brand',
    'Qty',
    'MRP (₹)',
    ...(hasDiscounts ? ['Disc %'] : []),
    'UoM',
    'Rate (₹)',
    'Total (₹)'
  ];

  const bodyRows = items.map((it, idx) => {
    const qty = Number(it.quantity) || 1;
    const mrp = Number(it.mrp) || 0;
    const disc = Number(it.discount) || 0;
    const rate = mrp * (1 - (disc / 100));
    const amount = rate * qty;

    return [
      idx + 1,
      it.articleNumber || '-',
      it.description || '',
      it.brand || '-',
      qty,
      formatIndianNumber(mrp),
      ...(hasDiscounts ? [`${disc}%`] : []),
      it.uom || 'NOS',
      formatIndianNumber(rate),
      formatIndianNumber(amount)
    ];
  });

  autoTable(doc, {
    startY,
    head: [headRow],
    body: bodyRows,
    margin: { left: margin, right: margin, bottom: 170 },
    theme: 'plain',
    styles: {
      font: 'Inter',
      fontSize: 7.5,
      textColor: [30, 41, 59],
      cellPadding: { top: 3.5, bottom: 3.5, left: 3, right: 3 },
      lineColor: [241, 245, 249],
      lineWidth: { bottom: 0.5 }
    },
    headStyles: {
      fillColor: [27, 59, 95], // #1b3b5f Deep Navy
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.2,
      cellPadding: { top: 4.5, bottom: 4.5, left: 3, right: 3 },
      lineColor: [27, 59, 95]
    },
    columnStyles: hasDiscounts ? {
      0: { cellWidth: 20, halign: 'center', textColor: [100, 116, 139] },
      1: { cellWidth: 55, halign: 'left', fontStyle: 'bold', textColor: [27, 59, 95] },
      2: { cellWidth: 'auto', halign: 'left', fontStyle: 'bold', textColor: [15, 23, 42] },
      3: { cellWidth: 35, halign: 'center', fontStyle: 'bold', textColor: [71, 85, 105] },
      4: { cellWidth: 32, halign: 'center', fontStyle: 'bold' },
      5: { cellWidth: 48, halign: 'right', textColor: [71, 85, 105] },
      6: { cellWidth: 35, halign: 'center', textColor: [4, 120, 87], fontStyle: 'bold' }, // emerald-700
      7: { cellWidth: 30, halign: 'center', textColor: [100, 116, 139] },
      8: { cellWidth: 52, halign: 'right', fontStyle: 'bold', textColor: [27, 59, 95] },
      9: { cellWidth: 55, halign: 'right', fontStyle: 'bold', textColor: [15, 23, 42] }
    } : {
      0: { cellWidth: 22, halign: 'center', textColor: [100, 116, 139] },
      1: { cellWidth: 65, halign: 'left', fontStyle: 'bold', textColor: [27, 59, 95] },
      2: { cellWidth: 'auto', halign: 'left', fontStyle: 'bold', textColor: [15, 23, 42] },
      3: { cellWidth: 40, halign: 'center', fontStyle: 'bold', textColor: [71, 85, 105] },
      4: { cellWidth: 35, halign: 'center', fontStyle: 'bold' },
      5: { cellWidth: 55, halign: 'right', textColor: [71, 85, 105] },
      6: { cellWidth: 35, halign: 'center', textColor: [100, 116, 139] },
      7: { cellWidth: 60, halign: 'right', fontStyle: 'bold', textColor: [27, 59, 95] },
      8: { cellWidth: 65, halign: 'right', fontStyle: 'bold', textColor: [15, 23, 42] }
    },
    didDrawCell: (data) => {
      // Draw green stock pill on Qty cell if in stock
      if (data.section === 'body' && data.column.index === 4) {
        const cell = data.cell;
        doc.setFillColor(230, 244, 234); // #e6f4ea
        doc.roundedRect(cell.x + 4, cell.y + 2, cell.width - 8, cell.height - 4, 2, 2, 'F');
        doc.setFont('Inter', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(19, 115, 51); // #137333
        doc.text(String(data.cell.raw), cell.x + (cell.width / 2), cell.y + (cell.height / 2) + 2.5, { align: 'center' });
      }
    }
  });

  const tableFinalY = doc.lastAutoTable.finalY + 8;

  // 5. Availability Legend (matching: bg-slate-50 border-slate-200)
  const legBoxH = 15;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.5);
  doc.roundedRect(margin, tableFinalY, contentWidth, legBoxH, 3, 3, 'FD');

  let legX = margin + 10;
  doc.setFont('Inter', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(148, 163, 184); // slate-400
  doc.text('AVAILABILITY:', legX, tableFinalY + 10);
  legX += doc.getTextWidth('AVAILABILITY:') + 10;

  // In Stock Dot
  doc.setFillColor(16, 185, 129); // emerald-500
  doc.circle(legX + 3, tableFinalY + 7.5, 2.5, 'F');
  legX += 8;
  doc.setFont('Inter', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(15, 23, 42);
  doc.text('In Stock', legX, tableFinalY + 10);
  legX += doc.getTextWidth('In Stock') + 3;
  doc.setFont('Inter', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text('(Ready to dispatch)', legX, tableFinalY + 10);
  legX += doc.getTextWidth('(Ready to dispatch)') + 12;

  // Against Order Dot
  doc.setFillColor(245, 158, 11); // amber-500
  doc.circle(legX + 3, tableFinalY + 7.5, 2.5, 'F');
  legX += 8;
  doc.setFont('Inter', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('Against Order', legX, tableFinalY + 10);
  legX += doc.getTextWidth('Against Order') + 3;
  doc.setFont('Inter', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text('(Lead time: 3–4 working days)', legX, tableFinalY + 10);

  // 6. Summary Section: Terms (Left 58%) & Financial Card (Right 42%)
  const summaryTopY = tableFinalY + legBoxH + 10;
  const cardW = 195;
  const cardX = pageWidth - margin - cardW;
  const termsW = contentWidth - cardW - 14;

  // Left: Terms
  let tY = summaryTopY;
  doc.setFont('Inter', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(27, 59, 95);
  doc.text('TERMS:', margin, tY);

  tY += 10;
  doc.setFont('Inter', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105);
  doc.text(`• Rates valid for `, margin, tY);
  doc.setFont('Inter', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`${quote.validityDays || 7} days`, margin + doc.getTextWidth('• Rates valid for '), tY);
  doc.setFont('Inter', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(` from issue date.`, margin + doc.getTextWidth(`• Rates valid for ${quote.validityDays || 7} days`), tY);

  tY += 9;
  doc.text('• Subject to material stock availability at the time of order confirmation.', margin, tY);

  tY += 9;
  doc.setFont('Inter', 'bold');
  doc.setTextColor(190, 18, 60); // rose-700
  doc.text('• No return or exchange once order is processed.', margin, tY);

  if (quote.quoteNotes) {
    tY += 9;
    doc.setFont('Inter', 'bold');
    doc.setTextColor(30, 41, 59);
    doc.text(`• ${quote.quoteNotes}`, margin, tY);
  }

  // Right: Financial Card (matching bg-slate-50 border-slate-200)
  const cardH = 88;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.5);
  doc.roundedRect(cardX, summaryTopY - 4, cardW, cardH, 4, 4, 'FD');

  let fY = summaryTopY + 7;

  // Total MRP
  doc.setFont('Inter', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  doc.text('Total MRP:', cardX + 8, fY);
  doc.text(`₹ ${formatIndianNumber(quote.totalMrp)}`, pageWidth - margin - 8, fY, { align: 'right' });
  fY += 12;

  // Total Discount
  if (Number(quote.discountAmount) > 0) {
    doc.setTextColor(4, 120, 87); // emerald-700
    doc.text('Total Discount:', cardX + 8, fY);
    doc.text(`- ₹ ${formatIndianNumber(quote.discountAmount)}`, pageWidth - margin - 8, fY, { align: 'right' });
    fY += 12;
  }

  // Subtotal Divider
  doc.setDrawColor(226, 232, 240);
  doc.line(cardX + 8, fY - 3, pageWidth - margin - 8, fY - 3);

  // Subtotal
  doc.setFont('Inter', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('Subtotal:', cardX + 8, fY + 4);
  doc.text(`₹ ${formatIndianNumber(quote.subtotal)}`, pageWidth - margin - 8, fY + 4, { align: 'right' });
  fY += 15;

  // GST
  if (quote.taxMode === 'EXTRA') {
    doc.setFont('Inter', 'bold');
    doc.setTextColor(71, 85, 105);
    doc.text('GST:', cardX + 8, fY);
    doc.setTextColor(2, 132, 199); // sky-600
    doc.text(`+ ₹ ${formatIndianNumber(quote.gstAmount)}`, pageWidth - margin - 8, fY, { align: 'right' });
    fY += 14;
  }

  // Grand Total Banner with Double Rules (matching border-t-2 border-b-2)
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(1.0);
  doc.line(cardX + 8, fY - 3, pageWidth - margin - 8, fY - 3);

  doc.setFont('Inter', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(27, 59, 95); // #1b3b5f
  doc.text('GRAND TOTAL:', cardX + 8, fY + 6);
  doc.text(`₹ ${formatIndianNumber(quote.grandTotal)}`, pageWidth - margin - 8, fY + 6, { align: 'right' });

  doc.line(cardX + 8, fY + 11, pageWidth - margin - 8, fY + 11);

  // 7. Nondisclosure Obligations Notice (matching pt-3 border-t text-[9px])
  const noticeY = summaryTopY + cardH + 10;
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.5);
  doc.line(margin, noticeY - 4, pageWidth - margin, noticeY - 4);

  doc.setFont('Inter', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(0, 0, 0);
  doc.text('Nondisclosure obligations: ', margin, noticeY + 3);
  const ndaPrefixW = doc.getTextWidth('Nondisclosure obligations: ');
  doc.setFont('Inter', 'normal');
  doc.setTextColor(71, 85, 105);
  const ndaText = 'In general, recipients of confidential information are subject to an affirmative duty to keep the information confidential, and not to disclose it to third parties except as expressly permitted by the agreement.';
  const ndaLines = doc.splitTextToSize(ndaText, contentWidth - ndaPrefixW);
  doc.text(ndaLines[0], margin + ndaPrefixW, noticeY + 3);
  if (ndaLines.length > 1) {
    doc.text(ndaLines.slice(1).join(' '), margin, noticeY + 11);
  }

  // 8. Bottom Footer Signoff (matching px-8 pb-6 pt-4 border-t)
  const footerSignoffY = pageHeight - 34;
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, footerSignoffY - 6, pageWidth - margin, footerSignoffY - 6);

  // Left Footer
  doc.setFont('Inter', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Silicon Marketing • Price Quotation', margin, footerSignoffY + 4);
  doc.setFont('Inter', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(148, 163, 184);
  doc.text('Order Workspace Verified', margin, footerSignoffY + 13);

  // Right Footer: Signature & Signatory
  const sigBoxW = 100;
  const sigBoxX = pageWidth - margin - sigBoxW;

  if (quote.signature && quote.signature.startsWith('data:image')) {
    try {
      doc.addImage(quote.signature, 'PNG', sigBoxX + 15, footerSignoffY - 24, 70, 22);
    } catch (_) {}
  }

  doc.setDrawColor(156, 163, 175); // gray-400
  doc.setLineWidth(0.6);
  doc.line(sigBoxX, footerSignoffY + 2, pageWidth - margin, footerSignoffY + 2);

  doc.setFont('Inter', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(30, 41, 59);
  doc.text('Authorized Signatory', sigBoxX + (sigBoxW / 2), footerSignoffY + 10, { align: 'center' });

  doc.setFont('Inter', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(148, 163, 184);
  doc.text(repName, sigBoxX + (sigBoxW / 2), footerSignoffY + 17, { align: 'center' });

  return Buffer.from(doc.output('arraybuffer'));
}

async function main() {
  console.log('Fetching sample quotation QT-2611-0018 from DB...');
  const quote = await prisma.quotation.findFirst({
    where: { quoteNumber: 'QT-2611-0018' }
  });

  if (!quote) {
    console.error('Quote QT-2611-0018 not found.');
    return;
  }

  console.log(`Generating exact replica vector PDF for ${quote.quoteNumber}...`);
  const pdfBuf = await generateExactQuotationVectorPdf(quote);

  const pdfPath = path.join(artifactDir, 'quotation_exact_replica_preview.pdf');
  fs.writeFileSync(pdfPath, pdfBuf);
  console.log(`Saved replica vector PDF to: ${pdfPath} (${(pdfBuf.length / 1024).toFixed(1)} KB)`);

  // Render to high-res PNG for visual inspection
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(pdfBuf) });
  const pdfDoc = await loadingTask.promise;
  const page = await pdfDoc.getPage(1);
  const viewport = page.getViewport({ scale: 2.0 }); // 2x high-resolution
  const canvas = createCanvas(viewport.width, viewport.height);
  const ctx = canvas.getContext('2d');

  await page.render({ canvasContext: ctx, viewport: viewport }).promise;

  const pngPath = path.join(artifactDir, 'quotation_exact_replica_preview.png');
  fs.writeFileSync(pngPath, canvas.toBuffer('image/png'));
  console.log(`Saved replica preview image to: ${pngPath}`);
}

main().catch(console.error).finally(() => prisma.$disconnect());
