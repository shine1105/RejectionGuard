import { ruleSchema } from '@rejectionguard/rule-schema';
import { z } from 'zod';

const text = z.string().min(1).regex(/\S/);
const identifier = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/);
export const splitSchema = z.enum(['development', 'held-out']);

export const sourceManifestSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    sources: z.array(
      z.strictObject({
        id: identifier,
        authority: text,
        title: text,
        sourceUrl: z.url({ protocol: /^https$/ }),
        publicationDate: z.iso.date(),
        discoveredAt: z.iso.datetime({ offset: true }),
        classification: z.enum([
          'notification',
          'corrigendum',
          'calendar',
          'deadline-extension',
          'other',
        ]),
        pdfHash: z.string().regex(/^[a-f0-9]{64}$/),
        split: splitSchema,
      }),
    ),
  })
  .refine(
    ({ sources }) =>
      new Set(sources.map(({ id }) => id)).size === sources.length &&
      new Set(sources.map(({ pdfHash }) => pdfHash)).size === sources.length,
    'Source IDs and content hashes must be unique across both splits',
  );

const documentRules = z.strictObject({
  sourceDocumentId: identifier,
  rules: z.array(ruleSchema),
});

function matchesDocument(record: z.infer<typeof documentRules>) {
  return record.rules.every(
    (rule) => rule.evidence.sourceDocumentId === record.sourceDocumentId,
  );
}

export const groundTruthSchema = documentRules
  .extend({
    schemaVersion: z.literal(1),
    pdfHash: z.string().regex(/^[a-f0-9]{64}$/),
    manualReview: z.strictObject({
      reviewedBy: text,
      reviewedOn: z.iso.date(),
    }),
  })
  .refine(matchesDocument, 'Rule evidence must refer to this document')
  .refine(
    ({ rules }) =>
      rules.every(
        ({ verified, reviewStatus }) => verified && reviewStatus === 'approved',
      ),
    'Ground-truth rules must have verified evidence and approved semantic review',
  )
  .refine(
    ({ rules }) => new Set(rules.map(({ id }) => id)).size === rules.length,
    'Ground-truth rule IDs must be unique within the document',
  );

export const predictionsSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    documents: z.array(
      documentRules.refine(
        matchesDocument,
        'Rule evidence must refer to this document',
      ),
    ),
  })
  .refine(
    ({ documents }) =>
      new Set(documents.map(({ sourceDocumentId }) => sourceDocumentId))
        .size === documents.length,
    'Prediction document IDs must be unique',
  );

const qualification = z.strictObject({
  level: text,
  completedOn: z.iso.date().optional(),
});

export const syntheticProfileSchema = z.strictObject({
  id: identifier,
  dateOfBirth: z.iso.date().optional(),
  category: z.enum(['general', 'obc', 'sc', 'st', 'ews']).optional(),
  qualifications: z.array(qualification),
});

export const syntheticCasesSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    scenarioId: identifier,
    cases: z.array(
      z.strictObject({
        applicant: syntheticProfileSchema,
        expected: z.strictObject({
          age: z.enum(['PASS', 'REVIEW', 'FAIL']),
          qualification: z.enum(['PASS', 'REVIEW', 'FAIL']),
        }),
        rationale: text,
      }),
    ),
  })
  .refine(
    ({ cases }) =>
      new Set(cases.map(({ applicant }) => applicant.id)).size === cases.length,
    'Synthetic applicant IDs must be unique',
  );
