import { expect, test } from 'bun:test';
import {
  checkResultSchema,
  type IdentityRule,
} from '@rejectionguard/rule-schema';
import { validateApplication, type Applicant } from './index';

const evidence = {
  sourceDocumentId: 'synthetic-identity',
  page: 4,
  quote: 'Synthetic identity rule.',
};
const rule: IdentityRule = {
  id: 'identity',
  type: 'identity',
  verified: true,
  reviewStatus: 'approved',
  confidence: 1,
  requirement: 'Match the application and the Class 10 marksheet.',
  evidence,
  matchAgainst: 'class10',
  requiredFields: ['name', 'dateOfBirth'],
};

type Identity = NonNullable<Applicant['identity']>;
type IdentityFields = NonNullable<Identity['application']>['fields'];
const base = {
  name: 'Asha Rao',
  dateOfBirth: '2000-05-04',
  fatherName: 'Ravi Rao',
  motherName: 'Meena Rao',
  parentName: 'Anu Rao',
};

function applicant(
  application: IdentityFields = base,
  document: IdentityFields = base,
  confirmed = true,
): Applicant {
  return {
    identity: {
      application: { confirmed: true, fields: application },
      documents: [{ source: 'Class10', confirmed, fields: document }],
    },
  };
}

function score(profile: Applicant, change: Partial<IdentityRule> = {}) {
  const report = validateApplication({
    rules: [{ ...rule, ...change }],
    applicant: profile,
    context: { requirementsComplete: true },
  });
  for (const check of report.results) checkResultSchema.parse(check);
  return report;
}

test('confirmed matching fields pass and carry official evidence', () => {
  const report = score(applicant());
  expect(report.summary).toEqual({ pass: 2, review: 0, fail: 0 });
  expect(report.status).toBe('PASS');
  expect(
    report.results.map(({ check, evidence: source }) => [check, source]),
  ).toEqual([
    ['identity.name', evidence],
    ['identity.dateOfBirth', evidence],
  ]);
});

test('verified field-level DOB comparison fails on a one-day mismatch', () => {
  const report = score(applicant(base, { ...base, dateOfBirth: '2000-05-05' }));
  expect(report.summary).toEqual({ pass: 1, review: 0, fail: 1 });
  expect(report.results[1].reasonCode).toBe('IDENTITY_DOB_MISMATCH');
});

test('a missing DOB only puts the relevant field in review', () => {
  const report = score(applicant(base, { ...base, dateOfBirth: undefined }));
  expect(report.results[1].reasonCode).toBe('IDENTITY_FIELD_MISSING');
  expect(report.summary).toEqual({ pass: 1, review: 1, fail: 0 });
});

for (const [application, document, reason] of [
  ['Asha Rao', 'Rao Asha', 'ORDER_DIFFERS'],
  ['R Kumar', 'Rajesh Kumar', 'INITIAL_EXPANDED'],
  ['Asha Rao P', 'Asha Rao', 'INITIAL_MISSING'],
  ['Madhu Bala', 'Madhubala', 'SPACING_DIFFERS'],
  ['Rajesh Kumer', 'Rajesh Kumar', 'SPELLING_VARIATION'],
  ['அருண்', 'Arun', 'TRANSLITERATION_VARIATION'],
  ['రవి', 'Ravi', 'INSUFFICIENT_INPUT'],
  ['Ash4 Rao', 'Asha Rao', 'INSUFFICIENT_INPUT'],
] as const) {
  test(
    'possible variation remains review under exact policy: ' + reason,
    () => {
      const report = score(
        applicant({ name: application }, { name: document }),
        {
          requiredFields: ['name'],
          comparison: 'exact',
        },
      );
      expect(report.results[0].reasonCode).toBe('IDENTITY_NAME_' + reason);
      expect(report.status).toBe('REVIEW');
    },
  );
}

test('unexplained name difference defaults to review', () => {
  const report = score(applicant(base, { ...base, name: 'Kavitha Menon' }));
  expect(report.status).toBe('REVIEW');
  expect(report.results[0].reasonCode).toBe('IDENTITY_NAME_MISMATCH');
});

test('explicit verified exact requirement can fail an unexplained name mismatch', () => {
  expect(
    score(applicant(base, { ...base, name: 'Kavitha Menon' }), {
      comparison: 'exact',
    }).status,
  ).toBe('FAIL');
});

test('parent name fields use the same conservative policy', () => {
  const report = score(
    applicant(base, { ...base, fatherName: 'R Rao', motherName: 'Rao Meena' }),
    {
      requiredFields: ['fatherName', 'motherName', 'parentName'],
    },
  );
  expect(report.results.map(({ status }) => status)).toEqual([
    'REVIEW',
    'REVIEW',
    'PASS',
  ]);
});

test('an unconfirmed source never triggers a fail or pass', () => {
  const report = score(applicant(base, { name: 'Kavitha Menon' }, false), {
    comparison: 'exact',
  });
  expect(report.results.map(({ reasonCode }) => reasonCode)).toEqual([
    'IDENTITY_DOCUMENT_UNCONFIRMED',
  ]);
});

test('an unconfirmed application never triggers a fail or pass', () => {
  const report = score({
    identity: {
      application: { confirmed: false, fields: base },
      documents: [],
    },
  });
  expect(report.results.map(({ reasonCode }) => reasonCode)).toEqual([
    'IDENTITY_APPLICATION_UNCONFIRMED',
  ]);
});

test('a missing rule-specific source is not substituted by a different document', () => {
  const report = score(applicant(), { matchAgainst: 'degree' });
  expect(report.results[0].reasonCode).toBe('IDENTITY_DOCUMENT_MISSING');
});

test('unsupported identity fields remain review even when other fields pass', () => {
  const report = score(applicant(), { requiredFields: ['name', 'domicile'] });
  expect(report.results.map(({ status }) => status)).toEqual([
    'PASS',
    'REVIEW',
  ]);
});

test('approved identity comparators still require a defined scope', () => {
  expect(
    score(applicant(), { matchAgainst: undefined }).results[0].reasonCode,
  ).toBe('IDENTITY_RULE_UNSPECIFIED');
  expect(
    score(applicant(), { requiredFields: undefined }).results[0].reasonCode,
  ).toBe('IDENTITY_RULE_UNSPECIFIED');
});

test('applicable identity rules can compare two confirmed documents to one application', () => {
  const report = score(
    {
      identity: {
        application: { confirmed: true, fields: base },
        documents: [
          { source: 'class10', confirmed: true, fields: base },
          {
            source: 'degree',
            confirmed: true,
            fields: { ...base, name: 'Rao Asha' },
          },
        ],
      },
    },
    { matchAgainst: 'all', requiredFields: ['name'] },
  );
  expect(report.results.map(({ status }) => status)).toEqual([
    'PASS',
    'REVIEW',
  ]);
});

test('pending and conflicting source rules gate identity decisions', () => {
  expect(score(applicant(), { verified: false }).results[0].reasonCode).toBe(
    'RULE_UNVERIFIED',
  );
  expect(score(applicant(), { reviewStatus: 'pending' }).status).toBe('REVIEW');
  const report = validateApplication({
    rules: [rule],
    applicant: applicant(),
    context: { conflictingRuleIds: ['identity'], requirementsComplete: true },
  });
  expect(report.results[0].reasonCode).toBe('CONFLICTING_RULE');
});

test('duplicate source keys are rejected before the engine compares anything', () => {
  const identity = {
    application: { confirmed: true, fields: base },
    documents: [
      { source: 'class10', confirmed: true, fields: base },
      { source: ' CLASS10 ', confirmed: true, fields: base },
    ],
  };
  expect(() => score({ identity })).toThrow();
});

test('reports do not echo the applicant’s names or dates', () => {
  const report = score(
    applicant(base, {
      ...base,
      name: 'Kavitha Menon',
      dateOfBirth: '2000-05-05',
    }),
  );
  const output = JSON.stringify(report);
  for (const value of [
    base.name,
    base.dateOfBirth,
    'Kavitha Menon',
    '2000-05-05',
  ]) {
    expect(output).not.toContain(value);
  }
});
