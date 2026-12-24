import { expect, test } from 'bun:test';
import { values, updated, revisions } from './Timeline';
import { examinations } from './preflight/catalog';
test('updates exclude the initial publication and age out at 14 days in India', () => {
  const exam = { ...examinations[0], version: 2, published: '2026-12-01' };
  expect(updated(exam, Date.parse('2026-12-14T18:29Z'))).toBe(true);
  expect(updated(exam, Date.parse('2026-12-14T18:30Z'))).toBe(false);
  expect(updated({ ...exam, version: 1 }, Date.parse('2026-12-02'))).toBe(
    false,
  );
  expect(() => revisions([], 2)).toThrow();
  expect(values(exam.rules.find((r) => r.type === 'date')!)).toContain(
    '2024-07-24',
  );
});
