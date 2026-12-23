// SPDX-License-Identifier: AGPL-3.0-or-later
// Main-process bridge for Encrypted Channel Huddles (signaling, presence, auto-recap notes)
// and End-to-End Encrypted Channel File Attachments (AES-256-GCM with per-channel HKDF keys,
// random 12-byte IV prepended to ciphertext + 16-byte GCM auth tag, opaque cloud upload,
// and offline-safe local encrypted fallback).

import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { channelDateWords, slugifyChannelName } from '../../shared/team-channels';
import {
  isImageMime,
  MAX_CHANNEL_ATTACHMENT_BYTES,
  mergeHuddleEvent,
  normalizeImageMime,
  type ActiveHuddle,
  type ChannelAttachmentDownloadResult,
  type ChannelAttachmentMeta,
  type ChannelAttachmentSaveResult,
  type HuddleLiveEvent,
  type HuddleParticipant,
  type HuddleSignalType,
} from '../../shared/team-huddles';
import { hkdf, KEY_BYTES, NONCE_BYTES, sha256hex, SyncCryptoError, TAG_BYTES, Tampered } from '../sync/crypto';
import { ringKey } from '../sync/team-keys';
import type { ChannelCryptoMaterial } from './channels';

const enc = encodeURIComponent;
const ATTACHMENT_OVERHEAD = NONCE_BYTES + TAG_BYTES;

/** Derives a dedicated 32-byte AES-256-GCM key for channel file attachments from the team vault key. */
export function deriveChannelAttachmentKey(vaultKey: Buffer, vaultId: string): Buffer {
  return hkdf(vaultKey, vaultId, 'ironleaf-sync/team-channel-attachment/v1');
}

/** Builds domain-separated AAD binding an encrypted attachment to its team, channel, and key epoch. */
export function attachmentAad(teamId: string, channelId: string, epoch: number): string {
  return `ironleaf-sync/team-channel-attachment/v1|${teamId}|${channelId}|${epoch}`;
}

/** Encrypts raw attachment bytes with AES-256-GCM, returning `iv(12) || ciphertext || authTag(16)`. */
export function encryptAttachmentBytes(
  key: Buffer,
  plain: Uint8Array,
  aad: string,
  iv: Buffer = randomBytes(NONCE_BYTES),
): Buffer {
  if (key.length !== KEY_BYTES || iv.length !== NONCE_BYTES) {
    throw new SyncCryptoError('Bad attachment key or IV length.');
  }
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const ct = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([iv, ct, cipher.getAuthTag()]);
}

/** Decrypts an AES-256-GCM attachment blob (`iv(12) || ciphertext || authTag(16)`), rejecting any tampering. */
export function decryptAttachmentBytes(key: Buffer, encrypted: Uint8Array, aad: string): Buffer {
  if (key.length !== KEY_BYTES) throw new SyncCryptoError('Bad attachment key length.');
  const buf = Buffer.from(encrypted.buffer, encrypted.byteOffset, encrypted.byteLength);
  if (buf.length < ATTACHMENT_OVERHEAD) throw new Tampered('channel attachment');
  const iv = buf.subarray(0, NONCE_BYTES);
  const tag = buf.subarray(buf.length - TAG_BYTES);
  const ct = buf.subarray(NONCE_BYTES, buf.length - TAG_BYTES);
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(Buffer.from(aad, 'utf8'));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]);
  } catch {
    throw new Tampered('channel attachment');
  }
}

/** Seals an attachment payload using the team ring's current epoch key. */
export function sealChannelAttachment(
  crypto: ChannelCryptoMaterial,
  teamId: string,
  channelId: string,
  plain: Uint8Array,
  iv?: Buffer,
): { encrypted: Buffer; keyEpoch: number; sha256: string; sizeBytes: number } {
  const keyEpoch = crypto.ring.epoch;
  const key = deriveChannelAttachmentKey(ringKey(crypto.ring, keyEpoch), crypto.vaultId);
  const encrypted = encryptAttachmentBytes(key, plain, attachmentAad(teamId, channelId, keyEpoch), iv);
  return {
    encrypted,
    keyEpoch,
    sha256: sha256hex(plain),
    sizeBytes: plain.byteLength,
  };
}

/** Opens an encrypted attachment blob across the target epoch or any epoch held in the TeamKeyRing. */
export function openChannelAttachment(
  crypto: ChannelCryptoMaterial,
  teamId: string,
  channelId: string,
  encrypted: Uint8Array,
  keyEpoch?: number | null,
): Buffer {
  const epochs = [
    ...(typeof keyEpoch === 'number' && Number.isInteger(keyEpoch) && keyEpoch >= 1 ? [keyEpoch] : []),
    ...Object.keys(crypto.ring.keys)
      .map(Number)
      .filter((e) => Number.isInteger(e) && e >= 1 && e !== keyEpoch)
      .sort((a, b) => b - a),
  ];
  for (const ep of epochs) {
    const key = deriveChannelAttachmentKey(ringKey(crypto.ring, ep), crypto.vaultId);
    try {
      return decryptAttachmentBytes(key, encrypted, attachmentAad(teamId, channelId, ep));
    } catch {
      // Try earlier key epoch.
    }
  }
  throw new Tampered('channel attachment');
}

export interface HuddleCloudApi {
  listHuddles(teamId: string): Promise<ActiveHuddle[]>;
  joinHuddle(
    teamId: string,
    channelId: string,
    opts?: { muted?: boolean; screenSharing?: boolean },
  ): Promise<ActiveHuddle | { huddle?: ActiveHuddle }>;
  leaveHuddle(teamId: string, channelId: string): Promise<void>;
  updateHuddleState(
    teamId: string,
    channelId: string,
    state: { muted?: boolean; screenSharing?: boolean; speaking?: boolean },
  ): Promise<ActiveHuddle | { huddle?: ActiveHuddle } | void>;
  uploadAttachment(
    teamId: string,
    channelId: string,
    body: { ciphertext: string; keyEpoch: number; sizeBytes: number },
  ): Promise<{ id?: string; attachmentId?: string }>;
  downloadAttachment(
    teamId: string,
    channelId: string,
    attachmentId: string,
  ): Promise<{ bytes: Buffer; keyEpoch?: number }>;
}

export interface TeamHuddlesDeps {
  vaultRoot: () => string | null;
  /** Optional active team space folder (relative to vaultRoot) for a teamId. */
  spaceFolder?: (teamId?: string) => string | null;
  /** Current active teamId when signed into a Team, or null offline. */
  currentTeamId?: () => string | null;
  /** Current user's display name and account id. */
  me?: () => { id: string; name: string };
  /** Resolves the team space's TeamKeyRing for end-to-end encryption. */
  teamCrypto?: (teamId: string) => Promise<ChannelCryptoMaterial | null>;
  /** Relays outbound WebRTC signaling frames via TeamEventsClient. */
  sendSignal?: (
    teamId: string,
    payload: { channelId: string; toUserId: string; signalType: HuddleSignalType; payload: unknown },
  ) => boolean;
  /** Optional cloud client; created via HTTP helper when apiBase/token are supplied. */
  cloud?: HuddleCloudApi | null;
  apiBase?: () => string;
  token?: () => Promise<string | null>;
  fetchFn?: typeof fetch;
  /** Safe vault note writer (indexed, guarded). */
  writeNote: (rel: string, content: string) => Promise<void>;
  /** Optional check whether a vault-relative note exists (for collision-free meeting note naming). */
  noteExists?: (rel: string) => Promise<boolean>;
  /** Optional native save-file dialog picker (returns absolute file path or null when cancelled). */
  pickSavePath?: (defaultFileName: string) => Promise<string | null>;
  /** Optional OS shell opener for saved attachments. */
  openSavedFile?: (absPath: string) => Promise<void>;
  /** Emits live huddle events (`huddle.joined`, `huddle.left`, `huddle.state`, `huddle.signal`) to renderer windows. */
  onHuddleEvent?: (event: HuddleLiveEvent) => void;
  now?: () => number;
}

function normalizeParticipant(raw: unknown): HuddleParticipant | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const accountId =
    typeof o.accountId === 'string' && o.accountId.trim()
      ? o.accountId.trim()
      : typeof o.userId === 'string' && o.userId.trim()
        ? o.userId.trim()
        : '';
  if (!accountId) return null;
  return {
    accountId,
    name: typeof o.name === 'string' && o.name.trim() ? o.name.trim() : 'Teammate',
    muted: Boolean(o.muted),
    screenSharing: Boolean(o.screenSharing),
    ...(typeof o.speaking === 'boolean' ? { speaking: o.speaking } : {}),
    joinedAt: typeof o.joinedAt === 'string' && o.joinedAt ? o.joinedAt : new Date().toISOString(),
  };
}

function normalizeActiveHuddle(raw: unknown, fallbackTeamId: string): ActiveHuddle | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const channelId = typeof o.channelId === 'string' ? o.channelId.trim() : '';
  if (!channelId) return null;
  const teamId = typeof o.teamId === 'string' && o.teamId.trim() ? o.teamId.trim() : fallbackTeamId;
  const participants = Array.isArray(o.participants)
    ? o.participants.map(normalizeParticipant).filter((p): p is HuddleParticipant => p !== null)
    : [];
  return {
    teamId,
    channelId,
    startedAt: typeof o.startedAt === 'string' && o.startedAt ? o.startedAt : new Date().toISOString(),
    participants,
  };
}

/** HTTP adapter for Ironleaf Cloud huddle and opaque encrypted attachment routes. */
export function httpHuddleCloudApi(
  base: () => string,
  token: () => Promise<string | null>,
  fetchFn: typeof fetch = fetch,
): HuddleCloudApi {
  async function callJson<T>(method: string, route: string, body?: unknown): Promise<T> {
    const bearer = await token();
    if (!bearer) throw new Error('signed_out');
    const res = await fetchFn(`${base().replace(/\/$/, '')}${route}`, {
      method,
      headers: {
        authorization: `Bearer ${bearer}`,
        accept: 'application/json',
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`cloud_${res.status}`);
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  return {
    async listHuddles(teamId) {
      const res = await callJson<{ huddles?: unknown[] } | unknown[]>('GET', `/teams/${enc(teamId)}/huddles`);
      const list = Array.isArray(res) ? res : Array.isArray(res?.huddles) ? res.huddles : [];
      return list
        .map((row) => normalizeActiveHuddle(row, teamId))
        .filter((h): h is ActiveHuddle => h !== null && h.participants.length > 0);
    },
    async joinHuddle(teamId, channelId, opts) {
      return callJson<ActiveHuddle | { huddle?: ActiveHuddle }>(
        'POST',
        `/teams/${enc(teamId)}/channels/${enc(channelId)}/huddle/join`,
        {
          muted: Boolean(opts?.muted),
          screenSharing: Boolean(opts?.screenSharing),
        },
      );
    },
    async leaveHuddle(teamId, channelId) {
      await callJson<void>('POST', `/teams/${enc(teamId)}/channels/${enc(channelId)}/huddle/leave`, {});
    },
    async updateHuddleState(teamId, channelId, state) {
      const wire: Record<string, boolean> = {};
      if (typeof state.muted === 'boolean') wire.muted = state.muted;
      if (typeof state.screenSharing === 'boolean') wire.screenSharing = state.screenSharing;
      if (typeof state.speaking === 'boolean') wire.speaking = state.speaking;
      return callJson<ActiveHuddle | { huddle?: ActiveHuddle } | void>(
        'PATCH',
        `/teams/${enc(teamId)}/channels/${enc(channelId)}/huddle/state`,
        wire,
      );
    },
    async uploadAttachment(teamId, channelId, body) {
      // Strictly opaque ciphertext upload: NEVER sends filename or MIME type to the server.
      return callJson<{ id?: string; attachmentId?: string }>(
        'POST',
        `/teams/${enc(teamId)}/channels/${enc(channelId)}/attachments`,
        {
          ciphertext: body.ciphertext,
          keyEpoch: body.keyEpoch,
          sizeBytes: body.sizeBytes,
        },
      );
    },
    async downloadAttachment(teamId, channelId, attachmentId) {
      const bearer = await token();
      if (!bearer) throw new Error('signed_out');
      const res = await fetchFn(
        `${base().replace(/\/$/, '')}/teams/${enc(teamId)}/channels/${enc(channelId)}/attachments/${enc(attachmentId)}`,
        {
          method: 'GET',
          headers: {
            authorization: `Bearer ${bearer}`,
            accept: 'application/octet-stream, application/json',
          },
          signal: AbortSignal.timeout(30_000),
        },
      );
      if (!res.ok) throw new Error(`cloud_${res.status}`);
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('application/json')) {
        const parsed = (await res.json()) as { ciphertext?: string; keyEpoch?: number };
        if (typeof parsed?.ciphertext !== 'string' || !parsed.ciphertext) {
          throw new Error('Encrypted attachment payload was empty.');
        }
        return {
          bytes: Buffer.from(parsed.ciphertext, 'base64'),
          ...(typeof parsed.keyEpoch === 'number' ? { keyEpoch: parsed.keyEpoch } : {}),
        };
      }
      const epochHeader = Number(res.headers.get('x-ironleaf-key-epoch') ?? '');
      const buf = Buffer.from(await res.arrayBuffer());
      return {
        bytes: buf,
        ...(Number.isInteger(epochHeader) && epochHeader >= 1 ? { keyEpoch: epochHeader } : {}),
      };
    },
  };
}

function sanitizeFileName(raw: string, fallback = 'attachment'): string {
  const base = path
    .basename(String(raw ?? '').replace(/\\/g, '/'))
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
  if (!base || base === '.' || base === '..') return fallback;
  return base;
}

function sanitizeAttachmentId(raw: string): string {
  const clean = String(raw ?? '').trim().replace(/[^A-Za-z0-9._-]/g, '');
  if (!clean || clean === '.' || clean === '..') throw new Error('Invalid attachment identifier.');
  return clean.slice(0, 128);
}

export class TeamHuddlesService {
  private readonly cloud: HuddleCloudApi | null;
  private readonly huddlesByTeam = new Map<string, ActiveHuddle[]>();

  constructor(private readonly d: TeamHuddlesDeps) {
    this.cloud =
      d.cloud !== undefined
        ? d.cloud
        : d.apiBase && d.token
          ? httpHuddleCloudApi(d.apiBase, d.token, d.fetchFn)
          : null;
  }

  private now(): number {
    return this.d.now?.() ?? Date.now();
  }

  private activeTeamId(override?: string): string {
    const explicit = typeof override === 'string' && override.trim() ? override.trim() : '';
    if (explicit) return explicit;
    return this.d.currentTeamId?.() ?? 'local';
  }

  private me(): { id: string; name: string } {
    const info = this.d.me?.();
    return {
      id: info?.id?.trim() || 'local-user',
      name: info?.name?.trim() || 'You',
    };
  }

  private normalizedSpaceFolder(teamId?: string): string | null {
    const space = this.d.spaceFolder?.(teamId);
    if (!space) return null;
    const normalized = space.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    if (!normalized || normalized.split('/').includes('..')) return null;
    return normalized;
  }

  private attachmentsCacheDir(teamId: string): string | null {
    const root = this.d.vaultRoot();
    if (!root) return null;
    const space = this.normalizedSpaceFolder(teamId);
    if (space) return path.join(root, ...space.split('/'), '.channels', '.attachments');
    return path.join(root, '.neuralvault', 'channels', '.attachments');
  }

  private async ensureLocalFallbackCrypto(teamId: string): Promise<ChannelCryptoMaterial | null> {
    const dir = this.attachmentsCacheDir(teamId);
    if (!dir) return null;
    const keyFile = path.join(dir, '.local-key.json');
    try {
      const existing = JSON.parse(await fsp.readFile(keyFile, 'utf8')) as ChannelCryptoMaterial;
      if (existing?.vaultId && existing?.ring?.keys?.['1']) return existing;
    } catch {
      // Generate a per-vault local fallback key ring on first offline attachment use.
    }
    await fsp.mkdir(dir, { recursive: true });
    const material: ChannelCryptoMaterial = {
      vaultId: `local-${slugifyChannelName(teamId)}`,
      ring: { v: 1, epoch: 1, keys: { '1': randomBytes(KEY_BYTES).toString('base64') } },
    };
    await fsp.writeFile(keyFile, JSON.stringify(material), { encoding: 'utf8', mode: 0o600 });
    return material;
  }

  private async resolveAttachmentCrypto(teamId: string): Promise<ChannelCryptoMaterial> {
    if (teamId !== 'local') {
      const teamMaterial = await this.d.teamCrypto?.(teamId).catch(() => null);
      if (teamMaterial) return teamMaterial;
    }
    const localMaterial = await this.ensureLocalFallbackCrypto(teamId);
    if (localMaterial) return localMaterial;
    throw new Error('Open a vault or unlock your team encryption key before sharing files.');
  }

  /** Ingests a live WebSocket huddle event, updating local huddle snapshots and forwarding to listeners. */
  ingestLiveHuddleEvent(event: HuddleLiveEvent): HuddleLiveEvent {
    const current = this.huddlesByTeam.get(event.teamId) ?? [];
    const next = mergeHuddleEvent(current, event);
    this.huddlesByTeam.set(event.teamId, next);
    this.d.onHuddleEvent?.(event);
    return event;
  }

  async listHuddles(teamIdArg?: string): Promise<ActiveHuddle[]> {
    const teamId = this.activeTeamId(teamIdArg);
    if (this.cloud && teamId !== 'local') {
      try {
        const remote = await this.cloud.listHuddles(teamId);
        this.huddlesByTeam.set(teamId, remote);
        return remote;
      } catch {
        // Offline or cloud endpoint unavailable: fall back to cached local huddle state.
      }
    }
    return [...(this.huddlesByTeam.get(teamId) ?? [])];
  }

  async joinHuddle(
    teamIdArg: string | undefined,
    channelId: string,
    opts: { muted?: boolean; screenSharing?: boolean } = {},
  ): Promise<ActiveHuddle> {
    const teamId = this.activeTeamId(teamIdArg);
    const cleanChannel = channelId.trim();
    if (!cleanChannel) throw new Error('Choose a channel first.');
    const me = this.me();
    const nowIso = new Date(this.now()).toISOString();

    let huddle: ActiveHuddle | null = null;
    if (this.cloud && teamId !== 'local') {
      try {
        const res = await this.cloud.joinHuddle(teamId, cleanChannel, opts);
        const raw = res && typeof res === 'object' && 'huddle' in res ? res.huddle : res;
        huddle = normalizeActiveHuddle(raw, teamId);
      } catch {
        // Graceful offline/local huddle fallback.
      }
    }

    const joinedParticipant: HuddleParticipant = {
      accountId: me.id,
      name: me.name,
      muted: Boolean(opts.muted),
      screenSharing: Boolean(opts.screenSharing),
      joinedAt: nowIso,
    };

    const evt: HuddleLiveEvent = {
      type: 'huddle.joined',
      teamId,
      channelId: cleanChannel,
      participant: joinedParticipant,
      startedAt: huddle?.startedAt || nowIso,
    };

    if (huddle) {
      const existing = this.huddlesByTeam.get(teamId) ?? [];
      const merged = [
        ...existing.filter((h) => h.channelId !== cleanChannel),
        huddle.participants.some((p) => p.accountId === me.id)
          ? huddle
          : { ...huddle, participants: [...huddle.participants, joinedParticipant] },
      ];
      this.huddlesByTeam.set(teamId, merged);
      this.d.onHuddleEvent?.(evt);
      return merged.find((h) => h.channelId === cleanChannel)!;
    }

    this.ingestLiveHuddleEvent(evt);
    return (
      (this.huddlesByTeam.get(teamId) ?? []).find((h) => h.channelId === cleanChannel) ?? {
        teamId,
        channelId: cleanChannel,
        startedAt: nowIso,
        participants: [joinedParticipant],
      }
    );
  }

  async leaveHuddle(teamIdArg: string | undefined, channelId: string): Promise<{ ok: boolean }> {
    const teamId = this.activeTeamId(teamIdArg);
    const cleanChannel = channelId.trim();
    if (!cleanChannel) return { ok: true };
    const me = this.me();

    if (this.cloud && teamId !== 'local') {
      await this.cloud.leaveHuddle(teamId, cleanChannel).catch(() => undefined);
    }

    this.ingestLiveHuddleEvent({
      type: 'huddle.left',
      teamId,
      channelId: cleanChannel,
      accountId: me.id,
    });
    return { ok: true };
  }

  async updateHuddleState(
    teamIdArg: string | undefined,
    channelId: string,
    state: { muted?: boolean; screenSharing?: boolean; speaking?: boolean },
  ): Promise<{ ok: boolean }> {
    const teamId = this.activeTeamId(teamIdArg);
    const cleanChannel = channelId.trim();
    if (!cleanChannel) return { ok: false };
    const me = this.me();

    if (this.cloud && teamId !== 'local') {
      await this.cloud.updateHuddleState(teamId, cleanChannel, state).catch(() => undefined);
    }

    this.ingestLiveHuddleEvent({
      type: 'huddle.state',
      teamId,
      channelId: cleanChannel,
      accountId: me.id,
      ...(typeof state.muted === 'boolean' ? { muted: state.muted } : {}),
      ...(typeof state.screenSharing === 'boolean' ? { screenSharing: state.screenSharing } : {}),
      ...(typeof state.speaking === 'boolean' ? { speaking: state.speaking } : {}),
    });
    return { ok: true };
  }

  sendHuddleSignal(
    teamIdArg: string | undefined,
    channelId: string,
    toUserId: string,
    signalType: HuddleSignalType,
    payload: unknown,
  ): { sent: boolean } {
    const teamId = this.activeTeamId(teamIdArg);
    const cleanChannel = channelId.trim();
    const cleanTo = toUserId.trim();
    if (!cleanChannel || !cleanTo || !this.d.sendSignal) return { sent: false };
    const sent = this.d.sendSignal(teamId, {
      channelId: cleanChannel,
      toUserId: cleanTo,
      signalType,
      payload,
    });
    return { sent };
  }

  /** Saves a plain Markdown huddle meeting recap note into the Team Space's `Meetings/` folder (or vault `Meetings/` fallback). */
  async saveHuddleRecap(
    teamIdArg: string | undefined,
    channelName: string,
    noteMarkdown: string,
  ): Promise<{ path: string }> {
    const teamId = this.activeTeamId(teamIdArg);
    const body = String(noteMarkdown ?? '').trim();
    if (!body) throw new Error('The huddle note is empty.');

    const space = this.normalizedSpaceFolder(teamId);
    const folder = space ? `${space}/Meetings` : 'Meetings';
    const slug = slugifyChannelName(channelName || 'general');
    const dateWords = channelDateWords(this.now());
    const baseName = sanitizeFileName(`Huddle ${slug} ${dateWords}`, 'Huddle note');

    const exists = async (rel: string): Promise<boolean> => {
      if (this.d.noteExists) return this.d.noteExists(rel);
      const root = this.d.vaultRoot();
      if (!root) return false;
      try {
        await fsp.access(path.join(root, ...rel.split('/')));
        return true;
      } catch {
        return false;
      }
    };

    let relPath = `${folder}/${baseName}.md`;
    for (let n = 2; n <= 99; n++) {
      if (!(await exists(relPath))) break;
      relPath = `${folder}/${baseName} (${n}).md`;
    }

    await this.d.writeNote(relPath, `${body}\n`);
    return { path: relPath };
  }

  /** Encrypts raw file bytes client-side with the channel AES-256-GCM key and uploads opaque ciphertext. */
  async uploadAttachment(
    teamIdArg: string | undefined,
    channelId: string,
    input: { fileName: string; mime: string; bytesBase64: string },
  ): Promise<ChannelAttachmentMeta> {
    const teamId = this.activeTeamId(teamIdArg);
    const cleanChannel = channelId.trim();
    if (!cleanChannel) throw new Error('Choose a channel first.');
    const name = sanitizeFileName(input.fileName, 'file');
    const mime = String(input.mime || 'application/octet-stream').trim().slice(0, 140) || 'application/octet-stream';
    const plain = Buffer.from(String(input.bytesBase64 ?? '').trim(), 'base64');
    if (plain.byteLength === 0) throw new Error('That file is empty.');
    if (plain.byteLength > MAX_CHANNEL_ATTACHMENT_BYTES) {
      throw new Error('Files shared in channels can be up to 25 MB.');
    }

    const crypto = await this.resolveAttachmentCrypto(teamId);
    const sealed = sealChannelAttachment(crypto, teamId, cleanChannel, plain);

    let attachmentId = `att-${randomUUID()}`;
    if (this.cloud && teamId !== 'local') {
      try {
        const res = await this.cloud.uploadAttachment(teamId, cleanChannel, {
          ciphertext: sealed.encrypted.toString('base64'),
          keyEpoch: sealed.keyEpoch,
          sizeBytes: sealed.encrypted.byteLength,
        });
        const remoteId = res?.attachmentId || res?.id;
        if (typeof remoteId === 'string' && remoteId.trim()) {
          attachmentId = sanitizeAttachmentId(remoteId);
        }
      } catch {
        // Offline or cloud attachment endpoint unavailable: store encrypted locally so sharing stays resilient.
      }
    }

    const cacheDir = this.attachmentsCacheDir(teamId);
    if (cacheDir) {
      await fsp.mkdir(cacheDir, { recursive: true });
      const blobFile = path.join(cacheDir, `${sanitizeAttachmentId(attachmentId)}.enc`);
      const metaFile = path.join(cacheDir, `${sanitizeAttachmentId(attachmentId)}.epoch`);
      await fsp.writeFile(blobFile, sealed.encrypted);
      await fsp.writeFile(metaFile, String(sealed.keyEpoch), 'utf8');
    }

    return {
      id: attachmentId,
      name,
      mime,
      sizeBytes: sealed.sizeBytes,
      sha256: sealed.sha256,
      isImage: isImageMime(mime, name),
      keyEpoch: sealed.keyEpoch,
    };
  }

  /** Downloads and locally decrypts an encrypted channel attachment using the channel's AES-256-GCM key. */
  async downloadAttachment(
    teamIdArg: string | undefined,
    channelId: string,
    attachmentId: string,
    meta: { name: string; mime: string; keyEpoch?: number },
  ): Promise<ChannelAttachmentDownloadResult> {
    const teamId = this.activeTeamId(teamIdArg);
    const cleanChannel = channelId.trim();
    const safeId = sanitizeAttachmentId(attachmentId);
    const name = sanitizeFileName(meta.name, 'file');
    const mime = String(meta.mime || 'application/octet-stream').trim().slice(0, 140) || 'application/octet-stream';

    let encryptedBytes: Buffer | null = null;
    let keyEpoch = meta.keyEpoch;

    const cacheDir = this.attachmentsCacheDir(teamId);
    if (cacheDir) {
      const localBlob = path.join(cacheDir, `${safeId}.enc`);
      const localEpoch = path.join(cacheDir, `${safeId}.epoch`);
      try {
        encryptedBytes = await fsp.readFile(localBlob);
        if (!keyEpoch) {
          const ep = Number((await fsp.readFile(localEpoch, 'utf8').catch(() => '')).trim());
          if (Number.isInteger(ep) && ep >= 1) keyEpoch = ep;
        }
      } catch {
        encryptedBytes = null;
      }
    }

    if (!encryptedBytes && this.cloud && teamId !== 'local') {
      const remote = await this.cloud.downloadAttachment(teamId, cleanChannel, safeId);
      encryptedBytes = remote.bytes;
      if (remote.keyEpoch) keyEpoch = remote.keyEpoch;
      if (cacheDir && encryptedBytes.byteLength > 0) {
        await fsp.mkdir(cacheDir, { recursive: true });
        await fsp.writeFile(path.join(cacheDir, `${safeId}.enc`), encryptedBytes).catch(() => undefined);
      }
    }

    if (!encryptedBytes) {
      throw new Error('That encrypted file is not available right now.');
    }

    const crypto = await this.resolveAttachmentCrypto(teamId);
    const plain = openChannelAttachment(crypto, teamId, cleanChannel, encryptedBytes, keyEpoch);
    const bytesBase64 = plain.toString('base64');
    const safeImageMime = normalizeImageMime(mime, name);

    return {
      attachmentId: safeId,
      name,
      mime,
      sizeBytes: plain.byteLength,
      sha256: sha256hex(plain),
      bytesBase64,
      ...(safeImageMime ? { dataUrl: `data:${safeImageMime};base64,${bytesBase64}` } : {}),
    };
  }

  /** Decrypts a channel attachment and writes it cleanly to disk (optionally opening it with the OS default app). */
  async saveAttachmentToDisk(
    teamIdArg: string | undefined,
    channelId: string,
    attachmentId: string,
    opts: { name: string; mime: string; keyEpoch?: number; openAfterSave?: boolean },
  ): Promise<ChannelAttachmentSaveResult> {
    const teamId = this.activeTeamId(teamIdArg);
    const downloaded = await this.downloadAttachment(teamId, channelId, attachmentId, {
      name: opts.name,
      mime: opts.mime,
      keyEpoch: opts.keyEpoch,
    });
    const plain = Buffer.from(downloaded.bytesBase64, 'base64');
    const safeName = sanitizeFileName(downloaded.name, 'attachment');

    let targetAbs: string | null = null;
    let relativePath: string | undefined;

    if (!opts.openAfterSave && this.d.pickSavePath) {
      targetAbs = await this.d.pickSavePath(safeName);
      if (!targetAbs) {
        return { attachmentId: downloaded.attachmentId, savedPath: '', opened: false };
      }
    }

    if (!targetAbs) {
      const root = this.d.vaultRoot();
      if (!root) throw new Error('Open a vault folder before saving files.');
      const space = this.normalizedSpaceFolder(teamId);
      const folderRel = space ? `${space}/Attachments` : 'Attachments';
      const folderAbs = path.join(root, ...folderRel.split('/'));
      await fsp.mkdir(folderAbs, { recursive: true });

      const ext = path.extname(safeName);
      const stem = ext ? safeName.slice(0, -ext.length) : safeName;
      let candidate = safeName;
      for (let n = 2; n <= 99; n++) {
        try {
          await fsp.access(path.join(folderAbs, candidate));
          candidate = `${stem} (${n})${ext}`;
        } catch {
          break;
        }
      }
      targetAbs = path.join(folderAbs, candidate);
      relativePath = `${folderRel}/${candidate}`;
    }

    await fsp.mkdir(path.dirname(targetAbs), { recursive: true });
    await fsp.writeFile(targetAbs, plain);

    let opened = false;
    if (opts.openAfterSave && this.d.openSavedFile) {
      await this.d.openSavedFile(targetAbs).catch(() => undefined);
      opened = true;
    }

    return {
      attachmentId: downloaded.attachmentId,
      savedPath: targetAbs,
      ...(relativePath ? { relativePath } : {}),
      opened,
    };
  }
}
