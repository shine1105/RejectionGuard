import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { ruleSchema } from '@rejectionguard/rule-schema';
import { z } from 'zod';
import {
  candidateBatchSchema,
  compileCandidates,
  compilerVersion,
  sha256,
} from './compile';
import { downloadOfficialPdf, extractPages, readLocalPdf } from './pdf';
import { configureProvider, extractCandidates } from './provider';

const resultsSchema = z.strictObject({
  rules: z.array(ruleSchema),
  rejected: z.array(
    z.strictObject({ candidate: z.int().positive(), reason: z.string() }),
  ),
  conflicts: z.array(
    z.strictObject({
      ruleIds: z.tuple([z.string(), z.string()]),
      fields: z.array(z.string()),
    }),
  ),
  pageCount: z.int().positive(),
});

async function save(path: string, data: unknown) {
  await mkdir(dirname(path), { recursive: true });
  const temporary = path + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temporary, JSON.stringify(data, null, 2) + '\n', {
      mode: 0o600,
    });
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}

async function main() {
  const { values } = parseArgs({
    args: Bun.argv.slice(2),
    options: {
      file: { type: 'string' },
      url: { type: 'string' },
      'public-notice': { type: 'boolean' },
      'source-id': { type: 'string' },
      candidates: { type: 'string' },
      inspect: { type: 'boolean' },
      out: { type: 'string' },
      'state-dir': { type: 'string' },
    },
  });
  if (Boolean(values.file) === Boolean(values.url)) {
    throw new Error(
      'Choose exactly one source: --file <pdf> or --url <official-pdf-url>.',
    );
  }
  if (values.inspect && (values.candidates || values.out)) {
    throw new Error(
      '--inspect only extracts page text. Omit --candidates and --out.',
    );
  }
  if (
    values.file &&
    !values.inspect &&
    !values.candidates &&
    !values['public-notice']
  ) {
    throw new Error(
      'Only send official public PDFs to the model. Confirm a local public notification with --public-notice.',
    );
  }
  const sourceId = z
    .string()
    .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/)
    .optional()
    .parse(values['source-id']);
  const state = resolve(values['state-dir'] || '.rejectionguard');
  const runId = randomUUID();
  const startedAt = new Date().toISOString();
  const started = performance.now();
  let pdfHash: string | undefined;
  let sourceDocumentId: string | undefined;
  let officialUrl: string | undefined;
  let model: string | undefined;
  const tracking = join(state, 'runs', runId + '.json');

  await save(tracking, { runId, startedAt, status: 'running' });
  try {
    const source = values.url
      ? await downloadOfficialPdf(values.url)
      : { bytes: await readLocalPdf(values.file!), url: undefined };
    officialUrl = source.url;
    pdfHash = sha256(source.bytes);
    sourceDocumentId = sourceId ?? pdfHash;
    if (values.inspect) {
      const pages = await extractPages(source.bytes);
      await save(tracking, {
        runId,
        startedAt,
        status: 'inspected',
        sourceDocumentId,
        pdfHash,
        officialUrl,
        pageCount: pages.length,
        latencyMs: Math.round(performance.now() - started),
      });
      console.log(
        JSON.stringify({ sourceDocumentId, pdfHash, pages }, null, 2),
      );
      return;
    }

    const replay = values.candidates
      ? await Bun.file(values.candidates).text()
      : undefined;
    const provider = replay === undefined ? configureProvider() : undefined;
    model = provider
      ? provider.provider + ':' + provider.modelId
      : 'candidate-replay';
    const cacheKey = sha256(
      JSON.stringify([
        compilerVersion,
        pdfHash,
        sourceDocumentId,
        model,
        provider?.endpoint,
        replay === undefined ? null : sha256(replay),
        process.env.OCR_LANGUAGES || 'eng',
      ]),
    );
    const cachePath = join(state, 'cache', cacheKey + '.json');
    const cached = Bun.file(cachePath);
    let result: z.infer<typeof resultsSchema> | undefined;
    if (await cached.exists()) {
      try {
        result = resultsSchema.parse(await cached.json());
      } catch {
        console.error('Ignoring an unreadable compiler cache entry.');
      }
    }

    const cacheHit = Boolean(result);
    if (!result) {
      const pages = await extractPages(source.bytes);
      const candidates = provider
        ? await extractCandidates(provider, pages)
        : candidateBatchSchema.parse(JSON.parse(replay!)).candidates;
      result = resultsSchema.parse({
        ...compileCandidates(sourceDocumentId, pages, candidates),
        pageCount: pages.length,
      });
      await save(cachePath, result);
    }

    const verifiedRules = result.rules.filter((rule) => rule.verified).length;
    if (values.out) {
      await save(resolve(values.out), {
        schemaVersion: 1,
        documents: [{ sourceDocumentId, rules: result.rules }],
      });
    }
    await save(tracking, {
      runId,
      startedAt,
      status: 'completed',
      sourceDocumentId,
      officialUrl,
      pdfHash,
      model,
      cacheHit,
      pageCount: result.pageCount,
      verifiedRules,
      rules: result.rules.length,
      rejected: result.rejected,
      conflicts: result.conflicts,
      latencyMs: Math.round(performance.now() - started),
    });
    console.log(
      JSON.stringify(
        {
          runId,
          sourceDocumentId,
          pdfHash,
          model,
          cacheHit,
          verifiedRules,
          ...result,
        },
        null,
        2,
      ),
    );
  } catch (error) {
    await save(tracking, {
      runId,
      startedAt,
      status: 'failed',
      sourceDocumentId,
      officialUrl,
      pdfHash,
      model,
      latencyMs: Math.round(performance.now() - started),
    });
    throw error;
  }
}

try {
  await main();
} catch (error) {
  const message = error instanceof Error ? error.message : 'Compiler failed';
  console.error(message);
  process.exitCode = 1;
}
