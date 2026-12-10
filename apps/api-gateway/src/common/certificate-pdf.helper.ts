import type { CertificateDto } from '@lokshala/contracts';

function pdfText(value: string): string {
  return value
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .trim();
}

function centerX(text: string, fontSize: number, pageWidth = 842): number {
  const approxWidth = text.length * fontSize * 0.52;
  return Math.max(60, Math.round((pageWidth - approxWidth) / 2));
}

/**
 * Generates a compact valid PDF 1.4 A4-landscape completion certificate without external runtime binaries.
 */
export function buildCertificatePdf(cert: CertificateDto, verifyUrl: string): Buffer {
  const student = pdfText(cert.studentName).slice(0, 60);
  const course = pdfText(cert.courseTitle).slice(0, 72);
  const completedDate = new Date(cert.completedAt).toISOString().slice(0, 10);
  const metaLine = pdfText(`Level: ${cert.level.toUpperCase()}  |  Completed: ${completedDate}  |  Duration: ${cert.durationMinutes} min`);
  const codeLine = pdfText(`Certificate ID: ${cert.certificateCode}`);
  const verifyLine = pdfText(`Verify online: ${verifyUrl}`);

  const stream = [
    // Subtle light background
    '0.98 0.98 1.0 rg 0 0 842 595 re f',
    // Outer violet border
    '0.49 0.23 0.93 RG 4 w 28 28 786 539 re S',
    // Inner subtle slate frame
    '0.80 0.84 0.88 RG 1 w 40 40 762 515 re S',
    // Top violet accent band
    '0.49 0.23 0.93 rg 321 516 200 4 re f',
    // Brand eyebrow
    `BT /F2 13 Tf 0.49 0.23 0.93 rg ${centerX('LOKSHALA LMS', 13)} 482 Td (LOKSHALA LMS) Tj ET`,
    // Main heading
    `BT /F2 32 Tf 0.06 0.09 0.16 rg ${centerX('Certificate of Completion', 32)} 426 Td (Certificate of Completion) Tj ET`,
    // Subtitle
    `BT /F1 14 Tf 0.39 0.45 0.55 rg ${centerX('This proudly certifies that', 14)} 380 Td (This proudly certifies that) Tj ET`,
    // Recipient name
    `BT /F2 28 Tf 0.49 0.23 0.93 rg ${centerX(student, 28)} 326 Td (${student}) Tj ET`,
    // Name underline
    '0.80 0.84 0.88 RG 1 w 220 310 m 622 310 l S',
    // Completion sentence
    `BT /F1 14 Tf 0.39 0.45 0.55 rg ${centerX('has successfully completed the online course', 14)} 274 Td (has successfully completed the online course) Tj ET`,
    // Course title
    `BT /F2 21 Tf 0.06 0.09 0.16 rg ${centerX(course, 21)} 230 Td (${course}) Tj ET`,
    // Metadata
    `BT /F1 11 Tf 0.39 0.45 0.55 rg ${centerX(metaLine, 11)} 184 Td (${metaLine}) Tj ET`,
    // Verification footer
    '0.88 0.90 0.94 RG 1 w 120 128 m 722 128 l S',
    `BT /F2 10 Tf 0.20 0.25 0.33 rg ${centerX(codeLine, 10)} 102 Td (${codeLine}) Tj ET`,
    `BT /F1 9 Tf 0.39 0.45 0.55 rg ${centerX(verifyLine, 9)} 82 Td (${verifyLine}) Tj ET`,
  ].join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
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
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}
