import webpush from 'web-push';
import { defaultStateFile, WatcherStore } from '@rejectionguard/watcher';
import { deliver, vapid, webPushSender } from './delivery';
import { AlertStore, defaultAlertsFile } from './store';

async function main() {
  const [command] = process.argv.slice(2);
  if (command === 'keys') {
    const keys = webpush.generateVAPIDKeys();
    console.log(
      `VAPID_PUBLIC_KEY=${keys.publicKey}\nVAPID_PRIVATE_KEY=${keys.privateKey}`,
    );
    return;
  }
  if (command !== 'serve' && command !== 'deliver')
    throw new Error('Use serve, deliver, or keys.');
  if (process.env.ALERTS_SYNC_ENABLED === 'false') {
    throw new Error('Alert synchronization and delivery are disabled.');
  }
  const details = vapid();
  if (!details)
    throw new Error(
      'Configure the VAPID subject and both keys before delivering alerts.',
    );
  const store = new AlertStore(process.env.ALERTS_DB_PATH || defaultAlertsFile);
  const watcher = new WatcherStore(
    process.env.WATCHER_DB_PATH || defaultStateFile,
  );
  const stop = new AbortController();
  const interrupt = () => stop.abort();
  process.once('SIGINT', interrupt);
  process.once('SIGTERM', interrupt);
  try {
    do {
      const result = await deliver(store, watcher, webPushSender(details));
      console.log(JSON.stringify(result));
      if (command === 'deliver' || stop.signal.aborted) break;
      await new Promise<void>((resolve) => {
        function done() {
          clearTimeout(timer);
          stop.signal.removeEventListener('abort', done);
          resolve();
        }
        const timer = setTimeout(done, 5 * 60_000);
        stop.signal.addEventListener('abort', done, { once: true });
      });
    } while (!stop.signal.aborted);
  } finally {
    watcher.close();
    store.close();
  }
}
main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Alert delivery failed.',
  );
  process.exitCode = 1;
});
