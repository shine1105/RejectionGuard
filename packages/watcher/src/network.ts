import { officialUrl, type Authority } from './model';

const userAgent = 'RejectionGuard/0.1 (public examination notice watcher)';
class RequestError extends Error {
  constructor(
    message: string,
    readonly transient: boolean,
    readonly status?: number,
  ) {
    super(message);
  }
}
export type Transport = (input: URL, options: RequestInit) => Promise<Response>;

export async function download(
  authority: Authority,
  input: string,
  pdf: boolean,
  transport: Transport = fetch,
) {
  const url = officialUrl(authority, input, pdf);
  const limit = pdf ? 25 * 1024 * 1024 : 2 * 1024 * 1024;
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await transport(url, {
        redirect: 'manual',
        signal: AbortSignal.timeout(25_000),
        headers: {
          Accept: pdf ? 'application/pdf' : 'text/html',
          'User-Agent': userAgent,
        },
      });
      if (
        !response.ok ||
        !response.body ||
        Number(response.headers.get('content-length')) > limit
      ) {
        await response.body?.cancel();
        throw new RequestError(
          `Official ${authority} request failed or the body exceeds the size limit (HTTP ${response.status}).`,
          response.status >= 500,
          response.status,
        );
      }
      const chunks: Uint8Array[] = [];
      let length = 0;
      const reader = response.body.getReader();
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          length += value.byteLength;
          if (length > limit)
            throw new RequestError(
              'The response exceeds the size limit.',
              false,
            );
          chunks.push(value);
        }
      } finally {
        await reader.cancel();
        reader.releaseLock();
      }
      const bytes = new Uint8Array(length);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
      }
      if (pdf && new TextDecoder().decode(bytes.subarray(0, 5)) !== '%PDF-')
        throw new RequestError(
          'The official endpoint did not return a PDF header.',
          false,
        );
      return bytes;
    } catch (error) {
      if (attempt >= 1 || (error instanceof RequestError && !error.transient))
        throw error;
      await Bun.sleep(250);
    }
  }
}
