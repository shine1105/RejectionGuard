import {
  compileCandidates,
  type CandidateBatch,
} from '../packages/rule-compiler/src/compile';
import { extractPages } from '../packages/rule-compiler/src/pdf';
import type { Rule } from '../packages/rule-schema/src';
import {
  scoreDocument,
  summarize,
} from '../packages/extraction-benchmark/src/score';
import { validateApplication } from '../packages/validation-engine/src';
import { fixturePdf, fixtureText } from './demo-fixture';

const source = 'synthetic-evaluation';
const meta = (id: string, quote: string) => ({
  id,
  verified: true,
  confidence: 1,
  reviewStatus: 'approved' as const,
  evidence: { sourceDocumentId: source, page: 1, quote },
});
const truth: Rule[] = [
  {
    ...meta('age', fixtureText[1]),
    type: 'age',
    cutoffDate: '2030-01-01',
    minAge: 18,
    maxAge: 30,
  },
  {
    ...meta('qualification', fixtureText[2]),
    type: 'qualification',
    level: 'bachelor',
  },
  {
    ...meta('deadline', fixtureText[3]),
    type: 'date',
    event: 'Application deadline',
    date: '2030-01-31',
    tentative: false,
  },
  {
    ...meta('unsupported', fixtureText[4]),
    type: 'unsupported',
    requirement: 'Original paper attendance slip',
    reason: 'unsupported',
  },
];
const inputs: CandidateBatch['candidates'] = [
  {
    type: 'age',
    page: 1,
    quote: fixtureText[1],
    postCode: null,
    fieldsJson: JSON.stringify({
      cutoffDate: '2030-01-01',
      minAge: 18,
      maxAge: 30,
    }),
  },
  {
    type: 'qualification',
    page: 1,
    quote: fixtureText[2],
    postCode: null,
    fieldsJson: JSON.stringify({ level: 'master' }),
  },
  {
    type: 'date',
    page: 1,
    quote: fixtureText[3],
    postCode: null,
    fieldsJson: JSON.stringify({
      event: 'Application deadline',
      date: '2030-01-31',
      tentative: false,
    }),
  },
  {
    type: 'unsupported',
    page: 2,
    quote: fixtureText[4],
    postCode: null,
    fieldsJson: JSON.stringify({
      requirement: 'Original paper attendance slip',
      reason: 'unsupported',
    }),
  },
];
const start = performance.now();
const pages = await extractPages(fixturePdf(), { ocr: false });
const pdfMs = performance.now() - start;
const compiled = compileCandidates(source, pages, inputs);
const predictions = compiled.rules;
const matching = predictions.filter(({ verified }) => verified).length;
const evaluation = summarize([scoreDocument(truth, predictions)]);
const byType = Object.fromEntries(
  truth.map(({ type }) => [
    type,
    summarize([
      scoreDocument(
        truth.filter((rule) => rule.type === type),
        predictions.filter((rule) => rule.type === type),
      ),
    ]),
  ]),
);

const checked = [truth[0], truth[1]];
const examples = [
  {
    applicant: {
      dateOfBirth: '2000-01-01',
      qualifications: [{ level: 'bachelor' }],
    },
    expected: 'PASS',
  },
  {
    applicant: {
      dateOfBirth: '1998-01-01',
      qualifications: [{ level: 'bachelor' }],
    },
    expected: 'FAIL',
  },
  {
    applicant: { qualifications: [{ level: 'bachelor' }] },
    expected: 'REVIEW',
  },
] as const;
function evaluate(index: number) {
  return validateApplication({
    rules: checked,
    applicant: examples[index].applicant,
    context: { requirementsComplete: true },
  });
}
const statuses = examples.map(({ expected }, index) => ({
  expected,
  actual: evaluate(index).status,
}));
const latency = Array.from({ length: 1000 }, (_, index) => {
  const mark = performance.now();
  evaluate(index % examples.length);
  return performance.now() - mark;
}).sort((a, b) => a - b);
console.log(
  JSON.stringify(
    {
      scope: 'synthetic candidate replay, no model or official accuracy claim',
      ruleScore: evaluation,
      byType,
      citationVerification: {
        verified: matching,
        emitted: predictions.length,
        candidateCount: inputs.length,
      },
      statuses,
      incorrectPasses: statuses.filter(
        ({ expected, actual }) => expected !== 'PASS' && actual === 'PASS',
      ).length,
      latencyMs: {
        pdfTextExtraction: pdfMs,
        validationMedian: latency[499],
        validationP95: latency[949],
      },
    },
    null,
    2,
  ),
);
if (
  statuses.some(({ expected, actual }) => expected !== actual) ||
  matching !== 3
)
  process.exitCode = 1;
