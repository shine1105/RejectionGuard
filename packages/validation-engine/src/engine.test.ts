import { expect, test } from 'bun:test';
import {
  checkResultSchema,
  type AgeRule,
  type CertificateRule,
  type CheckResult,
  type DateRule,
  type QualificationRule,
  type RelaxationRule,
  type Rule,
} from '@rejectionguard/rule-schema';
import {
  validateApplication,
  type Applicant,
  type EvaluationContext,
} from './index';

const evidence = {
  sourceDocumentId: 'synthetic-notice',
  page: 1,
  quote: 'Synthetic requirement.',
};
const meta = {
  verified: true,
  reviewStatus: 'approved',
  confidence: 1,
  evidence,
} as const;
const age: AgeRule = {
  ...meta,
  id: 'age',
  type: 'age',
  cutoffDate: '2026-01-01',
  minAge: 18,
  maxAge: 30,
};
const qual: QualificationRule = {
  ...meta,
  id: 'qualification',
  type: 'qualification',
  level: 'bachelor',
};
const cert: CertificateRule = {
  ...meta,
  id: 'certificate',
  type: 'certificate',
  certificate: 'OBC-NCL',
};
const deadline: DateRule = {
  ...meta,
  id: 'deadline',
  type: 'date',
  event: 'applicationDeadline',
  date: '2026-06-30',
  time: '23:00',
  timezone: 'Asia/Kolkata',
  tentative: false,
};
const relax: RelaxationRule = {
  ...meta,
  id: 'obc',
  type: 'relaxation',
  category: 'obc',
  years: 3,
};
const pwd: RelaxationRule = {
  ...meta,
  id: 'pwd',
  type: 'relaxation',
  category: 'pwd',
  years: 5,
};

function evaluate(
  rule: Rule,
  applicant: Applicant,
  context: EvaluationContext = {},
  other: Rule[] = [],
) {
  const { results } = validateApplication({
    rules: [rule, ...other],
    applicant,
    context: { requirementsComplete: true, ...context },
  });
  const check = results.find(({ ruleId }) => ruleId === rule.id);
  return check && checkResultSchema.parse(check);
}

for (const [name, birth, change, expected] of [
  ['minimum birthday', '2008-01-01', {}, 'PASS'],
  ['one day younger', '2008-01-02', {}, 'FAIL'],
  ['one day older than minimum', '2007-12-31', {}, 'PASS'],
  ['maximum birthday', '1996-01-01', {}, 'PASS'],
  ['last day aged 30', '1995-01-02', {}, 'PASS'],
  ['turns 31 at cutoff', '1995-01-01', {}, 'FAIL'],
  ['DOB after cutoff', '2026-01-02', {}, 'REVIEW'],
  ['DOB missing', undefined, {}, 'REVIEW'],
  ['minimum only', '1980-01-01', { maxAge: undefined }, 'PASS'],
  ['maximum only', '2015-01-01', { minAge: undefined }, 'PASS'],
  [
    'exclusive numerical minimum',
    '2008-01-01',
    { lowerBoundInclusive: false },
    'FAIL',
  ],
  [
    'exclusive numerical maximum',
    '1996-01-01',
    { upperBoundInclusive: false },
    'FAIL',
  ],
  [
    'inclusive earliest DOB',
    '1995-01-01',
    { dobNotBefore: '1995-01-01' },
    'PASS',
  ],
  [
    'exclusive earliest DOB',
    '1996-01-01',
    { dobNotBefore: '1996-01-01', lowerBoundInclusive: false },
    'FAIL',
  ],
  ['before earliest DOB', '1995-12-31', { dobNotBefore: '1996-01-01' }, 'FAIL'],
  ['inclusive latest DOB', '2008-01-02', { dobNotAfter: '2008-01-02' }, 'PASS'],
  [
    'exclusive latest DOB',
    '2008-01-01',
    { dobNotAfter: '2008-01-01', upperBoundInclusive: false },
    'FAIL',
  ],
  ['after latest DOB', '2007-12-31', { dobNotAfter: '2007-12-30' }, 'FAIL'],
  [
    'DOB window only',
    '2000-06-15',
    {
      minAge: undefined,
      maxAge: undefined,
      dobNotBefore: '2000-06-01',
      dobNotAfter: '2000-06-30',
    },
    'PASS',
  ],
  [
    'leap birthday on Feb 29',
    '2004-02-29',
    { cutoffDate: '2024-02-29', minAge: 20 },
    'PASS',
  ],
  [
    'leap birthday before Feb 29',
    '2004-02-29',
    { cutoffDate: '2024-02-28', minAge: 20 },
    'FAIL',
  ],
  [
    'leap birth on Feb 28 in common year',
    '2004-02-29',
    { cutoffDate: '2025-02-28', minAge: 21 },
    'FAIL',
  ],
  [
    'leap birth on Mar 1 in common year',
    '2004-02-29',
    { cutoffDate: '2025-03-01', minAge: 21 },
    'PASS',
  ],
  ['pending review', '2000-01-01', { reviewStatus: 'pending' }, 'REVIEW'],
  [
    'rejected interpretation',
    '2000-01-01',
    { reviewStatus: 'rejected' },
    'REVIEW',
  ],
  [
    'unverified quotation despite approval',
    '2000-01-01',
    { verified: false },
    'REVIEW',
  ],
] as const) {
  test('age: ' + name, () =>
    expect(
      evaluate({ ...age, ...change }, { dateOfBirth: birth })?.status,
    ).toBe(expected),
  );
}

for (const [name, categories, rules, extra, expected] of [
  ['category matches', ['obc'], [relax], {}, 'PASS'],
  ['category is case-insensitive', ['OBC'], [relax], {}, 'PASS'],
  ['category does not match', ['general'], [relax], {}, 'FAIL'],
  ['unknown category', undefined, [relax], {}, 'REVIEW'],
  ['unconfirmed categories', [], [relax], {}, 'REVIEW'],
  [
    'unverified relaxation',
    ['obc'],
    [{ ...relax, verified: false }],
    {},
    'REVIEW',
  ],
  ['unknown years', ['obc'], [{ ...relax, years: undefined }], {}, 'REVIEW'],
  ['no waiver with zero years', ['obc'], [{ ...relax, years: 0 }], {}, 'FAIL'],
  [
    'missing condition confirmation',
    ['obc'],
    [{ ...relax, conditions: ['condition A'] }],
    {},
    'REVIEW',
  ],
  [
    'confirmed condition on correct rule',
    ['obc'],
    [{ ...relax, conditions: ['condition A'] }],
    { confirmedConditions: [{ ruleId: 'obc', condition: 'condition A' }] },
    'PASS',
  ],
  [
    'condition confirmation on a different rule',
    ['obc'],
    [{ ...relax, conditions: ['condition A'] }],
    { confirmedConditions: [{ ruleId: 'other', condition: 'condition A' }] },
    'REVIEW',
  ],
  [
    'missing required certificate',
    ['obc'],
    [{ ...relax, requiredCertificate: 'OBC-NCL' }],
    {},
    'REVIEW',
  ],
  [
    'confirmed required certificate',
    ['obc'],
    [{ ...relax, requiredCertificate: 'OBC-NCL' }],
    { certificates: [{ certificate: 'OBC-NCL' }] },
    'PASS',
  ],
  ['unapproved stacking', ['obc', 'pwd'], [relax, pwd], {}, 'REVIEW'],
  [
    'explicitly stackable rules',
    ['obc', 'pwd'],
    [
      { ...relax, stackable: true },
      { ...pwd, stackable: true },
    ],
    {},
    'PASS',
  ],
  [
    'explicit combined category',
    ['obc', 'pwd'],
    [{ ...relax, category: 'obc + pwd' }],
    {},
    'PASS',
  ],
  [
    'only part of combined category present',
    ['obc'],
    [{ ...relax, category: 'obc + pwd' }],
    {},
    'FAIL',
  ],
  [
    'conflicting years',
    ['obc'],
    [relax, { ...relax, id: 'duplicate', years: 5 }],
    {},
    'REVIEW',
  ],
] as const) {
  test('relaxation: ' + name, () => {
    const applicant = structuredClone({
      dateOfBirth: '1994-01-01',
      categories,
      ...extra,
    });
    const check = validateApplication({ rules: [age, ...rules], applicant })
      .results[0];
    expect(check.status).toBe(expected);
    if (expected === 'PASS')
      expect(
        checkResultSchema.parse(check).supportingEvidence?.length,
      ).toBeGreaterThan(0);
  });
}

test('leap-day DOB boundary with an undefined relaxed anniversary requires review', () => {
  expect(
    evaluate(
      { ...age, dobNotBefore: '2000-02-29' },
      { dateOfBirth: '1999-03-01', categories: ['obc'] },
      {},
      [relax],
    )?.reasonCode,
  ).toBe('RELAXED_DOB_AMBIGUOUS');
});

test('certificate rules must support the same record for an age relaxation', () => {
  const conditional = { ...relax, requiredCertificate: 'OBC-NCL' };
  const applicant: Applicant = {
    dateOfBirth: '1994-01-01',
    categories: ['obc'],
    certificates: [
      {
        certificate: 'OBC-NCL',
        issuedOn: '2025-11-01',
        validThrough: '2026-03-31',
        financialYear: '2025-26',
      },
      {
        certificate: 'OBC-NCL',
        issuedOn: '2026-01-01',
        validThrough: '2027-03-31',
        financialYear: '2026-27',
      },
    ],
  };
  expect(
    evaluate(age, applicant, { certificateAsOf: '2026-06-01' }, [
      conditional,
      { ...cert, validForFinancialYear: '2025-26' },
    ])?.status,
  ).toBe('REVIEW');
});

for (const [name, change, qualifications, expected] of [
  ['exact level', {}, [{ level: 'bachelor' }], 'PASS'],
  ['normalizes label case and spacing', {}, [{ level: ' BACHELOR  ' }], 'PASS'],
  [
    'accepted alternative',
    { acceptedQualifications: ['diploma'] },
    [{ level: 'diploma' }],
    'PASS',
  ],
  ['unmatched alternative', {}, [{ level: 'diploma' }], 'REVIEW'],
  [
    'ambiguous rule',
    { level: 'degree or equivalent' },
    [{ level: 'bachelor' }],
    'REVIEW',
  ],
  ['unknown level', {}, [{ level: 'other' }], 'REVIEW'],
  [
    'conflicting selection',
    {},
    [{ level: 'bachelor', degreeName: 'M.Sc' }],
    'REVIEW',
  ],
  [
    'specific degree mismatch',
    { level: 'B.Tech' },
    [{ level: 'bachelor', degreeName: 'B.A' }],
    'REVIEW',
  ],
  [
    'graduation alias',
    { level: 'Graduation' },
    [{ level: 'bachelor' }],
    'PASS',
  ],
  ['science degree', {}, [{ level: 'bachelor', degreeName: 'B.Sc' }], 'PASS'],
  ['arts degree', {}, [{ level: 'bachelor', degreeName: 'B.A' }], 'PASS'],
  [
    'technology degree',
    {},
    [{ level: 'bachelor', degreeName: 'B.Tech' }],
    'PASS',
  ],
  ['higher degree needs confirmation', {}, [{ level: 'master' }], 'REVIEW'],
  [
    'explicitly accepted higher degree',
    { acceptedQualifications: ['master'] },
    [{ level: 'master' }],
    'PASS',
  ],
  [
    'equivalence requires review',
    { equivalenceAllowed: true },
    [{ level: 'diploma' }],
    'REVIEW',
  ],
  ['unknown qualifications', {}, undefined, 'REVIEW'],
  ['no credentials entered', {}, [], 'REVIEW'],
  [
    'deadline exact',
    { completedBy: '2026-06-01' },
    [{ level: 'bachelor', completedOn: '2026-06-01' }],
    'PASS',
  ],
  [
    'deadline one day late',
    { completedBy: '2026-06-01' },
    [{ level: 'bachelor', completedOn: '2026-06-02' }],
    'FAIL',
  ],
  [
    'missing completion date',
    { completedBy: '2026-06-01' },
    [{ level: 'bachelor' }],
    'REVIEW',
  ],
  [
    'all requested subjects',
    { subjects: ['Math', 'English'] },
    [{ level: 'bachelor', subjects: ['English', 'math'] }],
    'PASS',
  ],
  [
    'explicitly missing subject',
    { subjects: ['Math', 'English'] },
    [{ level: 'bachelor', subjects: ['Math'] }],
    'FAIL',
  ],
  [
    'missing subjects list',
    { subjects: ['Math'] },
    [{ level: 'bachelor' }],
    'REVIEW',
  ],
  [
    'exactly minimum marks',
    { minPercent: 60 },
    [{ level: 'bachelor', percent: 60 }],
    'PASS',
  ],
  [
    'fraction below minimum marks',
    { minPercent: 60 },
    [{ level: 'bachelor', percent: 59.99 }],
    'FAIL',
  ],
  ['unknown marks', { minPercent: 60 }, [{ level: 'bachelor' }], 'REVIEW'],
  [
    'zero marks is a defined value',
    { minPercent: 0 },
    [{ level: 'bachelor', percent: 0 }],
    'PASS',
  ],
  [
    'awaited disallowed',
    { resultAwaitedAllowed: false },
    [{ level: 'bachelor', resultAwaited: true }],
    'FAIL',
  ],
  [
    'awaited explicitly allowed',
    { resultAwaitedAllowed: true },
    [{ level: 'bachelor', resultAwaited: true }],
    'PASS',
  ],
  [
    'awaited unspecified',
    {},
    [{ level: 'bachelor', resultAwaited: true }],
    'REVIEW',
  ],
  [
    'awaited with missing date',
    { resultAwaitedAllowed: true, completedBy: '2026-06-01' },
    [{ level: 'bachelor', resultAwaited: true }],
    'REVIEW',
  ],
  [
    'one of two credentials qualifies',
    { minPercent: 60 },
    [
      { level: 'bachelor', percent: 59 },
      { level: 'bachelor', percent: 62 },
    ],
    'PASS',
  ],
  [
    'two partial credentials cannot combine',
    { minPercent: 60, subjects: ['Math'] },
    [
      { level: 'bachelor', percent: 80, subjects: [] },
      { level: 'bachelor', percent: 55, subjects: ['Math'] },
    ],
    'FAIL',
  ],
] as const) {
  test('qualification: ' + name, () => {
    const check = validateApplication({
      rules: [{ ...qual, ...change }],
      applicant: { qualifications },
    }).results[0];
    expect(check.status).toBe(expected);
  });
}

const provided = { certificate: 'OBC-NCL' } as const;
for (const [name, change, applicant, context, expected] of [
  ['confirmed presence', {}, { certificates: [provided] }, {}, 'PASS'],
  [
    'case-insensitive label',
    {},
    { certificates: [{ certificate: 'obc-ncl' }] },
    {},
    'PASS',
  ],
  ['certificates unknown', {}, {}, {}, 'REVIEW'],
  ['confirmed list empty', {}, { certificates: [] }, {}, 'FAIL'],
  [
    'wrong certificate',
    {},
    { certificates: [{ certificate: 'EWS' }] },
    {},
    'FAIL',
  ],
  [
    'scoped category missing',
    { applicableCategories: ['obc'] },
    {},
    {},
    'REVIEW',
  ],
  [
    'nonapplicable category',
    { applicableCategories: ['obc'] },
    { categories: ['general'] },
    {},
    undefined,
  ],
  [
    'applicable category with record',
    { applicableCategories: ['obc'] },
    { categories: ['obc'], certificates: [provided] },
    {},
    'PASS',
  ],
  [
    'earliest issue exact',
    { issuedOnOrAfter: '2026-04-01' },
    { certificates: [{ ...provided, issuedOn: '2026-04-01' }] },
    {},
    'PASS',
  ],
  [
    'partial inventory leaves an omitted certificate unknown',
    {},
    { certificates: [], certificateInventoryConfirmed: false },
    {},
    'REVIEW',
  ],
  [
    'explicitly complete empty inventory fails a required certificate',
    {},
    { certificates: [], certificateInventoryConfirmed: true },
    {},
    'FAIL',
  ],
  [
    'issued one day too early',
    { issuedOnOrAfter: '2026-04-01' },
    { certificates: [{ ...provided, issuedOn: '2026-03-31' }] },
    {},
    'FAIL',
  ],
  [
    'latest issue exact',
    { issuedOnOrBefore: '2026-06-01' },
    { certificates: [{ ...provided, issuedOn: '2026-06-01' }] },
    {},
    'PASS',
  ],
  [
    'issued one day too late',
    { issuedOnOrBefore: '2026-06-01' },
    { certificates: [{ ...provided, issuedOn: '2026-06-02' }] },
    {},
    'FAIL',
  ],
  [
    'issue date unconfirmed',
    { issuedOnOrBefore: '2026-06-01' },
    { certificates: [provided] },
    {},
    'REVIEW',
  ],
  [
    'valid through required day',
    { validUntil: '2026-06-01' },
    { certificates: [{ ...provided, validThrough: '2026-06-01' }] },
    {},
    'PASS',
  ],
  [
    'validity ends a day early',
    { validUntil: '2026-06-01' },
    { certificates: [{ ...provided, validThrough: '2026-05-31' }] },
    {},
    'FAIL',
  ],
  [
    'unknown expiry',
    { validUntil: '2026-06-01' },
    { certificates: [provided] },
    {},
    'REVIEW',
  ],
  [
    'expiry with no assessment date',
    {},
    { certificates: [{ ...provided, validThrough: '2026-06-01' }] },
    {},
    'REVIEW',
  ],
  [
    'past expiry at assessment',
    {},
    { certificates: [{ ...provided, validThrough: '2026-06-01' }] },
    { certificateAsOf: '2026-06-02' },
    'FAIL',
  ],
  [
    'issued after assessment',
    {},
    { certificates: [{ ...provided, issuedOn: '2026-06-02' }] },
    { certificateAsOf: '2026-06-01' },
    'FAIL',
  ],
  [
    'matching financial year',
    { validForFinancialYear: '2026-27' },
    { certificates: [{ ...provided, financialYear: '2026-27' }] },
    {},
    'PASS',
  ],
  [
    'financial year mismatch despite valid issue date',
    { validForFinancialYear: '2026-27' },
    {
      certificates: [
        { ...provided, issuedOn: '2026-04-01', financialYear: '2025-26' },
      ],
    },
    {},
    'FAIL',
  ],
  [
    'financial year not inferred from issue date',
    { validForFinancialYear: '2026-27' },
    { certificates: [{ ...provided, issuedOn: '2026-04-01' }] },
    {},
    'REVIEW',
  ],
  [
    'format confirmed',
    { formatNote: 'Annexure A' },
    { certificates: [{ ...provided, confirmedFormatNotes: ['Annexure A'] }] },
    {},
    'PASS',
  ],
  [
    'different format confirmation',
    { formatNote: 'Annexure A' },
    { certificates: [{ ...provided, confirmedFormatNotes: ['Annexure B'] }] },
    {},
    'REVIEW',
  ],
  [
    'one of two certificates qualifies',
    { issuedOnOrAfter: '2026-04-01' },
    {
      certificates: [
        { ...provided, issuedOn: '2026-03-31' },
        { ...provided, issuedOn: '2026-04-01' },
      ],
    },
    {},
    'PASS',
  ],
] as const) {
  test('certificate: ' + name, () => {
    const { results } = validateApplication({
      rules: [{ ...cert, ...change }],
      applicant,
      context,
    });
    expect<CheckResult['status'] | undefined>(
      results.find(({ ruleId }) => ruleId === cert.id)?.status,
    ).toBe(expected);
  });
}

for (const [name, change, context, reason] of [
  [
    'well before deadline',
    {},
    { now: '2026-06-28T12:00:00Z' },
    'DEADLINE_OPEN',
  ],
  [
    'exactly 24 hours before',
    {},
    { now: '2026-06-29T17:30:00Z' },
    'DEADLINE_APPROACHING',
  ],
  [
    'just outside warning',
    {},
    { now: '2026-06-29T17:29:59Z' },
    'DEADLINE_OPEN',
  ],
  [
    'one second before',
    {},
    { now: '2026-06-30T17:29:59Z' },
    'DEADLINE_APPROACHING',
  ],
  [
    'at exact cutoff',
    {},
    { now: '2026-06-30T17:30:00Z' },
    'DEADLINE_APPROACHING',
  ],
  [
    'milliseconds after cutoff',
    {},
    { now: '2026-06-30T17:30:00.001Z' },
    'DEADLINE_PASSED',
  ],
  ['one second after', {}, { now: '2026-06-30T17:30:01Z' }, 'DEADLINE_PASSED'],
  [
    'offset in supplied clock',
    {},
    { now: '2026-06-30T23:01:00+05:30' },
    'DEADLINE_PASSED',
  ],
  [
    'zero warning threshold',
    {},
    { now: '2026-06-30T17:29:59Z', deadlineReviewHours: 0 },
    'DEADLINE_OPEN',
  ],
  [
    'long warning threshold',
    {},
    { now: '2026-06-28T17:30:00Z', deadlineReviewHours: 48 },
    'DEADLINE_APPROACHING',
  ],
  [
    'Indian IST label',
    { timezone: 'IST' },
    { now: '2026-06-30T17:30:01Z' },
    'DEADLINE_PASSED',
  ],
  [
    'UTC is a different deadline',
    { timezone: 'UTC' },
    { now: '2026-06-30T17:30:01Z' },
    'DEADLINE_APPROACHING',
  ],
  ['missing clock', {}, {}, 'DEADLINE_CONTEXT_MISSING'],
  [
    'missing timezone',
    { timezone: undefined },
    { now: '2026-06-30T12:00:00Z' },
    'DEADLINE_CONTEXT_MISSING',
  ],
  [
    'invalid timezone',
    { timezone: 'invalid-zone' },
    { now: '2026-06-30T12:00:00Z' },
    'TIMEZONE_UNSUPPORTED',
  ],
  [
    'date-only before deadline',
    { time: undefined },
    { now: '2026-06-29T12:00:00Z' },
    'DEADLINE_TIME_UNKNOWN',
  ],
  [
    'date-only on deadline day',
    { time: undefined },
    { now: '2026-06-30T12:00:00Z' },
    'DEADLINE_TIME_UNKNOWN',
  ],
  [
    'date-only after local midnight',
    { time: undefined },
    { now: '2026-06-30T18:30:00Z' },
    'DEADLINE_PASSED',
  ],
  [
    'tentative after cutoff',
    { tentative: true },
    { now: '2026-07-01T12:00:00Z' },
    'DEADLINE_TENTATIVE',
  ],
  [
    'unrecognized exam date',
    { event: 'examDate' },
    { now: '2026-06-30T12:00:00Z' },
    'DATE_EVENT_UNSUPPORTED',
  ],
  [
    'unsupported fractional deadline precision',
    { time: '23:00:00.500' },
    { now: '2026-06-30T12:00:00Z' },
    'DEADLINE_TIME_UNSUPPORTED',
  ],
  [
    'window uses closing date',
    { event: 'correctionWindow', date: '2026-06-20', endDate: '2026-06-30' },
    { now: '2026-06-25T12:00:00Z' },
    'DEADLINE_OPEN',
  ],
  [
    'window before opening',
    { event: 'correctionWindow', date: '2026-06-20', endDate: '2026-06-30' },
    { now: '2026-06-19T12:00:00Z' },
    'APPLICATION_WINDOW_NOT_OPEN',
  ],
  [
    'window missing opening time on first day',
    { event: 'correctionWindow', date: '2026-06-20', endDate: '2026-06-30' },
    { now: '2026-06-20T12:00:00Z' },
    'APPLICATION_OPENING_TIME_UNKNOWN',
  ],
  [
    'window missing ending date',
    { event: 'applicationWindow' },
    { now: '2026-06-30T12:00:00Z' },
    'DATE_EVENT_UNSUPPORTED',
  ],
  [
    'ambiguous local time on DST rollback',
    { date: '2026-11-01', time: '01:30', timezone: 'America/New_York' },
    { now: '2026-11-01T05:31:00Z' },
    'DEADLINE_TIME_AMBIGUOUS',
  ],
  [
    'nonexistent local time on DST start',
    { date: '2026-03-08', time: '02:30', timezone: 'America/New_York' },
    { now: '2026-03-08T06:00:00Z' },
    'DEADLINE_TIME_AMBIGUOUS',
  ],
] as const) {
  test('deadline: ' + name, () =>
    expect(evaluate({ ...deadline, ...change }, {}, context)?.reasonCode).toBe(
      reason,
    ),
  );
}

test('report totals distinguish pass, review and fail', () => {
  const report = validateApplication({
    rules: [age, qual, cert],
    applicant: { dateOfBirth: '2000-01-01', certificates: [] },
    context: { requirementsComplete: true },
  });
  expect(report.summary).toEqual({ pass: 1, review: 1, fail: 1 });
  expect(report.status).toBe('FAIL');
});

test('passing known rules still leaves incomplete coverage in review', () => {
  const report = validateApplication({
    rules: [age],
    applicant: { dateOfBirth: '2000-01-01' },
  });
  expect(report.status).toBe('REVIEW');
  expect(report.results.at(-1)?.reasonCode).toBe('REQUIREMENTS_INCOMPLETE');
});

test('complete coverage may pass when all applicable checks pass', () => {
  const report = validateApplication({
    rules: [age],
    applicant: { dateOfBirth: '2000-01-01' },
    context: { requirementsComplete: true },
  });
  expect(report.status).toBe('PASS');
  expect(report.results[0].evidence).toEqual(evidence);
});

test('empty rule set cannot pass even if coverage was marked complete', () => {
  expect(
    validateApplication({
      rules: [],
      applicant: {},
      context: { requirementsComplete: true },
    }).status,
  ).toBe('REVIEW');
});

test('post-scoped rules require post selection', () => {
  const report = validateApplication({
    rules: [{ ...age, postCode: 'ASSISTANT' }],
    applicant: {},
  });
  expect(report.results.map(({ reasonCode }) => reasonCode)).toEqual([
    'POST_NOT_SELECTED',
  ]);
});

test('only selected post and general checks participate', () => {
  const report = validateApplication({
    rules: [
      age,
      { ...qual, postCode: 'ASSISTANT' },
      { ...cert, postCode: 'CLERK' },
    ],
    applicant: {
      dateOfBirth: '2000-01-01',
      qualifications: [{ level: 'bachelor' }],
    },
    context: { postCode: 'ASSISTANT', requirementsComplete: true },
  });
  expect(report.results.map(({ ruleId }) => ruleId)).toEqual([
    'age',
    'qualification',
  ]);
  expect(report.status).toBe('PASS');
});

test('ambiguous requirement remains in review after evidence approval', () => {
  const rule: Rule = {
    ...meta,
    type: 'unsupported',
    id: 'ambiguous',
    reason: 'ambiguous',
    requirement: 'Ambiguous condition',
  };
  expect(evaluate(rule, {})?.reasonCode).toBe('RULE_UNSUPPORTED');
});

test('identity rules without structured fields return review', () => {
  const rule: Rule = {
    ...meta,
    type: 'identity',
    id: 'identity',
    requirement: 'Compare names',
  };
  expect(evaluate(rule, {})?.status).toBe('REVIEW');
});

test('an externally flagged conflict cannot pass', () => {
  expect(
    evaluate(
      qual,
      { qualifications: [{ level: 'bachelor' }] },
      { conflictingRuleIds: ['qualification'] },
    )?.reasonCode,
  ).toBe('CONFLICTING_RULE');
});

test('overlapping age rules with conflicting values stay in review', () => {
  const report = validateApplication({
    rules: [age, { ...age, id: 'post-age', postCode: 'ASSISTANT', maxAge: 34 }],
    applicant: { dateOfBirth: '2000-01-01' },
    context: { postCode: 'ASSISTANT', requirementsComplete: true },
  });
  expect(report.results.map(({ reasonCode }) => reasonCode)).toEqual([
    'CONFLICTING_RULE',
    'CONFLICTING_RULE',
  ]);
});

test('competing original and extended deadlines require version resolution', () => {
  const report = validateApplication({
    rules: [
      deadline,
      {
        ...deadline,
        id: 'extension',
        event: 'Application closing date',
        date: '2026-07-05',
      },
    ],
    applicant: {},
    context: { now: '2026-07-01T00:00:00Z', requirementsComplete: true },
  });
  expect(report.results.map(({ reasonCode }) => reasonCode)).toEqual([
    'CONFLICTING_RULE',
    'CONFLICTING_RULE',
  ]);
});

test('active extended deadline is evaluated in place of the original', () => {
  expect(
    evaluate(
      { ...deadline, date: '2026-07-05' },
      {},
      { now: '2026-07-01T00:00:00Z' },
    )?.status,
  ).toBe('PASS');
});

test('rejects malformed dates instead of silently coercing inputs', () => {
  expect(() =>
    validateApplication({
      rules: [age],
      applicant: { dateOfBirth: '2003-02-29' },
    }),
  ).toThrow();
});

test('rejects duplicate rule identifiers', () => {
  expect(() =>
    validateApplication({ rules: [age, age], applicant: {} }),
  ).toThrow();
});

test('rejects timezone-free clock inputs and negative review hours', () => {
  expect(() =>
    validateApplication({
      rules: [deadline],
      applicant: {},
      context: { now: '2026-06-30T12:00:00' },
    }),
  ).toThrow();
  expect(() =>
    validateApplication({
      rules: [deadline],
      applicant: {},
      context: { deadlineReviewHours: -1 },
    }),
  ).toThrow();
});

type SyntheticCase = {
  applicant: {
    id: string;
    dateOfBirth?: string;
    category?: string;
    qualifications: Applicant['qualifications'];
  };
  expected: {
    age: CheckResult['status'];
    qualification: CheckResult['status'];
  };
};

const fixturePath = new URL(
  '../../../datasets/synthetic-applicants/cases.json',
  import.meta.url,
);
const { cases }: { cases: SyntheticCase[] } =
  await Bun.file(fixturePath).json();
for (const {
  applicant: { id, category, ...applicant },
  expected,
} of cases) {
  test('dataset: ' + id, () => {
    const report = validateApplication({
      rules: [age, { ...qual, completedBy: '2026-12-31' }],
      applicant: {
        ...applicant,
        categories: category ? [category] : undefined,
      },
      context: { requirementsComplete: true },
    });
    expect(report.results.map(({ status }) => status)).toEqual([
      expected.age,
      expected.qualification,
    ]);
  });
}

for (const [months, status] of [
  [undefined, 'REVIEW'],
  [0, 'FAIL'],
  [47, 'FAIL'],
  [48, 'PASS'],
  [49, 'PASS'],
] as const) {
  test('service months ' + months, () => {
    const r = validateApplication({
      rules: [
        {
          ...meta,
          id: 'service',
          type: 'experience',
          minMonths: 48,
          requirement: 'Check rank',
        },
      ],
      applicant: {
        service: months === undefined ? [] : [{ ruleId: 'service', months }],
      },
      context: { requirementsComplete: true },
    });
    expect(r.results.map((x) => x.status)).toEqual([status, 'REVIEW']);
  });
}
