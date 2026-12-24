import { expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHttpHandler } from './http';

test('production serves only public assets with strict headers and preserves API routing', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rg-http-test-'));
  try {
    await mkdir(join(root, 'assets'));
    await writeFile(join(root, 'index.html'), '<main>RejectionGuard</main>');
    await writeFile(join(root, 'alerts-sw.js'), '// synthetic worker');
    await writeFile(join(root, 'assets', 'module.js'), '// synthetic module');
    await writeFile(join(root, 'private.txt'), 'synthetic private file');
    const handle = createHttpHandler(root);
    const request = (path: string, method = 'GET') =>
      handle(new Request('http://localhost' + path, { method }));
    const page = await request('/');
    expect(page.status).toBe(200);
    expect(page.headers.get('Content-Security-Policy')).toContain(
      "frame-ancestors 'none'",
    );
    expect(page.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(await page.text()).toContain('RejectionGuard');
    for (const path of [
      '/calendar',
      '/how-we-verify',
      '/exams/test',
      '/exams/test/preflight',
      '/exams/test/report',
    ]) {
      expect(await (await request(path)).text()).toContain('RejectionGuard');
    }
    expect((await request('/exams/test/private.txt')).status).toBe(404);
    const head = await request('/assets/module.js', 'HEAD');
    expect(head.status).toBe(200);
    expect(head.headers.get('Cache-Control')).toContain('immutable');
    expect(await head.text()).toBe('');
    expect((await request('/alerts-sw.js')).headers.get('Cache-Control')).toBe(
      'no-cache',
    );
    expect((await request('/private.txt')).status).toBe(404);
    expect((await request('/assets/%2e%2e/private.txt')).status).toBe(404);
    expect((await request('/assets/missing.js')).status).toBe(404);
    expect((await request('/api/v1/nonexistent')).status).toBe(404);
    expect((await request('/', 'POST')).status).toBe(405);
    expect(await (await request('/health')).json()).toEqual({ status: 'ok' });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
