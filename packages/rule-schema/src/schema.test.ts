import { describe, expect, test } from 'bun:test';
import invalidAge from '../fixtures/invalid-age.json';
import validAge from '../fixtures/valid-age.json';
import {
  checkResultJsonSchema,
  checkResultSchema,
  evidenceJsonSchema,
  notificationJsonSchema,
  notificationSchema,
  ruleJsonSchema,
  ruleSchema,
} from './index';

const { id, evidence, verified, confidence, reviewStatus } = validAge;
const metadata = { id, evidence, verified, confidence, reviewStatus };

describe('rule schema', () => {
  test('preserves source evidence and separate review status', () => {
    expect<unknown>(ruleSchema.parse(validAge)).toEqual(validAge);
  });

  test('reports invalid values without coercion', () => {
    const result = ruleSchema.safeParse(invalidAge);
    expect(result.success).toBe(false);
    if (result.success) throw new Error('Invalid fixture parsed unexpectedly');
    expect(result.error.issues.map((issue) => issue.path.join('.'))).toEqual(
      expect.arrayContaining([
        'minAge',
        'cutoffDate',
        'evidence.page',
        'evidence.quote',
        'confidence',
        'reviewStatus',
      ]),
    );
  });

  test.each([
    { type: 'relaxation', category: 'OBC', years: 3 },
    { type: 'qualification', level: 'Bachelor’s degree', minPercent: 50 },
    { type: 'certificate', certificate: 'Category certificate' },
    { type: 'image', kind: 'photo', widthPx: 200, maxKB: 100 },
    {
      type: 'date',
      event: 'applicationDeadline',
      date: '2028-02-29',
      tentative: true,
    },
    { type: 'identity', requirement: 'Compare name against sample records' },
    {
      type: 'experience',
      requirement: 'Relevant work experience',
      minMonths: 12,
    },
    { type: 'document', document: 'Marksheet' },
    { type: 'fee', currency: 'INR', amountMinorUnits: 10000 },
    { type: 'declaration', requirement: 'Confirm application details' },
    {
      type: 'unsupported',
      requirement: 'Authority approval may apply',
      reason: 'ambiguous',
    },
  ])('accepts a valid $type rule', (rule) => {
    expect<unknown>(ruleSchema.parse({ ...metadata, ...rule })).toEqual({
      ...metadata,
      ...rule,
    });
  });

  test.each([
    { type: 'age', cutoffDate: '2027-01-01' },
    { type: 'age', cutoffDate: '2027-01-01', minAge: 30, maxAge: 18 },
    {
      type: 'age',
      cutoffDate: '2027-01-01',
      dobNotBefore: '2003-01-01',
      dobNotAfter: '2000-01-01',
    },
    { type: 'image', kind: 'photo', minKB: 100, maxKB: 20 },
    {
      type: 'certificate',
      certificate: 'Sample',
      issuedOnOrAfter: '2027-02-01',
      issuedOnOrBefore: '2027-01-01',
    },
    {
      type: 'date',
      event: 'Window',
      date: '2027-02-01',
      endDate: '2027-01-01',
      tentative: false,
    },
    { type: 'fee', currency: 'INR', amountMinorUnits: 10.5 },
    { type: 'unknown' },
  ])('rejects invalid $type rules', (rule) => {
    expect(ruleSchema.safeParse({ ...metadata, ...rule }).success).toBe(false);
  });

  test('rejects missing evidence and unknown keys', () => {
    expect(
      ruleSchema.safeParse({ ...validAge, evidence: undefined }).success,
    ).toBe(false);
    expect(
      ruleSchema.safeParse({ ...validAge, inventedField: true }).success,
    ).toBe(false);
  });
});

describe('notification and check result', () => {
  const notification = {
    id: 'synthetic-notice',
    title: 'Synthetic notice',
    authority: 'SAMPLE',
    examinationCode: 'SAMPLE-2027',
    year: 2027,
    sourceUrl: 'https://example.invalid/sample.pdf',
    pdfHash: 'a'.repeat(64),
    publicationDate: '2027-01-01',
    posts: [{ code: 'SAMPLE', title: 'Sample post' }],
    rules: [validAge],
    version: 1,
    amendmentIds: [],
  };

  test('accepts a versioned notification and validates nested rules', () => {
    expect<unknown>(notificationSchema.parse(notification)).toEqual(
      notification,
    );
    expect(
      notificationSchema.safeParse({ ...notification, rules: [invalidAge] })
        .success,
    ).toBe(false);
  });

  test('rejects a non-HTTPS URL and malformed SHA-256 hash', () => {
    expect(
      notificationSchema.safeParse({
        ...notification,
        sourceUrl: 'http://example.invalid',
      }).success,
    ).toBe(false);
    expect(
      notificationSchema.safeParse({ ...notification, pdfHash: 'short' })
        .success,
    ).toBe(false);
  });

  test('accepts REVIEW and rejects unknown result statuses', () => {
    const result = {
      check: 'Age',
      status: 'REVIEW',
      message: 'Evidence review pending',
      evidence,
    };
    expect<unknown>(checkResultSchema.parse(result)).toEqual(result);
    expect(
      checkResultSchema.safeParse({ ...result, status: 'UNKNOWN' }).success,
    ).toBe(false);
  });
});

test('exports serializable draft 2020-12 JSON Schemas', () => {
  for (const schema of [
    ruleJsonSchema,
    evidenceJsonSchema,
    notificationJsonSchema,
    checkResultJsonSchema,
  ]) {
    expect(schema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(JSON.parse(JSON.stringify(schema))).toEqual(schema);
  }
  expect(JSON.stringify(ruleJsonSchema)).toContain('"unsupported"');
});
