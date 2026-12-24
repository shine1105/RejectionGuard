import type { Rule } from '@rejectionguard/rule-schema';
import {
  canonicalLabel,
  matchesCategory,
  type Applicant,
  type IdentityFields,
} from '@rejectionguard/validation-engine';

export const identityLabels: Record<keyof IdentityFields, string> = {
  name: 'Name',
  dateOfBirth: 'Date of birth',
  fatherName: 'Father’s name',
  motherName: 'Mother’s name',
  parentName: 'Parent’s name',
};

const identityKeys = Object.keys(identityLabels) as (keyof IdentityFields)[];
const distinct = (values: string[]) => [
  ...new Map(values.map((value) => [canonicalLabel(value), value])).values(),
];

export function formPlan(rules: Rule[], post: string, categories: string[]) {
  const active = rules.filter(
    (rule) =>
      rule.verified &&
      rule.reviewStatus === 'approved' &&
      (!rule.postCode || rule.postCode === post),
  );
  const ages = active.some((rule) => rule.type === 'age');
  const relaxations = ages
    ? active.filter((rule) => rule.type === 'relaxation')
    : [];
  const certificates = active.filter((rule) => rule.type === 'certificate');
  const qualifications = active.filter((rule) => rule.type === 'qualification');
  const identity = active.filter((rule) => rule.type === 'identity');
  const identityFields = (entries: typeof identity) =>
    identityKeys.filter((field) =>
      entries.some((rule) =>
        rule.requiredFields?.some(
          (value) =>
            canonicalLabel(value).replace(/[\s_-]/gu, '') ===
            field.toLowerCase(),
        ),
      ),
    );
  const matchingRelaxations = relaxations.filter((rule) =>
    matchesCategory(rule.category, categories),
  );
  const applicableCertificates = certificates.filter(
    (rule) =>
      !rule.applicableCategories ||
      rule.applicableCategories.some((category) =>
        matchesCategory(category, categories),
      ),
  );
  const names = distinct([
    ...applicableCertificates.map((rule) => rule.certificate),
    ...matchingRelaxations.flatMap((rule) =>
      rule.requiredCertificate ? [rule.requiredCertificate] : [],
    ),
  ]);
  const sources = distinct(
    identity.flatMap(({ matchAgainst }) =>
      matchAgainst &&
      canonicalLabel(matchAgainst) !== 'all' &&
      matchAgainst.trim().length <= 80
        ? [matchAgainst.trim()]
        : [],
    ),
  );

  return {
    dateOfBirth: ages || identityFields(identity).includes('dateOfBirth'),
    applicationFields: identityFields(identity).filter(
      (field) => field !== 'dateOfBirth',
    ),
    resultStatusRequired: qualifications.some(
      (rule) => rule.resultAwaitedAllowed !== undefined,
    ),
    documents: (sources.length > 30 ? [] : sources)
      .map((source) => ({
        source,
        fields: identityFields(
          identity.filter(
            ({ matchAgainst }) =>
              matchAgainst &&
              ['all', canonicalLabel(source)].includes(
                canonicalLabel(matchAgainst),
              ),
          ),
        ),
      }))
      .filter(({ fields }) => fields.length),
    categories: distinct(
      [
        ...relaxations.map((rule) => rule.category),
        ...certificates.flatMap((rule) => rule.applicableCategories ?? []),
      ].flatMap((category) =>
        category
          .split('+')
          .map((label) => label.trim())
          .filter(Boolean),
      ),
    ),
    experience: active
      .filter((rule) => rule.type === 'experience')
      .filter((rule) => rule.minMonths !== undefined),
    qualifications,
    certificates: names.map((name) => {
      const rules = applicableCertificates.filter(
        (rule) => canonicalLabel(rule.certificate) === canonicalLabel(name),
      );
      return {
        name,
        issue: rules.some(
          (rule) => rule.issuedOnOrAfter || rule.issuedOnOrBefore,
        ),
        expiry: rules.some((rule) => rule.validUntil),
        year: rules.some((rule) => rule.validForFinancialYear),
        formats: [
          ...new Set(
            rules.flatMap((rule) => (rule.formatNote ? [rule.formatNote] : [])),
          ),
        ],
      };
    }),
    conditions: matchingRelaxations.flatMap((rule) =>
      [...new Set(rule.conditions)].map((condition, index) => ({
        ruleId: rule.id,
        condition,
        key: 'condition:' + JSON.stringify([rule.id, index]),
      })),
    ),
    images: [
      ...new Set(
        active.flatMap((rule) => (rule.type === 'image' ? [rule.kind] : [])),
      ),
    ],
  };
}

export type FormPlan = ReturnType<typeof formPlan>;

export function confirmedApplicant(
  fields: FormData,
  plan: FormPlan,
  categories: string[],
  images: Applicant['images'],
): Applicant {
  const text = (key: string) =>
    String(fields.get(key) ?? '').trim() || undefined;
  const confirmed = fields.has('confirm');
  if (!confirmed) return { images };

  const dateOfBirth = text('dateOfBirth');
  return {
    dateOfBirth,
    categories: categories.length ? categories : undefined,
    categoriesConfirmed: categories.length > 0 || fields.has('no-category'),
    images,
    service: plan.experience.flatMap((rule) => {
      const years = text('years:' + rule.id);
      const months = Number(text('months:' + rule.id) ?? 0);
      if (
        !years ||
        !/^\d+$/.test(years) ||
        !Number.isInteger(months) ||
        months < 0 ||
        months > 11
      )
        return [];
      return [{ ruleId: rule.id, months: Number(years) * 12 + months }];
    }),
    qualifications: plan.qualifications.flatMap((rule) => {
      const level = text('qualification:' + rule.id);
      if (!level) return [];
      const percent = text('percent:' + rule.id);
      const resultStatus = text('result:' + rule.id);
      if (plan.resultStatusRequired && !resultStatus) return [];
      return [
        {
          level,
          degreeName: text('degree:' + rule.id),
          completedOn: text('completion:' + rule.id),
          subjects: text('subjects:' + rule.id)
            ?.split(',')
            .map((subject) => subject.trim())
            .filter(Boolean),
          percent: percent === undefined ? undefined : Number(percent),
          resultAwaited:
            resultStatus === undefined
              ? undefined
              : resultStatus === 'awaiting',
        },
      ];
    }),
    certificates: plan.certificates.flatMap(({ name, formats }) =>
      fields.has('held:' + name)
        ? [
            {
              certificate: name,
              issuedOn: text('issue:' + name),
              validThrough: text('expiry:' + name),
              financialYear: text('year:' + name),
              confirmedFormatNotes: formats.filter((_, index) =>
                fields.has('format:' + JSON.stringify([name, index])),
              ),
            },
          ]
        : [],
    ),
    certificateInventoryConfirmed: fields.has('certificate-inventory'),
    confirmedConditions: plan.conditions
      .filter(({ key }) => fields.has(key))
      .map(({ ruleId, condition }) => ({ ruleId, condition })),
    identity: {
      application: {
        confirmed,
        fields: {
          dateOfBirth,
          ...Object.fromEntries(
            plan.applicationFields.map((field) => [
              field,
              text('application:' + field),
            ]),
          ),
        },
      },
      documents: plan.documents.map(({ source, fields: keys }) => ({
        source,
        confirmed: fields.has('document:' + source),
        fields: Object.fromEntries(
          keys.map((key) => [
            key,
            text('document:' + JSON.stringify([source, key])),
          ]),
        ),
      })),
    },
  };
}
