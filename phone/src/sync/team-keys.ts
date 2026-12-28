// SPDX-License-Identifier: AGPL-3.0-or-later
// Team Spaces keys for the phone (docs/SYNC.md § Teams), byte for byte compatible with src/main/sync/team-keys.ts:
//   - X25519 device key pair (WebCrypto, private half kept wrapped under the phone's non-extractable device key)
//   - wrap: 0x01 | ephemeral public 32 | AES-256-GCM(HKDF(ECDH, eph||recipient, "ironleaf-sync/wrap/v1"), VK, AAD)
//   - team envelope: { v: 1, kind: 'team', epoch, name, history: [{ epoch, key }] }
//   - TeamKeyRing: seals with current epoch, decrypts with any epoch (newest first), slots from epoch 1 key.

import { concat, fromBase64, fromBase64Flex, fromUtf8, own, random, toBase64, toBase64Url, utf8 } from './bytes';
import { hkdf, KEY_BYTES, NONCE_BYTES, open, seal, SyncCryptoError, Tampered, VaultKeys } from './crypto';

const WRAP_VERSION = 0x01;

export interface PhoneDeviceKeyPair {
  /** Raw 32-byte X25519 public key, base64. */
  publicKey: string;
  /** PKCS#8 DER of the X25519 private key (kept wrapped by deviceKey in IndexedDB, never sent). */
  privateKey: Uint8Array;
}

export interface TeamRing {
  v: 1;
  epoch: number;
  team?: string;
  /** epoch -> VK (base64). */
  keys: Record<string, string>;
}

export interface TeamEnvelope {
  v: 1;
  kind: 'team';
  epoch: number;
  /** Space name sealed with the current epoch's meta key. */
  name: string;
  /** Earlier epoch VKs sealed with the current epoch VK. */
  history: { epoch: number; key: string }[];
}

export const isPublicKey = (b64: unknown): b64 is string => typeof b64 === 'string' && /^[A-Za-z0-9+/]{43}=$/.test(b64);

const subtle = (): SubtleCrypto => {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new SyncCryptoError('This browser can’t encrypt here. Open Ironleaf in a current browser, over https.');
  return s;
};

const wrapAad = (vaultId: string, epoch: number, deviceId: string) => `ironleaf-sync/vault-key/v1|member|${vaultId}|${epoch}|${deviceId}`;
const nameAad = (vaultId: string, epoch: number) => `ironleaf-sync/vault-name/v1|${vaultId}|${epoch}`;
const historyAad = (vaultId: string, epoch: number) => `ironleaf-sync/vault-key/v1|history|${vaultId}|${epoch}`;

async function kekOf(shared: Uint8Array, eph: Uint8Array, recipient: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  return hkdf(shared, concat(eph, recipient), 'ironleaf-sync/wrap/v1');
}

async function importX25519Public(raw: Uint8Array): Promise<CryptoKey> {
  if (raw.length !== 32) throw new SyncCryptoError('A device public key is 32 bytes.');
  return subtle().importKey('raw', own(raw), { name: 'X25519' }, false, []);
}

async function importX25519Private(pkcs8: Uint8Array): Promise<CryptoKey> {
  return subtle().importKey('pkcs8', own(pkcs8), { name: 'X25519' }, false, ['deriveBits']);
}

/** Generates a new X25519 key pair for this phone device. */
export async function makeDeviceKeyPair(): Promise<PhoneDeviceKeyPair> {
  const pair = (await subtle().generateKey({ name: 'X25519' }, true, ['deriveBits'])) as CryptoKeyPair;
  const pubRaw = new Uint8Array(await subtle().exportKey('raw', pair.publicKey));
  const privDer = new Uint8Array(await subtle().exportKey('pkcs8', pair.privateKey));
  return { publicKey: toBase64(pubRaw), privateKey: privDer };
}

/** Wraps a vault key to a member device's X25519 public key. */
export async function wrapVaultKey(vk: Uint8Array, to: { device: string; publicKey: string }, vaultId: string, epoch: number): Promise<string> {
  if (vk.length !== KEY_BYTES) throw new SyncCryptoError('A vault key is 32 bytes.');
  const recipient = fromBase64(to.publicKey);
  const recipientKey = await importX25519Public(recipient);
  const eph = (await subtle().generateKey({ name: 'X25519' }, true, ['deriveBits'])) as CryptoKeyPair;
  const ephRaw = new Uint8Array(await subtle().exportKey('raw', eph.publicKey));
  const shared = new Uint8Array(await subtle().deriveBits({ name: 'X25519', public: recipientKey }, eph.privateKey, 256));
  const sealed = await seal(await kekOf(shared, ephRaw, recipient), vk, wrapAad(vaultId, epoch, to.device));
  return toBase64(concat(new Uint8Array([WRAP_VERSION]), ephRaw, sealed));
}

/** Unwraps this device's wrapped team vault key. Throws Tampered on mismatch or wrong device/vault/epoch. */
export async function unwrapVaultKey(wrap: string, me: { device: string; keys: PhoneDeviceKeyPair }, vaultId: string, epoch: number): Promise<Uint8Array<ArrayBuffer>> {
  let b: Uint8Array;
  try {
    b = fromBase64(wrap);
  } catch {
    throw new Tampered('key');
  }
  if (b.length < 1 + 32 + 29 || b[0] !== WRAP_VERSION) throw new Tampered('key');
  const ephRaw = b.subarray(1, 33);
  try {
    const priv = await importX25519Private(me.keys.privateKey);
    const ephPub = await importX25519Public(ephRaw);
    const shared = new Uint8Array(await subtle().deriveBits({ name: 'X25519', public: ephPub }, priv, 256));
    const vk = await open(await kekOf(shared, ephRaw, fromBase64(me.keys.publicKey)), b.subarray(33), wrapAad(vaultId, epoch, me.device), 'key');
    if (vk.length !== KEY_BYTES) throw new Tampered('key');
    return vk;
  } catch (err) {
    if (err instanceof Tampered) throw err;
    throw new Tampered('key');
  }
}

export function isTeamEnvelope(raw: string): boolean {
  try {
    const e = JSON.parse(raw) as { v?: unknown; kind?: unknown };
    return e?.v === 1 && e?.kind === 'team';
  } catch {
    return false;
  }
}

export function parseTeamEnvelope(raw: string): TeamEnvelope {
  let e: TeamEnvelope;
  try {
    e = JSON.parse(raw) as TeamEnvelope;
  } catch {
    throw new SyncCryptoError('The team space’s key envelope is damaged.');
  }
  if (e?.v !== 1 || e.kind !== 'team' || !Number.isSafeInteger(e.epoch) || e.epoch < 1 || typeof e.name !== 'string' || !Array.isArray(e.history)) {
    throw new SyncCryptoError('This team space was made by a newer Ironleaf.');
  }
  return e;
}

export function ringKey(ring: TeamRing, epoch = ring.epoch): Uint8Array<ArrayBuffer> {
  const k = ring.keys[String(epoch)];
  if (!k) throw new SyncCryptoError(`This phone doesn’t have the team space’s key for epoch ${epoch}.`);
  return fromBase64(k);
}

/** Builds a key ring from the unwrapped current epoch key and the envelope's sealed history. */
export async function ringFrom(env: TeamEnvelope, vaultId: string, current: Uint8Array, team?: string): Promise<TeamRing> {
  const keys: Record<string, string> = { [String(env.epoch)]: toBase64(current) };
  for (const h of env.history) {
    if (!Number.isSafeInteger(h.epoch) || h.epoch >= env.epoch || h.epoch < 1) throw new Tampered('key');
    const prev = await open(current, fromBase64(h.key), historyAad(vaultId, h.epoch), 'key');
    if (prev.length !== KEY_BYTES) throw new Tampered('key');
    keys[String(h.epoch)] = toBase64(prev);
  }
  return { v: 1, epoch: env.epoch, ...(team ? { team } : {}), keys };
}

export async function openTeamName(env: TeamEnvelope, vaultId: string, ring: TeamRing): Promise<string> {
  try {
    const current = await VaultKeys.make(ringKey(ring, env.epoch), vaultId);
    return fromUtf8(await open(current.meta, fromBase64(env.name), nameAad(vaultId, env.epoch), 'name'));
  } catch {
    return 'Team space';
  }
}

/** Team space keys for PhoneSync: seals under the current epoch, opens any epoch in the ring (newest first),
 *  and derives slots from epoch 1 so history remains continuous across rotations. */
export class TeamKeyRing {
  readonly vaultId: string;
  readonly ring: TeamRing;
  private readonly current: VaultKeys;
  private readonly older: VaultKeys[];

  private constructor(ring: TeamRing, vaultId: string, current: VaultKeys, older: VaultKeys[]) {
    this.ring = ring;
    this.vaultId = vaultId;
    this.current = current;
    this.older = older;
  }

  static async make(ring: TeamRing, vaultId: string): Promise<TeamKeyRing> {
    const first = ringKey(ring, 1);
    const current = await VaultKeys.make(ringKey(ring, ring.epoch), vaultId, first);
    const olderEpochs = Object.keys(ring.keys)
      .map(Number)
      .filter((e) => e < ring.epoch)
      .sort((a, b) => b - a);
    const older = await Promise.all(olderEpochs.map((e) => VaultKeys.make(ringKey(ring, e), vaultId, first)));
    return new TeamKeyRing(ring, vaultId, current, older);
  }

  get epoch(): number {
    return this.ring.epoch;
  }

  get vaultKey(): Uint8Array {
    return this.current.vaultKey;
  }

  get meta(): Uint8Array {
    return this.current.meta;
  }

  slot(rel: string): Promise<string> {
    return this.current.slot(rel);
  }

  fileKey(fileId: string): Promise<Uint8Array> {
    return this.current.fileKey(fileId);
  }

  sealMeta(slot: string, meta: unknown): Promise<string> {
    return this.current.sealMeta(slot, meta);
  }

  async openMeta<T>(slot: string, sealed: string): Promise<T> {
    try {
      return await this.current.openMeta<T>(slot, sealed);
    } catch (err) {
      for (const k of this.older) {
        try {
          return await k.openMeta<T>(slot, sealed);
        } catch {}
      }
      throw err;
    }
  }

  sealChunk(fileKey: Uint8Array, fileId: string, index: number, plain: Uint8Array, nonce?: Uint8Array) {
    return this.current.sealChunk(fileKey, fileId, index, plain, nonce);
  }

  async openChunk(fileKey: Uint8Array, fileId: string, index: number, sealed: Uint8Array) {
    try {
      return await this.current.openChunk(fileKey, fileId, index, sealed);
    } catch (err) {
      for (const k of this.older) {
        try {
          return await k.openChunk(await k.fileKey(fileId), fileId, index, sealed);
        } catch {}
      }
      throw err;
    }
  }

  sealDeviceName(deviceId: string, name: string): Promise<string> {
    return this.current.sealDeviceName(deviceId, name);
  }

  async openDeviceName(deviceId: string, sealed: string): Promise<string> {
    const name = await this.current.openDeviceName(deviceId, sealed);
    if (name !== 'Unknown PC') return name;
    for (const k of this.older) {
      const n = await k.openDeviceName(deviceId, sealed);
      if (n !== 'Unknown PC') return n;
    }
    return name;
  }

  /** Derives the AES-256-GCM subkey for an encrypted Team Channel at a specific key epoch. */
  private async channelKey(epoch: number, channelId: string): Promise<CryptoKey> {
    const vk = ringKey(this.ring, epoch);
    const raw = await hkdf(vk, utf8(channelId), 'ironleaf-team-channel/msg/v1');
    return subtle().importKey('raw', own(raw), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  }

  private channelAad(teamId: string, channelId: string, epoch: number): Uint8Array<ArrayBuffer> {
    return utf8(`ironleaf-team-channel/msg/v1|${this.vaultId}|${teamId}|${channelId}|${epoch}`);
  }

  /** Seals a Team Channel message under the current epoch key for POST /teams/:teamId/channels/:channelId/messages. */
  async sealChannelMessage(
    teamId: string,
    channelId: string,
    body: string,
    nonceBytes: Uint8Array = random(NONCE_BYTES),
  ): Promise<{ nonce: string; ciphertext: string; keyEpoch: number }> {
    if (nonceBytes.length !== NONCE_BYTES) throw new SyncCryptoError('Bad nonce length.');
    const epoch = this.epoch;
    const key = await this.channelKey(epoch, channelId);
    const plain = utf8(JSON.stringify({ v: 1, body }));
    const ct = new Uint8Array(
      await subtle().encrypt(
        { name: 'AES-GCM', iv: own(nonceBytes), additionalData: this.channelAad(teamId, channelId, epoch), tagLength: 128 },
        key,
        plain,
      ),
    );
    return {
      nonce: toBase64Url(nonceBytes),
      ciphertext: toBase64Url(ct),
      keyEpoch: epoch,
    };
  }

  /** Decrypts a Team Channel message using its keyEpoch (falling back across older/newer epochs in the ring). */
  async openChannelMessage(
    teamId: string,
    channelId: string,
    payload: { keyEpoch: number; nonce: string; ciphertext: string },
  ): Promise<string> {
    if (!payload.ciphertext || !payload.nonce) throw new Tampered('channel message');
    let nonceBytes: Uint8Array<ArrayBuffer>;
    let cipherBytes: Uint8Array<ArrayBuffer>;
    try {
      nonceBytes = fromBase64Flex(payload.nonce);
      cipherBytes = fromBase64Flex(payload.ciphertext);
    } catch {
      throw new Tampered('channel message');
    }
    if (nonceBytes.length !== NONCE_BYTES || cipherBytes.length < 16) throw new Tampered('channel message');

    const epochs: number[] = [];
    if (Number.isSafeInteger(payload.keyEpoch) && this.ring.keys[String(payload.keyEpoch)]) {
      epochs.push(payload.keyEpoch);
    }
    const allEpochs = Object.keys(this.ring.keys)
      .map(Number)
      .filter((e) => Number.isSafeInteger(e) && !epochs.includes(e))
      .sort((a, b) => b - a);
    epochs.push(...allEpochs);

    for (const epoch of epochs) {
      try {
        const key = await this.channelKey(epoch, channelId);
        const plain = new Uint8Array(
          await subtle().decrypt(
            { name: 'AES-GCM', iv: own(nonceBytes), additionalData: this.channelAad(teamId, channelId, epoch), tagLength: 128 },
            key,
            own(cipherBytes),
          ),
        );
        const raw = fromUtf8(plain);
        try {
          const parsed = JSON.parse(raw) as { body?: unknown };
          if (typeof parsed?.body === 'string') return parsed.body;
        } catch {}
        return raw;
      } catch {}
    }
    throw new Tampered('channel message');
  }
}

export function serializeDeviceKeyPair(keys: PhoneDeviceKeyPair): Uint8Array {
  return utf8(JSON.stringify({ publicKey: keys.publicKey, privateKey: toBase64(keys.privateKey) }));
}

export function deserializeDeviceKeyPair(bytes: Uint8Array): PhoneDeviceKeyPair | null {
  try {
    const parsed = JSON.parse(fromUtf8(bytes)) as { publicKey?: unknown; privateKey?: unknown };
    if (!isPublicKey(parsed.publicKey) || typeof parsed.privateKey !== 'string') return null;
    return { publicKey: parsed.publicKey, privateKey: fromBase64(parsed.privateKey) };
  } catch {
    return null;
  }
}
