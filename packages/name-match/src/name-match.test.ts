import { expect, test } from 'bun:test';
import { compareNames } from './index';

for (const [name, first, second, expected] of [
  ['exact tokens', 'Asha Rao', 'Asha Rao', 'EXACT'],
  ['case normalization', 'asha rao', 'ASHA RAO', 'EXACT'],
  ['space normalization', '  Asha    Rao ', 'ASHA RAO', 'EXACT'],
  ['no-break space', 'Asha\u00a0Rao', 'Asha Rao', 'EXACT'],
  ['initial punctuation', 'P. Madhubala', 'P MADHUBALA', 'EXACT'],
  ['multiple dotted initials', 'P.K. Madhubala', 'P K MADHUBALA', 'EXACT'],
  ['hyphen boundary', 'Anu-Rekha', 'Anu Rekha', 'EXACT'],
  ['curly apostrophe', 'Leena D’Souza', "Leena D'Souza", 'EXACT'],
  ['recognizes title and punctuation', 'Dr. Anu Rao', 'Anu Rao', 'EXACT'],
  ['multiple honorific prefixes', 'Shri Dr. Arun Rao', 'ARUN RAO', 'EXACT'],
  ['unrecognized title is retained', 'Advocate Anu Rao', 'Anu Rao', 'MISMATCH'],
  ['name resembling a title stays meaningful', 'Sri Ram', 'Ram', 'MISMATCH'],
  ['canonical accents', 'Jose\u0301 Dsouza', 'José Dsouza', 'EXACT'],
  [
    'Diacritics are meaningful',
    'José Dsouza',
    'Jose Dsouza',
    'SPELLING_VARIATION',
  ],
  ['exact Devanagari', 'राजेश कुमार', 'राजेश कुमार', 'EXACT'],
  ['exact Tamil', 'மதுபாலா', 'மதுபாலா', 'EXACT'],
  [
    'leading versus trailing initial',
    'P MADHUBALA',
    'MADHUBALA P',
    'ORDER_DIFFERS',
  ],
  ['surname first', 'Rao Asha', 'Asha Rao', 'ORDER_DIFFERS'],
  ['two initials moved', 'A K Kavitha', 'Kavitha K A', 'ORDER_DIFFERS'],
  ['duplicate tokens retained', 'Ravi Ravi K', 'Ravi K Ravi', 'ORDER_DIFFERS'],
  ['duplicate token is not simply order', 'Ravi Ravi K', 'Ravi K', 'MISMATCH'],
  ['basic expansion', 'R Kumar', 'Rajesh Kumar', 'INITIAL_EXPANDED'],
  ['reordered expansion', 'Kumar R', 'Rajesh Kumar', 'INITIAL_EXPANDED'],
  [
    'two possible expansion tokens',
    'M K Lakshmi',
    'Kavitha Meena Lakshmi',
    'INITIAL_EXPANDED',
  ],
  [
    'expansions in both directions',
    'K Rajesh Kumar',
    'Komal R Kumar',
    'INITIAL_EXPANDED',
  ],
  [
    'shared initials alone do not serve as anchors',
    'R K Menon',
    'R Kavita Das',
    'MISMATCH',
  ],
  ['wrong initial', 'T Kumar', 'Rajesh Kumar', 'MISMATCH'],
  [
    'same full token with omitted leading initial',
    'P Madhubala',
    'Madhubala',
    'INITIAL_MISSING',
  ],
  [
    'same full token with omitted trailing initial',
    'Madhubala P',
    'Madhubala',
    'INITIAL_MISSING',
  ],
  [
    'one of two initials omitted',
    'P K Kavitha',
    'K Kavitha',
    'INITIAL_MISSING',
  ],
  [
    'duplicate initial count matters',
    'P P Kavitha',
    'P Kavitha',
    'INITIAL_MISSING',
  ],
  [
    'changed initial plus omitted initial is not simple omission',
    'P P Kavitha',
    'K Kavitha',
    'MISMATCH',
  ],
  ['single fused name', 'MADHU BALA', 'MADHUBALA', 'SPACING_DIFFERS'],
  ['joined initials', 'PK Madhubala', 'P K Madhubala', 'SPACING_DIFFERS'],
  ['collapsed surname spaces', 'De Souza', 'Desouza', 'SPACING_DIFFERS'],
  [
    'spelling substitution',
    'Rajesh Kumer',
    'Rajesh Kumar',
    'SPELLING_VARIATION',
  ],
  [
    'spelling omission',
    'Harshita Reddy',
    'Harshita Redd',
    'SPELLING_VARIATION',
  ],
  ['spelling transposition', 'Rajseh', 'Rajesh', 'SPELLING_VARIATION'],
  ['short distinct names', 'Devi', 'Davi', 'MISMATCH'],
  ['different full names', 'Meena Joshi', 'Kavitha Menon', 'MISMATCH'],
  [
    'Hindi to Latin',
    'राजेश कुमार',
    'Rajesh Kumaar',
    'TRANSLITERATION_VARIATION',
  ],
  ['Tamil to Latin', 'மதுபாலா', 'Madhubala', 'TRANSLITERATION_VARIATION'],
  ['Tamil first name', 'ரவி', 'Ravi', 'TRANSLITERATION_VARIATION'],
  ['Tamil independent vowel', 'அனு', 'Anu', 'TRANSLITERATION_VARIATION'],
  ['Tamil virama sign', 'அருண்', 'Arun', 'TRANSLITERATION_VARIATION'],
  ['Hindi independent vowel', 'अजय', 'Ajay', 'TRANSLITERATION_VARIATION'],
  ['Hindi virama', 'अर्चना', 'Archana', 'TRANSLITERATION_VARIATION'],
  [
    'unrelated Hindi and Roman names require review',
    'राजेश कुमार',
    'Madhubala',
    'INSUFFICIENT_INPUT',
  ],
  ['unimplemented script to Latin', 'రవి', 'Ravi', 'INSUFFICIENT_INPUT'],
  ['empty name', '', 'Asha Rao', 'INSUFFICIENT_INPUT'],
  ['punctuation-only input', '...', 'Asha Rao', 'INSUFFICIENT_INPUT'],
  ['initials alone', 'P K', 'P K', 'INSUFFICIENT_INPUT'],
  ['only an honorific', 'Mr.', 'Mr.', 'INSUFFICIENT_INPUT'],
  [
    'marks without letters',
    '\u0301\u0300',
    '\u0301\u0300',
    'INSUFFICIENT_INPUT',
  ],
  ['digit resembling a letter', 'Ash4 Rao', 'Asha Rao', 'INSUFFICIENT_INPUT'],
  ['non-Latin digit', 'Asha १ Rao', 'Asha Rao', 'INSUFFICIENT_INPUT'],
  ['unexpected symbol', 'Asha ★ Rao', 'Asha Rao', 'INSUFFICIENT_INPUT'],
  [
    'detached combining mark',
    'Asha \u0301 Rao',
    'Asha Rao',
    'INSUFFICIENT_INPUT',
  ],
  ['oversized name', 'Asha'.repeat(65), 'Asha Rao', 'INSUFFICIENT_INPUT'],
  [
    'too many name tokens',
    'Anu '.repeat(25),
    'Anu'.repeat(25),
    'INSUFFICIENT_INPUT',
  ],
] as const) {
  test(name, () => {
    const match = compareNames(first, second);
    expect(match.classification).toBe(expected);
    expect(match.manualConfirmationRequired).toBe(expected !== 'EXACT');
    expect(match.explanation.length).toBeGreaterThan(5);
    expect(compareNames(second, first)).toEqual(match);
  });
}

test('approximate scores are bounded and never remove review', () => {
  const smallDifference = compareNames('Anjali Kumari', 'Anjaly Kumari');
  const substantialDifference = compareNames('Anjali Kumari', 'Meena Joshi');
  expect(smallDifference.similarity ?? -1).toBeGreaterThan(
    substantialDifference.similarity ?? 1,
  );
  expect(smallDifference.similarity ?? -1).toBeLessThan(1);
  expect(substantialDifference.similarity ?? -1).toBeGreaterThanOrEqual(0);
  expect(smallDifference.manualConfirmationRequired).toBe(true);
});
