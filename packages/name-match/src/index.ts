import { possibleTransliteration } from './transliteration';

export type NameClassification =
  | 'EXACT'
  | 'ORDER_DIFFERS'
  | 'INITIAL_EXPANDED'
  | 'INITIAL_MISSING'
  | 'SPACING_DIFFERS'
  | 'SPELLING_VARIATION'
  | 'TRANSLITERATION_VARIATION'
  | 'MISMATCH'
  | 'INSUFFICIENT_INPUT';

export type NameMatch = {
  classification: NameClassification;
  explanation: string;
  manualConfirmationRequired: boolean;
  similarity?: number;
};

const titles = new Set(['MR', 'MRS', 'MS', 'MISS', 'DR', 'SHRI', 'SMT']);
const maxInputLength = 256;
const maxTokens = 24;

function normalize(value: string) {
  const tokens =
    value
      .normalize('NFC')
      .toUpperCase()
      .match(/[\p{L}\p{M}]+/gu) ?? [];
  while (titles.has(tokens[0] ?? '')) tokens.shift();
  return tokens;
}

function initial(token: string) {
  return /^\p{L}$/u.test(token);
}

function countInitials(tokens: string[]) {
  return tokens.filter(initial).length;
}

function fullTokens(tokens: string[]) {
  return tokens.filter((token) => !initial(token)).sort();
}

function equalTokens(left: string[], right: string[]) {
  return (
    left.length === right.length &&
    left.every((token, index) => token === right[index])
  );
}

function missingInitial(left: string[], right: string[]) {
  if (
    left.length === right.length ||
    !fullTokens(left).length ||
    !equalTokens(fullTokens(left), fullTokens(right))
  )
    return false;
  const [longer, shorter] =
    left.length > right.length ? [left, right] : [right, left];
  const initials = longer.filter(initial);
  return shorter.filter(initial).every((token) => {
    const index = initials.indexOf(token);
    if (index < 0) return false;
    initials.splice(index, 1);
    return true;
  });
}

function alignsExpansion(left: string[], right: string[]) {
  if (
    left.length !== right.length ||
    countInitials(left) + countInitials(right) === 0
  )
    return false;
  const unmatched = [...right];
  const remaining = left.filter((token) => {
    const index = unmatched.indexOf(token);
    if (index < 0) return true;
    unmatched.splice(index, 1);
    return false;
  });
  if (
    !remaining.length ||
    !left.some((token) => !initial(token) && right.includes(token))
  )
    return false;
  // Match each direction separately. A remaining full token can only pair with an initial.
  const leftFull = remaining.filter((token) => !initial(token));
  const rightFull = unmatched.filter((token) => !initial(token));
  const leftInitials = remaining.filter(initial).sort();
  const rightInitials = unmatched.filter(initial).sort();
  const starts = (tokens: string[]) =>
    tokens.map((token) => [...token][0]).sort();
  return (
    equalTokens(leftInitials, starts(rightFull)) &&
    equalTokens(rightInitials, starts(leftFull))
  );
}

function edits(left: string[], right: string[]) {
  let previous = right.map((_, index) => index + 1);
  previous.unshift(0);
  for (const [index, character] of left.entries()) {
    const row = [index + 1];
    for (const [position, expected] of right.entries()) {
      row.push(
        Math.min(
          row[position] + 1,
          previous[position + 1] + 1,
          previous[position] + Number(character !== expected),
        ),
      );
    }
    previous = row;
  }
  return previous[right.length];
}

function adjacentSwap(left: string[], right: string[]) {
  if (left.length !== right.length) return false;
  const differences = left.flatMap((letter, index) =>
    letter === right[index] ? [] : [index],
  );
  const [first, second] = differences;
  return (
    differences.length === 2 &&
    second === first + 1 &&
    left[first] === right[second] &&
    left[second] === right[first]
  );
}

function jaroWinkler(left: string[], right: string[]) {
  const radius = Math.max(
    0,
    Math.floor(Math.max(left.length, right.length) / 2) - 1,
  );
  const used = new Set<number>();
  const matches = left.filter((character, index) => {
    for (
      let candidate = Math.max(0, index - radius);
      candidate <= Math.min(right.length - 1, index + radius);
      candidate++
    ) {
      if (character === right[candidate] && !used.has(candidate)) {
        used.add(candidate);
        return true;
      }
    }
    return false;
  });
  if (!matches.length) return 0;
  const ordered = right.filter((_, index) => used.has(index));
  const transpositions =
    matches.filter((character, index) => character !== ordered[index]).length /
    2;
  const similarity =
    (matches.length / left.length +
      matches.length / right.length +
      (matches.length - transpositions) / matches.length) /
    3;
  let prefix = 0;
  while (
    prefix < Math.min(4, left.length, right.length) &&
    left[prefix] === right[prefix]
  )
    prefix++;
  return similarity >= 0.7
    ? similarity + prefix * 0.1 * (1 - similarity)
    : similarity;
}

function outcome(
  classification: NameClassification,
  explanation: string,
  similarity?: number,
): NameMatch {
  return {
    classification,
    explanation,
    manualConfirmationRequired: classification !== 'EXACT',
    ...(similarity === undefined ? {} : { similarity }),
  };
}

export function compareNames(first: string, second: string): NameMatch {
  const insufficient = () =>
    outcome(
      'INSUFFICIENT_INPUT',
      'Supply two complete name values for comparison.',
    );
  if (first.length > maxInputLength || second.length > maxInputLength)
    return insufficient();
  // Digits and numeric look-alikes may indicate OCR errors. Never silently drop them.
  if (/\p{N}/u.test(first.normalize('NFKC') + second.normalize('NFKC')))
    return insufficient();
  if (/\p{S}/u.test(first + second)) return insufficient();
  const left = normalize(first);
  const right = normalize(second);
  if (
    [left, right].some(
      (tokens) =>
        !fullTokens(tokens).some((token) => /\p{L}/u.test(token)) ||
        tokens.some((token) => !/^\p{L}/u.test(token)) ||
        tokens.length > maxTokens,
    )
  )
    return insufficient();
  if (equalTokens(left, right))
    return outcome(
      'EXACT',
      'The name tokens match after normalizing case, punctuation, titles and whitespace.',
      1,
    );
  if (equalTokens([...left].sort(), [...right].sort()))
    return outcome(
      'ORDER_DIFFERS',
      'The same name tokens appear in a different order.',
      1,
    );
  if (left.join('') === right.join(''))
    return outcome(
      'SPACING_DIFFERS',
      'The spelling matches when spaces are ignored.',
      1,
    );
  if (alignsExpansion(left, right))
    return outcome(
      'INITIAL_EXPANDED',
      'An initial could correspond to a spelled-out name token.',
    );
  if (missingInitial(left, right))
    return outcome(
      'INITIAL_MISSING',
      'One record omits an initial found in the other.',
    );
  if (possibleTransliteration(left, right))
    return outcome(
      'TRANSLITERATION_VARIATION',
      'The names may be transliterations between scripts.',
    );
  const scripts = [
    /\p{Script=Latin}/u,
    /\p{Script=Devanagari}/u,
    /\p{Script=Tamil}/u,
  ];
  const classifyScript = (tokens: string[]) => {
    const letters = [...tokens.join('')].filter((letter) =>
      /\p{L}/u.test(letter),
    );
    return scripts.findIndex((pattern) =>
      letters.every((letter) => pattern.test(letter)),
    );
  };
  const leftScript = classifyScript(left);
  if (leftScript < 0 || leftScript !== classifyScript(right)) {
    return outcome(
      'INSUFFICIENT_INPUT',
      'This cross-script comparison could not be verified automatically.',
    );
  }
  const a = [...left.join(' ')];
  const b = [...right.join(' ')];
  // Symmetrize the approximate matching window for repeated characters.
  const score = (jaroWinkler(a, b) + jaroWinkler(b, a)) / 2;
  const similarity = Math.round(score * 1000) / 1000;
  const length = Math.max(a.length, b.length);
  const distance = edits(a, b);
  if (
    length >= 5 &&
    score >= 0.84 &&
    (distance <= Math.max(1, Math.floor(length / 5)) || adjacentSwap(a, b))
  ) {
    return outcome(
      'SPELLING_VARIATION',
      'The names have a small spelling difference that needs manual confirmation.',
      similarity,
    );
  }
  return outcome(
    'MISMATCH',
    'No supported name variation explains the difference. Check both records manually.',
    similarity,
  );
}
