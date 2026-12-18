import { randomBytes } from 'node:crypto';
import { reviewHandler } from './review-http';
import { defaultStateFile, WatcherStore } from './store';

const port = Number(process.env.REVIEW_PORT ?? 4174);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error('REVIEW_PORT must be an integer between 1 and 65535.');
const hostname = '127.0.0.1';
const origin = 'http://' + hostname + ':' + port;
const password = randomBytes(24).toString('base64url');
const store = new WatcherStore(process.env.WATCHER_DB_PATH || defaultStateFile);
const server = Bun.serve({
  hostname,
  port,
  maxRequestBodySize: 2 * 1024 * 1024,
  fetch: reviewHandler(store, origin, password),
});

console.log('Open ' + origin + ' and sign in as reviewer.');
console.log('Password for this local review session: ' + password);

async function stop() {
  await server.stop(true);
  store.close();
}
process.once('SIGINT', () => void stop());
process.once('SIGTERM', () => void stop());
