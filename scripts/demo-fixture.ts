export const fixtureText = [
  'Synthetic RejectionGuard notice. This is a test fixture.',
  'The age range is 18 to 30 on 01 January 2030.',
  'A bachelor degree is required.',
  'Last date for submission of applications 31.01.2030.',
  'Bring the original paper attendance slip to the venue.',
];

export function fixturePdf() {
  const contents = `BT /F1 14 Tf 40 750 Td 24 TL ${fixtureText.map((line, index) => `${index ? 'T* ' : ''}(${line}) Tj`).join(' ')} ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${contents.length} >>\nstream\n${contents}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let document = '%PDF-1.4\n';
  const offsets = objects.map((body, index) => {
    const offset = document.length;
    document += `${index + 1} 0 obj\n${body}\nendobj\n`;
    return String(offset).padStart(10, '0');
  });
  const xref = document.length;
  document += `xref\n0 6\n0000000000 65535 f \n${offsets.map((offset) => `${offset} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(document);
}
