import { createHttpHandler } from './http';

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

Bun.serve({
  hostname: process.env.HOST ?? '127.0.0.1',
  port,
  fetch: createHttpHandler(process.env.WEB_ROOT),
});
console.info(JSON.stringify({ event: 'api.started', port }));
