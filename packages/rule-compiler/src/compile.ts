import { createHash } from 'node:crypto';
import { ruleSchema, type Rule } from '@rejectionguard/rule-schema';
import { z } from 'zod';

export const compilerVersion = 4;

export const candidateBatchSchema = z.strictObject({
  candidates: z
    .array(
      z.strictObject({
        type: z.enum([
          'age',
          'relaxation',
          'qualification',
          'certificate',
          'image',
          'date',
          'identity',
          'experience',
          'document',
          'fee',
          'declaration',
          'unsupported',
        ]),
        page: z.int().positive(),
        quote: z.string().min(1).max(2500),
        postCode: z.string().nullable(),
        fieldsJson: z.string().max(8000),
      }),
    )
    .max(80),
});

export type CandidateBatch = z.infer<typeof candidateBatchSchema>;
export type Page = {
  page: number;
  text: string;
  method: 'text' | 'ocr';
  sections: string[];
};

export function sha256(data: string | Uint8Array) {
  return createHash('sha256').update(data).digest('hex');
}

const sectionPatterns = {
  age: /age limit|upper age|date of birth/i,
  qualification: /educational qualification|essential qualification/i,
  dates: /last date|application window|correction window/i,
  documents: /certificates?|documents? required/i,
  images: /photograph|signature|thumb impression/i,
  fees: /application fee|fee payable/i,
};

export function identifySections(text: string) {
  return Object.entries(sectionPatterns)
    .filter(([, pattern]) => pattern.test(text))
    .map(([name]) => name);
}

function normalize(text: string) {
  return text
    .normalize('NFKC')
    .replace(/(\p{L})-\s*\r?\n\s*(\p{L})/gu, '$1$2')
    .replace(/\s+/gu, ' ')
    .trim()
    .toLowerCase();
}

export function containsQuote(page: Page | undefined, quote: string) {
  const normalizedQuote = normalize(quote);
  return Boolean(
    page && normalizedQuote && normalize(page.text).includes(normalizedQuote),
  );
}

const fieldRecord = z.record(z.string(), z.unknown());
const managedKeys = new Set([
  'id',
  'type',
  'postCode',
  'evidence',
  'verified',
  'confidence',
  'reviewStatus',
]);

function compareKey(rule: Rule) {
  const subject =
    rule.type === 'image' ? rule.kind : rule.type === 'date' ? rule.event : '';
  return JSON.stringify([rule.type, rule.postCode ?? null, subject]);
}

function conflictFields(
  rule: Rule,
): Record<string, string | number | undefined> {
  switch (rule.type) {
    case 'age':
      return {
        minAge: rule.minAge,
        maxAge: rule.maxAge,
        cutoffDate: rule.cutoffDate,
        dobNotBefore: rule.dobNotBefore,
        dobNotAfter: rule.dobNotAfter,
      };
    case 'image':
      return {
        minKB: rule.minKB,
        maxKB: rule.maxKB,
        widthPx: rule.widthPx,
        heightPx: rule.heightPx,
      };
    case 'date':
      return { date: rule.date, endDate: rule.endDate, time: rule.time };
    default:
      return {};
  }
}

export function compileCandidates(
  sourceDocumentId: string,
  pages: Page[],
  candidates: CandidateBatch['candidates'],
) {
  const pageByNumber = new Map(pages.map((page) => [page.page, page]));
  const rules: Rule[] = [];
  const seen = new Set<string>();
  const rejected: { candidate: number; reason: string }[] = [];

  for (const [index, candidate] of candidates.entries()) {
    try {
      const page = pageByNumber.get(candidate.page);
      if (!page) throw new Error('Page is outside the source document');
      const fields = fieldRecord.parse(JSON.parse(candidate.fieldsJson));
      if (Object.keys(fields).some((key) => managedKeys.has(key))) {
        throw new Error('Candidate contains compiler-managed fields');
      }
      const identity = JSON.stringify([
        candidate.type,
        candidate.postCode,
        Object.entries(fields).sort(([left], [right]) =>
          left.localeCompare(right),
        ),
        candidate.page,
        normalize(candidate.quote),
      ]);
      if (seen.has(identity)) continue;
      const rule = ruleSchema.parse({
        ...fields,
        type: candidate.type,
        postCode: candidate.postCode ?? undefined,
        id: sha256(sourceDocumentId + ':' + identity),
        evidence: {
          sourceDocumentId,
          page: candidate.page,
          quote: candidate.quote,
        },
        verified: containsQuote(page, candidate.quote),
        confidence: 0,
        reviewStatus: 'pending',
      });
      seen.add(identity);
      rules.push(rule);
    } catch (error) {
      const reason =
        error instanceof z.ZodError
          ? error.issues
              .map((issue) => issue.path.join('.') || 'rule')
              .join(', ')
          : error instanceof SyntaxError
            ? 'Invalid JSON in rule fields'
            : error instanceof Error
              ? error.message
              : 'Invalid candidate';
      rejected.push({ candidate: index + 1, reason });
    }
  }

  const groups = new Map<string, Rule[]>();
  for (const rule of rules) {
    if (!rule.verified) continue;
    const key = compareKey(rule);
    const group = groups.get(key) ?? [];
    group.push(rule);
    groups.set(key, group);
  }
  const conflicts: { ruleIds: [string, string]; fields: string[] }[] = [];
  for (const group of groups.values()) {
    for (const [index, left] of group.entries()) {
      const leftFields = conflictFields(left);
      for (const right of group.slice(index + 1)) {
        const rightFields = conflictFields(right);
        const fields = Object.keys(leftFields).filter(
          (key) =>
            leftFields[key] !== undefined &&
            rightFields[key] !== undefined &&
            leftFields[key] !== rightFields[key],
        );
        if (fields.length)
          conflicts.push({ ruleIds: [left.id, right.id], fields });
      }
    }
  }
  return { rules, rejected, conflicts };
}
