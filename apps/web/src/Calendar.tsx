import { useEffect, useState } from 'react';
import { publishedEvents } from '@rejectionguard/rule-schema';
import { loadPublished, publicJson } from './preflight/published';
import { displayDate } from './preflight/catalog';
type Entry = {
  kind: string;
  date: string;
  examId?: string;
  title: string;
  tentative: boolean;
  reviewStatus?: string;
};
export function months(data: unknown) {
  if (!Array.isArray(data)) throw Error('Expected calendar events');
  const entries: Entry[] = data.filter(
    (e) =>
      e &&
      typeof e.kind === 'string' &&
      typeof e.title === 'string' &&
      typeof e.date === 'string' &&
      /^\d{4}-\d\d-\d\d$/.test(e.date) &&
      Number.isFinite(Date.parse(e.date)) &&
      typeof e.tentative === 'boolean',
  );
  const groups = new Map<string, Entry[]>();
  for (const event of entries.sort((a, b) => a.date.localeCompare(b.date))) {
    const key = event.date.slice(0, 7);
    const list = groups.get(key) ?? [];
    if (
      !list.some(
        (e) =>
          e.date === event.date &&
          e.examId === event.examId &&
          e.title === event.title &&
          e.kind === event.kind,
      )
    )
      list.push(event);
    groups.set(key, list);
  }
  return groups;
}
export function Calendar() {
  const [groups, setGroups] = useState<ReturnType<typeof months>>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    async function load() {
      let result = months(await publicJson('calendar', c.signal));
      if (!result.size)
        result = months(
          (await loadPublished(c.signal)).flatMap((e) =>
            publishedEvents(e.id, e),
          ),
        );
      if (!c.signal.aborted) setGroups(result);
    }
    void load().catch(() => {
      if (!c.signal.aborted) setFailed(true);
    });
    return () => c.abort();
  }, []);
  return (
    <section className="rg-stack">
      <h1>Exam calendar</h1>
      <a href="/" className="rg-link">
        All examinations
      </a>
      {failed ? (
        <p role="alert">Calendar unavailable. Please try again later.</p>
      ) : !groups ? (
        <p>Loading dates…</p>
      ) : !groups.size ? (
        <p>No dates published yet.</p>
      ) : (
        [...groups].map(([month, list]) => (
          <section className="rg-panel rg-stack" key={month}>
            <h2>
              {new Date(month + '-01').toLocaleDateString('en-IN', {
                timeZone: 'Asia/Kolkata',
                month: 'long',
                year: 'numeric',
              })}
            </h2>
            {list.map((item, i) => (
              <article key={i}>
                <strong>
                  {displayDate(item.date)} · {item.kind.replaceAll('-', ' ')}
                </strong>
                {item.tentative && (
                  <span className="catalog-tag">Tentative</span>
                )}
                {item.reviewStatus === 'pending' && (
                  <span className="catalog-tag">Unreviewed</span>
                )}
                <p>
                  {item.examId && item.reviewStatus !== 'pending' ? (
                    <a
                      className="rg-link"
                      href={'/exams/' + encodeURIComponent(item.examId)}
                    >
                      {item.title}
                    </a>
                  ) : (
                    item.title
                  )}
                </p>
              </article>
            ))}
          </section>
        ))
      )}
    </section>
  );
}
