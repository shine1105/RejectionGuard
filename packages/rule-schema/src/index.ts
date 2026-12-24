import { z } from 'zod';

const text = z.string().min(1).regex(/\S/, 'Expected non-blank text');
const date = z.iso.date();
const nonnegativeInteger = z.int().nonnegative();
const positiveInteger = z.int().positive();
const nonnegativeNumber = z.number().nonnegative();
const textList = z.array(text).min(1);

export const evidenceSchema = z.strictObject({
  sourceDocumentId: text,
  page: positiveInteger,
  quote: text,
  section: text.optional(),
});

export const ruleMetadataSchema = z.strictObject({
  id: text,
  postCode: text.optional(),
  evidence: evidenceSchema,
  verified: z.boolean(),
  confidence: z.number().min(0).max(1),
  reviewStatus: z.enum(['pending', 'approved', 'rejected']),
});

export const ageRuleSchema = ruleMetadataSchema
  .extend({
    type: z.literal('age'),
    minAge: nonnegativeInteger.optional(),
    maxAge: nonnegativeInteger.optional(),
    cutoffDate: date,
    dobNotBefore: date.optional(),
    dobNotAfter: date.optional(),
    lowerBoundInclusive: z.boolean().optional(),
    upperBoundInclusive: z.boolean().optional(),
  })
  .refine(
    (rule) =>
      rule.minAge !== undefined ||
      rule.maxAge !== undefined ||
      rule.dobNotBefore !== undefined ||
      rule.dobNotAfter !== undefined,
    'An age rule requires at least one age or birth-date boundary',
  )
  .refine(
    ({ minAge, maxAge }) =>
      minAge === undefined || maxAge === undefined || minAge <= maxAge,
    {
      path: ['maxAge'],
      message: 'Maximum age must be at least the minimum age',
    },
  )
  .refine(
    ({ dobNotBefore, dobNotAfter }) =>
      !dobNotBefore || !dobNotAfter || dobNotBefore <= dobNotAfter,
    {
      path: ['dobNotAfter'],
      message: 'Birth-date boundaries must be in chronological order',
    },
  );

export const relaxationRuleSchema = ruleMetadataSchema.extend({
  type: z.literal('relaxation'),
  category: text,
  years: nonnegativeInteger.optional(),
  stackable: z.boolean().optional(),
  conditions: textList.optional(),
  requiredCertificate: text.optional(),
});

export const qualificationRuleSchema = ruleMetadataSchema.extend({
  type: z.literal('qualification'),
  level: text,
  acceptedQualifications: textList.optional(),
  subjects: textList.optional(),
  minPercent: z.number().min(0).max(100).optional(),
  completedBy: date.optional(),
  resultAwaitedAllowed: z.boolean().optional(),
  equivalenceAllowed: z.boolean().optional(),
});

export const certificateRuleSchema = ruleMetadataSchema
  .extend({
    type: z.literal('certificate'),
    certificate: text,
    applicableCategories: textList.optional(),
    issuedOnOrAfter: date.optional(),
    issuedOnOrBefore: date.optional(),
    validUntil: date.optional(),
    validForFinancialYear: z
      .string()
      .regex(/^\d{4}-\d{2}$/)
      .optional(),
    formatNote: text.optional(),
  })
  .refine(
    ({ issuedOnOrAfter, issuedOnOrBefore }) =>
      !issuedOnOrAfter ||
      !issuedOnOrBefore ||
      issuedOnOrAfter <= issuedOnOrBefore,
    {
      path: ['issuedOnOrBefore'],
      message: 'Issue-date boundaries must be in chronological order',
    },
  );

export const imageRuleSchema = ruleMetadataSchema
  .extend({
    type: z.literal('image'),
    kind: z.enum(['photo', 'signature', 'thumb']),
    minKB: nonnegativeNumber.optional(),
    maxKB: nonnegativeNumber.optional(),
    widthPx: positiveInteger.optional(),
    heightPx: positiveInteger.optional(),
    formats: textList.optional(),
    background: text.optional(),
    maxAgeMonths: positiveInteger.optional(),
  })
  .refine(
    ({ minKB, maxKB }) =>
      minKB === undefined || maxKB === undefined || minKB <= maxKB,
    {
      path: ['maxKB'],
      message: 'Maximum file size must be at least the minimum size',
    },
  );

export const dateRuleSchema = ruleMetadataSchema
  .extend({
    type: z.literal('date'),
    event: text,
    date,
    endDate: date.optional(),
    time: z.iso.time().optional(),
    timezone: text.optional(),
    tentative: z.boolean(),
  })
  .refine((rule) => !rule.endDate || rule.date <= rule.endDate, {
    path: ['endDate'],
    message: 'End date must follow or equal the start date',
  });

export const identityRuleSchema = ruleMetadataSchema.extend({
  type: z.literal('identity'),
  requirement: text,
  matchAgainst: text.optional(),
  requiredFields: textList.optional(),
  comparison: z.enum(['exact', 'consistency']).optional(),
});

export const experienceRuleSchema = ruleMetadataSchema.extend({
  type: z.literal('experience'),
  requirement: text,
  minMonths: nonnegativeInteger.optional(),
  completedBy: date.optional(),
});

export const documentPreparationSchema = z
  .strictObject({
    kind: z.enum([
      'photo',
      'signature',
      'thumb',
      'certificate',
      'identity',
      'other',
    ]),
    mimeTypes: textList.optional(),
    extensions: textList.optional(),
    minBytes: positiveInteger.optional(),
    maxBytes: positiveInteger.optional(),
    widthPx: positiveInteger.optional(),
    heightPx: positiveInteger.optional(),
    aspectRatio: z
      .strictObject({ width: positiveInteger, height: positiveInteger })
      .optional(),
    dpi: positiveInteger.optional(),
    minPages: positiveInteger.optional(),
    maxPages: positiveInteger.optional(),
    background: text.optional(),
    maxAgeMonths: positiveInteger.optional(),
    liveCapture: z.boolean().optional(),
    allowCrop: z.boolean().optional(),
    conditions: textList.optional(),
    certificateRuleId: text.optional(),
  })
  .refine(
    ({ minBytes, maxBytes }) =>
      minBytes === undefined || maxBytes === undefined || minBytes <= maxBytes,
    'Minimum file size cannot exceed maximum file size',
  )
  .refine(
    ({ minPages, maxPages }) =>
      minPages === undefined || maxPages === undefined || minPages <= maxPages,
    'Minimum page count cannot exceed maximum page count',
  );

export const documentRuleSchema = ruleMetadataSchema.extend({
  type: z.literal('document'),
  document: text,
  applicableCategories: textList.optional(),
  requirement: text.optional(),
  preparation: documentPreparationSchema.optional(),
});

export const feeRuleSchema = ruleMetadataSchema.extend({
  type: z.literal('fee'),
  currency: z.string().regex(/^[A-Z]{3}$/),
  amountMinorUnits: nonnegativeInteger,
  applicableCategories: textList.optional(),
});

export const declarationRuleSchema = ruleMetadataSchema.extend({
  type: z.literal('declaration'),
  requirement: text,
});

export const unsupportedRuleSchema = ruleMetadataSchema.extend({
  type: z.literal('unsupported'),
  requirement: text,
  reason: z.enum(['unsupported', 'ambiguous']),
});

export const ruleSchema = z.discriminatedUnion('type', [
  ageRuleSchema,
  relaxationRuleSchema,
  qualificationRuleSchema,
  certificateRuleSchema,
  imageRuleSchema,
  dateRuleSchema,
  identityRuleSchema,
  experienceRuleSchema,
  documentRuleSchema,
  feeRuleSchema,
  declarationRuleSchema,
  unsupportedRuleSchema,
]);

export const postSchema = z.strictObject({ code: text, title: text });

export const notificationSchema = z.strictObject({
  id: text,
  authority: text,
  title: text,
  examinationCode: text,
  year: z.int().min(1000).max(9999),
  sourceUrl: z.url({ protocol: /^https$/ }),
  pdfHash: z.string().regex(/^[0-9a-f]{64}$/),
  publicationDate: date,
  posts: z.array(postSchema),
  rules: z.array(ruleSchema),
  version: positiveInteger,
  supersededNotificationId: text.optional(),
  amendmentIds: z.array(text),
});

export const checkResultSchema = z.strictObject({
  ruleId: text.optional(),
  check: text,
  status: z.enum(['PASS', 'REVIEW', 'FAIL']),
  message: text,
  fix: text.optional(),
  evidence: evidenceSchema.optional(),
  supportingEvidence: z.array(evidenceSchema).min(1).optional(),
  reasonCode: text.optional(),
});

export type Evidence = z.infer<typeof evidenceSchema>;
export type RuleMetadata = z.infer<typeof ruleMetadataSchema>;
export type Rule = z.infer<typeof ruleSchema>;
export type AgeRule = z.infer<typeof ageRuleSchema>;
export type RelaxationRule = z.infer<typeof relaxationRuleSchema>;
export type QualificationRule = z.infer<typeof qualificationRuleSchema>;
export type CertificateRule = z.infer<typeof certificateRuleSchema>;
export type ImageRule = z.infer<typeof imageRuleSchema>;
export type DateRule = z.infer<typeof dateRuleSchema>;
export type IdentityRule = z.infer<typeof identityRuleSchema>;
export type ExperienceRule = z.infer<typeof experienceRuleSchema>;
export type DocumentPreparation = z.infer<typeof documentPreparationSchema>;
export type DocumentRule = z.infer<typeof documentRuleSchema>;
export type FeeRule = z.infer<typeof feeRuleSchema>;
export type DeclarationRule = z.infer<typeof declarationRuleSchema>;
export type UnsupportedRule = z.infer<typeof unsupportedRuleSchema>;
export type Notification = z.infer<typeof notificationSchema>;
export type CheckResult = z.infer<typeof checkResultSchema>;

export const ruleJsonSchema = z.toJSONSchema(ruleSchema);
export const evidenceJsonSchema = z.toJSONSchema(evidenceSchema);
export const notificationJsonSchema = z.toJSONSchema(notificationSchema);
export const checkResultJsonSchema = z.toJSONSchema(checkResultSchema);

export function publishedEvents(
  examId: string,
  n: Pick<Notification, 'rules' | 'title' | 'authority'>,
) {
  return n.rules.flatMap((r) => {
    if (r.type !== 'date' || !r.verified || r.reviewStatus !== 'approved')
      return [];
    const entry = {
      examId,
      title: n.title,
      authority: n.authority,
      documentId: r.evidence.sourceDocumentId,
      page: r.evidence.page,
      quote: r.evidence.quote,
      tentative: r.tentative,
      reviewStatus: r.reviewStatus,
    };
    const window = /application window/i.test(r.event);
    return [
      { ...entry, kind: window ? 'application-open' : r.event, date: r.date },
      ...(r.endDate
        ? [
            {
              ...entry,
              kind: window ? 'application-deadline' : r.event + ' ends',
              date: r.endDate,
            },
          ]
        : []),
    ];
  });
}
