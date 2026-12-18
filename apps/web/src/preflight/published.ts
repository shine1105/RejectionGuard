import { notificationSchema } from '@rejectionguard/rule-schema';
import type { Examination } from './catalog';

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new Error('Invalid public notice response.');
  return value as Record<string, unknown>;
}

async function publicJson(path: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch('/api/v1/' + path, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
    cache: 'no-store',
    credentials: 'omit',
  });
  if (!response.ok) throw new Error('Public notice request failed.');
  return response.json();
}

export async function loadPublished(
  signal: AbortSignal,
): Promise<Examination[]> {
  const payload = await publicJson('exams', signal);
  if (!Array.isArray(payload)) throw new Error('Invalid examination list.');
  const ids = new Set<string>();
  return payload.map((item: unknown) => {
    const { examId, notification } = record(item);
    const snapshot = notificationSchema.parse(notification);
    const posts = new Set(snapshot.posts.map(({ code }) => code));
    if (
      typeof examId !== 'string' ||
      !examId.trim() ||
      ids.has(examId) ||
      posts.size !== snapshot.posts.length ||
      !snapshot.rules.length ||
      new Set(snapshot.rules.map(({ id }) => id)).size !==
        snapshot.rules.length ||
      snapshot.rules.some(
        (rule) =>
          !rule.verified ||
          rule.reviewStatus !== 'approved' ||
          (rule.postCode && !posts.has(rule.postCode)),
      )
    ) {
      throw new Error('Invalid published snapshot.');
    }
    ids.add(examId);
    return {
      id: examId,
      code: snapshot.examinationCode,
      title: snapshot.title,
      authority: snapshot.authority,
      published: snapshot.publicationDate,
      sourceUrl: snapshot.sourceUrl,
      version: snapshot.version,
      posts: snapshot.posts,
      rules: snapshot.rules,
      summary: 'Preflight uses the reviewed rules in this published version.',
      requirementsComplete: false,
    };
  });
}

export async function resolveEvidence(exam: Examination, signal: AbortSignal) {
  const ids = new Set(exam.rules.map((rule) => rule.evidence.sourceDocumentId));
  const sources = await Promise.allSettled(
    [...ids].map(async (id) => {
      const source = record(
        await publicJson('documents/' + encodeURIComponent(id), signal),
      );
      if (
        source.id !== id ||
        source.authority !== exam.authority ||
        typeof source.title !== 'string' ||
        typeof source.sourceUrl !== 'string'
      ) {
        throw new Error('Invalid evidence source.');
      }
      const url = new URL(source.sourceUrl);
      if (url.protocol !== 'https:' || url.username || url.password)
        throw new Error('Invalid evidence URL.');
      return [id, { title: source.title, sourceUrl: url.href }] as const;
    }),
  );
  return new Map(
    sources.flatMap((source) =>
      source.status === 'fulfilled' ? [source.value] : [],
    ),
  );
}
