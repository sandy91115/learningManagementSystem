import type { BundleCertificateDto, InvoiceDocumentDto } from '@lokshala/contracts';

function pdfText(value: string): string {
  return value
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .trim();
}

function inr(paise: number): string {
  return `INR ${(paise / 100).toFixed(2)}`;
}

function buildSinglePagePdf(width: number, height: number, stream: string): Buffer {
  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n`,
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

/**
 * Generates an A4-portrait GST Tax Invoice PDF (PDF 1.4, zero runtime dependencies).
 */
export function buildInvoicePdf(inv: InvoiceDocumentDto): Buffer {
  const ops: string[] = [
    '0.49 0.23 0.93 rg 0 806 595 36 re f',
    `BT /F2 15 Tf 1 1 1 rg 42 819 Td (${pdfText(inv.sellerName || 'Lokshala LMS').slice(0, 48)}) Tj ET`,
    `BT /F2 12 Tf 1 1 1 rg 442 820 Td (TAX INVOICE) Tj ET`,
    `BT /F1 9 Tf 0.35 0.40 0.48 rg 42 782 Td (${pdfText(inv.sellerAddress || 'India').slice(0, 80)}) Tj ET`,
  ];

  if (inv.sellerGstin) {
    ops.push(`BT /F2 9 Tf 0.20 0.25 0.33 rg 42 768 Td (${pdfText('GSTIN: ' + inv.sellerGstin)}) Tj ET`);
  }

  const issued = new Date(inv.issuedAt).toISOString().slice(0, 10);
  const paid = inv.paidAt ? new Date(inv.paidAt).toISOString().slice(0, 10) : 'Unpaid';
  ops.push(
    `BT /F2 10 Tf 0.06 0.09 0.16 rg 360 782 Td (Invoice: ${pdfText(inv.invoiceNumber)}) Tj ET`,
    `BT /F1 9 Tf 0.35 0.40 0.48 rg 360 767 Td (Status: ${pdfText(inv.status.toUpperCase())}  |  Gateway: ${pdfText(inv.gateway)}) Tj ET`,
    `BT /F1 9 Tf 0.35 0.40 0.48 rg 360 753 Td (Issued: ${issued}  |  Paid: ${paid}) Tj ET`,
    '0.85 0.88 0.92 RG 1 w 42 736 m 553 736 l S',
    'BT /F2 9 Tf 0.49 0.23 0.93 rg 42 718 Td (BILLED TO) Tj ET',
    `BT /F2 11 Tf 0.06 0.09 0.16 rg 42 702 Td (${pdfText(inv.buyerName).slice(0, 60)}) Tj ET`,
    `BT /F1 9 Tf 0.35 0.40 0.48 rg 42 688 Td (${pdfText(inv.buyerEmail).slice(0, 68)}) Tj ET`,
  );

  if (inv.bundleTitle) {
    ops.push(`BT /F1 9 Tf 0.35 0.40 0.48 rg 360 702 Td (${pdfText('Bundle: ' + inv.bundleTitle).slice(0, 36)}) Tj ET`);
  }
  if (inv.reference) {
    ops.push(`BT /F1 9 Tf 0.35 0.40 0.48 rg 360 688 Td (${pdfText('Ref: ' + inv.reference).slice(0, 38)}) Tj ET`);
  }

  // Table header
  ops.push(
    '0.95 0.96 0.98 rg 42 648 511 22 re f',
    'BT /F2 9 Tf 0.12 0.16 0.23 rg 50 656 Td (Course / Line Item) Tj ET',
    'BT /F2 9 Tf 0.12 0.16 0.23 rg 310 656 Td (Unit) Tj ET',
    'BT /F2 9 Tf 0.12 0.16 0.23 rg 380 656 Td (Discount) Tj ET',
    'BT /F2 9 Tf 0.12 0.16 0.23 rg 445 656 Td (GST) Tj ET',
    'BT /F2 9 Tf 0.12 0.16 0.23 rg 500 656 Td (Total) Tj ET',
  );

  let y = 628;
  for (const item of inv.items.slice(0, 18)) {
    ops.push(
      `BT /F1 9 Tf 0.09 0.12 0.18 rg 50 ${y} Td (${pdfText(item.courseTitle).slice(0, 44)}) Tj ET`,
      `BT /F1 8.5 Tf 0.25 0.30 0.38 rg 302 ${y} Td (${inr(item.unitPrice)}) Tj ET`,
      `BT /F1 8.5 Tf 0.25 0.30 0.38 rg 372 ${y} Td (${inr(item.discountAmount)}) Tj ET`,
      `BT /F1 8.5 Tf 0.25 0.30 0.38 rg 436 ${y} Td (${inr(item.taxAmount)}) Tj ET`,
      `BT /F2 8.5 Tf 0.06 0.09 0.16 rg 492 ${y} Td (${inr(item.totalAmount)}) Tj ET`,
      `0.91 0.93 0.96 RG 0.5 w 42 ${y - 8} m 553 ${y - 8} l S`,
    );
    y -= 24;
  }

  const sumY = Math.max(150, y - 16);
  ops.push(
    `BT /F1 9.5 Tf 0.30 0.35 0.42 rg 360 ${sumY} Td (Subtotal:) Tj ET`,
    `BT /F1 9.5 Tf 0.06 0.09 0.16 rg 475 ${sumY} Td (${inr(inv.subtotalAmount)}) Tj ET`,
    `BT /F1 9.5 Tf 0.30 0.35 0.42 rg 360 ${sumY - 18} Td (${pdfText(inv.couponCode ? 'Discount (' + inv.couponCode + '):' : 'Discount:')}) Tj ET`,
    `BT /F1 9.5 Tf 0.06 0.09 0.16 rg 475 ${sumY - 18} Td (-${inr(inv.discountAmount)}) Tj ET`,
    `BT /F1 9.5 Tf 0.30 0.35 0.42 rg 360 ${sumY - 36} Td (GST (${inv.taxRate}%):) Tj ET`,
    `BT /F1 9.5 Tf 0.06 0.09 0.16 rg 475 ${sumY - 36} Td (${inr(inv.taxAmount)}) Tj ET`,
    `0.49 0.23 0.93 RG 1.2 w 360 ${sumY - 48} m 553 ${sumY - 48} l S`,
    `BT /F2 11 Tf 0.06 0.09 0.16 rg 360 ${sumY - 66} Td (Grand Total:) Tj ET`,
    `BT /F2 11 Tf 0.49 0.23 0.93 rg 470 ${sumY - 66} Td (${inr(inv.amount)}) Tj ET`,
    'BT /F1 8 Tf 0.48 0.53 0.60 rg 42 46 Td (Computer-generated tax invoice issued by Lokshala LMS Commerce Service. No physical signature required.) Tj ET',
  );

  return buildSinglePagePdf(595, 842, ops.join('\n'));
}

function centerX(text: string, fontSize: number, pageWidth = 842): number {
  return Math.max(60, Math.round((pageWidth - text.length * fontSize * 0.52) / 2));
}

export function buildBundleCertificatePdf(cert: BundleCertificateDto, verifyUrl: string): Buffer {
  const student = pdfText(cert.studentName).slice(0, 60);
  const title = pdfText(cert.bundleTitle).slice(0, 68);
  const completedDate = new Date(cert.completedAt).toISOString().slice(0, 10);
  const meta = pdfText(`Track: ${cert.courseCount} Courses Completed  |  Date: ${completedDate}`);
  const codeLine = pdfText(`Certificate ID: ${cert.certificateCode}`);
  const verifyLine = pdfText(`Verify online: ${verifyUrl}`);

  const stream = [
    '0.98 0.97 1.0 rg 0 0 842 595 re f',
    '0.49 0.23 0.93 RG 4 w 28 28 786 539 re S',
    '0.80 0.84 0.88 RG 1 w 40 40 762 515 re S',
    '0.49 0.23 0.93 rg 321 516 200 4 re f',
    `BT /F2 13 Tf 0.49 0.23 0.93 rg ${centerX('LOKSHALA LMS · BUNDLE CREDENTIAL', 13)} 482 Td (LOKSHALA LMS - BUNDLE CREDENTIAL) Tj ET`,
    `BT /F2 30 Tf 0.06 0.09 0.16 rg ${centerX('Certificate of Specialization', 30)} 426 Td (Certificate of Specialization) Tj ET`,
    `BT /F1 14 Tf 0.39 0.45 0.55 rg ${centerX('This proudly certifies that', 14)} 380 Td (This proudly certifies that) Tj ET`,
    `BT /F2 28 Tf 0.49 0.23 0.93 rg ${centerX(student, 28)} 326 Td (${student}) Tj ET`,
    '0.80 0.84 0.88 RG 1 w 220 310 m 622 310 l S',
    `BT /F1 14 Tf 0.39 0.45 0.55 rg ${centerX('has completed every course in the curated bundle', 14)} 274 Td (has completed every course in the curated bundle) Tj ET`,
    `BT /F2 21 Tf 0.06 0.09 0.16 rg ${centerX(title, 21)} 230 Td (${title}) Tj ET`,
    `BT /F1 11 Tf 0.39 0.45 0.55 rg ${centerX(meta, 11)} 184 Td (${meta}) Tj ET`,
    '0.88 0.90 0.94 RG 1 w 120 128 m 722 128 l S',
    `BT /F2 10 Tf 0.20 0.25 0.33 rg ${centerX(codeLine, 10)} 102 Td (${codeLine}) Tj ET`,
    `BT /F1 9 Tf 0.39 0.45 0.55 rg ${centerX(verifyLine, 9)} 82 Td (${verifyLine}) Tj ET`,
  ].join('\n');

  return buildSinglePagePdf(842, 595, stream);
}
