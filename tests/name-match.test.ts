import { expect, test } from 'bun:test';
import { compareNames } from '../packages/name-match/src';

for (const [certificate, classification] of [
  ['Mira Sen', 'EXACT'],
  ['Sen Mira', 'ORDER_DIFFERS'],
  ['Mira Senn', 'SPELLING_VARIATION'],
  ['Rohan Das', 'MISMATCH'],
  ['', 'INSUFFICIENT_INPUT'],
] as const) {
  test(`application and certificate comparison returns ${classification}`, () => {
    const result = compareNames('Mira Sen', certificate);
    expect(result.classification).toBe(classification);
    expect(result.manualConfirmationRequired).toBe(classification !== 'EXACT');
  });
}
