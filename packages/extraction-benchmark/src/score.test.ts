import { expect, test } from 'bun:test';
import { ruleSchema } from '@rejectionguard/rule-schema';
import {
  groundTruthSchema,
  sourceManifestSchema,
  syntheticCasesSchema,
} from './dataset';
import { scoreDocument, summarize } from './score';

const age = ruleSchema.parse({
  id: 'synthetic-age',
  type: 'age',
  minAge: 18,
  maxAge: 30,
  cutoffDate: '2026-01-01',
  evidence: {
    sourceDocumentId: 'synthetic-source',
    page: 1,
    quote: 'Synthetic text.',
  },
  verified: true,
  reviewStatus: 'approved',
  confidence: 1,
});

test('exact scoring ignores review metadata and penalizes duplicates', () => {
  const predicted = {
    ...age,
    id: 'extracted-age',
    verified: false,
    reviewStatus: 'pending',
  } as const;
  expect(summarize([scoreDocument([age], [predicted, predicted])])).toEqual({
    truePositives: 1,
    falsePositives: 1,
    falseNegatives: 0,
    correctFields: 3,
    totalFields: 6,
    precision: 0.5,
    recall: 1,
    fieldAccuracy: 0.5,
  });
});

test('partial field credit does not count as a rule match', () => {
  const predicted = ruleSchema.parse({ ...age, maxAge: 31 });
  expect(summarize([scoreDocument([age], [predicted])])).toEqual({
    truePositives: 0,
    falsePositives: 1,
    falseNegatives: 1,
    correctFields: 2,
    totalFields: 3,
    precision: 0,
    recall: 0,
    fieldAccuracy: 2 / 3,
  });
});

test('missing predictions have zero recall and undefined precision', () => {
  const summary = summarize([scoreDocument([age], [])]);
  expect(summary.recall).toBe(0);
  expect(summary.precision).toBeNull();
  expect(summary.fieldAccuracy).toBe(0);
});

test('rejects duplicate document hashes across splits', () => {
  const source = {
    id: 'synthetic-source',
    authority: 'SYNTHETIC',
    title: 'Schema test only',
    sourceUrl: 'https://example.invalid/fixture',
    publicationDate: '2026-01-01',
    discoveredAt: '2026-01-01T20:00:00Z',
    classification: 'notification',
    pdfHash: 'a'.repeat(64),
    split: 'development',
  };
  expect(
    sourceManifestSchema.safeParse({
      schemaVersion: 1,
      sources: [source, { ...source, id: 'duplicate', split: 'held-out' }],
    }).success,
  ).toBe(false);
});

test('rejects ground truth with pending review or unrelated evidence', () => {
  const truth = {
    schemaVersion: 1,
    sourceDocumentId: 'synthetic-source',
    pdfHash: 'a'.repeat(64),
    manualReview: {
      reviewedBy: 'Synthetic test reviewer',
      reviewedOn: '2026-01-01',
    },
    rules: [age],
  };
  expect(groundTruthSchema.safeParse(truth).success).toBe(true);
  expect(
    groundTruthSchema.safeParse({
      ...truth,
      rules: [{ ...age, reviewStatus: 'pending' }],
    }).success,
  ).toBe(false);
  expect(
    groundTruthSchema.safeParse({ ...truth, sourceDocumentId: 'unrelated' })
      .success,
  ).toBe(false);
});

test('contains twenty schema-valid applicants with independently checked outcomes', async () => {
  const path = new URL(
    '../../../datasets/synthetic-applicants/cases.json',
    import.meta.url,
  );
  const { cases } = syntheticCasesSchema.parse(await Bun.file(path).json());
  expect(cases).toHaveLength(20);
  for (const { applicant, expected } of cases) {
    const dob = applicant.dateOfBirth;
    const degree = applicant.qualifications.find(
      ({ level }) => level === 'bachelor',
    );
    expect(expected.age).toBe(
      dob
        ? dob >= '1995-01-02' && dob <= '2008-01-01'
          ? 'PASS'
          : 'FAIL'
        : 'REVIEW',
    );
    expect(expected.qualification).toBe(
      degree?.completedOn
        ? degree.completedOn <= '2026-12-31'
          ? 'PASS'
          : 'FAIL'
        : 'REVIEW',
    );
  }
});

test('citation accuracy is independent of the model verification flag', () => {
  for (const [page, quote, pageMatches, quoteMatches] of [
    [2, age.evidence.quote, 0, 0],
    [1, 'Another quotation.', 1, 0],
    [1, ' SYNTHETIC   text. ', 1, 1],
  ] as const) {
    const prediction = { ...age, evidence: { ...age.evidence, page, quote } };
    expect(scoreDocument([age], [prediction])).toMatchObject({
      truePositives: 1,
      expectedPageMatches: pageMatches,
      expectedQuoteMatches: quoteMatches,
    });
  }
});

test('changing a nested document byte limit loses an exact match', () => {
  const make = (maxBytes: number) =>
    ruleSchema.parse({
      evidence: age.evidence,
      verified: true,
      confidence: 1,
      reviewStatus: 'approved',
      id: 'document',
      type: 'document',
      document: 'Signature',
      preparation: { kind: 'signature', maxBytes },
    });
  const correct = make(1000);
  const changed = scoreDocument([correct], [make(1001)]);
  expect(changed.truePositives).toBe(0);
  expect(changed.totalFields - changed.correctFields).toBe(1);
});
