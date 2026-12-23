// SPDX-License-Identifier: AGPL-3.0-or-later
// E2EE Team Channels & threaded chat service.
// Works both offline/locally (plain Markdown logs under `<space>/.channels/<slug>.md` or
// `.neuralvault/channels/<slug>.md`) AND synced with Ironleaf Cloud (`/api/v1/teams/:id/channels`),
// sealing and opening message payloads with AES-256-GCM derived from the team space's TeamKeyRing.

import { randomUUID } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import {
  formatMeetingRecapCard,
  messageToDecisionLine,
  messageToTaskLine,
  parseChannelMarkdown,
  serializeChannelMarkdown,
  slugifyChannelName,
  type ChannelMessage,
  type ChannelMessageKind,
  type TeamChannel,
} from '../../shared/team-channels';
import { readMeeting } from '../../shared/work-meetings';
import { hkdf, open, seal } from '../sync/crypto';
import { ringKey, type Ring } from '../sync/team-keys';

export interface ChannelCryptoMaterial {
  vaultId: string;
  ring: Ring;
}

export interface ChannelCloudApi {
  listChannels(teamId: string): Promise<{ id: string; slug?: string; name: string; topic?: string; unread?: number; lastMessageAt?: number }[]>;
  createChannel(teamId: string, body: { name: string; slug: string; topic?: string }): Promise<{ id: string; slug?: string; name: string; topic?: string }>;
  listMessages(teamId: string, channelId: string): Promise<CloudChannelMessageRow[]>;
  postMessage(teamId: string, channelId: string, body: CloudChannelMessageIn): Promise<CloudChannelMessageRow>;
  markRead?(teamId: string, channelId: string, readAt: number): Promise<void>;
}

export interface CloudChannelMessageRow {
  id: string;
  channelId: string;
  parentId?: string | null;
  authorId: string;
  authorName?: string | null;
  body?: string | null;
  ciphertext?: string | null;
  epoch?: number | null;
  createdAt: number | string;
  kind?: ChannelMessageKind;
  meetingPath?: string;
}

export interface CloudChannelMessageIn {
  id: string;
  parentId?: string | null;
  body?: string;
  ciphertext?: string;
  epoch?: number;
  kind?: ChannelMessageKind;
  meetingPath?: string;
}

export interface TeamChannelsDeps {
  vaultRoot: () => string | null;
  /** Optional active team space folder (relative to vaultRoot) for a teamId. */
  spaceFolder?: (teamId?: string) => string | null;
  /** Current active teamId when signed into a Team, or null/undefined offline. */
  currentTeamId?: () => string | null;
  /** Current user's display name and account id. */
  me?: () => { id: string; name: string };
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
  now?: () => number;
}

interface SealedPayload {
  v: 1;
  body: string;
  kind?: ChannelMessageKind;
  meetingPath?: string;
}

interface ReadStateFile {
  readAt: Record<string, number>;
}

const enc = encodeURIComponent;

function channelKey(vk: Buffer, vaultId: string): Buffer {
  return hkdf(vk, vaultId, 'ironleaf-sync/team-channel/v1');
}

function channelAad(teamId: string, channelId: string, epoch: number): string {
  return `ironleaf-sync/team-channel/v1|${teamId}|${channelId}|${epoch}`;
}

/** Encrypts a channel message payload using the team ring's current epoch key (AES-256-GCM). */
export function sealChannelPayload(
  crypto: ChannelCryptoMaterial,
  teamId: string,
  channelId: string,
  payload: Omit<SealedPayload, 'v'>,
): { ciphertext: string; epoch: number } {
  const epoch = crypto.ring.epoch;
  const key = channelKey(ringKey(crypto.ring, epoch), crypto.vaultId);
  const raw = Buffer.from(JSON.stringify({ v: 1, ...payload } satisfies SealedPayload), 'utf8');
  return {
    ciphertext: seal(key, raw, channelAad(teamId, channelId, epoch)).toString('base64'),
    epoch,
  };
}

/** Decrypts a channel message payload across the target epoch or any epoch held in the TeamKeyRing. */
export function openChannelPayload(
  crypto: ChannelCryptoMaterial,
  teamId: string,
  channelId: string,
  ciphertext: string,
  epoch?: number | null,
): SealedPayload | null {
  const bytes = Buffer.from(ciphertext, 'base64');
  const epochs = [
    ...(typeof epoch === 'number' && Number.isInteger(epoch) && epoch >= 1 ? [epoch] : []),
    ...Object.keys(crypto.ring.keys)
      .map(Number)
      .filter((e) => Number.isInteger(e) && e >= 1 && e !== epoch)
      .sort((a, b) => b - a),
  ];
  for (const ep of epochs) {
    try {
      const key = channelKey(ringKey(crypto.ring, ep), crypto.vaultId);
      const plain = open(key, bytes, channelAad(teamId, channelId, ep), 'channel message').toString('utf8');
      const parsed = JSON.parse(plain) as Partial<SealedPayload>;
      if (parsed && typeof parsed.body === 'string') {
        return {
          v: 1,
          body: parsed.body,
          ...(parsed.kind ? { kind: parsed.kind } : {}),
          ...(parsed.meetingPath ? { meetingPath: parsed.meetingPath } : {}),
        };
      }
    } catch {
      // Try earlier epoch key.
    }
  }
  return null;
}

/** HTTP adapter for Ironleaf Cloud `/api/v1/teams/:id/channels` routes. */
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
    return (await res.json()) as T;
  }

  return {
    async listChannels(teamId) {
      const res = await call<{ channels?: { id: string; slug?: string; name: string; topic?: string; unread?: number; lastMessageAt?: number }[] }>('GET', `/teams/${enc(teamId)}/channels`);
      return Array.isArray(res?.channels) ? res.channels : [];
    },
    async createChannel(teamId, body) {
      const res = await call<{ channel?: { id: string; slug?: string; name: string; topic?: string }; id?: string; slug?: string; name?: string; topic?: string }>(
        'POST',
        `/teams/${enc(teamId)}/channels`,
        body,
      );
      if (res?.channel) return res.channel;
      return { id: res?.id ?? body.slug, slug: res?.slug ?? body.slug, name: res?.name ?? body.name, topic: res?.topic ?? body.topic };
    },
    async listMessages(teamId, channelId) {
      const res = await call<{ messages?: CloudChannelMessageRow[] }>('GET', `/teams/${enc(teamId)}/channels/${enc(channelId)}/messages`);
      return Array.isArray(res?.messages) ? res.messages : [];
    },
    async postMessage(teamId, channelId, body) {
      const res = await call<{ message?: CloudChannelMessageRow } & Partial<CloudChannelMessageRow>>(
        'POST',
        `/teams/${enc(teamId)}/channels/${enc(channelId)}/messages`,
        body,
      );
      if (res?.message) return res.message;
      return {
        id: res?.id ?? body.id,
        channelId,
        parentId: body.parentId ?? null,
        authorId: res?.authorId ?? 'me',
        authorName: res?.authorName ?? null,
        body: res?.body ?? body.body ?? null,
        ciphertext: res?.ciphertext ?? body.ciphertext ?? null,
        epoch: res?.epoch ?? body.epoch ?? null,
        createdAt: res?.createdAt ?? Date.now(),
        kind: body.kind,
        meetingPath: body.meetingPath,
      };
    },
    async markRead(teamId, channelId, readAt) {
      await call('POST', `/teams/${enc(teamId)}/channels/${enc(channelId)}/read`, { readAt });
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
    if (!file) return { readAt: {} };
    try {
      const parsed = JSON.parse(await fsp.readFile(file, 'utf8')) as Partial<ReadStateFile>;
      const readAt: Record<string, number> = {};
      if (parsed?.readAt && typeof parsed.readAt === 'object') {
        for (const [k, v] of Object.entries(parsed.readAt)) {
          if (typeof v === 'number' && Number.isFinite(v)) readAt[k] = v;
        }
      }
      return { readAt };
    } catch {
      return { readAt: {} };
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

  private async readLocalChannelFile(filePath: string, teamId: string): Promise<{ channel: TeamChannel; messages: ChannelMessage[] } | null> {
    try {
      const raw = await fsp.readFile(filePath, 'utf8');
      const slug = slugifyChannelName(path.basename(filePath, '.md'));
      const parsed = parseChannelMarkdown(raw, { id: slug, slug, name: slug, teamId });
      const lastMessageAt = parsed.messages.reduce((max, m) => Math.max(max, m.createdAt), 0);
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
        messages: parsed.messages,
      };
    } catch {
      return null;
    }
  }

  private async writeLocalChannelFile(
    teamId: string,
    channel: Pick<TeamChannel, 'id' | 'slug' | 'name' | 'topic'>,
    messages: readonly ChannelMessage[],
  ): Promise<void> {
    const dir = this.channelsDir(teamId);
    if (!dir) return;
    await fsp.mkdir(dir, { recursive: true });
    const filePath = path.join(dir, safeChannelFileName(channel.slug || channel.id));
    const tmp = `${filePath}.${process.pid}.${randomUUID().slice(0, 6)}.tmp`;
    await fsp.writeFile(tmp, serializeChannelMarkdown(channel, messages), 'utf8');
    await fsp.rename(tmp, filePath);
  }

  private async findLocalChannel(channelId: string, teamId: string): Promise<{ filePath: string; channel: TeamChannel; messages: ChannelMessage[] } | null> {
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
        const unread = parsed.messages.filter((m) => m.createdAt > lastReadAt && m.authorId !== me.id).length;
        bySlug.set(parsed.channel.slug, {
          ...parsed.channel,
          unread,
          lastReadAt,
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
          bySlug.set(slug, {
            id: ch.id,
            slug,
            name: ch.name || slug,
            ...(ch.topic ? { topic: ch.topic } : existing?.topic ? { topic: existing.topic } : {}),
            teamId,
            ...(crypto ? { vaultId: crypto.vaultId, encrypted: true } : {}),
            unread: typeof ch.unread === 'number' ? ch.unread : existing?.unread ?? 0,
            lastMessageAt: Math.max(ch.lastMessageAt ?? 0, existing?.lastMessageAt ?? 0),
            lastReadAt,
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
      ...(crypto ? { vaultId: crypto.vaultId, encrypted: true } : {}),
      unread: 0,
      lastMessageAt: 0,
      source: 'local',
    };

    if (this.cloud && teamId !== 'local') {
      try {
        const created = await this.cloud.createChannel(teamId, { name: cleanName, slug, ...(topic ? { topic } : {}) });
        channel = {
          ...channel,
          id: created.id || slug,
          slug: slugifyChannelName(created.slug || created.name || slug),
          name: created.name || cleanName,
          ...(created.topic ? { topic: created.topic } : {}),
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

  private decodeCloudRow(row: CloudChannelMessageRow, teamId: string, crypto: ChannelCryptoMaterial | null): ChannelMessage {
    const createdAt = typeof row.createdAt === 'number' ? row.createdAt : Date.parse(String(row.createdAt)) || 0;
    let body = typeof row.body === 'string' ? row.body : '';
    let kind: ChannelMessageKind = row.kind ?? 'message';
    let meetingPath = row.meetingPath;
    let encrypted = false;
    if (row.ciphertext) {
      encrypted = true;
      const opened = crypto ? openChannelPayload(crypto, teamId, row.channelId, row.ciphertext, row.epoch) : null;
      if (opened) {
        body = opened.body;
        if (opened.kind) kind = opened.kind;
        if (opened.meetingPath) meetingPath = opened.meetingPath;
      } else {
        body = '[Encrypted message: verify this device to unlock]';
      }
    }
    return {
      id: row.id,
      channelId: row.channelId,
      parentId: row.parentId ?? null,
      authorId: row.authorId || 'member',
      authorName: row.authorName || 'Member',
      body,
      createdAt,
      kind,
      ...(meetingPath ? { meetingPath } : {}),
      ...(encrypted ? { encrypted: true } : {}),
    };
  }

  async listMessages(channelId: string, opts: { teamId?: string; parentId?: string } = {}): Promise<ChannelMessage[]> {
    const teamId = this.activeTeamId(opts.teamId);
    const crypto = teamId !== 'local' ? await this.d.teamCrypto?.(teamId).catch(() => null) : null;
    const byId = new Map<string, ChannelMessage>();

    const local = await this.findLocalChannel(channelId, teamId);
    if (local) {
      for (const m of local.messages) byId.set(m.id, m);
    }

    if (this.cloud && teamId !== 'local') {
      try {
        const rows = await this.cloud.listMessages(teamId, channelId);
        for (const row of rows) {
          const decoded = this.decodeCloudRow(row, teamId, crypto ?? null);
          byId.set(decoded.id, decoded);
        }
      } catch {
        // Offline: return local messages.
      }
    }

    let messages = [...byId.values()].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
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
  }): Promise<ChannelMessage> {
    const teamId = this.activeTeamId(input.teamId);
    const body = String(input.body ?? '').trim();
    if (!body) throw new Error('Type a message before sending.');
    const me = this.me();
    const createdAt = this.now();
    const id = randomUUID();
    const crypto = teamId !== 'local' ? await this.d.teamCrypto?.(teamId).catch(() => null) : null;

    let msg: ChannelMessage = {
      id,
      channelId: input.channelId,
      parentId: input.parentId ?? null,
      authorId: me.id,
      authorName: me.name,
      body,
      createdAt,
      kind: input.kind ?? 'message',
      ...(input.meetingPath ? { meetingPath: input.meetingPath } : {}),
      ...(crypto ? { encrypted: true } : {}),
    };

    if (this.cloud && teamId !== 'local') {
      try {
        const payload: CloudChannelMessageIn = crypto
          ? {
              id,
              parentId: input.parentId ?? null,
              ...sealChannelPayload(crypto, teamId, input.channelId, {
                body,
                kind: input.kind ?? 'message',
                ...(input.meetingPath ? { meetingPath: input.meetingPath } : {}),
              }),
              kind: input.kind ?? 'message',
            }
          : {
              id,
              parentId: input.parentId ?? null,
              body,
              kind: input.kind ?? 'message',
              ...(input.meetingPath ? { meetingPath: input.meetingPath } : {}),
            };
        const posted = await this.cloud.postMessage(teamId, input.channelId, payload);
        msg = {
          ...msg,
          id: posted.id || id,
          createdAt: typeof posted.createdAt === 'number' ? posted.createdAt : Date.parse(String(posted.createdAt)) || createdAt,
          ...(crypto ? { encrypted: true } : {}),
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
    const nextMessages = [...(existing?.messages ?? []), msg];
    await this.writeLocalChannelFile(teamId, channelMeta, nextMessages);

    // Sending counts as reading up to now
    const readState = await this.loadReadState();
    readState.readAt[input.channelId] = Math.max(readState.readAt[input.channelId] ?? 0, msg.createdAt);
    await this.saveReadState(readState);
    this.d.onChanged?.();
    return msg;
  }

  async markRead(channelId: string, teamIdArg?: string): Promise<{ channelId: string; lastReadAt: number }> {
    const teamId = this.activeTeamId(teamIdArg);
    const readAt = this.now();
    const readState = await this.loadReadState();
    readState.readAt[channelId] = Math.max(readState.readAt[channelId] ?? 0, readAt);
    const slug = slugifyChannelName(channelId);
    readState.readAt[slug] = Math.max(readState.readAt[slug] ?? 0, readAt);
    await this.saveReadState(readState);

    if (this.cloud && teamId !== 'local' && this.cloud.markRead) {
      await this.cloud.markRead(teamId, channelId, readAt).catch(() => undefined);
    }
    this.d.onChanged?.();
    return { channelId, lastReadAt: readAt };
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
