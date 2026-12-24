import { resolve } from 'node:path';
import { app } from './app';

const policy =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'";
const staticAsset = /^\/(?:assets|local-runtime)\/[A-Za-z0-9._/-]+$/u;

function harden(response: Response) {
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'no-referrer');
  response.headers.set('Cross-Origin-Resource-Policy', 'same-origin');
  response.headers.set('Content-Security-Policy', policy);
  return response;
}

export function createHttpHandler(webRoot?: string) {
  return async (request: Request): Promise<Response> => {
    const { pathname } = new URL(request.url);
    if (
      !webRoot ||
      pathname === '/health' ||
      pathname === '/api' ||
      pathname.startsWith('/api/')
    )
      return harden(await app.fetch(request));
    if (request.method !== 'GET' && request.method !== 'HEAD')
      return harden(
        new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } }),
      );
    const isAsset =
      staticAsset.test(pathname) &&
      pathname
        .slice(1)
        .split('/')
        .every(
          (segment) =>
            segment &&
            segment !== '.' &&
            segment !== '..' &&
            !segment.startsWith('.'),
        );
    const spa =
      pathname === '/how-we-verify' ||
      pathname === '/calendar' ||
      pathname === '/' ||
      /^\/exams\/[^/]+(?:\/(?:preflight|report))?\/?$/u.test(pathname);
    if (!spa && pathname !== '/alerts-sw.js' && !isAsset)
      return harden(new Response('Not found', { status: 404 }));
    const file = Bun.file(
      resolve(webRoot, spa ? 'index.html' : pathname.slice(1)),
    );
    if (!(await file.exists()))
      return harden(new Response('Not found', { status: 404 }));
    return harden(
      new Response(request.method === 'HEAD' ? null : file, {
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
          'Content-Length': String(file.size),
          'Cache-Control': pathname.startsWith('/assets/')
            ? 'public, max-age=31536000, immutable'
            : 'no-cache',
        },
      }),
    );
  };
}
