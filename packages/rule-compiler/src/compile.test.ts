import { expect, test } from 'bun:test';
import {
  candidateBatchSchema,
  compileCandidates,
  identifySections,
  type Page,
} from './compile';
import { officialPdfUrl } from './pdf';

const pages: Page[] = [
  {
    page: 1,
    method: 'text',
    sections: ['age'],
    text: 'The AGE limit is 30 years. See qualifi-\ncation details.',
  },
  {
    page: 2,
    method: 'ocr',
    sections: ['age'],
    text: 'The age limit is 32 years.',
  },
];
const age = {
  type: 'age',
  postCode: null,
  fieldsJson: '{"cutoffDate":"2026-01-01","maxAge":30}',
  page: 1,
  quote: 'the age limit is 30 years.',
} as const;

test('verifies and retains exact submitted quotations without approving rules', () => {
  const { rules } = compileCandidates('notice', pages, [
    age,
    {
      ...age,
      quote: 'See qualification details.',
      fieldsJson: '{"cutoffDate":"2026-01-01","minAge":18}',
    },
  ]);
  expect(
    rules.map(({ verified, reviewStatus }) => [verified, reviewStatus]),
  ).toEqual([
    [true, 'pending'],
    [true, 'pending'],
  ]);
  expect(rules[0].evidence).toEqual({
    sourceDocumentId: 'notice',
    page: 1,
    quote: age.quote,
  });
});

test('leaves quotations unverified when they appear only on another page', () => {
  const { rules } = compileCandidates('notice', pages, [{ ...age, page: 2 }]);
  expect(rules[0].verified).toBe(false);
  expect(rules[0].reviewStatus).toBe('pending');
});

test('deduplicates repeated candidates and flags conflicting verified bounds', () => {
  const { rules, conflicts } = compileCandidates('notice', pages, [
    age,
    age,
    {
      ...age,
      page: 2,
      quote: 'The age limit is 32 years.',
      fieldsJson: '{"maxAge":32,"cutoffDate":"2026-01-01"}',
    },
  ]);
  expect(rules).toHaveLength(2);
  expect(conflicts).toEqual([
    { ruleIds: [rules[0].id, rules[1].id], fields: ['maxAge'] },
  ]);
});

test('rejects invalid pages, forged review fields and invalid typed data', () => {
  const { rules, rejected } = compileCandidates('notice', pages, [
    { ...age, page: 3 },
    { ...age, fieldsJson: '{"reviewStatus":"approved"}' },
    { ...age, fieldsJson: '{"cutoffDate":"2026-01-01","maxAge":"30"}' },
  ]);
  expect(rules).toHaveLength(0);
  expect(rejected.map(({ candidate }) => candidate)).toEqual([1, 2, 3]);
});

test('structured candidates and section heuristics have explicit boundaries', () => {
  expect(
    candidateBatchSchema.safeParse({ candidates: [{ ...age, confidence: 1 }] })
      .success,
  ).toBe(false);
  expect(
    identifySections('Age limit, online application fee and photograph'),
  ).toEqual(['age', 'images', 'fees']);
});

test('allows direct official HTTPS PDFs and rejects other URLs', () => {
  expect(officialPdfUrl('https://ssc.gov.in/notice.pdf#page=1').href).toBe(
    'https://ssc.gov.in/notice.pdf',
  );
  for (const url of [
    'http://ssc.gov.in/notice.pdf',
    'https://ssc.gov.in.example.invalid/notice.pdf',
    'https://127.0.0.1/notice.pdf',
    'https://user@ssc.gov.in/notice.pdf',
    'https://ssc.gov.in:444/notice.pdf',
    'https://ssc.gov.in/notice.html',
  ])
    expect(() => officialPdfUrl(url)).toThrow();
});
