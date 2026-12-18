import type {
  AgeRule,
  CertificateRule,
  RelaxationRule,
} from '@rejectionguard/rule-schema';
import { checkCertificate } from './credentials';
import {
  approved,
  canonicalLabel,
  matchesCategory,
  result,
  type Applicant,
} from './input';

function parts(date: string) {
  return date.split('-').map(Number);
}

function leap(year: number) {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export function completedYears(birth: string, cutoff: string) {
  const [year, month, day] = parts(birth);
  const [cutoffYear, cutoffMonth, cutoffDay] = parts(cutoff);
  const birthdayPending =
    cutoffMonth < month || (cutoffMonth === month && cutoffDay < day);
  return cutoffYear - year - Number(birthdayPending);
}

function shiftEarlier(date: string, years: number) {
  const [year, month, day] = parts(date);
  const newYear = year - years;
  if (newYear < 1 || (month === 2 && day === 29 && !leap(newYear)))
    return undefined;
  return String(newYear).padStart(4, '0') + date.slice(4);
}

function applicableRelaxations(
  applicant: Applicant,
  rules: RelaxationRule[],
  certificateRules: CertificateRule[],
  conflicts: ReadonlySet<string>,
  certificateAsOf?: string,
) {
  if (!rules.length) return [];
  const categories = applicant.categories;
  if (!categories?.length)
    return applicant.categoriesConfirmed ? [] : undefined;
  const applicable = rules.filter((rule) =>
    matchesCategory(rule.category, categories),
  );
  if (
    applicable.some(
      (rule) =>
        !approved(rule) || conflicts.has(rule.id) || rule.years === undefined,
    )
  )
    return undefined;
  if (
    applicable.some(
      (rule) =>
        rule.conditions?.some(
          (condition) =>
            !applicant.confirmedConditions?.some(
              (item) => item.ruleId === rule.id && item.condition === condition,
            ),
        ) ||
        (rule.requiredCertificate &&
          !certificateSupportsRelaxation(
            rule.requiredCertificate,
            applicant,
            certificateRules,
            conflicts,
            certificateAsOf,
          )),
    )
  )
    return undefined;

  if (
    applicable.length > 1 &&
    (new Set(
      applicable.map((rule) =>
        rule.category.toLowerCase().replace(/\s+/gu, ''),
      ),
    ).size !== applicable.length ||
      applicable.some(
        (rule) => rule.stackable !== true || rule.category.includes('+'),
      ))
  )
    return undefined;

  return applicable;
}

function certificateSupportsRelaxation(
  name: string,
  applicant: Applicant,
  rules: CertificateRule[],
  conflicts: ReadonlySet<string>,
  certificateAsOf?: string,
) {
  const records =
    applicant.certificates?.filter(
      ({ certificate }) => canonicalLabel(certificate) === canonicalLabel(name),
    ) ?? [];
  const relevant = rules.filter(
    (rule) => canonicalLabel(rule.certificate) === canonicalLabel(name),
  );
  if (
    !relevant.length &&
    records.every(({ validThrough }) => validThrough && !certificateAsOf)
  )
    return false;
  return records.some((record) => {
    if (
      certificateAsOf &&
      ((record.issuedOn && record.issuedOn > certificateAsOf) ||
        (record.validThrough && record.validThrough < certificateAsOf))
    )
      return false;
    return relevant.every((rule) => {
      if (!approved(rule) || conflicts.has(rule.id)) return false;
      const check = checkCertificate(
        rule,
        { ...applicant, certificates: [record] },
        certificateAsOf,
      );
      return check === undefined || check.status === 'PASS';
    });
  });
}

export function checkAge(
  rule: AgeRule,
  applicant: Applicant,
  relaxations: RelaxationRule[],
  certificateRules: CertificateRule[],
  conflicts: ReadonlySet<string>,
  certificateAsOf?: string,
) {
  const birth = applicant.dateOfBirth;
  if (!birth)
    return result(
      rule,
      'REVIEW',
      'MISSING_DOB',
      'Confirm the applicant’s date of birth.',
    );
  if (birth > rule.cutoffDate) {
    return result(
      rule,
      'REVIEW',
      'DOB_AFTER_CUTOFF',
      'The date of birth is after the official age cut-off. Check the recorded date.',
    );
  }

  const age = completedYears(birth, rule.cutoffDate);
  const tooYoung = rule.dobNotAfter
    ? birth > rule.dobNotAfter ||
      (birth === rule.dobNotAfter && rule.upperBoundInclusive === false)
    : rule.minAge !== undefined &&
      (age < rule.minAge ||
        (age === rule.minAge && rule.lowerBoundInclusive === false));
  if (tooYoung) {
    return result(
      rule,
      'FAIL',
      'BELOW_MINIMUM_AGE',
      rule.dobNotAfter
        ? `The date of birth is outside the latest permitted birth boundary (${rule.dobNotAfter}).`
        : `Age ${age} on ${rule.cutoffDate} does not meet the minimum age of ${rule.minAge}.`,
    );
  }

  const tooOld = (years: number) => {
    if (rule.dobNotBefore) {
      const boundary = shiftEarlier(rule.dobNotBefore, years);
      return boundary === undefined
        ? undefined
        : birth < boundary ||
            (birth === boundary && rule.lowerBoundInclusive === false);
    }
    if (rule.maxAge === undefined) return false;
    const maximum = rule.maxAge + years;
    return (
      age > maximum || (age === maximum && rule.upperBoundInclusive === false)
    );
  };

  const baseFailure = tooOld(0);
  if (baseFailure === undefined) {
    return result(
      rule,
      'REVIEW',
      'AGE_BOUNDARY_AMBIGUOUS',
      'Confirm the published birth-date boundary.',
    );
  }
  if (!baseFailure)
    return result(
      rule,
      'PASS',
      'AGE_MET',
      `The application meets the published age boundary on ${rule.cutoffDate}.`,
    );

  const applied = applicableRelaxations(
    applicant,
    relaxations,
    certificateRules,
    conflicts,
    certificateAsOf,
  );
  if (!applied) {
    return result(
      rule,
      'REVIEW',
      'RELAXATION_UNCONFIRMED',
      'The upper age limit is exceeded. Confirm applicable relaxation rules and supporting evidence.',
    );
  }

  const years = applied.reduce((sum, entry) => sum + (entry.years ?? 0), 0);
  const relaxedFailure = tooOld(years);
  if (relaxedFailure === undefined) {
    return result(
      rule,
      'REVIEW',
      'RELAXED_DOB_AMBIGUOUS',
      'The relaxed birth-date boundary cannot be represented exactly. Check the official wording.',
    );
  }
  if (!relaxedFailure) {
    return {
      ...result(
        rule,
        'PASS',
        'AGE_MET_WITH_RELAXATION',
        `The application meets the upper age limit with ${years} years of supported relaxation.`,
      ),
      supportingEvidence: applied.map((entry) => entry.evidence),
    };
  }
  return result(
    rule,
    'FAIL',
    'ABOVE_MAXIMUM_AGE',
    rule.dobNotBefore
      ? `The date of birth is outside the earliest permitted birth boundary (${shiftEarlier(rule.dobNotBefore, years)}).`
      : `Age ${age} on ${rule.cutoffDate} exceeds the permitted maximum of ${(rule.maxAge ?? 0) + years}.`,
  );
}
