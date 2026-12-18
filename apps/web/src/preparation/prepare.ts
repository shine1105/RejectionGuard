import {
  correctImageWithQuality,
  inspectImage,
  type ImageFormat,
} from '@rejectionguard/image-checker';
import { imageDpi } from './density';
import { inspectPdf } from '../local/runtime';
import { hashBytes, type Original } from '../local/vault';
import { assessOutput, type Measurements, type Requirement } from './plan';

const encodings = [
  { format: 'png', mime: 'image/png', extensions: ['png'] },
  { format: 'jpg', mime: 'image/jpeg', extensions: ['jpg', 'jpeg'] },
  { format: 'webp', mime: 'image/webp', extensions: ['webp'] },
] as const;

export type Preparation = {
  status: 'PASS' | 'REVIEW' | 'FAIL';
  notes: string[];
  output?: { blob: Blob; name: string; hash: string; measured: Measurements };
};

export async function prepareOriginal(
  requirement: Requirement,
  original: Original,
  file: File,
  options: { rotation: 0 | 90 | 180 | 270; crop: boolean; ordinal: number },
): Promise<Preparation> {
  const { constraints: rule } = requirement;
  if (rule.liveCapture)
    return {
      status: 'REVIEW',
      notes: [
        'Complete mandatory live capture on the official portal. A saved photo cannot substitute for it.',
      ],
    };
  if (rule.kind !== original.kind)
    return {
      status: 'FAIL',
      notes: ['This original is classified for a different requirement.'],
    };
  if (options.crop && !rule.allowCrop)
    return {
      status: 'REVIEW',
      notes: ['The reviewed requirement does not permit cropping.'],
    };

  function extensionFor(candidates: readonly string[]) {
    const allowed = rule.extensions?.map((value) =>
      value.trim().toLowerCase().replace(/^\./u, ''),
    );
    return candidates.find((value) => !allowed || allowed.includes(value));
  }

  async function finish(
    blob: Blob,
    measured: Measurements,
    notes: string[] = [],
  ): Promise<Preparation> {
    const assessment = assessOutput(requirement, measured);
    return {
      status: assessment.status,
      notes: [...assessment.notes, ...notes],
      output:
        assessment.status === 'FAIL'
          ? undefined
          : {
              blob,
              name:
                rule.kind + '-' + options.ordinal + '.' + measured.extension,
              hash: await hashBytes(await blob.arrayBuffer()),
              measured,
            },
    };
  }

  try {
    if (original.mime === 'application/pdf') {
      const { pages, signatureIndicator } = await inspectPdf(file);
      const notes = signatureIndicator
        ? [
            'A PDF signature indicator was found. The original bytes are preserved.',
          ]
        : [
            'PDF bytes are preserved to protect official content and signatures.',
          ];
      const measured = {
        mime: 'application/pdf',
        extension: 'pdf',
        bytes: file.size,
        pages,
      };
      const result = await finish(file, measured, notes);
      if (result.status === 'FAIL')
        return {
          status: 'REVIEW',
          notes: [
            ...result.notes,
            'Provide a compliant original PDF. The app does not rewrite official PDFs.',
          ],
        };
      return result;
    }

    const source = await inspectImage(file);
    const encoding = encodings.find(({ format }) => source.format === format)!;
    if (
      ['certificate', 'identity', 'other'].includes(rule.kind) ||
      rule.dpi ||
      rule.minPages ||
      rule.maxPages
    ) {
      const result = await finish(
        file,
        {
          mime: encoding.mime,
          extension:
            extensionFor(encoding.extensions) ?? encoding.extensions[0],
          bytes: source.bytes,
          width: source.width,
          height: source.height,
          background: source.background,
          dpi:
            rule.dpi === undefined
              ? undefined
              : imageDpi(
                  new Uint8Array(await file.arrayBuffer()),
                  encoding.mime,
                ),
        },
        ['Image bytes preserved. Inspect the original for legibility.'],
      );
      if (result.status === 'FAIL')
        return {
          status: 'REVIEW',
          notes: [
            ...result.notes,
            'Provide a compliant original to preserve official content and metadata.',
          ],
        };
      return result;
    }

    const sideways = options.rotation === 90 || options.rotation === 270;
    const sourceWidth = sideways ? source.height : source.width;
    const sourceHeight = sideways ? source.width : source.height;
    const ratio = rule.aspectRatio
      ? rule.aspectRatio.width / rule.aspectRatio.height
      : sourceWidth / sourceHeight;
    let width =
      rule.widthPx ??
      (rule.heightPx ? Math.round(rule.heightPx * ratio) : sourceWidth);
    let height = rule.heightPx ?? Math.round(width / ratio);
    if (rule.aspectRatio && !rule.widthPx && !rule.heightPx) {
      const widthFactor = Math.max(
        1,
        Math.floor(sourceWidth / rule.aspectRatio.width),
      );
      height = rule.aspectRatio.height * widthFactor;
      width = rule.aspectRatio.width * widthFactor;
    }
    const maxBytes = rule.maxBytes ?? 20 * 1024 * 1024;
    let best: { result: Preparation; quality: number } | undefined;
    for (const { format, mime, extensions } of encodings) {
      const extension = extensionFor(extensions);
      if (
        !extension ||
        (rule.mimeTypes &&
          !rule.mimeTypes.some(
            (allowed) => allowed.trim().toLowerCase() === mime,
          ))
      )
        continue;
      try {
        const { blob, quality } = await correctImageWithQuality(file, {
          width,
          height,
          format: format as ImageFormat,
          maxBytes,
          minBytes: rule.minBytes,
          minQuality: 0.65,
          rotation: options.rotation,
          crop: options.crop,
        });
        const image = await inspectImage(blob);
        const result = await finish(
          blob,
          {
            mime,
            extension,
            bytes: image.bytes,
            width: image.width,
            height: image.height,
            background: image.background,
          },
          [
            'Inspect the prepared image for clarity and framing before using it.',
          ],
        );
        if (result.status === 'FAIL') continue;
        if (format === 'png' && result.status === 'PASS') return result;
        if (
          !best ||
          (result.status === 'PASS' && best.result.status !== 'PASS') ||
          (result.status === best.result.status && quality > best.quality)
        )
          best = { result, quality };
      } catch {
        // Try the next officially permitted format.
      }
    }
    if (best) return best.result;
    return {
      status: 'REVIEW',
      notes: [
        'No output met the reviewed byte, format and geometry constraints at the configured quality floor. Try a clearer or differently sized original.',
      ],
    };
  } catch {
    return {
      status: 'FAIL',
      notes: [
        'The browser could not read and verify this original. Choose a readable copy.',
      ],
    };
  }
}
