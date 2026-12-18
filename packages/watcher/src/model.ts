import { z } from 'zod';

export const authoritySchema = z.enum(['IBPS', 'UPSC']);
export type Authority = z.infer<typeof authoritySchema>;
export const classificationSchema = z.enum([
  'notice',
  'corrigendum',
  'calendar',
  'other',
]);

const text = z.string().trim().min(1).max(500);
export const discoverySchema = z.strictObject({
  authority: authoritySchema,
  title: text,
  sourceUrl: z.url(),
  publicationDate: z.iso.date().optional(),
  examKey: z.string().trim().min(1).max(240).optional(),
  classification: classificationSchema,
});
export type Discovery = z.infer<typeof discoverySchema>;

export const hosts: Record<Authority, readonly string[]> = {
  IBPS: ['ibps.in', 'www.ibps.in'],
  UPSC: ['upsc.gov.in', 'www.upsc.gov.in'],
};

export function officialUrl(authority: Authority, value: string, pdf = false) {
  const url = new URL(value);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    !hosts[authority].includes(url.hostname) ||
    (pdf && !url.pathname.toLowerCase().endsWith('.pdf'))
  ) {
    throw new Error(`URL must be on an official ${authority} HTTPS host.`);
  }
  url.hash = '';
  return url;
}

export function classify(title: string): Discovery['classification'] {
  if (
    /\b(?:corrigendum|addendum|amendment|extension of|extended last date|revised deadline)\b/iu.test(
      title,
    )
  )
    return 'corrigendum';
  if (/\b(?:calendar|annual planner)\b/iu.test(title)) return 'calendar';
  if (
    /\b(?:window notification|answer keys?|call letter|admit card|results?|scores?|allotment|updated vacancies)\b/iu.test(
      title,
    )
  )
    return 'other';
  return /\b(?:recruitment notification|(?:detailed )?notification (?:for|of) (?:common recruitment|recruitment|the examination)|examination notification|notice of examination)\b/iu.test(
    title,
  )
    ? 'notice'
    : 'other';
}

const months = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
];

export function dateOnly(raw: string): string | undefined {
  const value = raw.trim();
  const number = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/u.exec(value);
  const named = /^(\d{1,2})\s+([a-z]{3,9})\s+(\d{2}|\d{4})$/iu.exec(value);
  if (!number && !named) return z.iso.date().safeParse(value).data;
  const day = (number ?? named)![1].padStart(2, '0');
  const month = number
    ? Number(number[2])
    : months.indexOf(named![2].slice(0, 3).toLowerCase()) + 1;
  const year = (number ?? named)![3];
  return z.iso
    .date()
    .safeParse(
      `${year.length === 2 ? '20' + year : year}-${String(month).padStart(2, '0')}-${day}`,
    ).data;
}

export function normalizeKey(value: string) {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/gu, '');
}

export const eventSchema = z.strictObject({
  kind: z.enum(['application-open', 'application-deadline', 'exam']),
  date: z.iso.date(),
  page: z.int().positive(),
  quote: z.string().trim().min(1).max(350),
  tentative: z.boolean(),
});
export type CalendarEvent = z.infer<typeof eventSchema>;
