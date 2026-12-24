import { useEffect, useState } from 'react';
import { publicJson } from './preflight/published';
import { publicationStats, type benchmark } from './metrics';
declare const __BENCHMARKS__: NonNullable<ReturnType<typeof benchmark>>[];
const percent = new Intl.NumberFormat('en-IN', {
  style: 'percent',
  maximumFractionDigits: 2,
});
export function Verify() {
  const [stats, setStats] = useState<ReturnType<typeof publicationStats>>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    void publicJson('exams', c.signal)
      .then(publicationStats)
      .then((data) => {
        if (!c.signal.aborted) setStats(data);
      })
      .catch(() => {
        if (!c.signal.aborted) setFailed(true);
      });
    return () => c.abort();
  }, []);
  return (
    <section className="rg-stack">
      <h1>How we verify</h1>
      <a className="rg-link" href="/">
        All examinations
      </a>
      <section className="rg-stack rg-panel">
        <h2>Published rules</h2>
        <p>
          Each rule points to a page in a notice. We check the quoted text, then
          a reviewer checks its meaning and who it applies to. A matching quote
          alone cannot establish eligibility.
        </p>
        {failed ? (
          <p role="alert">Published counts are unavailable.</p>
        ) : stats ? (
          <dl className="rg-counts">
            <div>
              <dt>Rules</dt>
              <dd>{stats.total}</dd>
            </div>
            <div>
              <dt>Verified quotes</dt>
              <dd>
                {stats.rate === null ? 'No rules' : percent.format(stats.rate)}
              </dd>
            </div>
            <div>
              <dt>Human-approved</dt>
              <dd>{stats.approved}</dd>
            </div>
          </dl>
        ) : (
          <p>Loading counts…</p>
        )}
        <p>
          Counts use the latest published rules and their recorded review
          status. The archive and synthetic demo are excluded. These figures do
          not measure missing requirements or AI accuracy.
        </p>
      </section>
      <section className="rg-stack rg-panel">
        <h2>Benchmark results</h2>
        {__BENCHMARKS__.length ? (
          __BENCHMARKS__.map(({ split, results }, i) => (
            <div key={i}>
              <h3>{split === 'held-out' ? 'Held-out' : 'Development'} set</h3>
              {results.map((m) => (
                <p key={m.label}>
                  {m.label} · {percent.format(m.value)}
                </p>
              ))}
            </div>
          ))
        ) : (
          <p>Not yet measured</p>
        )}
      </section>
    </section>
  );
}
