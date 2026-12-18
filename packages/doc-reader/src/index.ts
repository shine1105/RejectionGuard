const fieldLabels = {
  name: 'Name',
  dateOfBirth: 'Date of birth',
  fatherName: 'Father’s name',
  motherName: 'Mother’s name',
  qualification: 'Qualification',
  completionYear: 'Completion year',
  marks: 'Marks',
  category: 'Category',
  issuedOn: 'Issue date',
  validUntil: 'Valid until',
} as const;
export { fieldLabels };
export type DocumentFields = Partial<Record<keyof typeof fieldLabels, string>>;

const aliases: Record<keyof DocumentFields, string> = {
  name: 'name|full name|candidate name|applicant name|नाम|பெயர்',
  dateOfBirth: 'date of birth|dob|birth date|जन्म तिथि|பிறந்த தேதி',
  fatherName: "father(?:['’]s)? name|पिता का नाम|தந்தை பெயர்",
  motherName: "mother(?:['’]s)? name|माता का नाम|தாய் பெயர்",
  qualification: 'qualification|degree|course',
  completionYear: 'completion year|year of passing|passing year',
  marks: 'marks|total marks|percentage',
  category: 'category|community|caste',
  issuedOn: 'issue date|issued on|date of issue',
  validUntil: 'valid until|valid up to|valid through|expiry date',
};
const fields = Object.keys(fieldLabels) as (keyof DocumentFields)[];
const sensitive =
  /(?:\b(?:aadha[ar]+|uid(?:ai)?|vid|pan|passport|account|mobile|phone|e-?mail)\b|आधार|ஆதார்)/iu;

export function maskIdentifiers(text: string): string {
  return text
    .normalize('NFKC')
    .split(/\r?\n/u)
    .map((line) => {
      if (sensitive.test(line) && /[:：=\d@]/u.test(line)) return '[redacted]';
      return line
        .replace(
          /(?<!\p{Nd})(?:\p{Nd}[ \t.-]*){11,}\p{Nd}(?!\p{Nd})/gu,
          '[redacted]',
        )
        .replace(/\b[A-Z]{5}\d{4}[A-Z]\b/giu, '[redacted]')
        .replace(/\b[^\s@]+@[^\s@]+\.[^\s@]+\b/gu, '[redacted]');
    })
    .join('\n')
    .replace(
      /(?<!\p{Nd})(?:\p{Nd}[\s.-]*){11,}\p{Nd}(?!\p{Nd})/gu,
      '[redacted]',
    );
}

const dates = new Set<keyof DocumentFields>([
  'dateOfBirth',
  'issuedOn',
  'validUntil',
]);

function cleanField(
  field: keyof DocumentFields,
  value: string,
): string | undefined {
  const trimmed = maskIdentifiers(value)
    .trim()
    .replace(/[ \t]+/gu, ' ');
  if (
    !trimmed ||
    trimmed.length > 100 ||
    trimmed.includes('[redacted]') ||
    /[\r\n]/u.test(trimmed)
  )
    return;
  if (dates.has(field)) {
    const indian = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/u.exec(trimmed);
    const iso = indian
      ? `${indian[3]}-${indian[2].padStart(2, '0')}-${indian[1].padStart(2, '0')}`
      : trimmed;
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(iso)) return;
    const date = new Date(iso + 'T00:00:00Z');
    return Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === iso
      ? iso
      : undefined;
  }
  if (field === 'completionYear' && !/^\d{4}$/u.test(trimmed)) return;
  if (
    field === 'marks' &&
    !/^\d{1,4}(?:\.\d{1,2})?(?:\s*(?:%|\/\s*\d{1,4}))?$/u.test(trimmed)
  )
    return;
  if (
    ['name', 'fatherName', 'motherName', 'qualification', 'category'].includes(
      field,
    ) &&
    !/^[\p{L}\p{M}\p{Zs}.'’()&/-]+$/u.test(trimmed)
  )
    return;
  return trimmed;
}

export function extractDocumentFields(raw: string): DocumentFields {
  const lines = maskIdentifiers(raw).split('\n');
  const extracted: DocumentFields = {};
  for (const field of fields) {
    const pattern = new RegExp(`^(?:${aliases[field]})\\s*[:=]\\s*(.+)$`, 'iu');
    const values = new Set(
      lines.flatMap((line) => {
        const match = pattern.exec(line.trim());
        if (!match) return [];
        const value = cleanField(field, match[1]);
        return value ? [value] : [];
      }),
    );
    if (values.size === 1) extracted[field] = [...values][0];
  }
  return extracted;
}

export function confirmDocumentFields(
  edits: DocumentFields,
  confirmed: boolean,
): { confirmed: true; fields: DocumentFields } {
  if (!confirmed)
    throw new Error('Confirm the values against the original document.');
  const sanitized: DocumentFields = {};
  for (const field of fields) {
    const value = edits[field]?.trim();
    if (!value) continue;
    const cleaned = cleanField(field, value);
    if (!cleaned)
      throw new Error(`Check the ${fieldLabels[field].toLowerCase()} field.`);
    sanitized[field] = cleaned;
  }
  if (!Object.keys(sanitized).length)
    throw new Error('Enter at least one field to confirm.');
  return { confirmed: true, fields: sanitized };
}
