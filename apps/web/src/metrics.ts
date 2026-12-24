import { notificationSchema } from '@rejectionguard/rule-schema';
export function publicationStats(data: unknown) {
  if (!Array.isArray(data)) throw Error('Missing published catalog');
  const rules = data.flatMap((entry) => {
    const n = notificationSchema.parse(entry.notification);
    return n.examinationCode === 'synthetic-demo' ? [] : n.rules;
  });
  const verified = rules.filter((r) => r.verified).length;
  return {
    total: rules.length,
    verified,
    rate: rules.length ? verified / rules.length : null,
    approved: rules.filter((r) => r.reviewStatus === 'approved').length,
  };
}
export function benchmark(data: unknown) {
  if (!data || typeof data !== 'object') return;
  const obj = data as Record<string, unknown>;
  const split = obj.split;
  if (split !== 'development' && split !== 'held-out') return;
  const results = ['precision', 'recall', 'fieldAccuracy'].flatMap((key) => {
    const value = obj[key];
    return typeof value === 'number' &&
      Number.isFinite(value) &&
      value >= 0 &&
      value <= 1
      ? [
          {
            label:
              key === 'fieldAccuracy'
                ? 'Field accuracy'
                : key === 'recall'
                  ? 'Recall'
                  : 'Precision',
            value,
          },
        ]
      : [];
  });
  if (results.length) return { split, results };
}
