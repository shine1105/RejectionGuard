import {
  extractDocumentFields,
  maskIdentifiers,
} from '@rejectionguard/doc-reader';
import { imageFormat, type FaceBox } from '@rejectionguard/image-checker';

export type OcrLanguage = 'eng' | 'hin' | 'tam';

function runtime(path: string): string {
  const base = new URL(import.meta.env.BASE_URL, window.location.href);
  if (base.origin !== window.location.origin)
    throw new Error('Browser assets must use the application origin.');
  return new URL('local-runtime/' + path, base).href;
}

async function* pages(data: Uint8Array) {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = runtime('pdf/pdf.worker.min.mjs');
  const task = pdfjs.getDocument({
    data,
    isEvalSupported: false,
    enableXfa: false,
    stopAtErrors: true,
    cMapUrl: runtime('pdf/cmaps/'),
    standardFontDataUrl: runtime('pdf/standard_fonts/'),
    wasmUrl: runtime('pdf/wasm/'),
  });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 8)
      throw new Error('Choose a PDF with up to eight pages.');
    for (let index = 1; index <= pdf.numPages; index++) {
      const page = await pdf.getPage(index);
      const original = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({
        scale: Math.min(3, 2300 / Math.max(original.width, original.height)),
      });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      try {
        await page.render({ canvas, viewport }).promise;
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/png'),
        );
        if (!blob) throw new Error('The PDF page could not be read.');
        yield blob;
      } finally {
        page.cleanup();
        canvas.width = 0;
        canvas.height = 0;
      }
    }
  } finally {
    await task.destroy();
  }
}

export async function readDocument(file: Blob, language: OcrLanguage) {
  if (!file.size || file.size > 20 * 1024 * 1024)
    throw new Error('Choose a document up to 20 MiB.');
  if (!['eng', 'hin', 'tam'].includes(language))
    throw new Error('Choose a supported OCR language.');
  const header = await file.slice(0, 5).text();
  const pdf = header === '%PDF-';
  if (!pdf) await imageFormat(file);

  const { createWorker, OEM } = await import('tesseract.js');
  const worker = await createWorker(
    language === 'eng' ? ['eng'] : ['eng', language],
    OEM.LSTM_ONLY,
    {
      workerPath: runtime('ocr/worker.min.js'),
      corePath: runtime('ocr/'),
      langPath: runtime('ocr/'),
      workerBlobURL: false,
      cacheMethod: 'none',
      errorHandler: () => {},
    },
  );
  const masked: string[] = [];
  try {
    if (pdf) {
      for await (const page of pages(
        new Uint8Array(await file.arrayBuffer()),
      )) {
        const { data } = await worker.recognize(page);
        masked.push(maskIdentifiers(data.text));
      }
    } else {
      const { data } = await worker.recognize(file);
      masked.push(maskIdentifiers(data.text));
    }
    return extractDocumentFields(masked.join('\n'));
  } finally {
    await worker.terminate();
  }
}

export async function detectFaces(
  surface: HTMLCanvasElement,
): Promise<FaceBox[]> {
  const { FaceDetector, FilesetResolver } =
    await import('@mediapipe/tasks-vision');
  const files = await FilesetResolver.forVisionTasks(runtime('face'));
  const detector = await FaceDetector.createFromOptions(files, {
    baseOptions: {
      modelAssetPath: runtime('face/blaze_face_short_range.tflite'),
      delegate: 'CPU',
    },
    runningMode: 'IMAGE',
    minDetectionConfidence: 0.6,
  });
  try {
    return detector.detect(surface).detections.flatMap(({ boundingBox }) =>
      boundingBox
        ? [
            {
              x: boundingBox.originX,
              y: boundingBox.originY,
              width: boundingBox.width,
              height: boundingBox.height,
            },
          ]
        : [],
    );
  } finally {
    detector.close();
  }
}

export async function previewPdf(file: Blob) {
  for await (const page of pages(new Uint8Array(await file.arrayBuffer())))
    return page;
  throw new Error('This PDF has no previewable pages.');
}

export async function inspectPdf(file: Blob) {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = runtime('pdf/pdf.worker.min.mjs');
  const data = new Uint8Array(await file.arrayBuffer());
  const signatureMarker = /\/ByteRange\b|\/DocMDP\b|\/FT\s*\/Sig\b/u.test(
    new TextDecoder().decode(data),
  );
  const task = pdfjs.getDocument({
    data,
    isEvalSupported: false,
    enableXfa: false,
    stopAtErrors: true,
  });
  try {
    const pdf = await task.promise;
    const fields = await pdf.getFieldObjects();
    return {
      pages: pdf.numPages,
      signatureIndicator:
        signatureMarker ||
        Object.values(fields ?? {})
          .flat()
          .some(
            (field) =>
              field !== null &&
              typeof field === 'object' &&
              'type' in field &&
              field.type === 'signature',
          ),
    };
  } finally {
    await task.destroy();
  }
}
