import { expect, test } from 'bun:test';
import { compareProfile } from './eligibility';
import { examinations } from './preflight/catalog';
test('profile comparisons isolate posts and keep missing facts under review', () => {
  const exam = examinations[0];
  const { id, verified, reviewStatus, confidence, evidence, postCode } =
    exam.rules[0];
  const rule = { id, verified, reviewStatus, confidence, evidence, postCode };
  const checked = {
    ...exam,
    rules: [{ ...rule, type: 'qualification' as const, level: 'bachelor' }],
  };
  expect(
    compareProfile([checked], { qualification: 'bachelor' }).map(
      (r) => r.group,
    ),
  ).toEqual(['Eligible', 'Review']);
  expect(compareProfile([checked], {})[0].group).toBe('Review');
  expect(
    compareProfile(
      [
        {
          ...exam,
          rules: [
            { ...rule, type: 'experience', minMonths: 48, requirement: 'Rank' },
          ],
        },
      ],
      { serviceYears: 3 },
    )[0].group,
  ).toBe('Not eligible');
});
