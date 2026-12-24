import { z } from 'zod';

export const examIdSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{0,159}$/u);
export const profileSchema = z.strictObject({
  dateOfBirth: z.iso.date().optional(),
  category: z.enum(['ur', 'obc', 'sc', 'st', 'ews', 'pwd']).optional(),
  qualification: z
    .enum([
      'secondary',
      'higher secondary',
      'bachelor',
      'master',
      'diploma',
      'doctorate',
    ])
    .optional(),
  completedOn: z.iso.date().optional(),
});

export const watchSchema = z.strictObject({
  examId: examIdSchema,
  postCode: z.string().trim().min(1).max(80).optional(),
});

export const preferencesSchema = z.strictObject({
  watchlist: z
    .array(watchSchema)
    .max(100)
    .refine(
      (items) =>
        new Set(items.map(({ examId }) => examId)).size === items.length,
      'Watch each exam once.',
    ),
  deadlines: z.boolean(),
  corrigenda: z.boolean(),
  background: z.discriminatedUnion('enabled', [
    z.strictObject({ enabled: z.literal(false) }),
    z.strictObject({
      enabled: z.literal(true),
      profile: profileSchema.refine(
        ({ dateOfBirth, qualification, completedOn }) =>
          Boolean(dateOfBirth && qualification && completedOn),
        'Background matching needs a birth date, a qualification and its completion date.',
      ),
    }),
  ]),
});

export const syncSchema = z.strictObject({
  revision: z.int().nonnegative(),
  preferences: preferencesSchema,
});

const providerHosts = new Set([
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'web.push.apple.com',
  'wns2-par02p.notify.windows.com',
]);
export const endpointSchema = z
  .url()
  .max(2048)
  .refine((text) => {
    const url = new URL(text);
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.port &&
      !url.hash &&
      providerHosts.has(url.hostname) &&
      url.pathname !== '/'
    );
  }, 'Unsupported browser push provider.');

export const pushSchema = z.strictObject({
  endpoint: endpointSchema,
  expirationTime: z.int().nonnegative().nullable().optional(),
  keys: z.strictObject({
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}$/u),
    auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/u),
  }),
});
export type Profile = z.infer<typeof profileSchema>;
export type Preferences = z.infer<typeof preferencesSchema>;
export type SyncState = z.infer<typeof syncSchema>;
export type PushTarget = z.infer<typeof pushSchema>;

export function profileApplicant(profile: Profile) {
  return {
    dateOfBirth: profile.dateOfBirth,
    categories: profile.category ? [profile.category] : [],
    qualifications: profile.qualification
      ? [{ level: profile.qualification, completedOn: profile.completedOn }]
      : [],
  };
}
