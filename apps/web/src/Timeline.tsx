import { useState, useEffect } from 'react';
import {
  notificationSchema,
  ruleSchema,
  type Rule,
} from '@rejectionguard/rule-schema';
import { publicJson, resolveEvidence } from './preflight/published';
import {
  displayDate,
  pageLink,
  ruleTitle,
  type Examination,
} from './preflight/catalog';

export function updated(exam: Examination, now = Date.now()) {
  const age = now - Date.parse(exam.published + 'T00:00:00+05:30');
  return (exam.version ?? 0) > 1 && age >= 0 && age < 14 * 86400000;
}
type Revision = {
  version: number;
  date: string;
  changes: { before?: Rule; after?: Rule }[];
};
export function revisions(raw: unknown, latest: number): Revision[] {
  if (!Array.isArray(raw)) throw Error('Invalid history');
  const history = raw
    .map((entry) => {
      const n = notificationSchema.parse(entry.notification);
      if (n.version !== entry.version || !Array.isArray(entry.changes))
        throw Error('Invalid version');
      return {
        version: n.version,
        date: n.publicationDate,
        changes: entry.changes.map(
          (c: { before?: unknown; after?: unknown }) => {
            const before = ruleSchema.optional().parse(c.before),
              after = ruleSchema.optional().parse(c.after);
            if (!before && !after) throw Error('Missing rule');
            return { before, after };
          },
        ),
      };
    })
    .filter((r) => r.version <= latest)
    .sort((a, b) => b.version - a.version);
  if (
    history.length !== latest ||
    history.some((r, i) => r.version !== latest - i)
  )
    throw Error('Missing version');
  return history;
}
export function values(rule: Rule) {
  return Object.entries(rule)
    .filter(
      ([k]) =>
        ![
          'id',
          'type',
          'verified',
          'confidence',
          'reviewStatus',
          'evidence',
        ].includes(k),
    )
    .map(
      ([k, v]) =>
        k.replace(/([A-Z])/g, ' $1').toLowerCase() +
        ' · ' +
        (typeof v === 'object' ? JSON.stringify(v) : String(v)),
    )
    .join(' / ');
}
function Side({
  label,
  rule,
  exam,
}: {
  label: string;
  rule?: Rule;
  exam: Examination;
}) {
  if (!rule) return <p>{label} · No rule</p>;
  const href = pageLink(exam, rule.evidence);
  return (
    <p>
      <strong>{label}</strong> {values(rule)} ·{' '}
      {href ? (
        <a className="rg-link" href={href} target="_blank" rel="noreferrer">
          Page {rule.evidence.page}
        </a>
      ) : (
        'Page ' + rule.evidence.page
      )}
    </p>
  );
}
export function Timeline({ exam }: { exam: Examination }) {
  const [data, setData] = useState<{
    history: Revision[];
    source: Examination;
  }>();
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!exam.version || exam.version === 1) return;
    const controller = new AbortController();
    const signal = controller.signal;
    const version = exam.version;
    async function load() {
      const history = revisions(
        await publicJson(
          'exams/' + encodeURIComponent(exam.id) + '/changes',
          signal,
        ),
        version,
      );
      const rules = history.flatMap((r) =>
        r.changes.flatMap((c) => [
          ...(c.before ? [c.before] : []),
          ...(c.after ? [c.after] : []),
        ]),
      );
      const evidenceSources = await resolveEvidence({ ...exam, rules }, signal);
      if (!signal.aborted)
        setData({ history, source: { ...exam, evidenceSources } });
    }
    void load().catch(() => {
      if (!signal.aborted) setError(true);
    });
    return () => controller.abort();
  }, [exam]);
  if (!exam.version) return null;
  return (
    <section className="rg-panel rg-stack">
      <h2>What changed</h2>
      {exam.version === 1 ? (
        <p>Version 1 · Original notice · {displayDate(exam.published)}</p>
      ) : error ? (
        <p>Version history unavailable. Check the official notice.</p>
      ) : !data ? (
        <p>Loading history…</p>
      ) : (
        data.history.map((r) => (
          <details className="rg-rule" key={r.version}>
            <summary>
              Version {r.version} · {displayDate(r.date)}{' '}
              {r.version === 1 ? '· Original notice' : ''}
            </summary>
            {r.version > 1 && !r.changes.length && (
              <p>No recorded rule changes.</p>
            )}
            {r.version > 1 &&
              r.changes.map((c, i) => (
                <div key={i} className="rg-stack">
                  <h3>{ruleTitle((c.after ?? c.before)!)}</h3>
                  <Side label="Before" exam={data.source} rule={c.before} />
                  <Side label="After" exam={data.source} rule={c.after} />
                </div>
              ))}
          </details>
        ))
      )}
    </section>
  );
}
