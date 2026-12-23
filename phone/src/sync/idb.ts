// SPDX-License-Identifier: AGPL-3.0-or-later
// The phone's own keeping, in IndexedDB. Two layers:
//   - the device key: an AES-GCM key the browser makes with `extractable: false`, so its bytes can never be read out,
//     not even by this page. It wraps the vault key and the sign-in tokens. "Lock this phone" deletes the wrapped vault
//     key; the passphrase brings it back.
//   - everything else (the files' index, the notes' text, the outbox, the cursor) sealed with a key made from the vault
//     key (HKDF "ironleaf-phone/cache/v1"), each item bound to its place. Without the vault key it's noise, so a locked
//     phone shows nothing and the server never holds this key.

import { concat, fromUtf8, own, utf8 } from './bytes';
import { hkdf, open, seal } from './crypto';
import type { Entry, Op, PhoneStore } from './store';

const DB = 'ironleaf-phone';
const STORES = ['kv', 'files', 'blobs', 'outbox'] as const;
type StoreName = (typeof STORES)[number];

let dbp: Promise<IDBDatabase> | null = null;
export function db(): Promise<IDBDatabase> {
  dbp ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => {
      for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s);
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error('This browser’s storage couldn’t be opened.'));
    r.onblocked = () => reject(new Error('Close Ironleaf in your other tabs, then try again.'));
  });
  return dbp;
}

const done = <T>(r: IDBRequest<T>) => new Promise<T>((resolve, reject) => ((r.onsuccess = () => resolve(r.result)), (r.onerror = () => reject(r.error))));

async function store(name: StoreName, mode: IDBTransactionMode = 'readonly'): Promise<IDBObjectStore> {
  return (await db()).transaction(name, mode).objectStore(name);
}

export async function rawGet<T>(name: StoreName, key: string): Promise<T | undefined> {
  return (await done((await store(name)).get(key))) as T | undefined;
}
export async function rawPut(name: StoreName, key: string, value: unknown): Promise<void> {
  await done((await store(name, 'readwrite')).put(value, key));
}
export async function rawDelete(name: StoreName, key: string): Promise<void> {
  await done((await store(name, 'readwrite')).delete(key));
}
async function rawAll<T>(name: StoreName): Promise<{ key: string; value: T }[]> {
  const s = await store(name);
  const [keys, values] = await Promise.all([done(s.getAllKeys()), done(s.getAll())]);
  return keys.map((k, i) => ({ key: String(k), value: values[i] as T }));
}

/** Everything this phone kept, gone (Remove from this phone). */
export async function wipe(): Promise<void> {
  const d = await db();
  d.close();
  dbp = null;
  await new Promise<void>((resolve, reject) => {
    const r = indexedDB.deleteDatabase(DB);
    r.onsuccess = () => resolve();
    r.onerror = () => reject(r.error);
    r.onblocked = () => resolve();
  });
}

// ---- The device key ---------------------------------------------------------------------------------------------

/** The phone's device key, made once (never extractable). */
export async function deviceKey(): Promise<CryptoKey> {
  const had = await rawGet<CryptoKey>('kv', 'device-key');
  if (had) return had;
  const k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  await rawPut('kv', 'device-key', k);
  return k;
}

export async function putWrapped(name: string, value: Uint8Array): Promise<void> {
  await rawPut('kv', `wrapped:${name}`, await seal(await deviceKey(), value, `ironleaf-phone/device/v1|${name}`));
}
export async function getWrapped(name: string): Promise<Uint8Array | null> {
  const sealed = await rawGet<Uint8Array>('kv', `wrapped:${name}`);
  if (!sealed) return null;
  try {
    return await open(await deviceKey(), sealed, `ironleaf-phone/device/v1|${name}`);
  } catch {
    return null;
  }
}
export const dropWrapped = (name: string) => rawDelete('kv', `wrapped:${name}`);

// ---- The sealed store -------------------------------------------------------------------------------------------

/** The cache key: from the vault key, imported so its bytes stay inside the browser's crypto. */
export async function cacheKey(vaultKey: Uint8Array): Promise<CryptoKey> {
  const raw = await hkdf(vaultKey, '', 'ironleaf-phone/cache/v1');
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

const pack = (json: unknown, bytes?: Uint8Array) => {
  const head = utf8(JSON.stringify(json));
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, head.length);
  return concat(len, head, bytes ?? new Uint8Array(0));
};
const unpack = <T>(b: Uint8Array): { json: T; bytes: Uint8Array } => {
  const n = new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(0);
  return { json: JSON.parse(fromUtf8(b.subarray(4, 4 + n))) as T, bytes: b.subarray(4 + n) };
};

export class SealedStore implements PhoneStore {
  private readonly ns: string;
  constructor(
    private readonly key: CryptoKey,
    vaultId = '',
  ) {
    this.ns = vaultId ? `${vaultId}:` : '';
  }

  private k(name: string) {
    return `${this.ns}${name}`;
  }
  private owns(key: string) {
    return this.ns ? key.startsWith(this.ns) : !key.includes(':');
  }
  private strip(key: string) {
    return this.ns ? key.slice(this.ns.length) : key;
  }

  private seal(where: string, b: Uint8Array) {
    return seal(this.key, b, `ironleaf-phone/${where}/v1`);
  }
  private open(where: string, b: Uint8Array) {
    return open(this.key, b, `ironleaf-phone/${where}/v1`, 'saved item');
  }

  async get<T>(key: string) {
    const sk = this.k(key);
    const b = await rawGet<Uint8Array>('kv', `s:${sk}`);
    return b ? (unpack<T>(await this.open(`kv|${sk}`, b)).json) : undefined;
  }
  async set(key: string, value: unknown) {
    const sk = this.k(key);
    await rawPut('kv', `s:${sk}`, await this.seal(`kv|${sk}`, pack(value)));
  }
  async entries() {
    const out: Entry[] = [];
    for (const { key, value } of await rawAll<Uint8Array>('files')) {
      if (!this.owns(key)) continue;
      try {
        out.push(unpack<Entry>(await this.open(`files|${key}`, value)).json);
      } catch {
        // Sealed under another vault's key (a vault left behind): never shown.
      }
    }
    return out;
  }
  async putEntries(list: Entry[]) {
    const sealed = await Promise.all(
      list.map(async (e) => {
        const sk = this.k(e.slot);
        return [sk, await this.seal(`files|${sk}`, pack(e))] as const;
      }),
    );
    const s = await store('files', 'readwrite');
    for (const [k, v] of sealed) s.put(v, k);
    await new Promise<void>((resolve, reject) => ((s.transaction.oncomplete = () => resolve()), (s.transaction.onerror = () => reject(s.transaction.error))));
  }
  async content(slot: string, sha: string) {
    const sk = this.k(slot);
    const b = await rawGet<Uint8Array>('blobs', sk);
    if (!b) return undefined;
    try {
      const { json, bytes } = unpack<{ sha: string }>(await this.open(`blobs|${sk}`, b));
      return json.sha === sha ? own(bytes) : undefined;
    } catch {
      return undefined;
    }
  }
  async putContent(slot: string, sha: string, bytes: Uint8Array) {
    const sk = this.k(slot);
    await rawPut('blobs', sk, await this.seal(`blobs|${sk}`, pack({ sha }, bytes)));
  }
  dropContent(slot: string) {
    return rawDelete('blobs', this.k(slot));
  }
  async ops() {
    const out: Op[] = [];
    for (const { key, value } of await rawAll<Uint8Array>('outbox')) {
      if (!this.owns(key)) continue;
      try {
        const { json, bytes } = unpack<Op>(await this.open(`outbox|${key}`, value));
        const opKey = json.key || this.strip(key);
        out.push(json.kind === 'create' ? { ...json, key: opKey, bytes: own(bytes) } : { ...json, key: opKey });
      } catch {
        // Not this vault's.
      }
    }
    return out.sort((a, b) => a.at - b.at || a.key.localeCompare(b.key));
  }
  async putOp(op: Op) {
    const sk = this.k(op.key);
    const { bytes, ...rest } = op as Op & { bytes?: Uint8Array };
    await rawPut('outbox', sk, await this.seal(`outbox|${sk}`, pack(rest, bytes)));
  }
  dropOp(key: string) {
    return rawDelete('outbox', this.k(key));
  }
}
