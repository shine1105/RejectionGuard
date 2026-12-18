import type { CheckResult, IdentityRule } from '@rejectionguard/rule-schema';
import { compareNames } from '@rejectionguard/name-match';
import {
  canonicalLabel,
  result,
  type Applicant,
  type IdentityFields,
} from './input';

const fields = new Map<string, keyof IdentityFields>([
  ['name', 'name'],
  ['dateofbirth', 'dateOfBirth'],
  ['fathername', 'fatherName'],
  ['mothername', 'motherName'],
  ['parentname', 'parentName'],
]);

const labels: Record<keyof IdentityFields, string> = {
  name: 'Name',
  dateOfBirth: 'Date of birth',
  fatherName: 'Father’s name',
  motherName: 'Mother’s name',
  parentName: 'Parent’s name',
};

function checkField(
  rule: IdentityRule,
  field: keyof IdentityFields,
  application: IdentityFields,
  document: IdentityFields,
) {
  const left = application[field];
  const right = document[field];
  const report = (
    status: CheckResult['status'],
    reason: string,
    message: string,
    fix?: string,
  ) => ({
    ...result(rule, status, reason, message, fix),
    check: 'identity.' + field,
  });
  const label = labels[field];
  if (!left || !right)
    return report(
      'REVIEW',
      'IDENTITY_FIELD_MISSING',
      `Confirm ${label.toLowerCase()} in both records.`,
    );
  if (field === 'dateOfBirth') {
    return left === right
      ? report(
          'PASS',
          'IDENTITY_DOB_EXACT',
          'The confirmed dates of birth match.',
        )
      : report(
          'FAIL',
          'IDENTITY_DOB_MISMATCH',
          'The confirmed dates of birth differ.',
          'Compare the application against the source document and correct the date.',
        );
  }
  const match = compareNames(left, right);
  if (match.classification === 'EXACT') {
    return report(
      'PASS',
      'IDENTITY_NAME_EXACT',
      `${label}: ${match.explanation}`,
    );
  }
  const exactMismatch =
    match.classification === 'MISMATCH' && rule.comparison === 'exact';
  return report(
    exactMismatch ? 'FAIL' : 'REVIEW',
    'IDENTITY_NAME_' + match.classification,
    `${label}: ${match.explanation}`,
    'Compare the application and source document against the official requirement.',
  );
}

export function checkIdentity(rule: IdentityRule, applicant: Applicant) {
  if (!rule.matchAgainst || !rule.requiredFields?.length) {
    return result(
      rule,
      'REVIEW',
      'IDENTITY_RULE_UNSPECIFIED',
      'Confirm which identity fields and source documents the notice requires.',
    );
  }

  const identity = applicant.identity;
  if (!identity?.application?.confirmed) {
    return result(
      rule,
      'REVIEW',
      'IDENTITY_APPLICATION_UNCONFIRMED',
      'Confirm the identity fields on the application before comparison.',
    );
  }
  const source = canonicalLabel(rule.matchAgainst);
  const documents = identity.documents.filter(
    (item) => source === 'all' || canonicalLabel(item.source) === source,
  );
  if (!documents.length) {
    return result(
      rule,
      'REVIEW',
      'IDENTITY_DOCUMENT_MISSING',
      'Provide the source document named by the rule.',
    );
  }

  const application = identity.application.fields;
  const requiredFields = new Set(
    rule.requiredFields.map((field) =>
      canonicalLabel(field).replace(/[\s_-]/gu, ''),
    ),
  );
  return documents.flatMap((document) => {
    if (!document.confirmed) {
      return [
        result(
          rule,
          'REVIEW',
          'IDENTITY_DOCUMENT_UNCONFIRMED',
          'Confirm the source document’s identity fields before comparison.',
        ),
      ];
    }
    return [...requiredFields].map((required) => {
      const field = fields.get(required);
      return field
        ? checkField(rule, field, application, document.fields)
        : result(
            rule,
            'REVIEW',
            'IDENTITY_FIELD_UNSUPPORTED',
            'This published identity field requires manual review.',
          );
    });
  });
}
