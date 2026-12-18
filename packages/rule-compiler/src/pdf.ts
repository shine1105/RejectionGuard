import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import { getDocumentProxy } from 'unpdf';
import { identifySections, type Page } from './compile';

const run = promisify(execFile);
const maxBytes = 25 * 1024 * 1024;
const maxPages = 200;
const maxCharactersPerPage = 30_000;

const officialHosts = new Set([
  'ssc.gov.in',
  'www.ssc.gov.in',
  'ibps.in',
  'www.ibps.in',
  'upsc.gov.in',
  'www.upsc.gov.in',
  'rrbcdg.gov.in',
  'www.rrbcdg.gov.in',
  'nta.ac.in',
  'www.nta.ac.in',
  'tnpsc.gov.in',
  'www.tnpsc.gov.in',
]);

export function officialPdfUrl(input: string) {
  const url = new URL(input);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    !officialHosts.has(url.hostname) ||
    !url.pathname.toLowerCase().endsWith('.pdf')
  ) {
    throw new Error(
      'Provide a direct HTTPS PDF URL on an allowlisted official host.',
    );
  }
  url.hash = '';
  return url;
}

function assertPdf(bytes: Uint8Array) {
  if (bytes.byteLength > maxBytes)
    throw new Error('PDF exceeds the 25 MiB limit.');
  if (new TextDecoder().decode(bytes.subarray(0, 5)) !== '%PDF-') {
    throw new Error('Input does not have a PDF header.');
  }
  return bytes;
}

export async function readLocalPdf(path: string) {
  const file = Bun.file(path);
  if (file.size > maxBytes) throw new Error('PDF exceeds the 25 MiB limit.');
  return assertPdf(new Uint8Array(await file.arrayBuffer()));
}

export async function downloadOfficialPdf(input: string) {
  const url = officialPdfUrl(input);
  const response = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(25_000),
    headers: {
      Accept: 'application/pdf',
      'User-Agent': 'RejectionGuard/0.1 (public notification compiler)',
    },
  });
  if (
    !response.ok ||
    !response.body ||
    Number(response.headers.get('content-length')) > maxBytes
  ) {
    await response.body?.cancel();
    throw new Error(
      `Official PDF download failed or exceeded the size limit (HTTP ${response.status}).`,
    );
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > maxBytes) throw new Error('PDF exceeds the 25 MiB limit.');
    chunks.push(chunk);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { bytes: assertPdf(bytes), url: url.href };
}

async function readScannedPage(file: string, page: number, directory: string) {
  const image = join(directory, 'page');
  try {
    await run(
      'pdftoppm',
      [
        '-f',
        String(page),
        '-l',
        String(page),
        '-scale-to',
        '2000',
        '-png',
        '-singlefile',
        file,
        image,
      ],
      { timeout: 30_000 },
    );
    const { stdout } = await run(
      'tesseract',
      [image + '.png', 'stdout', '-l', process.env.OCR_LANGUAGES || 'eng'],
      { timeout: 45_000, maxBuffer: 128 * 1024 },
    );
    return stdout;
  } catch (error) {
    throw new Error(
      `OCR failed on page ${page}. Check Poppler, Tesseract and OCR language data.`,
      { cause: error },
    );
  }
}

export async function extractPages(
  bytes: Uint8Array,
  options: { ocr?: boolean } = {},
): Promise<Page[]> {
  const document = await getDocumentProxy(bytes.slice(), {
    useSystemFonts: true,
  });
  const pages: Page[] = [];
  let temporary: string | undefined;

  try {
    if (document.numPages > maxPages)
      throw new Error('PDF exceeds the 200-page limit.');
    for (let page = 1; page <= document.numPages; page++) {
      const source = await document.getPage(page);
      const { items } = await source.getTextContent();
      let text = items
        .map((item) =>
          'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '',
        )
        .join('');
      let method: Page['method'] = 'text';
      if (options.ocr !== false && text.trim().length < 30) {
        if (!temporary) {
          temporary = await mkdtemp(join(tmpdir(), 'rejectionguard-ocr-'));
          await writeFile(join(temporary, 'source.pdf'), bytes);
        }
        const ocrText = await readScannedPage(
          join(temporary, 'source.pdf'),
          page,
          temporary,
        );
        if (ocrText.trim().length > text.trim().length) {
          text = ocrText;
          method = 'ocr';
        }
      }
      if (text.length > maxCharactersPerPage)
        throw new Error(`Page ${page} exceeds the text limit.`);
      pages.push({ page, text, method, sections: identifySections(text) });
    }
    return pages;
  } finally {
    try {
      await document.loadingTask.destroy();
    } finally {
      if (temporary) await rm(temporary, { recursive: true, force: true });
    }
  }
}
