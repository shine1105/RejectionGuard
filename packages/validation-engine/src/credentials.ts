import type {
  CertificateRule,
  QualificationRule,
} from '@rejectionguard/rule-schema';
import {
  bestCandidate,
  canonicalLabel,
  matchesCategory,
  result,
  type Applicant,
  type Certificate,
  type Qualification,
} from './input';

export const educationLevels = {
  '10th': '10th',
  '12th': '12th',
  diploma: 'Diploma',
  bachelor: "Bachelor's",
  master: "Master's",
  doctorate: 'Doctorate',
} as const;
type Level = keyof typeof educationLevels;
const aliases: Record<Level, string[]> = {
  '10th': [
    '10',
    '10th',
    'class 10',
    'class x',
    'matriculation',
    'secondary',
    'secondary school',
  ],
  '12th': [
    '12',
    '12th',
    'class 12',
    'class xii',
    'higher secondary',
    'senior secondary',
    '10+2',
  ],
  diploma: ['diploma'],
  bachelor: [
    'bachelor',
    'bachelors',
    'bachelor degree',
    'bachelors degree',
    'graduation',
    'graduate',
    'undergraduate degree',
  ],
  master: [
    'master',
    'masters',
    'master degree',
    'masters degree',
    'postgraduate degree',
    'post graduation',
    'postgraduate',
  ],
  doctorate: ['doctorate', 'doctoral degree', 'phd', 'doctor of philosophy'],
};
function normalize(value: string) {
  return canonicalLabel(value).replace(/[.’']/gu, '');
}
export function educationLevel(value: string) {
  return (Object.keys(aliases) as Level[]).find((key) =>
    aliases[key].includes(normalize(value)),
  );
}
const degrees = new Map<string, Level>([
  ['bsc', 'bachelor'],
  ['ba', 'bachelor'],
  ['btech', 'bachelor'],
  ['bcom', 'bachelor'],
  ['be', 'bachelor'],
  ['msc', 'master'],
  ['ma', 'master'],
  ['mtech', 'master'],
  ['mba', 'master'],
  ['phd', 'doctorate'],
]);
function checkCredential(rule: QualificationRule, credential: Qualification) {
  const level = educationLevel(credential.level);
  const name = normalize(credential.degreeName ?? '');
  const namedLevel = degrees.get(name) ?? educationLevel(name);
  const accepted = [rule.level, ...(rule.acceptedQualifications ?? [])];
  // A named programme is narrower than its education level.
  const matches =
    level &&
    accepted.some(
      (value) =>
        educationLevel(value) === level ||
        (degrees.get(normalize(value)) === level && normalize(value) === name),
    );
  if (!matches || (namedLevel && namedLevel !== level)) {
    return result(
      rule,
      'REVIEW',
      'EQUIVALENCE_UNCONFIRMED',
      'Check whether the notice accepts your qualification or an equivalent degree.',
    );
  }

  if (credential.resultAwaited && rule.resultAwaitedAllowed === false) {
    return result(
      rule,
      'FAIL',
      'RESULT_AWAITED_DISALLOWED',
      'The notification excludes candidates awaiting results.',
    );
  }
  if (
    rule.completedBy &&
    credential.completedOn &&
    credential.completedOn > rule.completedBy
  ) {
    return result(
      rule,
      'FAIL',
      'QUALIFICATION_TOO_LATE',
      `The qualification was completed after ${rule.completedBy}.`,
    );
  }
  if (rule.subjects && credential.subjects) {
    const subjects = new Set(credential.subjects.map(canonicalLabel));
    if (
      rule.subjects.some((subject) => !subjects.has(canonicalLabel(subject)))
    ) {
      return result(
        rule,
        'FAIL',
        'SUBJECT_MISSING',
        'The declared qualification is missing a required subject.',
      );
    }
  }
  if (
    rule.minPercent !== undefined &&
    credential.percent !== undefined &&
    credential.percent < rule.minPercent
  ) {
    return result(
      rule,
      'FAIL',
      'PERCENT_BELOW_MINIMUM',
      `The declared percentage is below ${rule.minPercent}%.`,
    );
  }

  if (credential.resultAwaited && rule.resultAwaitedAllowed !== true) {
    return result(
      rule,
      'REVIEW',
      'RESULT_AWAITED_UNCONFIRMED',
      'Confirm whether a candidate awaiting results is permitted.',
    );
  }
  if (rule.completedBy && !credential.completedOn) {
    return result(
      rule,
      'REVIEW',
      'MISSING_COMPLETION_DATE',
      'Confirm when the qualification was completed.',
    );
  }
  if (rule.subjects && !credential.subjects) {
    return result(
      rule,
      'REVIEW',
      'MISSING_SUBJECTS',
      'Confirm the subjects included in the qualification.',
    );
  }
  if (rule.minPercent !== undefined && credential.percent === undefined) {
    return result(
      rule,
      'REVIEW',
      'MISSING_PERCENT',
      'Confirm the qualification percentage.',
    );
  }
  return result(
    rule,
    'PASS',
    'QUALIFICATION_MET',
    'The declared qualification meets the recorded requirements.',
  );
}

export function checkQualification(
  rule: QualificationRule,
  applicant: Applicant,
) {
  return bestCandidate(
    rule,
    (applicant.qualifications ?? []).map((qualification) =>
      checkCredential(rule, qualification),
    ),
    'MISSING_QUALIFICATION',
    'Provide the qualification details required by the notification.',
  );
}

function checkCertificateRecord(
  rule: CertificateRule,
  certificate: Certificate,
  asOf?: string,
) {
  const issue = certificate.issuedOn;
  if (issue && asOf && issue > asOf) {
    return result(
      rule,
      'FAIL',
      'CERTIFICATE_NOT_YET_ISSUED',
      'The certificate was issued after the applicable assessment date.',
    );
  }
  if (
    issue &&
    ((rule.issuedOnOrAfter && issue < rule.issuedOnOrAfter) ||
      (rule.issuedOnOrBefore && issue > rule.issuedOnOrBefore))
  ) {
    return result(
      rule,
      'FAIL',
      'CERTIFICATE_ISSUE_DATE',
      'The recorded issue date is outside the published window.',
    );
  }

  const requiredThrough = [rule.validUntil, asOf]
    .filter((date): date is string => date !== undefined)
    .sort()
    .at(-1);
  if (
    requiredThrough &&
    certificate.validThrough &&
    certificate.validThrough < requiredThrough
  ) {
    return result(
      rule,
      'FAIL',
      'CERTIFICATE_EXPIRED',
      `The certificate does not cover the required date (${requiredThrough}).`,
    );
  }
  if (
    rule.validForFinancialYear &&
    certificate.financialYear &&
    rule.validForFinancialYear !== certificate.financialYear
  ) {
    return result(
      rule,
      'FAIL',
      'CERTIFICATE_WRONG_FINANCIAL_YEAR',
      `The recorded financial year does not match ${rule.validForFinancialYear}.`,
    );
  }

  if ((rule.issuedOnOrAfter || rule.issuedOnOrBefore) && !issue) {
    return result(
      rule,
      'REVIEW',
      'MISSING_CERTIFICATE_ISSUE_DATE',
      'Confirm the certificate issue date.',
    );
  }
  if (
    (rule.validUntil && !certificate.validThrough) ||
    (certificate.validThrough && !requiredThrough)
  ) {
    return result(
      rule,
      'REVIEW',
      'CERTIFICATE_VALIDITY_UNCONFIRMED',
      'Confirm the certificate validity period and applicable assessment date.',
    );
  }
  if (rule.validForFinancialYear && !certificate.financialYear) {
    return result(
      rule,
      'REVIEW',
      'CERTIFICATE_FINANCIAL_YEAR_UNCONFIRMED',
      'Confirm the financial year printed on the certificate.',
    );
  }
  if (
    rule.formatNote &&
    !certificate.confirmedFormatNotes?.includes(rule.formatNote)
  ) {
    return result(
      rule,
      'REVIEW',
      'CERTIFICATE_FORMAT_UNCONFIRMED',
      'Confirm the certificate matches the published format instructions.',
    );
  }
  return result(
    rule,
    'PASS',
    'CERTIFICATE_MET',
    'The confirmed certificate details meet the recorded requirements.',
  );
}

export function checkCertificate(
  rule: CertificateRule,
  applicant: Applicant,
  asOf?: string,
) {
  if (rule.applicableCategories) {
    const categories = applicant.categories;
    if (!categories?.length && !applicant.categoriesConfirmed) {
      return result(
        rule,
        'REVIEW',
        'CERTIFICATE_CATEGORY_UNKNOWN',
        'Confirm the applicant category to establish whether the certificate is required.',
      );
    }
    if (
      !rule.applicableCategories.some((category) =>
        matchesCategory(category, categories ?? []),
      )
    ) {
      return undefined;
    }
  }

  const matches = applicant.certificates?.filter(
    (entry) =>
      canonicalLabel(entry.certificate) === canonicalLabel(rule.certificate),
  );
  if (
    matches?.length === 0 &&
    applicant.certificateInventoryConfirmed !== false
  ) {
    return result(
      rule,
      'FAIL',
      'CERTIFICATE_MISSING',
      `The confirmed list does not include the required certificate (${rule.certificate}).`,
    );
  }
  return bestCandidate(
    rule,
    (matches ?? []).map((certificate) =>
      checkCertificateRecord(rule, certificate, asOf),
    ),
    'CERTIFICATE_DETAILS_UNKNOWN',
    'Confirm which certificates the applicant has.',
  );
}
