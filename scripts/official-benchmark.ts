import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { examinations } from '../apps/web/src/preflight/catalog';
import {
  predictionsSchema,
  sourceManifestSchema,
  splitSchema,
} from '../packages/extraction-benchmark/src/dataset';
import {
  compileCandidates,
  compilerVersion,
  containsQuote,
  sha256,
} from '../packages/rule-compiler/src/compile';
import { extractPages, readLocalPdf } from '../packages/rule-compiler/src/pdf';
import {
  configureProvider,
  extractCandidates,
} from '../packages/rule-compiler/src/provider';

const model = 'qwen3:4b-instruct';
const languages = 'eng+hin+tam';
const encode = (data: unknown) => JSON.stringify(data, null, 2) + '\n';

async function main() {
  const [mode, split, pdfDir, out, sourceId, predictionFile, extra] =
    process.argv.slice(2);
  if (
    !['review', 'extract'].includes(mode) ||
    !pdfDir ||
    !out ||
    extra ||
    (predictionFile && mode === 'extract')
  )
    throw new Error(
      'Usage: benchmark:official <review|extract> <development|held-out> <public-pdf-dir> <output-dir> [source-id|-] [predictions.json]',
    );
  const selected = splitSchema.parse(split);
  const manifest = sourceManifestSchema.parse(
    await Bun.file('datasets/notifications/sources.json').json(),
  );
  const sources = manifest.sources.filter(
    (source) =>
      source.split === selected &&
      (!sourceId || sourceId === '-' || source.id === sourceId),
  );
  if (!sources.length)
    throw new Error('No source matches the selected split and source ID.');
  const predictions = predictionFile
    ? predictionsSchema.parse(await Bun.file(predictionFile).json()).documents
    : [];
  const provider = mode === 'extract' ? prepareProvider(selected) : undefined;
  let modelDigest: string | undefined;
  if (provider) {
    const result = await fetch(new URL('/api/tags', provider.endpoint), {
      signal: AbortSignal.timeout(5_000),
      redirect: 'error',
    })
      .then(async (response) =>
        response.ok
          ? ((await response.json()) as {
              models?: { name: string; digest: string }[];
            })
          : undefined,
      )
      .catch(() => undefined);
    if (!result)
      throw new Error('Local Ollama did not answer on the loopback endpoint.');
    modelDigest = result.models?.find(({ name }) => name === model)?.digest;
    if (!modelDigest)
      throw new Error(
        'Install the approved local Ollama model before benchmarking.',
      );
  }
  await mkdir(out, { recursive: true });
  const failures: { sourceId: string; status: 'failed'; detail: string }[] = [];
  const metrics: Record<string, unknown>[] = [];
  const documents: {
    sourceDocumentId: string;
    rules: ReturnType<typeof compileCandidates>['rules'];
  }[] = [];
  for (const source of sources) {
    const started = performance.now();
    const cpuStart = process.cpuUsage();
    try {
      const bytes = await readLocalPdf(join(pdfDir, source.id + '.pdf'));
      if (sha256(bytes) !== source.pdfHash)
        throw new Error('PDF hash differs from the manifest.');
      const pages = await extractPages(bytes, { ocr: Boolean(provider) });
      const extracted = performance.now();
      if (provider) {
        const candidates = await extractCandidates(
          provider,
          pages,
          AbortSignal.timeout(900_000),
        );
        const compiled = compileCandidates(source.id, pages, candidates);
        documents.push({ sourceDocumentId: source.id, rules: compiled.rules });
        const cpu = process.cpuUsage(cpuStart);
        metrics.push({
          sourceId: source.id,
          status: 'completed',
          pages: pages.length,
          ocrPages: pages.filter(({ method }) => method === 'ocr').length,
          extractedCharacters: pages.reduce(
            (total, page) => total + page.text.trim().length,
            0,
          ),
          extractTextAndOcrMs: extracted - started,
          inferenceAndCompileMs: performance.now() - extracted,
          runnerCpuUserMicros: cpu.user,
          runnerCpuSystemMicros: cpu.system,
          runnerPeakRssBytes:
            process.resourceUsage().maxRSS *
            (process.platform === 'darwin' ? 1 : 1024),
          candidateCount: candidates.length,
          emittedRules: compiled.rules.length,
          verifiedQuotations: compiled.rules.filter(({ verified }) => verified)
            .length,
          unsupportedRules: compiled.rules.filter(
            ({ type }) => type === 'unsupported',
          ).length,
          rejectedCandidates: compiled.rejected.length,
        });
        console.log(source.id + ': extraction completed');
      } else {
        const supplied = predictions.find(
          ({ sourceDocumentId }) => sourceDocumentId === source.id,
        );
        const examples =
          supplied?.rules ??
          (source.id === 'ssc-cgl-2024' ? examinations[0].rules : []);
        const byPage = new Map(pages.map((page) => [page.page, page]));
        await Bun.write(
          join(out, source.id + '.review.json'),
          encode({
            officialSource: source,
            pdfHashMatchesManifest: true,
            independentReviewStatus: 'PENDING',
            independentReviewer: null,
            independentlyReviewedOn: null,
            pages: pages.map(({ page, text, sections }) => ({
              page,
              href: source.sourceUrl.split('#')[0] + '#page=' + page,
              sections,
              textCharacters: text.trim().length,
              needsScanInspection: text.trim().length < 30,
            })),
            candidateOrigin: supplied
              ? 'supplied-predictions'
              : examples.length
                ? 'archived-development-reference'
                : 'no-candidates-available',
            candidates: examples.map((rule) => ({
              rule: {
                ...rule,
                reviewStatus: 'pending',
                evidence: { ...rule.evidence, sourceDocumentId: source.id },
              },
              textLayerQuotationMatches: containsQuote(
                byPage.get(rule.evidence.page),
                rule.evidence.quote,
              ),
              reviewerExpectedRule: null,
              reviewerDecision: 'PENDING',
            })),
            reviewerAddedRules: [],
          }),
        );
      }
    } catch (error) {
      const detail =
        error instanceof Error ? error.message : 'Unknown failure.';
      failures.push({ sourceId: source.id, status: 'failed', detail });
      console.error(source.id + ': ' + detail);
    }
  }
  if (provider) {
    const resident = await fetch(new URL('/api/ps', provider.endpoint), {
      redirect: 'error',
      signal: AbortSignal.timeout(5_000),
    })
      .then(async (response) => {
        if (!response.ok) return null;
        const { models } = (await response.json()) as {
          models?: { name: string; size: number; size_vram: number }[];
        };
        const loaded = models?.find(({ name }) => name === model);
        return loaded
          ? { residentBytes: loaded.size, vramBytes: loaded.size_vram }
          : null;
      })
      .catch(() => null);
    await Bun.write(
      join(out, 'predictions.json'),
      encode(predictionsSchema.parse({ schemaVersion: 1, documents })),
    );
    await Bun.write(
      join(out, 'metrics.json'),
      encode({
        split: selected,
        model,
        modelDigest,
        compilerVersion,
        ocrLanguages: languages,
        measurements: [...metrics, ...failures],
        ollamaEndOfRunSample: resident,
        resourceScope:
          'Runner CPU and process peak RSS exclude Ollama and OCR child processes. Ollama residency is an end-of-run sample.',
        accuracyStatus: 'PENDING_INDEPENDENT_LABELS',
      }),
    );
  } else {
    await Bun.write(
      join(out, 'index.json'),
      encode({
        split: selected,
        independentReviewStatus: 'PENDING',
        sources: sources
          .filter(({ id }) => !failures.some(({ sourceId }) => sourceId === id))
          .map(({ id, title, sourceUrl }) => ({
            id,
            title,
            sourceUrl,
            packet: id + '.review.json',
          })),
        failedSources: failures,
      }),
    );
  }
  if (failures.length) process.exitCode = 1;
}

function prepareProvider(split: 'development' | 'held-out') {
  if (
    split !== 'development' ||
    (process.env.LLM_PROVIDER && process.env.LLM_PROVIDER !== 'ollama')
  )
    throw new Error(
      'The baseline runner uses local Ollama and the development split only.',
    );
  if (process.env.LLM_MODEL && process.env.LLM_MODEL !== model)
    throw new Error('Use the approved baseline model ' + model);
  process.env.OCR_LANGUAGES = languages;
  for (const program of ['pdftoppm', 'tesseract'])
    if (!Bun.which(program))
      throw new Error(program + ' is required for the approved OCR pipeline.');
  const installed = Bun.spawnSync(['tesseract', '--list-langs'])
    .stdout.toString()
    .split(/\s+/u);
  if (languages.split('+').some((language) => !installed.includes(language)))
    throw new Error(
      'The baseline requires English, Hindi and Tamil Tesseract language packs.',
    );
  return configureProvider();
}

main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Official benchmark failed.',
  );
  process.exitCode = 1;
});
