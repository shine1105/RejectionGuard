import type { Rule } from '@rejectionguard/rule-schema';

type Value = string | number | boolean | string[];
type Fields = Record<string, Value>;

const metadataKeys = new Set([
  'id',
  'evidence',
  'verified',
  'confidence',
  'reviewStatus',
]);

function payload(rule: Rule): Fields {
  const fields: Fields = {};
  function add(key: string, value: unknown) {
    if (value === undefined || value === null) return;
    if (typeof value === 'object' && !Array.isArray(value)) {
      for (const [child, entry] of Object.entries(value))
        add(key + '.' + child, entry);
    } else if (
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    ) {
      fields[key] = value;
    } else if (
      Array.isArray(value) &&
      value.every((entry): entry is string => typeof entry === 'string')
    ) {
      fields[key] = value;
    }
  }
  for (const [key, value] of Object.entries(rule))
    if (!metadataKeys.has(key)) add(key, value);
  return fields;
}

function samePage(truth: Rule, predicted: Rule) {
  return (
    truth.evidence.sourceDocumentId === predicted.evidence.sourceDocumentId &&
    truth.evidence.page === predicted.evidence.page
  );
}

function normalizeQuote(quote: string) {
  return quote.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
}

function sameCitation(truth: Rule, predicted: Rule) {
  return (
    samePage(truth, predicted) &&
    normalizeQuote(truth.evidence.quote) ===
      normalizeQuote(predicted.evidence.quote)
  );
}

function canonical(value: Value | undefined) {
  return JSON.stringify(Array.isArray(value) ? [...value].sort() : value);
}

function identity(rule: Rule) {
  const fields = payload(rule);
  const subjectKeys = [
    'category',
    'level',
    'certificate',
    'kind',
    'event',
    'document',
    'requirement',
    'currency',
  ];
  return JSON.stringify([
    rule.type,
    rule.postCode ?? null,
    ...subjectKeys.map((key) => fields[key] ?? null),
  ]);
}

function fieldComparison(truth: Fields, predicted: Fields) {
  const keys = new Set([...Object.keys(truth), ...Object.keys(predicted)]);
  keys.delete('type');
  keys.delete('postCode');
  let correct = 0;
  for (const key of keys) {
    if (canonical(truth[key]) === canonical(predicted[key])) correct++;
  }
  return { correct, total: keys.size };
}

function payloadKey(rule: Rule) {
  const fields = payload(rule);
  return JSON.stringify(
    Object.keys(fields)
      .sort()
      .map((key) => [key, canonical(fields[key])]),
  );
}

function ratio(numerator: number, denominator: number) {
  return denominator ? numerator / denominator : null;
}

export function scoreDocument(truth: Rule[], predicted: Rule[]) {
  const remaining = predicted.map((rule) => ({ rule, key: payloadKey(rule) }));
  const unmatchedTruth: Rule[] = [];
  let truePositives = 0;
  let expectedPageMatches = 0;
  let expectedQuoteMatches = 0;
  let correctFields = 0;
  let totalFields = 0;

  for (const rule of truth) {
    const key = payloadKey(rule);
    const exactCitation = remaining.findIndex(
      (entry) => entry.key === key && sameCitation(rule, entry.rule),
    );
    const matchingPage = remaining.findIndex(
      (entry) => entry.key === key && samePage(rule, entry.rule),
    );
    const index =
      exactCitation >= 0
        ? exactCitation
        : matchingPage >= 0
          ? matchingPage
          : remaining.findIndex((entry) => entry.key === key);
    if (index < 0) {
      unmatchedTruth.push(rule);
      continue;
    }
    const { correct, total } = fieldComparison(
      payload(rule),
      payload(remaining[index].rule),
    );
    truePositives++;
    if (samePage(rule, remaining[index].rule)) expectedPageMatches++;
    if (sameCitation(rule, remaining[index].rule)) expectedQuoteMatches++;
    correctFields += correct;
    totalFields += total;
    remaining.splice(index, 1);
  }

  for (const rule of unmatchedTruth.sort((a, b) =>
    payloadKey(a).localeCompare(payloadKey(b), 'en'),
  )) {
    const key = identity(rule);
    const candidates = remaining
      .map((entry, index) => ({ ...entry, index }))
      .filter((entry) => identity(entry.rule) === key)
      .map((entry) => ({
        ...entry,
        score: fieldComparison(payload(rule), payload(entry.rule)),
      }))
      .sort(
        (a, b) =>
          b.score.correct - a.score.correct ||
          a.score.total - b.score.total ||
          a.key.localeCompare(b.key, 'en'),
      );
    const best = candidates[0];
    const score = best?.score ?? fieldComparison(payload(rule), {});
    correctFields += score.correct;
    totalFields += score.total;
    if (best) remaining.splice(best.index, 1);
  }

  for (const { rule } of remaining)
    totalFields += fieldComparison({}, payload(rule)).total;

  return {
    truePositives,
    expectedPageMatches,
    expectedQuoteMatches,
    falsePositives: predicted.length - truePositives,
    falseNegatives: truth.length - truePositives,
    correctFields,
    totalFields,
  };
}

export function summarize(scores: ReturnType<typeof scoreDocument>[]) {
  const counts = scores.reduce(
    (sum, score) => ({
      truePositives: sum.truePositives + score.truePositives,
      falsePositives: sum.falsePositives + score.falsePositives,
      falseNegatives: sum.falseNegatives + score.falseNegatives,
      correctFields: sum.correctFields + score.correctFields,
      totalFields: sum.totalFields + score.totalFields,
    }),
    {
      truePositives: 0,
      falsePositives: 0,
      falseNegatives: 0,
      correctFields: 0,
      totalFields: 0,
    },
  );

  return {
    ...counts,
    precision: ratio(
      counts.truePositives,
      counts.truePositives + counts.falsePositives,
    ),
    recall: ratio(
      counts.truePositives,
      counts.truePositives + counts.falseNegatives,
    ),
    fieldAccuracy: ratio(counts.correctFields, counts.totalFields),
  };
}
