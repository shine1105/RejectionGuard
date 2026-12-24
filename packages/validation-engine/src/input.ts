import { z } from 'zod';
import type { CheckResult, Rule } from '@rejectionguard/rule-schema';

const text = z.string().min(1).regex(/\S/);
const date = z.iso.date();
const qualificationSchema = z.strictObject({
  level: z.string(),
  degreeName: z.string().optional(),
  completedOn: date.optional(),
  subjects: z.array(text).optional(),
  percent: z.number().min(0).max(100).optional(),
  resultAwaited: z.boolean().optional(),
});

const certificateSchema = z
  .strictObject({
    certificate: text,
    issuedOn: date.optional(),
    validThrough: date.optional(),
    financialYear: z
      .string()
      .regex(/^\d{4}-\d{2}$/)
      .optional(),
    confirmedFormatNotes: z.array(text).optional(),
  })
  .refine(
    ({ issuedOn, validThrough }) =>
      !issuedOn || !validThrough || issuedOn <= validThrough,
    'Certificate expiry cannot precede issue date',
  );

const identityFieldsSchema = z.strictObject({
  name: text.max(256).optional(),
  dateOfBirth: date.optional(),
  fatherName: text.max(256).optional(),
  motherName: text.max(256).optional(),
  parentName: text.max(256).optional(),
});

const confirmedIdentitySchema = z.strictObject({
  confirmed: z.boolean(),
  fields: identityFieldsSchema,
});

const identitySchema = z
  .strictObject({
    application: confirmedIdentitySchema.optional(),
    documents: z
      .array(confirmedIdentitySchema.extend({ source: text.max(80) }))
      .max(30),
  })
  .refine(
    ({ documents }) =>
      new Set(documents.map(({ source }) => canonicalLabel(source))).size ===
      documents.length,
    'Identity document sources must be distinct',
  );

export type IdentityFields = z.infer<typeof identityFieldsSchema>;

const imageSchema = z.strictObject({
  format: z.enum(['jpg', 'png', 'webp']),
  bytes: z.int().positive(),
  width: z.int().positive(),
  height: z.int().positive(),
  background: z.enum(['white', 'black', 'blue', 'uncertain']),
  faces: z
    .array(
      z.strictObject({
        x: z.number(),
        y: z.number(),
        width: z.number().positive(),
        height: z.number().positive(),
      }),
    )
    .optional(),
});

export const applicantSchema = z.strictObject({
  identity: identitySchema.optional(),
  images: z
    .strictObject({
      photo: imageSchema.optional(),
      signature: imageSchema.optional(),
      thumb: imageSchema.optional(),
    })
    .optional(),
  dateOfBirth: date.optional(),
  categories: z.array(text).optional(),
  categoriesConfirmed: z.boolean().optional(),
  service: z
    .array(z.strictObject({ ruleId: text, months: z.int().nonnegative() }))
    .optional(),
  qualifications: z.array(qualificationSchema).optional(),
  certificates: z.array(certificateSchema).optional(),
  certificateInventoryConfirmed: z.boolean().optional(),
  confirmedConditions: z
    .array(z.strictObject({ ruleId: text, condition: text }))
    .optional(),
});

export const evaluationContextSchema = z.strictObject({
  postCode: text.optional(),
  now: z.iso.datetime({ offset: true }).optional(),
  certificateAsOf: date.optional(),
  deadlineReviewHours: z.number().nonnegative().optional(),
  requirementsComplete: z.boolean().optional(),
  conflictingRuleIds: z.array(text).optional(),
});

export type Applicant = z.infer<typeof applicantSchema>;
export type EvaluationContext = z.infer<typeof evaluationContextSchema>;
export type Qualification = z.infer<typeof qualificationSchema>;
export type Certificate = z.infer<typeof certificateSchema>;

export function canonicalLabel(value: string) {
  return value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
}

export function approved(rule: Rule) {
  return rule.verified && rule.reviewStatus === 'approved';
}

export function result(
  rule: Rule,
  status: CheckResult['status'],
  reasonCode: string,
  message: string,
  fix?: string,
): CheckResult {
  return {
    check: rule.type,
    ruleId: rule.id,
    status,
    reasonCode,
    message,
    evidence: rule.evidence,
    ...(fix ? { fix } : {}),
  };
}

export function bestCandidate(
  rule: Rule,
  candidates: CheckResult[],
  reasonCode: string,
  message: string,
): CheckResult {
  return (
    candidates.find(({ status }) => status === 'PASS') ??
    candidates.find(({ status }) => status === 'REVIEW') ??
    candidates[0] ??
    result(rule, 'REVIEW', reasonCode, message)
  );
}

export function matchesCategory(category: string, categories: string[]) {
  const known = new Set(categories.map(canonicalLabel));
  return category.split('+').every((label) => known.has(canonicalLabel(label)));
}
