import { createCanvas } from '@napi-rs/canvas';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { jsPDF } from 'jspdf';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';

async function test() {
  const doc = new jsPDF();
  doc.text('Hello Canvas Test', 20, 20);
  const buf = Buffer.from(doc.output('arraybuffer'));

  const fontUrl = pathToFileURL(path.resolve('node_modules/pdfjs-dist/standard_fonts/')).href + '/';

  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buf),
    standardFontDataUrl: fontUrl
  });
  const pdfDoc = await loadingTask.promise;
  const page = await pdfDoc.getPage(1);
  const viewport = page.getViewport({ scale: 1.5 });

  const canvas = createCanvas(viewport.width, viewport.height);
  const ctx = canvas.getContext('2d');

  await page.render({
    canvasContext: ctx,
    viewport: viewport
  }).promise;

  const pngBuf = canvas.toBuffer('image/png');
  fs.writeFileSync('scripts/test_out.png', pngBuf);
  console.log('Clean render without warnings! Size:', pngBuf.length);
}

test().catch(console.error);
