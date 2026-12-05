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
const artifactDir = 'C:/Users/hdpat/.gemini/antigravity/brain/058f9d71-3850-426c-b49d-55d602d60718';

function formatIndianNumber(num) {
  if (num === null || num === undefined || isNaN(num)) return '0.00';
  return Number(num).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function numberToIndianWords(num) {
  num = Math.round(Number(num));
  if (num === 0) return 'Zero Rupees Only';

  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function inWords(n) {
    if (n < 20) return a[n];
    if (n < 100) return b[Math.floor(n / 10)] + (n % 10 !== 0 ? ' ' + a[n % 10] : '');
    if (n < 1000) return a[Math.floor(n / 100)] + ' Hundred' + (n % 100 !== 0 ? ' and ' + inWords(n % 100) : '');
    if (n < 100000) return inWords(Math.floor(n / 1000)) + ' Thousand' + (n % 1000 !== 0 ? ' ' + inWords(n % 1000) : '');
    if (n < 10000000) return inWords(Math.floor(n / 100000)) + ' Lakh' + (n % 100000 !== 0 ? ' ' + inWords(n % 100000) : '');
    return inWords(Math.floor(n / 10000000)) + ' Crore' + (n % 10000000 !== 0 ? ' ' + inWords(n % 10000000) : '');
  }

  return inWords(num) + ' Rupees Only';
}

async function generateQuotationPdf(quote) {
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
  const margin = 26;
  const contentWidth = pageWidth - (margin * 2); // 543.28 pt

  let startY = 18;

  // 1. Top Brand Gradient Bar (Navy -> Crimson -> Navy)
  doc.setFillColor(27, 59, 95); // #1b3b5f Navy
  doc.rect(margin, startY, contentWidth * 0.40, 3.5, 'F');
  doc.setFillColor(217, 37, 70); // #d92546 Crimson
  doc.rect(margin + contentWidth * 0.40, startY, contentWidth * 0.20, 3.5, 'F');
  doc.setFillColor(27, 59, 95); // #1b3b5f Navy
  doc.rect(margin + contentWidth * 0.60, startY, contentWidth * 0.40, 3.5, 'F');
  startY += 15;

  // 2. Header: Official Logo on Left & Metadata on Right
  const logoPath = path.resolve(__dirname, '../public/images/logo-original.png');
  const logoW = 82;
  const logoH = 52;

  if (fs.existsSync(logoPath)) {
    const logoBase64 = fs.readFileSync(logoPath).toString('base64');
    doc.addImage(`data:image/png;base64,${logoBase64}`, 'PNG', margin, startY, logoW, logoH);
  } else {
    doc.setFont('Inter', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(27, 59, 95);
    doc.text('SILICON MARKETING', margin, startY + 22);
  }

  // Right Header Meta Column
  const metaBoxW = 112;
  const metaBoxH = 16.5;
  const metaBoxX = pageWidth - margin - metaBoxW;
  const metaBoxY = startY + 2;

  // 2a. PRICE QUOTATION Pill
  doc.setFillColor(27, 59, 95); // Deep Navy #1b3b5f
  doc.roundedRect(metaBoxX, metaBoxY, metaBoxW, metaBoxH, 3.5, 3.5, 'F');
  doc.setFont('Inter', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(255, 255, 255);
  doc.text('PRICE QUOTATION', metaBoxX + (metaBoxW / 2), metaBoxY + 11.2, { align: 'center' });

  // 2b. Quote Number
  const quoteNoY = metaBoxY + metaBoxH + 13;
  doc.setFont('Inter', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(27, 59, 95);
  doc.text(quote.quoteNumber || 'QT-2611-0023', pageWidth - margin, quoteNoY, { align: 'right' });

  // 2c. Date
  const dateY = quoteNoY + 11.5;
  doc.setFont('Inter', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(148, 163, 184); // slate-400
  const dateVal = '30 Nov 2026';
  const dateValW = doc.getTextWidth(dateVal);
  doc.text('Date: ', pageWidth - margin - dateValW, dateY, { align: 'right' });
  doc.setFont('Inter', 'bold');
  doc.setTextColor(30, 41, 59);
  doc.text(dateVal, pageWidth - margin, dateY, { align: 'right' });

  // 2d. Validity Badge (snug, balanced padding)
  doc.setFont('Inter', 'bold');
  doc.setFontSize(7.0);
  const valText = `Valid for ${quote.validityDays || 7} days`;
  const valTextW = doc.getTextWidth(valText);
  const valPadX = 7.5; // clean, snug padding before 'V' and after 's'
  const valBadgeW = valTextW + (valPadX * 2);
  const valBadgeH = 14.5;
  const valBadgeX = pageWidth - margin - valBadgeW;
  const valBadgeY = dateY + 4;
  doc.setFillColor(236, 253, 245); // emerald-50 #ecfdf5
  doc.setDrawColor(167, 243, 208); // emerald-200 #a7f3d0
  doc.setLineWidth(0.6);
  doc.roundedRect(valBadgeX, valBadgeY, valBadgeW, valBadgeH, 3, 3, 'FD');

  doc.setTextColor(4, 120, 87); // emerald-700
  doc.text(valText, valBadgeX + (valBadgeW / 2), valBadgeY + 10.2, { align: 'center' });

  startY = Math.max(startY + logoH + 10, valBadgeY + valBadgeH + 12);

  // 3. DEDICATED TWO-CARD LAYOUT (Quotation To & Quotation By)
  const cardGap = 12;
  const cardW = (contentWidth - cardGap) / 2; // ~265 pt each
  const custBoxY = startY;
  const custBoxH = 54;

  // Left Card: QUOTATION TO (Customer Details)
  doc.setFillColor(248, 250, 252); // slate-50 #f8fafc
  doc.setDrawColor(226, 232, 240); // slate-200 #e2e8f0
  doc.setLineWidth(0.6);
  doc.roundedRect(margin, custBoxY, cardW, custBoxH, 5, 5, 'FD');

  const leftX = margin + 12;
  let cY = custBoxY + 12;
  doc.setFont('Inter', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(148, 163, 184); // slate-400
  doc.text('QUOTATION TO:', leftX, cY);

  cY += 12.5;
  doc.setFont('Inter', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(27, 59, 95); // Deep Navy
  doc.text((quote.customerName || 'V BUILD INTERIORS').toUpperCase(), leftX, cY);

  cY += 11.5;
  doc.setFont('Inter', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(30, 41, 59);
  const phoneText = quote.customerPhone ? `+91 ${quote.customerPhone}` : '+91 9110445211';
  const placeText = quote.customerPlace || 'Mysore';
  doc.text(`📞  ${phoneText}   •   📍  ${placeText}`, leftX, cY);

  // Right Card: QUOTATION BY (Silicon Marketing Details)
  const rightCardX = margin + cardW + cardGap;
  doc.setFillColor(248, 250, 252); // slate-50 #f8fafc
  doc.setDrawColor(226, 232, 240); // slate-200 #e2e8f0
  doc.setLineWidth(0.6);
  doc.roundedRect(rightCardX, custBoxY, cardW, custBoxH, 5, 5, 'FD');

  const rightX = rightCardX + 12;
  let rY = custBoxY + 12;
  doc.setFont('Inter', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(148, 163, 184);
  doc.text('QUOTATION BY:', rightX, rY);

  rY += 12.5;
  doc.setFont('Inter', 'bold');
  doc.setFontSize(10.0);
  doc.setTextColor(27, 59, 95);
  doc.text('Silicon Marketing', rightX, rY);

  rY += 11.5;
  doc.setFont('Inter', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  const repName = quote.requestedByName || quote.createdByName || 'Mahadevprasad';
  doc.text(`Rep: `, rightX, rY);
  doc.setFont('Inter', 'bold');
  doc.setTextColor(30, 41, 59);
  doc.text(repName, rightX + doc.getTextWidth('Rep: '), rY);

  startY = custBoxY + custBoxH + 12;

  // 4. Items Table
  const items = [
    {
      articleNumber: '315.07.132',
      description: 'Metalla 3050 Clip-On Soft Close 105°, Full Overlay Hinge with 4-Hole Mounting Plate',
      brand: 'HFL',
      quantity: 500,
      mrp: 513.00,
      uom: 'PAC',
      rate: 164.16,
      amount: 82080.00
    },
    {
      articleNumber: '315.07.133',
      description: 'Metalla 3050 Clip-On Soft Close 105°, Half Overlay Hinge with 4-Hole Mounting Plate',
      brand: 'HFL',
      quantity: 100,
      mrp: 516.00,
      uom: 'PAC',
      rate: 175.44,
      amount: 17544.00
    },
    {
      articleNumber: '513.04.316',
      description: 'Matrixbox Premium +, Soft Close, Metallic Anthracite, 40Kg, Nominal Length 500MM',
      brand: 'HFL',
      quantity: 20,
      mrp: 6400.00,
      uom: 'KIT',
      rate: 2752.00,
      amount: 55040.00
    },
    {
      articleNumber: '553.58.395',
      description: 'Matrixbox Premium, Round Gallery Set, Metallic Anthracite, Nominal Length 500MM',
      brand: 'HFL',
      quantity: 20,
      mrp: 580.00,
      uom: 'PCE',
      rate: 319.00,
      amount: 6380.00
    }
  ];

  const headRow = ['#', 'ARTICLE NO.', 'PRODUCT DESCRIPTION', 'BRAND', 'QTY', 'MRP (₹)', 'UOM', 'RATE (₹)', 'TOTAL (₹)'];

  const bodyRows = items.map((it, idx) => [
    idx + 1,
    it.articleNumber,
    it.description,
    it.brand,
    it.quantity,
    `₹${formatIndianNumber(it.mrp)}`,
    it.uom,
    `₹${formatIndianNumber(it.rate)}`,
    `₹${formatIndianNumber(it.amount)}`
  ]);

  autoTable(doc, {
    startY,
    head: [headRow],
    body: bodyRows,
    margin: { left: margin, right: margin, bottom: 180 },
    theme: 'plain',
    styles: {
      font: 'Inter',
      fontSize: 7.2,
      textColor: [30, 41, 59],
      cellPadding: { top: 4.5, bottom: 4.5, left: 3.5, right: 3.5 },
      lineColor: [241, 245, 249],
      lineWidth: { bottom: 0.5 }
    },
    headStyles: {
      fillColor: [27, 59, 95], // #1b3b5f Deep Navy
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 6.8,
      cellPadding: { top: 5.0, bottom: 5.0, left: 3.5, right: 3.5 },
      lineColor: [27, 59, 95]
    },
    columnStyles: {
      0: { cellWidth: 20, halign: 'center', textColor: [100, 116, 139] },
      1: { cellWidth: 62, halign: 'left', fontStyle: 'bold', textColor: [27, 59, 95] },
      2: { cellWidth: 'auto', halign: 'left', fontStyle: 'bold', textColor: [15, 23, 42] },
      3: { cellWidth: 38, halign: 'center', fontStyle: 'bold', textColor: [71, 85, 105] },
      4: { cellWidth: 32, halign: 'center', fontStyle: 'bold' },
      5: { cellWidth: 58, halign: 'right', textColor: [71, 85, 105], fontStyle: 'bold' },
      6: { cellWidth: 34, halign: 'center', textColor: [71, 85, 105] },
      7: { cellWidth: 60, halign: 'right', fontStyle: 'bold', textColor: [27, 59, 95] },
      8: { cellWidth: 65, halign: 'right', fontStyle: 'bold', textColor: [15, 23, 42] }
    },
    didParseCell: (data) => {
      // QTY column: entire cell filled with soft green #dcfce7, bold dark green text #166534
      if (data.section === 'body' && data.column.index === 4) {
        data.cell.styles.fillColor = [220, 252, 231];
        data.cell.styles.textColor = [22, 101, 52];
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.halign = 'center';
      }
    }
  });

  const tableFinalY = doc.lastAutoTable.finalY + 10;

  // 5. Availability Legend (matching soft rounded bar)
  const legBoxH = 15;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(241, 245, 249);
  doc.setLineWidth(0.6);
  doc.roundedRect(margin, tableFinalY, contentWidth, legBoxH, 3.5, 3.5, 'FD');

  let legX = margin + 12;
  doc.setFont('Inter', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(148, 163, 184); // slate-400
  doc.text('AVAILABILITY:', legX, tableFinalY + 10.2);
  legX += doc.getTextWidth('AVAILABILITY:') + 12;

  // In Stock Dot
  doc.setFillColor(16, 185, 129); // emerald-500
  doc.circle(legX + 3, tableFinalY + 7.5, 2.5, 'F');
  legX += 9;
  doc.setFont('Inter', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(15, 23, 42);
  doc.text('In Stock', legX, tableFinalY + 10.2);
  legX += doc.getTextWidth('In Stock') + 3;
  doc.setFont('Inter', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text('(Ready to dispatch)', legX, tableFinalY + 10.2);
  legX += doc.getTextWidth('(Ready to dispatch)') + 14;

  // Against Order Dot
  doc.setFillColor(245, 158, 11); // amber-500
  doc.circle(legX + 3, tableFinalY + 7.5, 2.5, 'F');
  legX += 9;
  doc.setFont('Inter', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('Against Order', legX, tableFinalY + 10.2);
  legX += doc.getTextWidth('Against Order') + 3;
  doc.setFont('Inter', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text('(Lead time: 3–4 working days)', legX, tableFinalY + 10.2);

  // 6. Terms (Left) & Financial Summary with Amount in Words (Right)
  const summaryTopY = tableFinalY + legBoxH + 14;
  const finWidth = 215;
  const finX = pageWidth - margin - finWidth;

  // Left: TERMS & CONDITIONS
  let tY = summaryTopY;
  doc.setFont('Inter', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(27, 59, 95);
  doc.text('TERMS & CONDITIONS:', margin, tY);

  tY += 12;
  doc.setFont('Inter', 'normal');
  doc.setFontSize(7.0);
  doc.setTextColor(71, 85, 105);
  doc.text('• Rates valid for ', margin, tY);
  doc.setFont('Inter', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('7 days', margin + doc.getTextWidth('• Rates valid for '), tY);
  doc.setFont('Inter', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(' from date of issue.', margin + doc.getTextWidth('• Rates valid for 7 days'), tY);

  tY += 10.5;
  doc.text('• Subject to material stock availability at the time of order confirmation.', margin, tY);

  tY += 10.5;
  doc.setFont('Inter', 'bold');
  doc.setTextColor(225, 29, 72); // rose-600 #e11d48
  doc.text('• No return or exchange once order is processed.', margin, tY);

  // Right: Financial Summary (Strict vertical guideline alignment!)
  const amountRightX = pageWidth - margin - 4; // Right guideline for all numbers!
  const symbolX = amountRightX - 68;          // Guideline for currency symbols!
  const labelX = finX + 4;

  let fY = summaryTopY;

  // Total MRP
  doc.setFont('Inter', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105); // slate-600
  doc.text('Total MRP:', labelX, fY);
  doc.text('₹', symbolX, fY);
  doc.text('4,47,700.00', amountRightX, fY, { align: 'right' });
  fY += 13.5;

  // Total Discount (emerald-600)
  doc.setTextColor(22, 163, 74); // green-600
  doc.text('Total Discount:', labelX, fY);
  doc.text('-  ₹', symbolX - 8, fY);
  doc.text('2,86,656.00', amountRightX, fY, { align: 'right' });
  fY += 13.5;

  // Subtotal
  doc.setTextColor(15, 23, 42); // slate-900
  doc.text('Subtotal:', labelX, fY);
  doc.text('₹', symbolX, fY);
  doc.text('1,61,044.00', amountRightX, fY, { align: 'right' });
  fY += 13.5;

  // GST (sky-600)
  doc.setTextColor(71, 85, 105);
  doc.text('GST:', labelX, fY);
  doc.setTextColor(2, 132, 199); // sky-600
  doc.text('+  ₹', symbolX - 8, fY);
  doc.text('28,987.92', amountRightX, fY, { align: 'right' });
  fY += 13.5;

  // Round Off
  doc.setTextColor(100, 116, 139);
  doc.text('Round Off:', labelX, fY);
  doc.text('+  ₹', symbolX - 8, fY);
  doc.text('0.08', amountRightX, fY, { align: 'right' });
  fY += 8;

  // Grand Total Banner
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.8);
  doc.line(labelX, fY, amountRightX, fY);

  fY += 12;
  doc.setFont('Inter', 'bold');
  doc.setFontSize(8.4);
  doc.setTextColor(27, 59, 95); // Deep Navy #1b3b5f
  doc.text('GRAND TOTAL:', labelX, fY);
  doc.text('₹', symbolX, fY);
  doc.text('1,90,032.00', amountRightX, fY, { align: 'right' });

  fY += 5;
  doc.line(labelX, fY, amountRightX, fY);

  // AMOUNT IN WORDS (New addition from the Foobar design, placed right below Grand Total)
  fY += 11;
  doc.setFont('Inter', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(148, 163, 184); // slate-400
  doc.text('Amount in Words:', labelX, fY);

  fY += 9.5;
  doc.setFont('Inter', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(30, 41, 59); // slate-800
  const grandTotalVal = quote.grandTotal ? Number(quote.grandTotal) : 190032;
  const wordsText = numberToIndianWords(grandTotalVal);
  const wordsLines = doc.splitTextToSize(wordsText, finWidth - 8);
  doc.text(wordsLines, labelX, fY);

  // 7. Nondisclosure Obligations Notice
  const noticeY = pageHeight - 82;
  doc.setDrawColor(241, 245, 249);
  doc.setLineWidth(0.6);
  doc.line(margin, noticeY - 5, pageWidth - margin, noticeY - 5);

  doc.setFont('Inter', 'bold');
  doc.setFontSize(6.2);
  doc.setTextColor(0, 0, 0);
  doc.text('NONDISCLOSURE OBLIGATIONS: ', margin, noticeY + 2);
  const ndaW = doc.getTextWidth('NONDISCLOSURE OBLIGATIONS: ');
  doc.setFont('Inter', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('In general, recipients of confidential information are subject to an affirmative duty to keep the information confidential, and not to', margin + ndaW, noticeY + 2);
  doc.text('disclose it to third parties except as expressly permitted by the agreement.', margin, noticeY + 9.5);

  // 8. Signatory & Bottom Footer
  const footerSignoffY = pageHeight - 24;
  const sigBoxW = 95;
  const sigBoxX = pageWidth - margin - sigBoxW;

  // Embedded actual signature
  if (quote.signature && quote.signature.startsWith('data:image')) {
    try {
      doc.addImage(quote.signature, 'PNG', sigBoxX + 15, footerSignoffY - 28, 65, 22);
    } catch (_) {}
  }

  doc.setDrawColor(203, 213, 225); // slate-300
  doc.setLineWidth(0.5);
  doc.line(sigBoxX, footerSignoffY - 3, pageWidth - margin, footerSignoffY - 3);

  doc.setFont('Inter', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(30, 41, 59);
  doc.text('Authorized Signatory', sigBoxX + (sigBoxW / 2), footerSignoffY + 5, { align: 'center' });

  doc.setFont('Inter', 'normal');
  doc.setFontSize(6.2);
  doc.setTextColor(148, 163, 184);
  doc.text(repName, sigBoxX + (sigBoxW / 2), footerSignoffY + 12, { align: 'center' });

  // Bottom Left Note
  doc.setFont('Inter', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(148, 163, 184);
  doc.text('Silicon Marketing • Price Quotation', margin, footerSignoffY + 8);

  return Buffer.from(doc.output('arraybuffer'));
}

async function main() {
  console.log('Fetching sample quotation QT-2611-0022 from DB...');
  const quote = await prisma.quotation.findFirst({
    where: { quoteNumber: 'QT-2611-0022' }
  });

  if (!quote) {
    console.error('Quote not found.');
    return;
  }

  console.log('Generating updated server-side vector PDF with Two-Card & Amount in Words...');
  const pdfBuf = await generateQuotationPdf(quote);

  const pdfPath = path.join(artifactDir, 'quotation_server_vector_preview_v3.pdf');
  fs.writeFileSync(pdfPath, pdfBuf);
  console.log(`Saved PDF to: ${pdfPath}`);

  // Render to 2x high-resolution PNG
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(pdfBuf) });
  const pdfDoc = await loadingTask.promise;
  const page = await pdfDoc.getPage(1);
  const viewport = page.getViewport({ scale: 2.0 });
  const canvas = createCanvas(viewport.width, viewport.height);
  const ctx = canvas.getContext('2d');

  await page.render({ canvasContext: ctx, viewport: viewport }).promise;

  const pngPath = path.join(artifactDir, 'quotation_server_vector_preview_v3.png');
  fs.writeFileSync(pngPath, canvas.toBuffer('image/png'));
  console.log(`Saved High-Res Preview Image to: ${pngPath}`);
}

main().catch(console.error).finally(() => prisma.$disconnect());
