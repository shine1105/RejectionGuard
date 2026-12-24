import {
  compileCandidates,
  compilerVersion,
  sha256,
  type CandidateBatch,
  type Page,
} from '@rejectionguard/rule-compiler/compile';
import type { WatcherStore } from './store';

export type WorkerConfiguration = {
  provider: string;
  model: string;
  endpoint: string;
};
type CandidateExtractor = (
  pages: Page[],
  signal: AbortSignal,
) => Promise<CandidateBatch['candidates']>;
const leaseMs = 120_000;

export async function compileNext(
  store: WatcherStore,
  configuration: WorkerConfiguration,
  extract: CandidateExtractor,
  signal: AbortSignal,
  now = Date.now,
  skipReadyDocuments = false,
) {
  if (signal.aborted) return;
  const identity = JSON.stringify({
    version: compilerVersion,
    provider: configuration.provider,
    model: configuration.model,
    endpoint: configuration.endpoint,
  });
  const key = sha256(identity);
  store.compilation.enqueue(key, identity, now());
  const lease = store.compilation.claim(
    key,
    now(),
    leaseMs,
    skipReadyDocuments,
  );
  if (!lease) return;
  const lost = new AbortController();
  const extractSignal = AbortSignal.any([
    signal,
    lost.signal,
    AbortSignal.timeout(900_000),
  ]);
  const heartbeat = setInterval(() => {
    try {
      if (!store.compilation.renew(lease, now(), leaseMs)) lost.abort();
    } catch {
      lost.abort();
    }
  }, 20_000);
  try {
    const document = store.show(lease.documentId);
    if (!document) throw new Error('Compilation document disappeared.');
    const candidates = await extract(document.pages, extractSignal);
    extractSignal.throwIfAborted();
    const draft = compileCandidates(document.id, document.pages, candidates);
    return {
      id: lease.id,
      state: store.compilation.complete(lease, draft, now())
        ? 'ready'
        : 'lease-lost',
    };
  } catch {
    const message = signal.aborted
      ? 'Compiler worker stopped.'
      : 'Candidate extraction failed or exceeded its time limit. Check the local model and source pages.';
    return {
      id: lease.id,
      state: store.compilation.fail(lease, message, now())
        ? 'attempt-failed'
        : 'lease-lost',
    };
  } finally {
    clearInterval(heartbeat);
  }
}
