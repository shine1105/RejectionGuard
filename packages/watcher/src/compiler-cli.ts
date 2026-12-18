import {
  configureProvider,
  extractCandidates,
} from '@rejectionguard/rule-compiler/provider';
import { compileNext } from './compiler-worker';
import { defaultStateFile, WatcherStore } from './store';

async function main() {
  const [mode, hosted, extra] = process.argv.slice(2);
  const gemini = mode === 'once' && hosted === '--gemini';
  if (extra || !['once', 'serve'].includes(mode) || (hosted && !gemini))
    throw new Error('Choose once, serve, or once --gemini.');
  if (gemini) {
    process.env.LLM_PROVIDER = 'gemini';
    process.env.LLM_MODEL =
      process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
  } else if (
    process.env.LLM_PROVIDER &&
    process.env.LLM_PROVIDER !== 'ollama'
  ) {
    throw new Error(
      'Choose once --gemini for on-demand Gemini compilation, or use local Ollama.',
    );
  }
  const { provider, modelId, endpoint, model } = configureProvider();
  const configuration = { provider, model: modelId, endpoint };
  const store = new WatcherStore(
    process.env.WATCHER_DB_PATH || defaultStateFile,
  );
  const stop = new AbortController();
  process.once('SIGINT', () => stop.abort());
  process.once('SIGTERM', () => stop.abort());
  try {
    do {
      const result = await compileNext(
        store,
        configuration,
        (pages, signal) =>
          extractCandidates(
            { provider, modelId, endpoint, model },
            pages,
            signal,
          ),
        stop.signal,
        Date.now,
        process.env.COMPILER_SKIP_READY_DOCUMENTS === '1',
      );
      if (result) console.log(JSON.stringify(result));
      if (mode === 'once') {
        if (result && result.state !== 'ready') process.exitCode = 1;
        return;
      }
      if (!result && !stop.signal.aborted) await Bun.sleep(5_000);
    } while (!stop.signal.aborted);
  } finally {
    store.close();
  }
}

main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Compiler worker failed.',
  );
  process.exitCode = 1;
});
