import { validateImage } from '@rejectionguard/image-checker';
import {
  ruleSchema,
  type CheckResult,
  type Rule,
} from '@rejectionguard/rule-schema';
import { z } from 'zod';
import { checkAge } from './age';
import { checkCertificate, checkQualification } from './credentials';
import { checkDeadline, deadlineKey } from './deadline';
import { checkIdentity } from './identity';
import {
  applicantSchema,
  approved,
  canonicalLabel,
  evaluationContextSchema,
  result,
  type Applicant,
  type EvaluationContext,
} from './input';

export {
  applicantSchema,
  evaluationContextSchema,
  canonicalLabel,
  matchesCategory,
  type IdentityFields,
  type Applicant,
  type EvaluationContext,
} from './input';

function detectConflicts(rules: Rule[], declared: string[] = []) {
  const ids = new Set(declared);
  const groups = new Map<
    string,
    {
      id: string;
      fields: Record<string, string | number | boolean | undefined>;
    }[]
  >();
  for (const rule of rules.filter(approved)) {
    let key: string;
    let fields: Record<string, string | number | boolean | undefined>;
    switch (rule.type) {
      case 'age':
        key = 'age';
        fields = {
          cutoffDate: rule.cutoffDate,
          minAge: rule.minAge,
          maxAge: rule.maxAge,
          dobNotBefore: rule.dobNotBefore,
          dobNotAfter: rule.dobNotAfter,
          lowerBoundInclusive: rule.lowerBoundInclusive,
          upperBoundInclusive: rule.upperBoundInclusive,
        };
        break;
      case 'date':
        key = 'date:' + deadlineKey(rule.event);
        fields = {
          date: rule.date,
          endDate: rule.endDate,
          time: rule.time,
          timezone: rule.timezone,
        };
        break;
      case 'relaxation':
        key = 'relaxation:' + canonicalLabel(rule.category);
        fields = { years: rule.years, stackable: rule.stackable };
        break;
      default:
        continue;
    }

    const entries = groups.get(key) ?? [];
    for (const other of entries) {
      if (
        Object.entries(fields).some(
          ([field, value]) =>
            value !== undefined &&
            other.fields[field] !== undefined &&
            other.fields[field] !== value,
        )
      ) {
        ids.add(rule.id);
        ids.add(other.id);
      }
    }
    entries.push({ id: rule.id, fields });
    groups.set(key, entries);
  }
  return ids;
}

function evaluateRule(
  rule: Rule,
  applicant: Applicant,
  context: EvaluationContext,
  rules: Rule[],
  conflicts: ReadonlySet<string>,
) {
  if (rule.type === 'relaxation') return undefined;
  if (conflicts.has(rule.id)) {
    return result(
      rule,
      'REVIEW',
      'CONFLICTING_RULE',
      'Published rules appear to conflict. Confirm the current authoritative requirement.',
    );
  }
  if (!approved(rule)) {
    return result(
      rule,
      'REVIEW',
      'RULE_UNVERIFIED',
      'Confirm the published evidence and semantic review before evaluating this requirement.',
    );
  }

  switch (rule.type) {
    case 'age':
      return checkAge(
        rule,
        applicant,
        rules.filter((entry) => entry.type === 'relaxation'),
        rules.filter((entry) => entry.type === 'certificate'),
        conflicts,
        context.certificateAsOf,
      );
    case 'experience': {
      const conditions = result(
        rule,
        'REVIEW',
        'SERVICE_CONDITIONS',
        'Check which periods count and confirm the other service conditions in the notice.',
      );
      if (rule.minMonths === undefined) return conditions;
      const records =
        applicant.service?.filter((entry) => entry.ruleId === rule.id) ?? [];
      const months = records.length === 1 ? records[0].months : undefined;
      const cutoff = rule.completedBy ? ' by ' + rule.completedBy : '';
      const duration =
        months === undefined
          ? result(
              rule,
              'REVIEW',
              'SERVICE_MISSING',
              'Enter your completed years and months of qualifying service' +
                cutoff +
                '.',
            )
          : result(
              rule,
              months >= rule.minMonths ? 'PASS' : 'FAIL',
              months >= rule.minMonths ? 'SERVICE_MET' : 'SERVICE_SHORT',
              `You reported ${months} months of service${cutoff}. The minimum is ${rule.minMonths} months.`,
            );
      return [duration, conditions];
    }
    case 'qualification':
      return checkQualification(rule, applicant);
    case 'certificate':
      return checkCertificate(rule, applicant, context.certificateAsOf);
    case 'date':
      return checkDeadline(rule, context);
    case 'image': {
      const picture = applicant.images?.[rule.kind];
      return picture
        ? validateImage(rule, picture)
        : result(
            rule,
            'REVIEW',
            'IMAGE_MISSING',
            `Check the ${rule.kind} image locally.`,
          );
    }
    case 'identity':
      return checkIdentity(rule, applicant);
    default:
      return result(
        rule,
        'REVIEW',
        'RULE_UNSUPPORTED',
        'Review this requirement against its published evidence.',
      );
  }
}

const rulesSchema = z
  .array(ruleSchema)
  .refine(
    (rules) => new Set(rules.map(({ id }) => id)).size === rules.length,
    'Rule IDs must be unique in the effective rule set',
  );

export function validateApplication(input: {
  rules: unknown;
  applicant: unknown;
  context?: unknown;
}) {
  const rules = rulesSchema.parse(input.rules);
  const applicant = applicantSchema.parse(input.applicant);
  const context = evaluationContextSchema.parse(input.context ?? {});
  const active = rules.filter(
    (rule) => !rule.postCode || rule.postCode === context.postCode,
  );
  const conflicts = detectConflicts(active, context.conflictingRuleIds);
  const results: CheckResult[] = [];
  for (const rule of active) {
    const check = evaluateRule(rule, applicant, context, active, conflicts);
    if (Array.isArray(check)) results.push(...check);
    else if (check) results.push(check);
  }

  if (!context.postCode && rules.some(({ postCode }) => postCode)) {
    results.push({
      check: 'coverage',
      status: 'REVIEW',
      reasonCode: 'POST_NOT_SELECTED',
      message: 'Choose a post to run post-specific checks.',
    });
  } else if (!context.requirementsComplete || results.length === 0) {
    results.push({
      check: 'coverage',
      status: 'REVIEW',
      reasonCode: 'REQUIREMENTS_INCOMPLETE',
      message:
        'Some requirements need your judgement. Read the full notice and any updates before submitting.',
    });
  }

  const summary = { pass: 0, review: 0, fail: 0 };
  for (const entry of results) {
    if (entry.status === 'PASS') summary.pass++;
    else if (entry.status === 'FAIL') summary.fail++;
    else summary.review++;
  }
  const status: CheckResult['status'] = summary.fail
    ? 'FAIL'
    : summary.review
      ? 'REVIEW'
      : 'PASS';
  return { results, summary, status };
}

export { educationLevel, educationLevels } from './credentials';
export { deadlineKey } from './deadline';
