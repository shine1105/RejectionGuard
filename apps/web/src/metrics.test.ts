import { expect, test } from 'bun:test';
import { publicationStats, benchmark } from './metrics';
import { examinations } from './preflight/catalog';
test('benchmark accepts measured ratios including zero, ignores private fields and invalid values', () => {
  expect(
    benchmark({ split: 'held-out', precision: 0, recall: 2, secret: 'hidden' }),
  ).toEqual({ split: 'held-out', results: [{ label: 'Precision', value: 0 }] });
  expect(benchmark({})).toBeUndefined();
  expect(publicationStats([]).rate).toBeNull();
});
test('approval and quotation verification count independently', () => {
  const r = examinations[0].rules[0];
  const notification = {
    id: 'example',
    title: 'Test',
    authority: 'SSC',
    examinationCode: 'test',
    year: 2027,
    posts: [],
    sourceUrl: 'https://example.test/',
    pdfHash: '0'.repeat(64),
    publicationDate: '2026-12-01',
    amendmentIds: [],
    version: 1,
    rules: [r, { ...r, id: 'other', verified: false, reviewStatus: 'pending' }],
  };
  expect(
    publicationStats([
      { notification },
      { notification: { ...notification, examinationCode: 'synthetic-demo' } },
    ]),
  ).toEqual({ total: 2, verified: 1, approved: 1, rate: 0.5 });
});
