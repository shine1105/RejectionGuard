import { Hono } from 'hono';

export interface CatalogDB {
  prepare(sql: string): {
    bind(key: string): { all(): Promise<{ results: { chunk: string }[] }> };
  };
}
const app = new Hono<{ Bindings: { DB: CatalogDB } }>();
app.use('*', async (c, next) => {
  c.header('Cache-Control', 'no-store');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'no-referrer');
  c.header(
    'Content-Security-Policy',
    "default-src 'none'; frame-ancestors 'none'",
  );
  if (!['GET', 'HEAD'].includes(c.req.method))
    return c.json({ error: 'Read only.' }, 405);
  await next();
});
app.onError((_, c) => c.json({ error: 'Catalog unavailable.' }, 503));
app.notFound((c) => c.json({ error: 'Not found.' }, 404));
app.get('/health', (c) => c.json({ status: 'ok' }));
app.get('/api/v1/alerts/config', (c) =>
  c.json({ syncEnabled: false, publicKey: null }),
);
app.get('/api/v1/*', async (c) => {
  const key = c.req.path.slice('/api/v1/'.length);
  if (
    !/^(?:authorities|calendar|exams(?:\/[^/]+(?:\/(?:posts|rules|changes))?)?|documents\/[^/]+)$/u.test(
      key,
    )
  )
    return c.notFound();
  const { results } = await c.env.DB.prepare(
    'SELECT chunk FROM rg_catalog WHERE release=(SELECT release FROM rg_active WHERE id=1) AND resource=? ORDER BY part',
  )
    .bind(key)
    .all();
  if (!results.length) {
    if (['calendar', 'authorities', 'exams'].includes(key))
      return c.json({ error: 'Catalog unavailable.' }, 503);
    return c.json(
      {
        error: key.startsWith('documents/')
          ? 'Source document not found.'
          : 'Examination not found.',
      },
      404,
    );
  }
  return c.body(results.map((row) => row.chunk).join(''), 200, {
    'Content-Type': 'application/json; charset=utf-8',
  });
});
export default app;
