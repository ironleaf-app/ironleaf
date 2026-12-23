// SPDX-License-Identifier: AGPL-3.0-or-later
// Ironleaf Sync's keys and sealing for the phone (docs/SYNC.md § Keys), byte for byte what src/main/sync/crypto.ts does
// on a PC: AES-256-GCM with a random 96-bit nonce (`0x01 | nonce | ciphertext | tag`), HKDF-SHA256 subkeys, HMAC-SHA256
// slots, and scrypt for the passphrase. WebCrypto does the AES, HKDF, HMAC and SHA-256; scrypt is @noble/hashes (MIT),
// since browsers have none. The same associated data strings bind every sealed item to its place. Runs in a browser and
// in Node (the parity checks seal on one side and open on the other).

import { scryptAsync } from '@noble/hashes/scrypt.js';
import { concat, fromBase64, fromUtf8, own, random, toBase64, toHex, utf8 } from './bytes';

export const KEY_BYTES = 32;
export const NONCE_BYTES = 12;
export const TAG_BYTES = 16;
const VERSION = 0x01;
export const SEAL_OVERHEAD = 1 + NONCE_BYTES + TAG_BYTES;

const subtle = (): SubtleCrypto => {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new SyncCryptoError('This browser can’t encrypt here. Open Ironleaf in a current browser, over https.');
  return s;
};

export class SyncCryptoError extends Error {}
export class WrongKey extends SyncCryptoError {
  constructor() {
    super('That passphrase doesn’t open this sync vault.');
  }
}
export class Tampered extends SyncCryptoError {
  constructor(what = 'item') {
    super(`A synced ${what} failed its integrity check.`);
  }
}

const aesKey = (raw: Uint8Array, usage: KeyUsage[]) => {
  if (raw.length !== KEY_BYTES) throw new SyncCryptoError('Bad key length.');
  return subtle().importKey('raw', own(raw), { name: 'AES-GCM' }, false, usage);
};

/** AES-256-GCM sealed as the PC seals it. `key` is raw bytes or a WebCrypto AES-GCM key. */
export async function seal(key: Uint8Array | CryptoKey, plain: Uint8Array, aad: string, nonce: Uint8Array = random(NONCE_BYTES)): Promise<Uint8Array<ArrayBuffer>> {
  if (nonce.length !== NONCE_BYTES) throw new SyncCryptoError('Bad nonce length.');
  const k = key instanceof Uint8Array ? await aesKey(key, ['encrypt']) : key;
  const body = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv: own(nonce), additionalData: utf8(aad), tagLength: 128 }, k, own(plain)));
  return concat(new Uint8Array([VERSION]), nonce, body);
}

export async function open(key: Uint8Array | CryptoKey, sealed: Uint8Array, aad: string, what = 'item'): Promise<Uint8Array<ArrayBuffer>> {
  if (sealed.length < SEAL_OVERHEAD || sealed[0] !== VERSION) throw new Tampered(what);
  try {
    const k = key instanceof Uint8Array ? await aesKey(key, ['decrypt']) : key;
    return new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: own(sealed.subarray(1, 1 + NONCE_BYTES)), additionalData: utf8(aad), tagLength: 128 }, k, own(sealed.subarray(1 + NONCE_BYTES))));
  } catch {
    throw new Tampered(what);
  }
}

export const sha256hex = async (b: Uint8Array): Promise<string> => toHex(new Uint8Array(await subtle().digest('SHA-256', own(b))));

export async function hkdf(ikm: Uint8Array, salt: Uint8Array | string, info: string): Promise<Uint8Array<ArrayBuffer>> {
  const base = await subtle().importKey('raw', own(ikm), 'HKDF', false, ['deriveBits']);
  const s = typeof salt === 'string' ? utf8(salt) : own(salt);
  return new Uint8Array(await subtle().deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: s, info: utf8(info) }, base, KEY_BYTES * 8));
}

export async function hmacHex(key: Uint8Array, msg: string): Promise<string> {
  const k = await subtle().importKey('raw', own(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(new Uint8Array(await subtle().sign('HMAC', k, utf8(msg))));
}

/** The subkeys of one vault key, as the PC's VaultKeys. Made with `VaultKeys.make` (WebCrypto is asynchronous). */
export class VaultKeys {
  private fileKeys = new Map<string, Uint8Array>();
  private slots = new Map<string, string>();
  private constructor(
    readonly vaultKey: Uint8Array,
    readonly vaultId: string,
    readonly meta: Uint8Array,
    private readonly slotKey: Uint8Array,
  ) {}

  static async make(vaultKey: Uint8Array, vaultId: string, slotRoot: Uint8Array = vaultKey): Promise<VaultKeys> {
    if (vaultKey.length !== KEY_BYTES || slotRoot.length !== KEY_BYTES) throw new SyncCryptoError('A vault key is 32 bytes.');
    return new VaultKeys(own(vaultKey), vaultId, await hkdf(vaultKey, '', 'ironleaf-sync/meta/v1'), await hkdf(slotRoot, '', 'ironleaf-sync/slot/v1'));
  }

  async slot(rel: string): Promise<string> {
    const k = rel.normalize('NFC').toLowerCase();
    let s = this.slots.get(k);
    if (!s) {
      s = await hmacHex(this.slotKey, k);
      this.slots.set(k, s);
    }
    return s;
  }

  async fileKey(fileId: string): Promise<Uint8Array> {
    let k = this.fileKeys.get(fileId);
    if (!k) {
      k = await hkdf(this.vaultKey, utf8(fileId), 'ironleaf-sync/file/v1');
      this.fileKeys.set(fileId, k);
    }
    return k;
  }

  async sealMeta(slot: string, meta: unknown): Promise<string> {
    return toBase64(await seal(this.meta, utf8(JSON.stringify(meta)), `ironleaf-sync/meta/v1|${this.vaultId}|${slot}`));
  }

  async openMeta<T>(slot: string, sealed: string): Promise<T> {
    return JSON.parse(fromUtf8(await open(this.meta, fromBase64(sealed), `ironleaf-sync/meta/v1|${this.vaultId}|${slot}`, 'change'))) as T;
  }

  sealChunk(fileKey: Uint8Array, fileId: string, index: number, plain: Uint8Array, nonce?: Uint8Array) {
    return seal(fileKey, plain, `ironleaf-sync/chunk/v1|${fileId}|${index}`, nonce);
  }

  openChunk(fileKey: Uint8Array, fileId: string, index: number, sealed: Uint8Array) {
    return open(fileKey, sealed, `ironleaf-sync/chunk/v1|${fileId}|${index}`, 'file');
  }

  async sealDeviceName(deviceId: string, name: string): Promise<string> {
    return toBase64(await seal(this.meta, utf8(name), `ironleaf-sync/device/v1|${this.vaultId}|${deviceId}`));
  }

  async openDeviceName(deviceId: string, sealed: string): Promise<string> {
    try {
      return fromUtf8(await open(this.meta, fromBase64(sealed), `ironleaf-sync/device/v1|${this.vaultId}|${deviceId}`, 'device name'));
    } catch {
      return 'Unknown PC';
    }
  }
}

// ---- The key envelope -------------------------------------------------------------------------------------------

export interface Envelope {
  v: 1;
  kdf: { name: 'scrypt'; N: number; r: number; p: number; salt: string };
  pass: string;
  recovery: string;
}

export function parseEnvelope(raw: string): Envelope {
  let e: Envelope;
  try {
    e = JSON.parse(raw) as Envelope;
  } catch {
    throw new SyncCryptoError('The sync vault’s key envelope is damaged.');
  }
  const k = e?.kdf;
  if (e?.v !== 1 || k?.name !== 'scrypt' || ![k.N, k.r, k.p].every(Number.isSafeInteger) || k.N > 1 << 20 || k.N < 1 << 14 || k.r > 32 || k.p > 16) {
    throw new SyncCryptoError('This sync vault was made by a newer Ironleaf, or it’s a team vault. The phone opens your own sync vault.');
  }
  return e;
}

/** The passphrase key, as the PC's scrypt (N, r, p from the envelope; 32 bytes). `progress` runs from 0 to 1. */
export function passphraseKey(passphrase: string, salt: Uint8Array, o: { N: number; r: number; p: number }, progress?: (f: number) => void): Promise<Uint8Array> {
  return scryptAsync(utf8(passphrase.normalize('NFC')), salt, { N: o.N, r: o.r, p: o.p, dkLen: KEY_BYTES, maxmem: 256 * 1024 * 1024 + 4096, ...(progress ? { onProgress: progress } : {}) });
}

export async function openWithPassphrase(e: Envelope, passphrase: string, progress?: (f: number) => void): Promise<Uint8Array> {
  const pk = await passphraseKey(passphrase, fromBase64(e.kdf.salt), e.kdf, progress);
  try {
    return await open(pk, fromBase64(e.pass), 'ironleaf-sync/vault-key/v1|passphrase');
  } catch {
    throw new WrongKey();
  }
}

const B32 = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function recoveryWords(key: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of key) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out.match(/.{1,4}/g)!.join('-');
}

export function parseRecovery(words: string): Uint8Array {
  const clean = words.toUpperCase().replace(/[\s-]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const i = B32.indexOf(ch);
    if (i < 0) throw new WrongKey();
    value = ((value << 5) | i) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  if (out.length !== KEY_BYTES) throw new WrongKey();
  return new Uint8Array(out);
}

export async function openWithRecovery(e: Envelope, words: string): Promise<Uint8Array> {
  try {
    const kek = await hkdf(parseRecovery(words), '', 'ironleaf-sync/recovery/v1');
    return await open(kek, fromBase64(e.recovery), 'ironleaf-sync/vault-key/v1|recovery');
  } catch {
    throw new WrongKey();
  }
}

/** A recovery key's words look complete (52 letters of its alphabet), so the screen knows which way to open. */
export const looksLikeRecovery = (s: string): boolean => s.toUpperCase().replace(/[\s-]/g, '').length === 52 && /^[A-HJ-NP-Z2-9]+$/.test(s.toUpperCase().replace(/[\s-]/g, ''));
