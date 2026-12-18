import { z } from 'zod';
import {
  groundTruthSchema,
  sourceManifestSchema,
} from '../packages/extraction-benchmark/src/dataset';

const packetSchema = z.object({
  officialSource: sourceManifestSchema.shape.sources.element,
  pdfHashMatchesManifest: z.literal(true),
  pages: z.array(z.object({ page: z.int().positive() })).min(1),
});

async function read(path: string) {
  try {
    return { data: (await Bun.file(path).json()) as unknown };
  } catch (error) {
    return {
      error:
        error instanceof Error && 'code' in error && error.code === 'ENOENT'
          ? 'missing'
          : 'unreadable',
    };
  }
}

const { sources } = sourceManifestSchema.parse(
  await Bun.file('datasets/notifications/sources.json').json(),
);
for (const split of ['development', 'held-out'] as const) {
  const selected = sources.filter((source) => source.split === split);
  let valid = 0;
  for (const source of selected) {
    const { id, pdfHash } = source;
    const issues: string[] = [];
    const file = await read(
      `datasets/review-packets/${split}/${id}.review.json`,
    );
    const packet = packetSchema.safeParse(file.data);
    if (!packet.success) issues.push(`packet ${file.error ?? 'invalid'}`);
    else if (
      JSON.stringify(packet.data.officialSource) !== JSON.stringify(source)
    )
      issues.push('packet differs from manifest');
    else if (packet.data.pages.some(({ page }, index) => page !== index + 1))
      issues.push('invalid packet page sequence');

    const labels = await read(`datasets/ground-truth/${id}.json`);
    const truth = groundTruthSchema.safeParse(labels.data);
    if (!truth.success)
      issues.push(`labels ${labels.error ?? 'invalid or unapproved'}`);
    else if (
      truth.data.sourceDocumentId !== id ||
      truth.data.pdfHash !== pdfHash
    )
      issues.push('labels differ from manifest');
    else if (
      packet.success &&
      truth.data.rules.some(
        (rule) => rule.evidence.page > packet.data.pages.length,
      )
    )
      issues.push('evidence page outside packet');
    if (!issues.length) valid++;
    console.log(
      `${split} / ${id}: ${issues.join(', ') || 'metadata checks passed'}`,
    );
  }
  console.log(`${split}: ${valid}/${selected.length} passed metadata checks`);
  if (!selected.length || valid !== selected.length) process.exitCode = 1;
}
