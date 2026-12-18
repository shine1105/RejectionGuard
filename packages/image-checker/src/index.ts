import {
  imageRuleSchema,
  type CheckResult,
  type ImageRule,
} from '@rejectionguard/rule-schema';

const formats = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
} as const;
export type ImageFormat = keyof typeof formats;
export type FaceBox = { x: number; y: number; width: number; height: number };
export type Picture = {
  format: ImageFormat;
  bytes: number;
  width: number;
  height: number;
  background: 'white' | 'black' | 'blue' | 'uncertain';
  faces?: FaceBox[];
};

export async function imageFormat(file: Blob): Promise<ImageFormat> {
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const word = (start: number, end: number) =>
    String.fromCharCode(...header.slice(start, end));
  if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff)
    return 'jpg';
  if (
    [137, 80, 78, 71, 13, 10, 26, 10].every(
      (byte, index) => header[index] === byte,
    )
  )
    return 'png';
  if (word(0, 4) === 'RIFF' && word(8, 12) === 'WEBP') return 'webp';
  throw new Error('Choose a JPEG, PNG or WebP file.');
}

export function classifyBackground(
  pixels: Uint8ClampedArray,
): Picture['background'] {
  const counts = { white: 0, black: 0, blue: 0 };
  for (let i = 0; i < pixels.length; i += 4) {
    const [red, green, blue, alpha] = pixels.subarray(i, i + 4);
    if (alpha < 250) continue;
    if (Math.min(red, green, blue) >= 235) counts.white++;
    if (Math.max(red, green, blue) <= 40) counts.black++;
    if (blue > 100 && blue - Math.max(red, green) > 30) counts.blue++;
  }
  const classified = (Object.keys(counts) as (keyof typeof counts)[]).find(
    (color) => counts[color] / (pixels.length / 4) >= 0.9,
  );
  return classified ?? 'uncertain';
}

function canvas(width: number, height: number) {
  const surface = document.createElement('canvas');
  surface.width = width;
  surface.height = height;
  const context = surface.getContext('2d');
  if (!context)
    throw new Error('This browser could not create an image canvas.');
  return { surface, context };
}

async function decodeImage(file: Blob) {
  if (!file.size || file.size > 20 * 1024 * 1024)
    throw new Error('Choose an image up to 20 MiB.');
  const format = await imageFormat(file);
  const bitmap = await createImageBitmap(file);
  if (bitmap.width * bitmap.height > 32_000_000) {
    bitmap.close();
    throw new Error('Choose an image up to 32 megapixels.');
  }
  return { format, bitmap };
}

export async function inspectImage(
  file: Blob,
  detect?: (surface: HTMLCanvasElement) => Promise<FaceBox[]>,
): Promise<Picture> {
  const { bitmap, format } = await decodeImage(file);
  try {
    const { context } = canvas(96, 96);
    context.drawImage(bitmap, 0, 0, 96, 96);
    const borders = [
      context.getImageData(0, 0, 96, 5),
      context.getImageData(0, 0, 5, 96),
      context.getImageData(91, 0, 5, 96),
    ];
    const edges = borders.map(({ data }) => classifyBackground(data));
    const background = edges.every((edge) => edge === edges[0])
      ? edges[0]
      : 'uncertain';
    const scale = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height));
    const preview = canvas(
      Math.max(1, Math.round(bitmap.width * scale)),
      Math.max(1, Math.round(bitmap.height * scale)),
    );
    let faces: FaceBox[] | undefined;
    if (detect) {
      preview.context.drawImage(
        bitmap,
        0,
        0,
        preview.surface.width,
        preview.surface.height,
      );
      try {
        const detections = await detect(preview.surface);
        const scaleX = bitmap.width / preview.surface.width;
        const scaleY = bitmap.height / preview.surface.height;
        faces = detections.map(({ x, y, width, height }) => ({
          x: x * scaleX,
          y: y * scaleY,
          width: width * scaleX,
          height: height * scaleY,
        }));
      } catch {
        // A model failure leaves face checks unresolved.
      }
    }
    return {
      format,
      bytes: file.size,
      width: bitmap.width,
      height: bitmap.height,
      background,
      faces,
    };
  } finally {
    bitmap.close();
  }
}

export function validateImage(
  input: ImageRule,
  picture: Picture,
): CheckResult[] {
  const rule = imageRuleSchema.parse(input);
  function result(
    key: string,
    status: CheckResult['status'],
    message: string,
  ): CheckResult {
    return {
      check: 'image.' + key,
      ruleId: rule.id,
      status,
      reasonCode: 'IMAGE_' + key.toUpperCase(),
      message,
      evidence: rule.evidence,
    };
  }
  if (!rule.verified || rule.reviewStatus !== 'approved')
    return [
      result(
        'rule',
        'REVIEW',
        'The photo or signature rule requires verification and approval.',
      ),
    ];
  const checks: CheckResult[] = [];
  if (rule.formats?.length) {
    const allowed = rule.formats.map((value) =>
      value
        .toLowerCase()
        .replace(/^image\/|^\./u, '')
        .replace(/^jpeg$/u, 'jpg'),
    );
    const supported = allowed.every((format) => Object.hasOwn(formats, format));
    checks.push(
      result(
        'format',
        allowed.includes(picture.format)
          ? 'PASS'
          : supported
            ? 'FAIL'
            : 'REVIEW',
        `Detected ${picture.format.toUpperCase()}. Allowed formats are ${rule.formats.join(', ')}.`,
      ),
    );
  }
  if (rule.minKB !== undefined || rule.maxKB !== undefined) {
    const size = picture.bytes / 1024;
    checks.push(
      result(
        'size',
        size >= (rule.minKB ?? 0) && size <= (rule.maxKB ?? Infinity)
          ? 'PASS'
          : 'FAIL',
        `File size is ${size.toFixed(2)} KB.`,
      ),
    );
  }
  if (rule.widthPx || rule.heightPx) {
    const matches =
      (!rule.widthPx || picture.width === rule.widthPx) &&
      (!rule.heightPx || picture.height === rule.heightPx);
    checks.push(
      result(
        'dimensions',
        matches ? 'PASS' : 'FAIL',
        `Image is ${picture.width} × ${picture.height} pixels.`,
      ),
    );
  }
  if (rule.background) {
    const target = rule.background.trim().toLowerCase();
    checks.push(
      result(
        'background',
        picture.background !== 'uncertain' && picture.background === target
          ? 'PASS'
          : 'REVIEW',
        `Background estimate is ${picture.background}. The rule specifies ${rule.background}.`,
      ),
    );
  }
  if (rule.maxAgeMonths)
    checks.push(
      result(
        'age',
        'REVIEW',
        `Confirm that the image is no more than ${rule.maxAgeMonths} months old.`,
      ),
    );
  return checks.length
    ? checks
    : [
        result(
          'scope',
          'REVIEW',
          'The rule has no measurable image requirements.',
        ),
      ];
}

type ImageDestination = {
  width: number;
  height: number;
  format: ImageFormat;
  maxBytes: number;
  minBytes?: number;
  minQuality?: number;
  rotation?: 0 | 90 | 180 | 270;
  crop?: boolean;
};

export async function correctImage(
  original: Blob,
  destination: ImageDestination,
) {
  return (await correctImageWithQuality(original, destination)).blob;
}

export async function correctImageWithQuality(
  original: Blob,
  destination: ImageDestination,
) {
  const {
    width,
    height,
    format,
    maxBytes,
    minBytes = 0,
    minQuality = 0.1,
    rotation = 0,
    crop = false,
  } = destination;
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > 8192 ||
    height > 8192 ||
    width * height > 16_000_000 ||
    !Object.hasOwn(formats, format) ||
    !Number.isSafeInteger(maxBytes) ||
    maxBytes < 1 ||
    minBytes > maxBytes ||
    minQuality < 0.1 ||
    minQuality > 1
  )
    throw new Error('Enter valid output dimensions, format and maximum size.');
  const { bitmap } = await decodeImage(original);
  try {
    const { surface, context } = canvas(width, height);
    context.fillStyle = '#fff';
    context.fillRect(0, 0, width, height);
    const sideways = rotation === 90 || rotation === 270;
    const imageWidth = sideways ? bitmap.height : bitmap.width;
    const imageHeight = sideways ? bitmap.width : bitmap.height;
    const scale = (crop ? Math.max : Math.min)(
      width / imageWidth,
      height / imageHeight,
    );
    const drawnWidth = bitmap.width * scale;
    const drawnHeight = bitmap.height * scale;
    context.translate(width / 2, height / 2);
    context.rotate((rotation * Math.PI) / 180);
    context.drawImage(
      bitmap,
      -drawnWidth / 2,
      -drawnHeight / 2,
      drawnWidth,
      drawnHeight,
    );
    const mime = formats[format];
    for (const quality of format === 'png'
      ? [1]
      : [
          1, 0.98, 0.96, 0.94, 0.92, 0.9, 0.88, 0.86, 0.84, 0.82, 0.8, 0.78,
          0.76, 0.74, 0.72, 0.7, 0.68, 0.66, 0.65, 0.5, 0.35, 0.2, 0.1,
        ].filter((value) => value >= minQuality)) {
      const blob = await new Promise<Blob | null>((resolve) =>
        surface.toBlob(resolve, mime, quality),
      );
      if (!blob || blob.type !== mime)
        throw new Error('This browser cannot encode the selected format.');
      if (blob.size >= minBytes && blob.size <= maxBytes)
        return { blob, quality };
    }
    throw new Error(
      'The image cannot meet the size limit with these dimensions and format.',
    );
  } finally {
    bitmap.close();
  }
}
