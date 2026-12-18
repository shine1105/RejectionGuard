import { sha256, type Page } from '@rejectionguard/rule-compiler/compile';
import { extractPages } from '@rejectionguard/rule-compiler/pdf';
import { extractCalendar } from './calendar';
import type { Discovery } from './model';
import { download, type Transport } from './network';
import { readers, type SourceReader } from './sources';
import { WatcherStore, type Health } from './store';

export const defaultIntervalMs = 6 * 60 * 60 * 1000;
const leaseMs = 60 * 60 * 1000;
type Options = {
  transport?: Transport;
  pages?: (bytes: Uint8Array) => Promise<Page[]>;
  clock?: () => Date;
  limit?: number;
};

export function errorMessage(error: unknown) {
  return (
    error instanceof Error ? error.message : 'Unknown watcher error'
  ).slice(0, 350);
}

export async function ingestDocument(
  store: WatcherStore,
  record: Discovery,
  bytes: Uint8Array,
  options: Options = {},
) {
  const now = (options.clock ?? (() => new Date()))().toISOString();
  const hash = sha256(bytes);
  if (store.hasExtracted(record.authority, hash))
    return {
      ...store.ingest(record, bytes, [], [], now),
      extractionError: undefined,
    };
  let pages: Page[] = [];
  let extractionError: string | undefined;
  try {
    pages = await (
      options.pages ?? ((input) => extractPages(input, { ocr: false }))
    )(bytes);
    if (!pages.some(({ text }) => text.trim()))
      extractionError =
        'No embedded text. Import locally with OCR to extract page evidence.';
  } catch (error) {
    extractionError = errorMessage(error);
  }
  return {
    ...store.ingest(
      record,
      bytes,
      pages,
      extractCalendar(pages),
      now,
      extractionError,
    ),
    extractionError,
  };
}

export async function pollSource(
  store: WatcherStore,
  reader: SourceReader,
  options: Options = {},
): Promise<Health | undefined> {
  const clock = options.clock ?? (() => new Date());
  const now = clock();
  const token = store.claim(reader.authority, now.getTime(), leaseMs);
  if (!token) return undefined;
  const health: Health = {
    authority: reader.authority,
    lastAttempt: now.toISOString(),
    lastSuccess: store.health(reader.authority)?.lastSuccess ?? null,
    status: 'error',
    discovered: 0,
    inserted: 0,
    errors: [],
  };
  try {
    const html = new TextDecoder().decode(
      await download(reader.authority, reader.url, false, options.transport),
    );
    const discovered = reader
      .parse(html, reader.url)
      .filter((entry) => entry.authority === reader.authority);
    if (!discovered.length)
      throw new Error('No official PDF links matched the source layout.');
    const candidates = new Map<string, Discovery>();
    for (const entry of discovered) {
      if (entry.classification !== 'other' && !candidates.has(entry.sourceUrl))
        candidates.set(entry.sourceUrl, entry);
    }
    health.discovered = candidates.size;
    const limit = options.limit ?? 12;
    const known = store.knownUrls(reader.authority);
    const ordered = [...candidates.values()].sort(
      (left, right) =>
        Number(known.has(left.sourceUrl)) -
          Number(known.has(right.sourceUrl)) ||
        (right.publicationDate ?? '').localeCompare(left.publicationDate ?? ''),
    );
    for (const entry of ordered.slice(0, limit)) {
      try {
        const bytes = await download(
          entry.authority,
          entry.sourceUrl,
          true,
          options.transport,
        );
        const result = await ingestDocument(store, entry, bytes, options);
        if (result.inserted) health.inserted++;
        if (result.extractionError)
          health.errors.push(`${entry.title}: ${result.extractionError}`);
      } catch (error) {
        health.errors.push(`${entry.title}: ${errorMessage(error)}`);
      }
    }
    health.status = health.errors.length ? 'partial' : 'ok';
    if (health.status === 'ok') health.lastSuccess = clock().toISOString();
  } catch (error) {
    health.errors.push(errorMessage(error));
  } finally {
    try {
      store.setHealth(health);
    } finally {
      store.release(reader.authority, token);
    }
  }
  return health;
}

export async function pollAll(
  store: WatcherStore,
  intervalMs = 0,
  options: Options = {},
) {
  const results: Health[] = [];
  const now = (options.clock ?? (() => new Date()))().getTime();
  for (const reader of readers) {
    const health = store.health(reader.authority);
    if (health && now - Date.parse(health.lastAttempt) < intervalMs) continue;
    const result = await pollSource(store, reader, options);
    if (result) results.push(result);
  }
  return results;
}
