import { expect, test } from 'bun:test';
import type { ImageRule } from '@rejectionguard/rule-schema';
import { validateApplication, type Applicant } from './index';

const rule: ImageRule = {
  type: 'image',
  kind: 'signature',
  id: 'synthetic-signature',
  evidence: {
    sourceDocumentId: 'synthetic-notice',
    page: 3,
    quote: 'Synthetic signature test.',
  },
  verified: true,
  reviewStatus: 'approved',
  confidence: 1,
  formats: ['JPEG'],
  minKB: 10,
  maxKB: 20,
};
const signature = {
  format: 'jpg',
  width: 300,
  height: 100,
  bytes: 10 * 1024,
  background: 'white',
} as const;

function run(applicant: Applicant, imageRule = rule) {
  return validateApplication({
    rules: [imageRule],
    applicant,
    context: { requirementsComplete: true },
  });
}

test('signature checks feed the report with evidence and remain subject to rule gates', () => {
  expect(run({}).results[0].reasonCode).toBe('IMAGE_MISSING');
  expect(run({ images: { photo: signature } }).status).toBe('REVIEW');
  const valid = run({ images: { signature } });
  expect(valid.summary).toEqual({ pass: 2, review: 0, fail: 0 });
  expect(valid.results.every(({ evidence }) => evidence?.page === 3)).toBe(
    true,
  );
  expect(
    run({ images: { signature: { ...signature, format: 'png' } } }).status,
  ).toBe('FAIL');
  expect(
    run({ images: { signature } }, { ...rule, reviewStatus: 'pending' })
      .results[0].reasonCode,
  ).toBe('RULE_UNVERIFIED');
  expect(() =>
    run({ images: { signature: { ...signature, width: -1 } } }),
  ).toThrow();
});
