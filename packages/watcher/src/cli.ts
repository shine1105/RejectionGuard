import { readFile } from 'node:fs/promises';
import { extractPages, readLocalPdf } from '@rejectionguard/rule-compiler/pdf';
import { discoverySchema } from './model';
import { download } from './network';
import {
  defaultIntervalMs,
  errorMessage,
  ingestDocument,
  pollAll,
} from './poll';
import { readers } from './sources';
import { defaultStateFile, WatcherStore } from './store';

async function json(file?: string) {
  if (!file) throw new Error('Specify a JSON input file.');
  return JSON.parse(await readFile(file, 'utf8')) as unknown;
}

function print(data: unknown) {
  console.log(JSON.stringify(data, null, 2));
}

function configuredInterval() {
  const hours = Number(
    process.env.WATCHER_INTERVAL_HOURS ?? defaultIntervalMs / 3_600_000,
  );
  if (!Number.isFinite(hours) || hours < 0.25 || hours > 168)
    throw new Error('WATCHER_INTERVAL_HOURS must be between 0.25 and 168.');
  return hours * 3_600_000;
}

const pollOptions = {
  pages:
    process.env.WATCHER_OCR_ENABLED === 'true'
      ? (bytes: Uint8Array) => extractPages(bytes)
      : undefined,
};

async function main() {
  const [command, file, argument, ...extra] = process.argv.slice(2);
  if (extra.length) throw new Error('Too many arguments.');
  const store = new WatcherStore(
    process.env.WATCHER_DB_PATH || defaultStateFile,
  );
  try {
    switch (command) {
      case 'poll': {
        const limit = file === undefined ? undefined : Number(file);
        if (
          argument ||
          (limit !== undefined &&
            (!Number.isSafeInteger(limit) || limit < 1 || limit > 30))
        )
          throw new Error('Specify a per-source PDF limit between 1 and 30.');
        const result = await pollAll(store, 0, { ...pollOptions, limit });
        print(result);
        if (result.some(({ status }) => status !== 'ok')) process.exitCode = 1;
        break;
      }
      case 'serve': {
        const intervalMs = configuredInterval();
        const stop = new AbortController();
        process.once('SIGINT', () => stop.abort());
        process.once('SIGTERM', () => stop.abort());
        while (!stop.signal.aborted) {
          const results = await pollAll(store, intervalMs, pollOptions);
          if (results.length) print(results);
          if (stop.signal.aborted) break;
          await new Promise<void>((resolve) => {
            function clear() {
              clearTimeout(timer);
              resolve();
            }
            const timer = setTimeout(
              () => {
                stop.signal.removeEventListener('abort', clear);
                resolve();
              },
              Math.min(intervalMs, 60_000),
            );
            stop.signal.addEventListener('abort', clear, { once: true });
          });
        }
        break;
      }
      case 'import': {
        const record = discoverySchema.parse(await json(file));
        const bytes = argument
          ? await readLocalPdf(argument)
          : await download(record.authority, record.sourceUrl, true);
        const result = await ingestDocument(store, record, bytes, {
          pages: extractPages,
        });
        print(result);
        if (result.extractionError) process.exitCode = 1;
        break;
      }
      case 'link':
        if (!file || !argument)
          throw new Error('Specify a corrigendum ID and a base notice ID.');
        print({ examId: store.link(file, argument) });
        break;
      case 'publish':
        print(store.publish(await json(file)));
        break;
      case 'list':
        print(store.listDocuments());
        break;
      case 'show': {
        const doc = file ? store.show(file) : undefined;
        if (!doc) throw new Error('Specify an imported document ID.');
        print(doc);
        break;
      }
      case 'calendar':
        print(store.calendar());
        break;
      case 'health':
        print(
          readers.map(({ authority }) => ({
            authority,
            ...store.health(authority),
          })),
        );
        break;
      default:
        throw new Error(
          'Use poll, serve, import, link, publish, list, show, calendar or health.',
        );
    }
  } finally {
    store.close();
  }
}

main().catch((error: unknown) => {
  console.error(errorMessage(error));
  process.exitCode = 1;
});
