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

const degreeLevels = new Map([
  ['diploma', 0],
  ['bachelor', 1],
  ['bachelor’s degree', 1],
  ["bachelor's degree", 1],
  ['master', 2],
  ['master’s degree', 2],
  ["master's degree", 2],
  ['doctorate', 3],
  ['phd', 3],
]);

function checkCredential(rule: QualificationRule, credential: Qualification) {
  const level = canonicalLabel(credential.level);
  const accepted = [rule.level, ...(rule.acceptedQualifications ?? [])].map(
    canonicalLabel,
  );
  if (!accepted.includes(level)) {
    const rank = degreeLevels.get(level);
    const requiredRank = degreeLevels.get(canonicalLabel(rule.level));
    if (
      rule.equivalenceAllowed ||
      (rank !== undefined && requiredRank !== undefined && rank > requiredRank)
    ) {
      return result(
        rule,
        'REVIEW',
        'EQUIVALENCE_UNCONFIRMED',
        'Confirm that the authority accepts the declared qualification.',
      );
    }
    return result(
      rule,
      'FAIL',
      'QUALIFICATION_MISMATCH',
      `The declared qualification does not match the published requirement (${rule.level}).`,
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
