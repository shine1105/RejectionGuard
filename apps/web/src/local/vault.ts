import { imageFormat, inspectImage } from '@rejectionguard/image-checker';
import type { DocumentFields } from '@rejectionguard/doc-reader';

export const vaultName = 'rejectionguard-vault';
export const kinds = [
  'photo',
  'signature',
  'certificate',
  'thumb',
  'other',
  'identity',
] as const;
export type DocumentKind = (typeof kinds)[number];
export type Original = {
  hash: string;
  name: string;
  kind: DocumentKind;
  mime: string;
  bytes: number;
  width?: number;
  height?: number;
  fields?: DocumentFields;
};
export type VaultKeys = { encryption: CryptoKey; index: CryptoKey };
type Encrypted = { iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer };
type Setup = { salt: Uint8Array<ArrayBuffer>; verifier: Encrypted };
type Entry = Encrypted & { id: string };
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const limit = 20 * 1024 * 1024;
const vaultBudget = 100 * 1024 * 1024;
const hex = (data: ArrayBuffer) =>
  Array.from(new Uint8Array(data), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
export const hashBytes = async (bytes: ArrayBuffer) =>
  hex(await crypto.subtle.digest('SHA-256', bytes));

export async function describeFile(
  file: File,
  kind: DocumentKind,
): Promise<Original> {
  if (!file.size || file.size > limit)
    throw new Error('Choose a file up to 20 MiB.');
  const pdf = (await file.slice(0, 5).text()) === '%PDF-';
  const format = pdf ? undefined : await imageFormat(file);
  const mime = pdf
    ? 'application/pdf'
    : format === 'jpg'
      ? 'image/jpeg'
      : 'image/' + format;
  if (pdf && ['photo', 'signature', 'thumb'].includes(kind))
    throw new Error('Choose an image for this document type.');
  const dimensions = pdf
    ? {}
    : await inspectImage(file).then(({ width, height }) => ({ width, height }));
  return {
    hash: await hashBytes(await file.arrayBuffer()),
    name: file.name.slice(0, 240),
    kind,
    mime,
    bytes: file.size,
    ...dimensions,
  };
}

function request<T>(value: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    value.onsuccess = () => resolve(value.result);
    value.onerror = () => reject(value.error);
  });
}

async function database() {
  if (!crypto.subtle || !window.indexedDB)
    throw new Error(
      'The vault requires IndexedDB and a secure browser context.',
    );
  const opening = indexedDB.open(vaultName, 1);
  opening.onupgradeneeded = () => {
    opening.result.createObjectStore('settings');
    opening.result.createObjectStore('originals', { keyPath: 'id' });
  };
  return request(opening);
}

async function useStore<T>(
  name: 'settings' | 'originals',
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => Promise<T>,
) {
  const db = await database();
  try {
    const tx = db.transaction(name, mode);
    const complete = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () =>
        reject(tx.error ?? new Error('Vault storage operation aborted.'));
    });
    try {
      const value = await operation(tx.objectStore(name));
      await complete;
      return value;
    } catch (error) {
      try {
        tx.abort();
      } catch {
        /* The transaction already finished. */
      }
      await complete.catch(() => undefined);
      throw error;
    }
  } finally {
    db.close();
  }
}

async function derive(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
): Promise<VaultKeys> {
  const material = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 600_000, hash: 'SHA-256' },
    material,
    512,
  );
  try {
    const [encryption, index] = await Promise.all([
      crypto.subtle.importKey(
        'raw',
        new Uint8Array(bits, 0, 32),
        'AES-GCM',
        false,
        ['encrypt', 'decrypt'],
      ),
      crypto.subtle.importKey(
        'raw',
        new Uint8Array(bits, 32, 32),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign'],
      ),
    ]);
    return { encryption, index };
  } finally {
    new Uint8Array(bits).fill(0);
  }
}

async function seal(
  key: CryptoKey,
  id: string,
  bytes: Uint8Array<ArrayBuffer>,
): Promise<Encrypted> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return {
    iv,
    data: await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: encoder.encode('rg-vault-v1:' + id),
      },
      key,
      bytes,
    ),
  };
}

function unseal(key: CryptoKey, id: string, value: Encrypted) {
  return crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: value.iv,
      additionalData: encoder.encode('rg-vault-v1:' + id),
    },
    key,
    value.data,
  );
}

async function unpack(keys: VaultKeys, entry: Entry) {
  const payload = await unseal(keys.encryption, entry.id, entry);
  const length = new DataView(payload).getUint32(0);
  if (length > payload.byteLength - 4)
    throw new Error('Unreadable vault entry.');
  const data = JSON.parse(
    decoder.decode(new Uint8Array(payload, 4, length)),
  ) as Original;
  return { data, payload, offset: 4 + length };
}

export async function unlockVault(passphrase: string, create: boolean) {
  if (passphrase.length < 12 || passphrase.length > 256)
    throw new Error('Use a passphrase of 12 to 256 characters.');
  const existing = await useStore('settings', 'readonly', (store) =>
    request<Setup | undefined>(store.get('v1')),
  );
  if (!existing && !create) throw new Error('Create the vault first.');
  if (existing && create)
    throw new Error('A vault already exists in this browser.');
  const salt = existing?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const keys = await derive(passphrase, salt);
  if (existing) {
    try {
      if (
        decoder.decode(
          await unseal(keys.encryption, 'verifier', existing.verifier),
        ) !== 'rejectionguard-v1'
      )
        throw new Error();
    } catch {
      throw new Error('The passphrase did not unlock this vault.');
    }
  } else {
    const verifier = await seal(
      keys.encryption,
      'verifier',
      encoder.encode('rejectionguard-v1'),
    );
    await useStore('settings', 'readwrite', (store) =>
      request(store.add({ salt, verifier }, 'v1')),
    );
  }
  return keys;
}

export function vaultExists() {
  return useStore('settings', 'readonly', (store) =>
    request(store.getKey('v1')),
  ).then(Boolean);
}

export async function listOriginals(keys: VaultKeys) {
  const entries = await useStore('originals', 'readonly', (store) =>
    request<Entry[]>(store.getAll()),
  );
  const result: { id: string; original: Original }[] = [];
  for (const entry of entries) {
    const { data } = await unpack(keys, entry);
    result.push({ id: entry.id, original: data });
  }
  return result;
}

export async function saveOriginal(
  keys: VaultKeys,
  file: File,
  original: Original,
  signal: AbortSignal,
) {
  if (original.kind === 'identity')
    throw new Error('Sensitive identity documents use session-only tools.');
  const bytes = await file.arrayBuffer();
  if (bytes.byteLength > limit || (await hashBytes(bytes)) !== original.hash)
    throw new Error('The selected file changed. Inspect it again.');
  const id = hex(
    await crypto.subtle.sign('HMAC', keys.index, encoder.encode(original.hash)),
  );
  const metadata = encoder.encode(JSON.stringify(original));
  const payload = new Uint8Array(4 + metadata.length + bytes.byteLength);
  new DataView(payload.buffer).setUint32(0, metadata.length);
  payload.set(metadata, 4);
  payload.set(new Uint8Array(bytes), 4 + metadata.length);
  const encrypted = await seal(keys.encryption, id, payload);
  signal.throwIfAborted();
  try {
    await useStore('originals', 'readwrite', async (store) => {
      const records = await request<Entry[]>(store.getAll());
      signal.throwIfAborted();
      if (records.some((entry) => entry.id === id))
        throw new Error('This original is already saved.');
      if (
        records.reduce((total, entry) => total + entry.data.byteLength, 0) +
          encrypted.data.byteLength >
        vaultBudget
      )
        throw new Error(
          'The vault reached its 100 MiB limit. Delete an original before saving another.',
        );
      await request(store.add({ id, ...encrypted }));
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'QuotaExceededError')
      throw new Error(
        'Browser storage is full. Delete an original or free space before trying again.',
      );
    throw error;
  }
  return id;
}

export async function openOriginal(keys: VaultKeys, id: string) {
  const entry = await useStore('originals', 'readonly', (store) =>
    request<Entry | undefined>(store.get(id)),
  );
  if (!entry) throw new Error('This original is no longer saved.');
  const { data, payload, offset } = await unpack(keys, entry);
  return {
    original: data,
    file: new File([payload.slice(offset)], data.name, { type: data.mime }),
  };
}

export async function deleteOriginal(id: string) {
  await useStore('originals', 'readwrite', (store) =>
    request(store.delete(id)),
  );
}
