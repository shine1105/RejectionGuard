import { copyFileSync, cpSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export function stageLocalAssets(
  destination = new URL('./public/local-runtime/', import.meta.url),
) {
  const root = new URL('../../node_modules/', import.meta.url);
  const copy = (source: URL, path: string) => {
    const output = fileURLToPath(new URL(path, destination));
    mkdirSync(dirname(output), { recursive: true });
    copyFileSync(source, output);
  };

  copy(new URL('tesseract.js/dist/worker.min.js', root), 'ocr/worker.min.js');
  for (const name of ['tesseract-core-lstm', 'tesseract-core-simd-lstm']) {
    copy(
      new URL(`tesseract.js-core/${name}.wasm.js`, root),
      `ocr/${name}.wasm.js`,
    );
  }
  for (const lang of ['eng', 'hin', 'tam']) {
    const data = `${lang}.traineddata.gz`;
    copy(
      new URL(`@tesseract.js-data/${lang}/4.0.0_best_int/${data}`, root),
      `ocr/${data}`,
    );
  }
  copy(
    new URL('pdfjs-dist/build/pdf.worker.min.mjs', root),
    'pdf/pdf.worker.min.mjs',
  );
  cpSync(
    new URL('pdfjs-dist/cmaps/', root),
    new URL('pdf/cmaps/', destination),
    { recursive: true },
  );
  cpSync(
    new URL('pdfjs-dist/standard_fonts/', root),
    new URL('pdf/standard_fonts/', destination),
    { recursive: true },
  );
  cpSync(new URL('pdfjs-dist/wasm/', root), new URL('pdf/wasm/', destination), {
    recursive: true,
  });
  cpSync(
    new URL('@mediapipe/tasks-vision/wasm/', root),
    new URL('face/', destination),
    { recursive: true },
  );
  copy(
    new URL('./models/blaze_face_short_range.tflite', import.meta.url),
    'face/blaze_face_short_range.tflite',
  );
}
