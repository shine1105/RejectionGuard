import { resolve } from 'node:path';
import {
  groundTruthSchema,
  predictionsSchema,
  sourceManifestSchema,
  splitSchema,
} from './dataset';
import { scoreDocument, summarize } from './score';

async function readJson(path: string): Promise<unknown> {
  try {
    return await Bun.file(path).json();
  } catch (error) {
    throw new Error(`Could not read ${path}`, { cause: error });
  }
}

async function main() {
  const args = Bun.argv.slice(2);
  if (args.length !== 4) {
    throw new Error(
      'Usage: bun run benchmark:extraction <development|held-out> <sources.json> <ground-truth-dir> <predictions.json>',
    );
  }

  const [requestedSplit, manifestPath, truthDirectory, predictionsPath] = args;
  const split = splitSchema.parse(requestedSplit);
  const { sources } = sourceManifestSchema.parse(await readJson(manifestPath));
  const selected = sources.filter((source) => source.split === split);
  if (selected.length === 0)
    throw new Error(`No official sources registered for the ${split} split`);

  const { documents } = predictionsSchema.parse(
    await readJson(predictionsPath),
  );
  const selectedIds = new Set(selected.map(({ id }) => id));
  for (const { sourceDocumentId } of documents) {
    if (!selectedIds.has(sourceDocumentId)) {
      throw new Error(
        `Prediction document ${sourceDocumentId} is outside the ${split} split`,
      );
    }
  }

  const byId = new Map(
    documents.map(({ sourceDocumentId, rules }) => [sourceDocumentId, rules]),
  );
  const reports = await Promise.all(
    selected.map(async ({ id, pdfHash }) => {
      const path = resolve(truthDirectory, `${id}.json`);
      const truth = groundTruthSchema.parse(await readJson(path));
      if (truth.sourceDocumentId !== id || truth.pdfHash !== pdfHash) {
        throw new Error(
          `Ground-truth document ID or hash does not match the manifest for ${id}`,
        );
      }
      return {
        id,
        truth: truth.rules,
        predictions: byId.get(id) ?? [],
      };
    }),
  );

  const documentsWithScores = reports.map(({ id, truth, predictions }) => ({
    sourceDocumentId: id,
    ...scoreDocument(truth, predictions),
  }));
  const ruleTypes = [
    ...new Set(
      reports.flatMap(({ truth, predictions }) =>
        [...truth, ...predictions].map(({ type }) => type),
      ),
    ),
  ].sort();
  const byType = Object.fromEntries(
    ruleTypes.map((type) => [
      type,
      summarize(
        reports.map(({ truth, predictions }) =>
          scoreDocument(
            truth.filter((rule) => rule.type === type),
            predictions.filter((rule) => rule.type === type),
          ),
        ),
      ),
    ]),
  );
  const emitted = reports.flatMap(({ predictions }) => predictions);
  const reportedVerified = emitted.filter(({ verified }) => verified).length;

  const exactRules = documentsWithScores.reduce(
    (total, document) => total + document.truePositives,
    0,
  );
  const expectedPageMatches = documentsWithScores.reduce(
    (total, document) => total + document.expectedPageMatches,
    0,
  );
  const expectedQuoteMatches = documentsWithScores.reduce(
    (total, document) => total + document.expectedQuoteMatches,
    0,
  );
  console.log(
    JSON.stringify(
      {
        split,
        documentCount: reports.length,
        ...summarize(documentsWithScores),
        byType,
        citationVerification: {
          expectedPageMatches,
          expectedQuoteMatches,
          exactRules,
          expectedPageAgreement: exactRules
            ? expectedPageMatches / exactRules
            : null,
          expectedQuoteAgreement: exactRules
            ? expectedQuoteMatches / exactRules
            : null,
          reportedVerified,
          emitted: emitted.length,
          rate: emitted.length ? reportedVerified / emitted.length : null,
        },
        documents: documentsWithScores,
      },
      null,
      2,
    ),
  );
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
