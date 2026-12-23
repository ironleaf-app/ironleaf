// SPDX-License-Identifier: AGPL-3.0-or-later
// E2EE Team Channels & threaded chat service.
// Works both offline/locally (plain Markdown logs under `<space>/.channels/<slug>.md` or
// `.neuralvault/channels/<slug>.md`) AND synced with Ironleaf Cloud (`/api/v1/teams/:id/channels`),
// sealing and opening message payloads with AES-256-GCM derived from the team space's TeamKeyRing.
// Every cloud request strictly matches Ironleaf Cloud's z.strictObject contracts (`nonce`, `ciphertext`,
// `keyEpoch`, `parentId`, `senderDeviceId`, `hasMentions`, `lastReadId`).

import { createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import {
  formatMeetingRecapCard,
  messageToDecisionLine,
  messageToTaskLine,
  parseChannelMarkdown,
  parseChannelTokens,
  serializeChannelMarkdown,
  slugifyChannelName,
  type ChannelMessage,
  type ChannelMessageKind,
  type TeamChannel,
  type TeamChannelLiveEvent,
} from '../../shared/team-channels';
import {
  embedAttachmentsInBody,
  extractAttachmentsFromBody,
  getMessageAttachments,
  sanitizeAttachmentMetaList,
  type ChannelAttachmentMeta,
  type ChannelMessageWithAttachments,
} from '../../shared/team-huddles';
import { readMeeting } from '../../shared/work-meetings';
import { hkdf, NONCE_BYTES, open, seal, SEAL_OVERHEAD, TAG_BYTES } from '../sync/crypto';
import { ringKey, type Ring } from '../sync/team-keys';

export interface ChannelCryptoMaterial {
  vaultId: string;
  ring: Ring;
}

export interface CloudChannelRow {
  id: string;
  teamId?: string;
  vaultId?: string | null;
  slug?: string;
  name: string;
  topic?: string;
  kind?: 'channel' | 'dm';
  keyEpoch?: number;
  unreadCount?: number;
  unread?: number;
  lastReadId?: number;
  lastMessageId?: number;
  lastMessageAt?: number;
  archivedAt?: string | null;
  createdAt?: string | number;
}

export interface CloudChannelMessageRow {
  id: number | string;
  channelId: string;
  teamId?: string;
  parentId?: number | string | null;
  senderAccountId?: string;
  senderDeviceId?: string | null;
  sender?: {
    accountId: string;
    name: string | null;
    email: string | null;
  };
  /** Legacy fields tolerated when reading older tests/mocks. */
  authorId?: string;
  authorName?: string | null;
  body?: string | null;
  keyEpoch?: number | null;
  epoch?: number | null;
  nonce?: string | null;
  ciphertext?: string | null;
  hasMentions?: boolean;
  replyCount?: number;
  editedAt?: string | number | null;
  deletedAt?: string | number | null;
  createdAt: number | string;
  reactions?: Record<string, string[]>;
  pinned?: boolean;
  kind?: ChannelMessageKind;
  meetingPath?: string;
}

/** Exact ironleaf-cloud `PostMessageBody = z.strictObject` wire contract. */
export interface CloudChannelMessageIn {
  nonce: string;
  ciphertext: string;
  keyEpoch?: number;
  parentId?: number | null;
  senderDeviceId?: string | null;
  hasMentions?: boolean;
}

/** Exact ironleaf-cloud `EditMessageBody = z.strictObject` wire contract. */
export interface CloudChannelMessageEditIn {
  nonce: string;
  ciphertext: string;
  keyEpoch?: number;
  hasMentions?: boolean;
}

export interface ChannelCloudApi {
  listChannels(teamId: string): Promise<CloudChannelRow[]>;
  createChannel(
    teamId: string,
    body: { name: string; slug?: string; topic?: string; kind?: 'channel' | 'dm'; vaultId?: string | null; keyEpoch?: number },
  ): Promise<CloudChannelRow>;
  listMessages(
    teamId: string,
    channelId: string,
    opts?: { parentId?: number; before?: number; after?: number; limit?: number },
  ): Promise<CloudChannelMessageRow[]>;
  postMessage(teamId: string, channelId: string, body: CloudChannelMessageIn): Promise<CloudChannelMessageRow>;
  editMessage?(teamId: string, channelId: string, messageId: number, body: CloudChannelMessageEditIn): Promise<CloudChannelMessageRow>;
  deleteMessage?(teamId: string, channelId: string, messageId: number): Promise<void>;
  markRead?(teamId: string, channelId: string, lastReadId: number): Promise<{ channelId: string; lastReadId: number; updatedAt?: string } | void>;
  toggleReaction?(teamId: string, channelId: string, messageId: number, emoji: string): Promise<{ reactions?: Record<string, string[]> } | void>;
  togglePin?(teamId: string, channelId: string, messageId: number): Promise<{ pinned?: boolean } | void>;
}

export interface TeamChannelsDeps {
  vaultRoot: () => string | null;
  /** Optional active team space folder (relative to vaultRoot) for a teamId. */
  spaceFolder?: (teamId?: string) => string | null;
  /** Current active teamId when signed into a Team, or null/undefined offline. */
  currentTeamId?: () => string | null;
  /** Current user's display name and account id. */
  me?: () => { id: string; name: string };
  /** Current registered device UUID (sent as `senderDeviceId` on cloud message posts when present). */
  deviceId?: () => string | undefined;
  /** Resolves the team space's TeamKeyRing for end-to-end encryption of channel payloads. */
  teamCrypto?: (teamId: string) => Promise<ChannelCryptoMaterial | null>;
  /** Optional cloud client; created via HTTP helper when apiBase/token are supplied. */
  cloud?: ChannelCloudApi | null;
  apiBase?: () => string;
  token?: () => Promise<string | null>;
  fetchFn?: typeof fetch;
  /** Safe vault note readers/writers (indexed, guarded, undo-capable). */
  readNote: (rel: string) => Promise<string | null>;
  writeNote: (rel: string, content: string) => Promise<void>;
  /** Optional notify callback when unread counts or messages change. */
  onChanged?: () => void;
  /** Optional callback emitting live channel events to renderer windows. */
  onEvent?: (event: TeamChannelLiveEvent) => void;
  now?: () => number;
}

interface SealedPayload {
  v: 1;
  body: string;
  kind?: ChannelMessageKind;
  meetingPath?: string;
  attachments?: ChannelAttachmentMeta[];
}

interface ReadStateFile {
  readAt: Record<string, number>;
  lastReadId: Record<string, number>;
}

const enc = encodeURIComponent;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parsePositiveInt(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 1) return raw;
  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) {
    const n = Number(raw.trim());
    if (Number.isSafeInteger(n) && n >= 1) return n;
  }
  return null;
}

function parseTimestampMs(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    const ms = Date.parse(raw);
    if (Number.isFinite(ms)) return ms;
  }
  return null;
}

function decodeBase64Any(raw: string): Buffer {
  const trimmed = raw.trim();
  if (/[-_]/.test(trimmed) && !/[+/]/.test(trimmed)) {
    return Buffer.from(trimmed, 'base64url');
  }
  return Buffer.from(trimmed, 'base64');
}

function channelKey(vk: Buffer, vaultId: string): Buffer {
  return hkdf(vk, vaultId, 'ironleaf-sync/team-channel/v1');
}

function channelAad(teamId: string, channelId: string, epoch: number): string {
  return `ironleaf-sync/team-channel/v1|${teamId}|${channelId}|${epoch}`;
}

function textHasMentions(body: string): boolean {
  return parseChannelTokens(body).some((t) => t.kind === 'mention');
}

/** Encrypts a channel message payload using the team ring's current epoch key (AES-256-GCM)
 *  and returns the exact `{ nonce, ciphertext, keyEpoch }` fields required by ironleaf-cloud. */
export function sealChannelPayload(
  crypto: ChannelCryptoMaterial,
  teamId: string,
  channelId: string,
  payload: Omit<SealedPayload, 'v'>,
): { nonce: string; ciphertext: string; keyEpoch: number } {
  const keyEpoch = crypto.ring.epoch;
  const key = channelKey(ringKey(crypto.ring, keyEpoch), crypto.vaultId);
  const raw = Buffer.from(JSON.stringify({ v: 1, ...payload } satisfies SealedPayload), 'utf8');
  const nonceBuf = randomBytes(NONCE_BYTES);
  const sealed = seal(key, raw, channelAad(teamId, channelId, keyEpoch), nonceBuf);
  return {
    nonce: nonceBuf.toString('base64url'),
    ciphertext: sealed.toString('base64url'),
    keyEpoch,
  };
}

/** Decrypts a channel message payload across the target epoch or any epoch held in the TeamKeyRing.
 *  Supports both the versioned Ironleaf envelope (`seal()`) and raw AES-256-GCM `(nonce, ct||tag)` payloads. */
export function openChannelPayload(
  crypto: ChannelCryptoMaterial,
  teamId: string,
  channelId: string,
  ciphertext: string,
  keyEpoch?: number | null,
  nonce?: string | null,
): SealedPayload | null {
  if (!ciphertext) return null;
  let bytes: Buffer;
  try {
    bytes = decodeBase64Any(ciphertext);
  } catch {
    return null;
  }
  if (!bytes.length) return null;

  let nonceBuf: Buffer | null = null;
  if (typeof nonce === 'string' && nonce.trim()) {
    try {
      const decoded = decodeBase64Any(nonce);
      if (decoded.length === NONCE_BYTES) nonceBuf = decoded;
    } catch {
      nonceBuf = null;
    }
  }

  const epochs = [
    ...(typeof keyEpoch === 'number' && Number.isInteger(keyEpoch) && keyEpoch >= 1 ? [keyEpoch] : []),
    ...Object.keys(crypto.ring.keys)
      .map(Number)
      .filter((e) => Number.isInteger(e) && e >= 1 && e !== keyEpoch)
      .sort((a, b) => b - a),
  ];

  const parsePlain = (plain: string): SealedPayload | null => {
    try {
      const parsed = JSON.parse(plain) as Partial<SealedPayload>;
      if (parsed && typeof parsed.body === 'string') {
        const attachments = sanitizeAttachmentMetaList(parsed.attachments);
        return {
          v: 1,
          body: parsed.body,
          ...(parsed.kind ? { kind: parsed.kind } : {}),
          ...(parsed.meetingPath ? { meetingPath: parsed.meetingPath } : {}),
          ...(attachments ? { attachments } : {}),
        };
      }
    } catch {
      // Plain UTF-8 message fallback from non-JSON E2EE clients
      if (plain.length > 0) return { v: 1, body: plain };
    }
    return null;
  };

  for (const ep of epochs) {
    const key = channelKey(ringKey(crypto.ring, ep), crypto.vaultId);
    const aad = channelAad(teamId, channelId, ep);
    // 1. Ironleaf versioned envelope: 0x01 | nonce(12) | ct | tag(16)
    if (bytes.length >= SEAL_OVERHEAD && bytes[0] === 0x01) {
      try {
        const plain = open(key, bytes, aad, 'channel message').toString('utf8');
        const out = parsePlain(plain);
        if (out) return out;
      } catch {
        // Fall through to raw GCM attempt or earlier epoch key.
      }
    }
    // 2. Raw AES-256-GCM: separate 12-byte `nonce` + `ct || tag(16)`
    if (nonceBuf && bytes.length > TAG_BYTES) {
      try {
        const d = createDecipheriv('aes-256-gcm', key, nonceBuf);
        d.setAAD(Buffer.from(aad, 'utf8'));
        d.setAuthTag(bytes.subarray(bytes.length - TAG_BYTES));
        const plain = Buffer.concat([d.update(bytes.subarray(0, bytes.length - TAG_BYTES)), d.final()]).toString('utf8');
        const out = parsePlain(plain);
        if (out) return out;
      } catch {
        // Try earlier epoch key.
      }
    }
  }
  return null;
}

/** HTTP adapter for Ironleaf Cloud `/api/v1/teams/:id/channels` routes (100% strict schema compliant). */
export function httpChannelCloudApi(
  base: () => string,
  token: () => Promise<string | null>,
  fetchFn: typeof fetch = fetch,
): ChannelCloudApi {
  async function call<T>(method: string, route: string, body?: unknown): Promise<T> {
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
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`cloud_${res.status}`);
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  return {
    async listChannels(teamId) {
      const res = await call<{ channels?: CloudChannelRow[] }>('GET', `/teams/${enc(teamId)}/channels`);
      return Array.isArray(res?.channels) ? res.channels : [];
    },
    async createChannel(teamId, body) {
      const wire: Record<string, unknown> = { name: body.name };
      if (body.slug) wire.slug = body.slug;
      if (body.topic !== undefined) wire.topic = body.topic;
      if (body.kind) wire.kind = body.kind;
      if (body.vaultId !== undefined) wire.vaultId = body.vaultId;
      if (typeof body.keyEpoch === 'number' && Number.isInteger(body.keyEpoch) && body.keyEpoch >= 1) {
        wire.keyEpoch = body.keyEpoch;
      }
      const res = await call<{ channel?: CloudChannelRow } & Partial<CloudChannelRow>>(
        'POST',
        `/teams/${enc(teamId)}/channels`,
        wire,
      );
      if (res?.channel) return res.channel;
      return {
        id: res?.id ?? body.slug ?? slugifyChannelName(body.name),
        slug: res?.slug ?? body.slug,
        name: res?.name ?? body.name,
        topic: res?.topic ?? body.topic,
        keyEpoch: res?.keyEpoch ?? body.keyEpoch,
        vaultId: res?.vaultId ?? body.vaultId,
      };
    },
    async listMessages(teamId, channelId, opts) {
      const qs = new URLSearchParams();
      if (opts?.parentId !== undefined) qs.set('parentId', String(opts.parentId));
      if (opts?.before !== undefined) qs.set('before', String(opts.before));
      if (opts?.after !== undefined) qs.set('after', String(opts.after));
      if (opts?.limit !== undefined) qs.set('limit', String(opts.limit));
      const suffix = qs.size ? `?${qs.toString()}` : '';
      const res = await call<{ messages?: CloudChannelMessageRow[] }>(
        'GET',
        `/teams/${enc(teamId)}/channels/${enc(channelId)}/messages${suffix}`,
      );
      return Array.isArray(res?.messages) ? res.messages : [];
    },
    async postMessage(teamId, channelId, body) {
      // Strictly construct the exact ironleaf-cloud `PostMessageBody = z.strictObject` payload — NO extra keys!
      const wire: CloudChannelMessageIn = {
        nonce: body.nonce,
        ciphertext: body.ciphertext,
        ...(typeof body.keyEpoch === 'number' && Number.isInteger(body.keyEpoch) && body.keyEpoch >= 1 ? { keyEpoch: body.keyEpoch } : {}),
        ...(typeof body.parentId === 'number' && Number.isInteger(body.parentId) && body.parentId >= 1 ? { parentId: body.parentId } : {}),
        ...(typeof body.senderDeviceId === 'string' && UUID_RE.test(body.senderDeviceId) ? { senderDeviceId: body.senderDeviceId } : {}),
        ...(body.hasMentions ? { hasMentions: true } : {}),
      };
      const res = await call<{ message?: CloudChannelMessageRow } & CloudChannelMessageRow>(
        'POST',
        `/teams/${enc(teamId)}/channels/${enc(channelId)}/messages`,
        wire,
      );
      return res?.message ?? res;
    },
    async editMessage(teamId, channelId, messageId, body) {
      const wire: CloudChannelMessageEditIn = {
        nonce: body.nonce,
        ciphertext: body.ciphertext,
        ...(typeof body.keyEpoch === 'number' && Number.isInteger(body.keyEpoch) && body.keyEpoch >= 1 ? { keyEpoch: body.keyEpoch } : {}),
        ...(typeof body.hasMentions === 'boolean' ? { hasMentions: body.hasMentions } : {}),
      };
      const res = await call<{ message?: CloudChannelMessageRow } & CloudChannelMessageRow>(
        'PATCH',
        `/teams/${enc(teamId)}/channels/${enc(channelId)}/messages/${enc(String(messageId))}`,
        wire,
      );
      return res?.message ?? res;
    },
    async deleteMessage(teamId, channelId, messageId) {
      await call<void>('DELETE', `/teams/${enc(teamId)}/channels/${enc(channelId)}/messages/${enc(String(messageId))}`);
    },
    async markRead(teamId, channelId, lastReadId) {
      const safeId = Number.isFinite(lastReadId) ? Math.max(0, Math.trunc(Number(lastReadId))) : 0;
      return call<{ channelId: string; lastReadId: number; updatedAt?: string }>(
        'POST',
        `/teams/${enc(teamId)}/channels/${enc(channelId)}/read`,
        { lastReadId: safeId },
      );
    },
    async toggleReaction(teamId, channelId, messageId, emoji) {
      return call<{ reactions?: Record<string, string[]> }>(
        'POST',
        `/teams/${enc(teamId)}/channels/${enc(channelId)}/messages/${enc(String(messageId))}/reactions`,
        { emoji },
      );
    },
    async togglePin(teamId, channelId, messageId) {
      return call<{ pinned?: boolean }>(
        'POST',
        `/teams/${enc(teamId)}/channels/${enc(channelId)}/messages/${enc(String(messageId))}/pin`,
        {},
      );
    },
  };
}

function appendUnderHeading(doc: string, heading: string, line: string): string {
  const eol = doc.includes('\r\n') ? '\r\n' : '\n';
  const cleanHeading = heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(^|\\r?\\n)(##[ \\t]+${cleanHeading}[ \\t]*\\r?\\n)`, 'i');
  const m = re.exec(doc);
  if (m) {
    const start = m.index + m[0].length;
    const rest = doc.slice(start);
    const nextSec = rest.search(/\r?\n##[ \t]+/);
    const end = nextSec >= 0 ? start + nextSec : doc.length;
    const before = doc.slice(0, end).replace(/\s+$/, '');
    const after = doc.slice(end).replace(/^\r?\n*/, '');
    return `${before}${eol}${line}${after ? `${eol}${eol}${after}` : eol}`;
  }
  const trimmed = doc.replace(/\s+$/, '');
  if (!trimmed) return `## ${heading}${eol}${eol}${line}${eol}`;
  return `${trimmed}${eol}${eol}## ${heading}${eol}${eol}${line}${eol}`;
}

function safeChannelFileName(slug: string): string {
  return `${slugifyChannelName(slug)}.md`;
}

export class TeamChannelsService {
  private readonly cloud: ChannelCloudApi | null;
  /** Tracks highest known cloud integer message ID per channel for accurate `POST .../read` cursors. */
  private readonly knownLastMessageId = new Map<string, number>();

  constructor(private readonly d: TeamChannelsDeps) {
    this.cloud =
      d.cloud !== undefined
        ? d.cloud
        : d.apiBase && d.token
          ? httpChannelCloudApi(d.apiBase, d.token, d.fetchFn)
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

  private senderDeviceId(): string | undefined {
    const raw = this.d.deviceId?.()?.trim();
    return raw && UUID_RE.test(raw) ? raw : undefined;
  }

  private trackMessageId(channelId: string, rawId: unknown): void {
    const num = parsePositiveInt(rawId);
    if (num !== null) {
      const prev = this.knownLastMessageId.get(channelId) ?? 0;
      if (num > prev) this.knownLastMessageId.set(channelId, num);
    }
  }

  private channelsDir(teamId?: string): string | null {
    const root = this.d.vaultRoot();
    if (!root) return null;
    const space = this.d.spaceFolder?.(teamId);
    if (space) {
      const normalized = space.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
      if (normalized && !normalized.split('/').includes('..')) {
        return path.join(root, ...normalized.split('/'), '.channels');
      }
    }
    return path.join(root, '.neuralvault', 'channels');
  }

  private readStateFile(): string | null {
    const root = this.d.vaultRoot();
    if (!root) return null;
    return path.join(root, '.neuralvault', 'channels', '.read-state.json');
  }

  private async loadReadState(): Promise<ReadStateFile> {
    const file = this.readStateFile();
    if (!file) return { readAt: {}, lastReadId: {} };
    try {
      const parsed = JSON.parse(await fsp.readFile(file, 'utf8')) as Partial<ReadStateFile>;
      const readAt: Record<string, number> = {};
      const lastReadId: Record<string, number> = {};
      if (parsed?.readAt && typeof parsed.readAt === 'object') {
        for (const [k, v] of Object.entries(parsed.readAt)) {
          if (typeof v === 'number' && Number.isFinite(v)) readAt[k] = v;
        }
      }
      if (parsed?.lastReadId && typeof parsed.lastReadId === 'object') {
        for (const [k, v] of Object.entries(parsed.lastReadId)) {
          if (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0) lastReadId[k] = v;
        }
      }
      return { readAt, lastReadId };
    } catch {
      return { readAt: {}, lastReadId: {} };
    }
  }

  private async saveReadState(state: ReadStateFile): Promise<void> {
    const file = this.readStateFile();
    if (!file) return;
    await fsp.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.${randomUUID().slice(0, 6)}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(state, null, 2), 'utf8');
    await fsp.rename(tmp, file);
  }

  private async ensureDefaultLocalChannel(teamId: string): Promise<void> {
    const dir = this.channelsDir(teamId);
    if (!dir) return;
    const generalFile = path.join(dir, 'general.md');
    try {
      await fsp.access(generalFile);
    } catch {
      await fsp.mkdir(dir, { recursive: true });
      const initial = serializeChannelMarkdown(
        { id: 'general', slug: 'general', name: 'general', topic: 'Team updates, links, and meeting recaps.' },
        [],
      );
      await fsp.writeFile(generalFile, initial, 'utf8');
    }
  }

  private async readLocalChannelFile(filePath: string, teamId: string): Promise<{ channel: TeamChannel; messages: ChannelMessageWithAttachments[] } | null> {
    try {
      const raw = await fsp.readFile(filePath, 'utf8');
      const slug = slugifyChannelName(path.basename(filePath, '.md'));
      const parsed = parseChannelMarkdown(raw, { id: slug, slug, name: slug, teamId });
      const messages: ChannelMessageWithAttachments[] = parsed.messages.map((m) => {
        const extracted = extractAttachmentsFromBody(m.body);
        return {
          ...m,
          body: extracted.body,
          ...(extracted.attachments ? { attachments: extracted.attachments } : {}),
        };
      });
      const lastMessageAt = messages.reduce((max, m) => Math.max(max, m.createdAt), 0);
      for (const m of messages) this.trackMessageId(parsed.channel.id, m.id);
      return {
        channel: {
          id: parsed.channel.id,
          slug: parsed.channel.slug,
          name: parsed.channel.name,
          ...(parsed.channel.topic ? { topic: parsed.channel.topic } : {}),
          teamId,
          unread: 0,
          lastMessageAt,
          source: 'local',
        },
        messages,
      };
    } catch {
      return null;
    }
  }

  private async writeLocalChannelFile(
    teamId: string,
    channel: Pick<TeamChannel, 'id' | 'slug' | 'name' | 'topic'>,
    messages: readonly ChannelMessageWithAttachments[],
  ): Promise<void> {
    const dir = this.channelsDir(teamId);
    if (!dir) return;
    await fsp.mkdir(dir, { recursive: true });
    const filePath = path.join(dir, safeChannelFileName(channel.slug || channel.id));
    const tmp = `${filePath}.${process.pid}.${randomUUID().slice(0, 6)}.tmp`;
    const serializedMessages: ChannelMessage[] = messages.map((m) => {
      const atts = getMessageAttachments(m);
      return atts.length > 0 ? { ...m, body: embedAttachmentsInBody(m.body, atts) } : m;
    });
    await fsp.writeFile(tmp, serializeChannelMarkdown(channel, serializedMessages), 'utf8');
    await fsp.rename(tmp, filePath);
  }

  private async findLocalChannel(channelId: string, teamId: string): Promise<{ filePath: string; channel: TeamChannel; messages: ChannelMessageWithAttachments[] } | null> {
    const dir = this.channelsDir(teamId);
    if (!dir) return null;
    await this.ensureDefaultLocalChannel(teamId);
    let entries: string[] = [];
    try {
      entries = (await fsp.readdir(dir)).filter((name) => name.endsWith('.md') && !name.startsWith('.'));
    } catch {
      return null;
    }
    const target = channelId.trim().toLowerCase();
    for (const file of entries) {
      const full = path.join(dir, file);
      const data = await this.readLocalChannelFile(full, teamId);
      if (!data) continue;
      if (data.channel.id.toLowerCase() === target || data.channel.slug.toLowerCase() === target) {
        return { filePath: full, ...data };
      }
    }
    return null;
  }

  async listChannels(teamIdArg?: string): Promise<TeamChannel[]> {
    const teamId = this.activeTeamId(teamIdArg);
    const readState = await this.loadReadState();
    const me = this.me();
    const crypto = teamId !== 'local' ? await this.d.teamCrypto?.(teamId).catch(() => null) : null;
    const bySlug = new Map<string, TeamChannel>();

    // 1. Local/offline channels from vault/team space folder
    const dir = this.channelsDir(teamId);
    if (dir) {
      await this.ensureDefaultLocalChannel(teamId);
      const files = (await fsp.readdir(dir).catch(() => [])).filter((f) => f.endsWith('.md') && !f.startsWith('.'));
      for (const file of files) {
        const parsed = await this.readLocalChannelFile(path.join(dir, file), teamId);
        if (!parsed) continue;
        const lastReadAt = readState.readAt[parsed.channel.id] ?? readState.readAt[parsed.channel.slug] ?? 0;
        const unread = parsed.messages.filter((m) => !m.deletedAt && m.createdAt > lastReadAt && m.authorId !== me.id).length;
        bySlug.set(parsed.channel.slug, {
          ...parsed.channel,
          unread,
          lastReadAt,
          ...(readState.lastReadId[parsed.channel.id] !== undefined ? { lastReadId: readState.lastReadId[parsed.channel.id] } : {}),
          ...(crypto ? { vaultId: crypto.vaultId, encrypted: true } : {}),
        });
      }
    }

    // 2. Cloud channels merged when signed into Ironleaf Cloud
    if (this.cloud && teamId !== 'local') {
      try {
        const remote = await this.cloud.listChannels(teamId);
        for (const ch of remote) {
          const slug = slugifyChannelName(ch.slug || ch.name);
          const existing = bySlug.get(slug);
          const lastReadAt = readState.readAt[ch.id] ?? readState.readAt[slug] ?? existing?.lastReadAt ?? 0;
          const remoteUnread = typeof ch.unreadCount === 'number' ? ch.unreadCount : typeof ch.unread === 'number' ? ch.unread : existing?.unread ?? 0;
          const lastMessageId = parsePositiveInt(ch.lastMessageId) ?? undefined;
          if (lastMessageId !== undefined) this.trackMessageId(ch.id, lastMessageId);
          const lastReadId = typeof ch.lastReadId === 'number' && Number.isSafeInteger(ch.lastReadId) ? ch.lastReadId : readState.lastReadId[ch.id];
          bySlug.set(slug, {
            id: ch.id,
            slug,
            name: ch.name || slug,
            ...(ch.topic ? { topic: ch.topic } : existing?.topic ? { topic: existing.topic } : {}),
            teamId,
            ...(ch.vaultId ? { vaultId: ch.vaultId } : crypto ? { vaultId: crypto.vaultId } : {}),
            ...(typeof ch.keyEpoch === 'number' ? { keyEpoch: ch.keyEpoch } : {}),
            ...(crypto ? { encrypted: true } : {}),
            unread: remoteUnread,
            lastMessageAt: Math.max(ch.lastMessageAt ?? parseTimestampMs(ch.createdAt) ?? 0, existing?.lastMessageAt ?? 0),
            lastReadAt,
            ...(lastReadId !== undefined ? { lastReadId } : {}),
            ...(lastMessageId !== undefined ? { lastMessageId } : {}),
            source: 'cloud',
          });
        }
      } catch {
        // Offline or cloud channels route unavailable: local channels stay usable.
      }
    }

    if (!bySlug.size) {
      bySlug.set('general', {
        id: 'general',
        slug: 'general',
        name: 'general',
        topic: 'Team updates, links, and meeting recaps.',
        teamId,
        ...(crypto ? { vaultId: crypto.vaultId, encrypted: true } : {}),
        unread: 0,
        lastMessageAt: 0,
        source: 'local',
      });
    }

    return [...bySlug.values()].sort((a, b) => {
      if (a.slug === 'general' && b.slug !== 'general') return -1;
      if (b.slug === 'general' && a.slug !== 'general') return 1;
      return a.name.localeCompare(b.name);
    });
  }

  async createChannel(input: { teamId?: string; name: string; topic?: string }): Promise<TeamChannel> {
    const teamId = this.activeTeamId(input.teamId);
    const cleanName = String(input.name ?? '').trim().replace(/^#+/, '').slice(0, 64);
    if (!cleanName) throw new Error('Type a channel name first.');
    const slug = slugifyChannelName(cleanName);
    const topic = typeof input.topic === 'string' && input.topic.trim() ? input.topic.trim().slice(0, 200) : undefined;
    const crypto = teamId !== 'local' ? await this.d.teamCrypto?.(teamId).catch(() => null) : null;

    let channel: TeamChannel = {
      id: slug,
      slug,
      name: cleanName,
      ...(topic ? { topic } : {}),
      teamId,
      ...(crypto ? { vaultId: crypto.vaultId, keyEpoch: crypto.ring.epoch, encrypted: true } : {}),
      unread: 0,
      lastMessageAt: 0,
      source: 'local',
    };

    if (this.cloud && teamId !== 'local') {
      try {
        const created = await this.cloud.createChannel(teamId, {
          name: cleanName,
          slug,
          ...(topic ? { topic } : {}),
          ...(crypto?.vaultId && UUID_RE.test(crypto.vaultId) ? { vaultId: crypto.vaultId } : {}),
          ...(crypto ? { keyEpoch: crypto.ring.epoch } : {}),
        });
        channel = {
          ...channel,
          id: created.id || slug,
          slug: slugifyChannelName(created.slug || created.name || slug),
          name: created.name || cleanName,
          ...(created.topic ? { topic: created.topic } : {}),
          ...(typeof created.keyEpoch === 'number' ? { keyEpoch: created.keyEpoch } : {}),
          source: 'cloud',
        };
      } catch {
        // Create locally when offline.
      }
    }

    const existing = await this.findLocalChannel(channel.id, teamId);
    if (!existing) {
      await this.writeLocalChannelFile(teamId, channel, []);
    }
    this.d.onChanged?.();
    return channel;
  }

  /** Decodes a cloud `ChannelMessageOut` row cleanly using `nonce`, `ciphertext`, and `keyEpoch`. */
  decodeCloudRow(row: CloudChannelMessageRow, teamId: string, crypto: ChannelCryptoMaterial | null): ChannelMessageWithAttachments {
    const id = String(row.id);
    this.trackMessageId(row.channelId, row.id);
    const createdAt = parseTimestampMs(row.createdAt) ?? 0;
    const editedAt = parseTimestampMs(row.editedAt);
    const deletedAt = parseTimestampMs(row.deletedAt);
    const parentId = row.parentId !== undefined && row.parentId !== null ? String(row.parentId) : null;

    const authorId = row.sender?.accountId || row.senderAccountId || row.authorId || 'member';
    const authorName = row.sender?.name || row.sender?.email || row.authorName || 'Member';
    const keyEpoch = typeof row.keyEpoch === 'number' ? row.keyEpoch : typeof row.epoch === 'number' ? row.epoch : null;

    let body = typeof row.body === 'string' ? row.body : '';
    let kind: ChannelMessageKind = row.kind ?? 'message';
    let meetingPath = row.meetingPath;
    let attachments: ChannelAttachmentMeta[] | undefined;
    let encrypted = false;

    if (deletedAt) {
      body = '';
    } else if (row.ciphertext) {
      encrypted = true;
      const opened = crypto ? openChannelPayload(crypto, teamId, row.channelId, row.ciphertext, keyEpoch, row.nonce) : null;
      if (opened) {
        body = opened.body;
        if (opened.kind) kind = opened.kind;
        if (opened.meetingPath) meetingPath = opened.meetingPath;
        if (opened.attachments?.length) attachments = opened.attachments;
      } else {
        body = '[Encrypted message: verify this device to unlock]';
      }
    }

    return {
      id,
      channelId: row.channelId,
      parentId,
      authorId,
      authorName,
      body,
      createdAt,
      ...(editedAt ? { editedAt, updatedAt: editedAt } : {}),
      ...(deletedAt ? { deletedAt } : {}),
      ...(typeof row.replyCount === 'number' ? { replyCount: row.replyCount } : {}),
      ...(row.hasMentions ? { hasMentions: true } : {}),
      ...(row.reactions && typeof row.reactions === 'object' ? { reactions: row.reactions } : {}),
      ...(typeof row.pinned === 'boolean' ? { pinned: row.pinned } : {}),
      kind,
      ...(meetingPath ? { meetingPath } : {}),
      ...(attachments?.length ? { attachments } : {}),
      ...(encrypted ? { encrypted: true } : {}),
    };
  }

  /** Ingests a live WebSocket message event from ironleaf-cloud, decrypts it, mirrors it locally,
   *  and returns a decoded `TeamChannelLiveEvent` ready for renderer broadcast. */
  async ingestLiveMessageEvent(
    event:
      | { action: 'created' | 'updated'; teamId: string; channelId: string; message: CloudChannelMessageRow }
      | { action: 'deleted'; teamId: string; channelId: string; messageId: number | string; deletedAt: string | null },
  ): Promise<TeamChannelLiveEvent> {
    if (event.action === 'deleted') {
      const targetId = String(event.messageId);
      const local = await this.findLocalChannel(event.channelId, event.teamId);
      if (local) {
        const next = local.messages.filter((m) => m.id !== targetId);
        if (next.length !== local.messages.length) {
          await this.writeLocalChannelFile(event.teamId, local.channel, next).catch(() => undefined);
        }
      }
      const liveEvt: TeamChannelLiveEvent = {
        kind: 'message',
        action: 'deleted',
        teamId: event.teamId,
        channelId: event.channelId,
        messageId: targetId,
        deletedAt: event.deletedAt ?? null,
      };
      this.d.onEvent?.(liveEvt);
      this.d.onChanged?.();
      return liveEvt;
    }

    const crypto = await this.d.teamCrypto?.(event.teamId).catch(() => null);
    const decoded = this.decodeCloudRow(event.message, event.teamId, crypto ?? null);
    const local = await this.findLocalChannel(event.channelId, event.teamId);
    if (local) {
      const exists = local.messages.some((m) => m.id === decoded.id);
      const next = exists
        ? local.messages.map((m) => (m.id === decoded.id ? { ...m, ...decoded } : m))
        : [...local.messages, decoded];
      await this.writeLocalChannelFile(event.teamId, local.channel, next).catch(() => undefined);
    }
    const liveEvt: TeamChannelLiveEvent = {
      kind: 'message',
      action: event.action,
      teamId: event.teamId,
      channelId: event.channelId,
      entry: decoded,
    };
    this.d.onEvent?.(liveEvt);
    this.d.onChanged?.();
    return liveEvt;
  }

  async listMessages(channelId: string, opts: { teamId?: string; parentId?: string } = {}): Promise<ChannelMessage[]> {
    const teamId = this.activeTeamId(opts.teamId);
    const crypto = teamId !== 'local' ? await this.d.teamCrypto?.(teamId).catch(() => null) : null;
    const byId = new Map<string, ChannelMessage>();

    const local = await this.findLocalChannel(channelId, teamId);
    if (local) {
      for (const m of local.messages) {
        if (!m.deletedAt) byId.set(m.id, m);
      }
    }

    if (this.cloud && teamId !== 'local') {
      try {
        const numericParent = opts.parentId ? parsePositiveInt(opts.parentId) : null;
        const rows = await this.cloud.listMessages(
          teamId,
          channelId,
          numericParent !== null ? { parentId: numericParent } : undefined,
        );
        for (const row of rows) {
          const decoded = this.decodeCloudRow(row, teamId, crypto ?? null);
          if (decoded.deletedAt) {
            byId.delete(decoded.id);
            continue;
          }
          const prev = byId.get(decoded.id);
          byId.set(decoded.id, {
            ...prev,
            ...decoded,
            // Preserve local reactions/pinned state if cloud does not yet carry them
            ...(decoded.reactions === undefined && prev?.reactions ? { reactions: prev.reactions } : {}),
            ...(decoded.pinned === undefined && prev?.pinned !== undefined ? { pinned: prev.pinned } : {}),
          });
        }
      } catch {
        // Offline: return local messages.
      }
    }

    let messages = [...byId.values()].filter((m) => !m.deletedAt).sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
    if (opts.parentId) {
      messages = messages.filter((m) => m.id === opts.parentId || m.parentId === opts.parentId);
    }
    return messages;
  }

  async sendMessage(input: {
    teamId?: string;
    channelId: string;
    body: string;
    parentId?: string | null;
    kind?: ChannelMessageKind;
    meetingPath?: string;
    attachments?: ChannelAttachmentMeta[];
  }): Promise<ChannelMessageWithAttachments> {
    const teamId = this.activeTeamId(input.teamId);
    const body = String(input.body ?? '').trim();
    const attachments = sanitizeAttachmentMetaList(input.attachments);
    if (!body && (!attachments || attachments.length === 0)) {
      throw new Error('Type a message or attach a file before sending.');
    }
    const me = this.me();
    const createdAt = this.now();
    const localId = randomUUID();
    const crypto = teamId !== 'local' ? await this.d.teamCrypto?.(teamId).catch(() => null) : null;
    const hasMentions = textHasMentions(body);

    let msg: ChannelMessageWithAttachments = {
      id: localId,
      channelId: input.channelId,
      parentId: input.parentId ?? null,
      authorId: me.id,
      authorName: me.name,
      body,
      createdAt,
      kind: input.kind ?? 'message',
      ...(hasMentions ? { hasMentions: true } : {}),
      ...(input.meetingPath ? { meetingPath: input.meetingPath } : {}),
      ...(attachments?.length ? { attachments } : {}),
      ...(crypto ? { encrypted: true } : {}),
    };

    if (this.cloud && teamId !== 'local' && crypto) {
      try {
        const sealed = sealChannelPayload(crypto, teamId, input.channelId, {
          body,
          kind: input.kind ?? 'message',
          ...(input.meetingPath ? { meetingPath: input.meetingPath } : {}),
          ...(attachments?.length ? { attachments } : {}),
        });
        const numericParent = input.parentId ? parsePositiveInt(input.parentId) : null;
        const senderDeviceId = this.senderDeviceId();
        const payload: CloudChannelMessageIn = {
          nonce: sealed.nonce,
          ciphertext: sealed.ciphertext,
          keyEpoch: sealed.keyEpoch,
          ...(numericParent !== null ? { parentId: numericParent } : {}),
          ...(senderDeviceId ? { senderDeviceId } : {}),
          ...(hasMentions ? { hasMentions: true } : {}),
        };
        const posted = await this.cloud.postMessage(teamId, input.channelId, payload);
        const postedId = posted?.id !== undefined && posted?.id !== null ? String(posted.id) : localId;
        this.trackMessageId(input.channelId, posted?.id);
        msg = {
          ...msg,
          id: postedId,
          createdAt: parseTimestampMs(posted?.createdAt) ?? createdAt,
          encrypted: true,
        };
      } catch {
        // Save locally so offline messages are never lost.
      }
    }

    // Mirror locally into plain Markdown channel log
    const existing = await this.findLocalChannel(input.channelId, teamId);
    const channelMeta = existing?.channel ?? {
      id: input.channelId,
      slug: slugifyChannelName(input.channelId),
      name: input.channelId,
    };
    const nextMessages = [...(existing?.messages ?? []).filter((m) => m.id !== msg.id), msg];
    await this.writeLocalChannelFile(teamId, channelMeta, nextMessages);

    // Sending counts as reading up to this message
    const readState = await this.loadReadState();
    readState.readAt[input.channelId] = Math.max(readState.readAt[input.channelId] ?? 0, msg.createdAt);
    const numericId = parsePositiveInt(msg.id);
    if (numericId !== null) {
      readState.lastReadId[input.channelId] = Math.max(readState.lastReadId[input.channelId] ?? 0, numericId);
    }
    await this.saveReadState(readState);
    this.d.onChanged?.();
    return msg;
  }

  /** Edits an existing message (cloud `PATCH .../messages/:msgId` + local Markdown fallback). */
  async editMessage(input: {
    teamId?: string;
    channelId: string;
    messageId: string;
    body: string;
  }): Promise<ChannelMessage> {
    const teamId = this.activeTeamId(input.teamId);
    const body = String(input.body ?? '').trim();
    if (!body) throw new Error('Type a message before saving.');
    const editedAt = this.now();
    const hasMentions = textHasMentions(body);
    const crypto = teamId !== 'local' ? await this.d.teamCrypto?.(teamId).catch(() => null) : null;
    const local = await this.findLocalChannel(input.channelId, teamId);
    const prev = local?.messages.find((m) => m.id === input.messageId);

    let updated: ChannelMessageWithAttachments = prev
      ? { ...prev, body, editedAt, updatedAt: editedAt, ...(hasMentions ? { hasMentions: true } : { hasMentions: false }) }
      : {
          id: input.messageId,
          channelId: input.channelId,
          parentId: null,
          authorId: this.me().id,
          authorName: this.me().name,
          body,
          createdAt: editedAt,
          editedAt,
          updatedAt: editedAt,
          kind: 'message',
          ...(hasMentions ? { hasMentions: true } : {}),
          ...(crypto ? { encrypted: true } : {}),
        };

    const numericId = parsePositiveInt(input.messageId);
    if (this.cloud?.editMessage && teamId !== 'local' && crypto && numericId !== null) {
      try {
        const existingAttachments = getMessageAttachments(updated);
        const sealed = sealChannelPayload(crypto, teamId, input.channelId, {
          body,
          kind: updated.kind ?? 'message',
          ...(updated.meetingPath ? { meetingPath: updated.meetingPath } : {}),
          ...(existingAttachments.length ? { attachments: existingAttachments } : {}),
        });
        const res = await this.cloud.editMessage(teamId, input.channelId, numericId, {
          nonce: sealed.nonce,
          ciphertext: sealed.ciphertext,
          keyEpoch: sealed.keyEpoch,
          hasMentions,
        });
        updated = {
          ...updated,
          ...this.decodeCloudRow(res, teamId, crypto),
          ...(updated.reactions ? { reactions: updated.reactions } : {}),
          ...(updated.pinned !== undefined ? { pinned: updated.pinned } : {}),
        };
      } catch {
        // Keep local edit gracefully when offline.
      }
    }

    if (local) {
      const next = local.messages.some((m) => m.id === updated.id)
        ? local.messages.map((m) => (m.id === updated.id ? updated : m))
        : [...local.messages, updated];
      await this.writeLocalChannelFile(teamId, local.channel, next);
    }

    this.d.onEvent?.({ kind: 'message', action: 'updated', teamId, channelId: input.channelId, entry: updated });
    this.d.onChanged?.();
    return updated;
  }

  /** Deletes a message (cloud `DELETE .../messages/:msgId` + local Markdown removal). */
  async deleteMessage(input: { teamId?: string; channelId: string; messageId: string }): Promise<boolean> {
    const teamId = this.activeTeamId(input.teamId);
    const numericId = parsePositiveInt(input.messageId);

    if (this.cloud?.deleteMessage && teamId !== 'local' && numericId !== null) {
      try {
        await this.cloud.deleteMessage(teamId, input.channelId, numericId);
      } catch {
        // Offline or already deleted remotely: still remove local copy cleanly.
      }
    }

    let removed = false;
    const local = await this.findLocalChannel(input.channelId, teamId);
    if (local) {
      const next = local.messages.filter((m) => m.id !== input.messageId);
      removed = next.length !== local.messages.length;
      if (removed) {
        await this.writeLocalChannelFile(teamId, local.channel, next);
      }
    }

    this.d.onEvent?.({
      kind: 'message',
      action: 'deleted',
      teamId,
      channelId: input.channelId,
      messageId: input.messageId,
      deletedAt: new Date(this.now()).toISOString(),
    });
    this.d.onChanged?.();
    return removed || numericId !== null;
  }

  /** Toggles an emoji reaction on a message (cloud `POST .../reactions` with graceful local fallback). */
  async toggleReaction(input: {
    teamId?: string;
    channelId: string;
    messageId: string;
    emoji: string;
  }): Promise<{ messageId: string; reactions: Record<string, string[]> }> {
    const teamId = this.activeTeamId(input.teamId);
    const emoji = String(input.emoji ?? '').trim().slice(0, 16);
    if (!emoji) throw new Error('Choose a reaction first.');
    const me = this.me();

    const local = await this.findLocalChannel(input.channelId, teamId);
    const prevMsg = local?.messages.find((m) => m.id === input.messageId);
    const nextReactions: Record<string, string[]> = {};
    for (const [k, users] of Object.entries(prevMsg?.reactions ?? {})) {
      if (Array.isArray(users) && users.length) nextReactions[k] = [...users];
    }
    const currentUsers = new Set(nextReactions[emoji] ?? []);
    if (currentUsers.has(me.id)) currentUsers.delete(me.id);
    else currentUsers.add(me.id);
    if (currentUsers.size > 0) nextReactions[emoji] = [...currentUsers];
    else delete nextReactions[emoji];

    let finalReactions = nextReactions;
    const numericId = parsePositiveInt(input.messageId);
    if (this.cloud?.toggleReaction && teamId !== 'local' && numericId !== null) {
      try {
        const res = await this.cloud.toggleReaction(teamId, input.channelId, numericId, emoji);
        if (res && typeof res === 'object' && res.reactions && typeof res.reactions === 'object') {
          finalReactions = res.reactions;
        }
      } catch {
        // Offline or cloud endpoint unavailable: keep local toggle cleanly.
      }
    }

    if (local && prevMsg) {
      const nextMessages = local.messages.map((m) => (m.id === input.messageId ? { ...m, reactions: finalReactions } : m));
      await this.writeLocalChannelFile(teamId, local.channel, nextMessages);
    }

    this.d.onEvent?.({
      kind: 'reaction',
      teamId,
      channelId: input.channelId,
      messageId: input.messageId,
      reactions: finalReactions,
    });
    this.d.onChanged?.();
    return { messageId: input.messageId, reactions: finalReactions };
  }

  /** Toggles pinned state on a message (cloud `POST .../pin` with graceful local fallback). */
  async togglePin(input: {
    teamId?: string;
    channelId: string;
    messageId: string;
  }): Promise<{ messageId: string; pinned: boolean }> {
    const teamId = this.activeTeamId(input.teamId);
    const local = await this.findLocalChannel(input.channelId, teamId);
    const prevMsg = local?.messages.find((m) => m.id === input.messageId);
    let pinned = !prevMsg?.pinned;

    const numericId = parsePositiveInt(input.messageId);
    if (this.cloud?.togglePin && teamId !== 'local' && numericId !== null) {
      try {
        const res = await this.cloud.togglePin(teamId, input.channelId, numericId);
        if (res && typeof res === 'object' && typeof res.pinned === 'boolean') {
          pinned = res.pinned;
        }
      } catch {
        // Offline or cloud endpoint unavailable: keep local pin state cleanly.
      }
    }

    if (local && prevMsg) {
      const nextMessages = local.messages.map((m) => (m.id === input.messageId ? { ...m, pinned } : m));
      await this.writeLocalChannelFile(teamId, local.channel, nextMessages);
    }

    this.d.onEvent?.({
      kind: 'pin',
      teamId,
      channelId: input.channelId,
      messageId: input.messageId,
      pinned,
    });
    this.d.onChanged?.();
    return { messageId: input.messageId, pinned };
  }

  async markRead(
    channelId: string,
    teamIdArg?: string,
    lastReadIdArg?: number,
  ): Promise<{ channelId: string; lastReadAt: number; lastReadId: number }> {
    const teamId = this.activeTeamId(teamIdArg);
    const readAt = this.now();
    const readState = await this.loadReadState();
    readState.readAt[channelId] = Math.max(readState.readAt[channelId] ?? 0, readAt);
    const slug = slugifyChannelName(channelId);
    readState.readAt[slug] = Math.max(readState.readAt[slug] ?? 0, readAt);

    // Resolve integer message ID cursor (never a Unix ms timestamp!) for ironleaf-cloud `MarkReadBody`.
    let lastReadId =
      typeof lastReadIdArg === 'number' && Number.isSafeInteger(lastReadIdArg) && lastReadIdArg >= 0
        ? lastReadIdArg
        : Math.max(readState.lastReadId[channelId] ?? 0, this.knownLastMessageId.get(channelId) ?? 0);
    if (lastReadId === 0) {
      const local = await this.findLocalChannel(channelId, teamId);
      if (local) {
        for (const m of local.messages) {
          const n = parsePositiveInt(m.id);
          if (n !== null && n > lastReadId) lastReadId = n;
        }
      }
    }
    readState.lastReadId[channelId] = Math.max(readState.lastReadId[channelId] ?? 0, lastReadId);
    await this.saveReadState(readState);

    if (this.cloud && teamId !== 'local' && this.cloud.markRead) {
      await this.cloud.markRead(teamId, channelId, lastReadId).catch(() => undefined);
    }
    this.d.onChanged?.();
    return { channelId, lastReadAt: readAt, lastReadId };
  }

  async convertToTask(input: {
    channelId: string;
    messageId: string;
    targetPath?: string;
    assignee?: string;
    due?: string;
    teamId?: string;
  }): Promise<{ path: string; line: string; previousContent: string | null }> {
    const teamId = this.activeTeamId(input.teamId);
    const messages = await this.listMessages(input.channelId, { teamId });
    const msg = messages.find((m) => m.id === input.messageId);
    if (!msg) throw new Error('That message could not be found.');
    const channels = await this.listChannels(teamId);
    const ch = channels.find((c) => c.id === input.channelId || c.slug === input.channelId);
    const targetPath = (input.targetPath?.trim() || 'Inbox/Tasks.md').replace(/\\/g, '/').replace(/^\/+/, '');
    if (targetPath.split('/').includes('..')) throw new Error('Choose a valid note inside your vault.');

    const line = messageToTaskLine(msg, {
      channelName: ch?.slug || ch?.name || input.channelId,
      assignee: input.assignee,
      due: input.due,
    });
    const previousContent = await this.d.readNote(targetPath);
    const nextContent = appendUnderHeading(previousContent ?? '# Tasks\n', 'Tasks', line);
    await this.d.writeNote(targetPath, nextContent);
    this.d.onChanged?.();
    return { path: targetPath, line, previousContent };
  }

  async convertToDecision(input: {
    channelId: string;
    messageId: string;
    targetPath: string;
    teamId?: string;
  }): Promise<{ path: string; line: string; previousContent: string | null }> {
    const teamId = this.activeTeamId(input.teamId);
    const messages = await this.listMessages(input.channelId, { teamId });
    const msg = messages.find((m) => m.id === input.messageId);
    if (!msg) throw new Error('That message could not be found.');
    const channels = await this.listChannels(teamId);
    const ch = channels.find((c) => c.id === input.channelId || c.slug === input.channelId);
    const targetPath = (input.targetPath?.trim() || 'Inbox/Decisions.md').replace(/\\/g, '/').replace(/^\/+/, '');
    if (targetPath.split('/').includes('..')) throw new Error('Choose a valid note inside your vault.');

    const line = messageToDecisionLine(msg, {
      channelName: ch?.slug || ch?.name || input.channelId,
    });
    const previousContent = await this.d.readNote(targetPath);
    const nextContent = appendUnderHeading(previousContent ?? '# Decisions\n', 'Decisions', line);
    await this.d.writeNote(targetPath, nextContent);
    this.d.onChanged?.();
    return { path: targetPath, line, previousContent };
  }

  async postMeetingRecap(input: { channelId: string; meetingPath: string; teamId?: string }): Promise<ChannelMessage> {
    const rel = String(input.meetingPath ?? '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (!rel || rel.split('/').includes('..')) throw new Error('Choose a valid meeting note.');
    const content = await this.d.readNote(rel);
    if (content === null) throw new Error('That meeting note could not be read.');
    const fallbackTitle = rel.split('/').pop()?.replace(/\.md$/i, '') || 'Meeting';
    const parsed = readMeeting({ path: rel, title: fallbackTitle, props: {}, content });
    const card = formatMeetingRecapCard({
      title: parsed.title || fallbackTitle,
      path: rel,
      date: parsed.dated ? parsed.date : undefined,
      summary: parsed.summary || undefined,
      decisions: parsed.decisions.map((d) => d.text),
      actions: parsed.actions.map((a) => ({
        text: a.what,
        owner: a.who || undefined,
        due: a.due || undefined,
        done: a.done,
      })),
    });
    return this.sendMessage({
      teamId: input.teamId,
      channelId: input.channelId,
      body: card,
      kind: 'recap',
      meetingPath: rel,
    });
  }

  async unreadSummaries(teamIdArg?: string): Promise<{ id: string; slug: string; name: string; unread: number; lastMessageAt: number }[]> {
    const channels = await this.listChannels(teamIdArg);
    return channels
      .filter((c) => c.unread > 0)
      .map((c) => ({ id: c.id, slug: c.slug, name: c.name, unread: c.unread, lastMessageAt: c.lastMessageAt }));
  }
}
