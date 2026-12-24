import { expect, test } from 'bun:test';
import { assignSlugs, examPath, matchesRoute } from './preflight/published';
import { examinations } from './preflight/catalog';
test('exam slugs preserve API IDs and avoid ambiguous links', () => {
  const e = {
    ...examinations[0],
    slug: undefined,
    id: 'upsc-' + 'a'.repeat(64),
    code: 'CBI DSP LDCE 2027',
  };
  const [entry] = assignSlugs([e]);
  expect(examPath(entry)).toBe('/exams/cbi-dsp-ldce-2027');
  expect(matchesRoute(entry, e.id)).toBe(true);
  expect(assignSlugs([e, { ...e, id: 'other' }]).map((i) => i.slug)).toEqual([
    e.id,
    'other',
  ]);
});
