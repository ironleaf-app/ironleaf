// SPDX-License-Identifier: AGPL-3.0-or-later
// Stage 1A Encrypted Team Channels client & live session for Ironleaf Phone:
//   - GET  /api/v1/teams/:teamId/channels
//   - GET  /api/v1/teams/:teamId/channels/:channelId/messages
//   - POST /api/v1/teams/:teamId/channels/:channelId/messages
//   - POST /api/v1/teams/:teamId/channels/:channelId/messages/:msgId/reactions
//   - POST /api/v1/teams/:teamId/channels/:channelId/read
//   - POST /api/v1/ws-ticket ({ scope: "team-events", teamId }) -> wss://.../api/v1/teams/:teamId/events?ticket=...
// All message bodies are E2EE sealed/opened with the phone's TeamKeyRing; offline read cache stays wrapped in IDB.

import { SyncHttpError } from '../../src/main/sync/protocol';
import { fromUtf8, utf8 } from './sync/bytes';
import { ReadOnlyVaultError } from './sync/engine';
import type { TeamKeyRing } from './sync/team-keys';

export interface TeamChannel {
  id: string;
  teamId: string;
  vaultId: string | null;
  slug: string;
  name: string;
  topic: string;
  kind: 'channel' | 'dm';
  keyEpoch: number;
  archivedAt: string | null;
  createdAt: string;
  lastReadId: number;
  lastMessageId: number;
  unreadCount: number;
}

export interface ChannelReaction {
  emoji: string;
  count: number;
  mine: boolean;
}

export interface WireChannelMessage {
  id: number;
  channelId: string;
  teamId: string;
  senderAccountId: string;
  senderDeviceId?: string | null;
  sender?: {
    accountId: string;
    name: string | null;
    email: string | null;
  };
  parentId: number | null;
  keyEpoch: number;
  nonce: string;
  ciphertext: string;
  hasMentions?: boolean;
  replyCount?: number;
  pinned?: boolean;
  reactions?: ChannelReaction[];
  editedAt?: string | null;
  deletedAt?: string | null;
  createdAt: string;
}

export interface DecryptedChannelMessage {
  id: number;
  channelId: string;
  teamId: string;
  senderAccountId: string;
  senderName: string;
  parentId: number | null;
  keyEpoch: number;
  body: string;
  decryptError?: boolean;
  hasMentions: boolean;
  replyCount: number;
  pinned: boolean;
  reactions: ChannelReaction[];
  editedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
}

export interface PostChannelMessageBody {
  nonce: string;
  ciphertext: string;
  keyEpoch: number;
  parentId?: number;
  hasMentions?: boolean;
}

export interface TeamChannelsApi {
  listChannels(teamId: string): Promise<TeamChannel[]>;
  listMessages(
    teamId: string,
    channelId: string,
    opts?: { before?: number; limit?: number; parentId?: number },
  ): Promise<{ messages: WireChannelMessage[]; hasMore: boolean; nextBefore: number | null }>;
  postMessage(teamId: string, channelId: string, body: PostChannelMessageBody): Promise<WireChannelMessage>;
  toggleReaction(
    teamId: string,
    channelId: string,
    msgId: number,
    emoji: string,
  ): Promise<{ messageId: number; channelId: string; emoji: string; added: boolean; reactions: ChannelReaction[] }>;
  markRead(teamId: string, channelId: string, lastReadId: number): Promise<{ channelId: string; lastReadId: number }>;
  wsTicket(teamId: string): Promise<{ ticket: string; expiresIn?: number }>;
}

export type ChannelWsState = 'disconnected' | 'connecting' | 'connected' | 'offline';

export interface ChannelsSnapshot {
  channels: TeamChannel[];
  activeChannelId: string | null;
  messagesByChannel: Record<string, DecryptedChannelMessage[]>;
  hasMoreByChannel: Record<string, boolean>;
  wsState: ChannelWsState;
  onlineCount: number;
  offlineCache: boolean;
  loading: boolean;
  error: string;
}

export interface ChannelsCacheKv {
  getWrapped(name: string): Promise<Uint8Array | null>;
  putWrapped(name: string, value: Uint8Array): Promise<void>;
}

export interface WebSocketLike {
  readonly readyState: number;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  onclose: ((ev: { code?: number }) => void) | null;
  send(data: string): void;
  close(code?: number): void;
}

const enc = encodeURIComponent;

/** Detects `@name` or `@"Full Name"` mentions in a channel message before encryption. */
export function detectMentions(body: string): boolean {
  return /(?:^|[\s([{])@(?:"[^"\n]{1,64}"|[A-Za-z][A-Za-z0-9._-]{0,63})/.test(body);
}

/** Converts an HTTP(S) API base into the wss:// team-events WebSocket URL with single-use ticket. */
export function wsUrlForTeamEvents(apiBase: string, teamId: string, ticket: string): string {
  const base = apiBase.replace(/\/$/, '').replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
  return `${base}/teams/${enc(teamId)}/events?ticket=${enc(ticket)}`;
}

/** Builds the strict Stage 1A POST /messages body without sending forbidden extra keys. */
export function buildPostMessagePayload(input: {
  nonce: string;
  ciphertext: string;
  keyEpoch: number;
  parentId?: number | null;
  hasMentions?: boolean;
}): PostChannelMessageBody {
  return {
    nonce: input.nonce,
    ciphertext: input.ciphertext,
    keyEpoch: input.keyEpoch,
    ...(input.parentId ? { parentId: input.parentId } : {}),
    ...(input.hasMentions ? { hasMentions: true } : {}),
  };
}

export class HttpTeamChannelsClient implements TeamChannelsApi {
  constructor(
    readonly apiBase: string,
    private readonly token: () => Promise<string | null>,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  private async call<T>(method: string, route: string, body?: unknown): Promise<T> {
    const token = await this.token();
    if (!token) throw new SyncHttpError(401, 'signed-out', 'Sign in to your Ironleaf account.');
    const headers: Record<string, string> = { authorization: `Bearer ${token}`, accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await this.fetchFn(`${this.apiBase.replace(/\/$/, '')}${route}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      credentials: 'omit',
      cache: 'no-store',
    });
    if (!res.ok) {
      let code = 'error';
      try {
        const j = (await res.json()) as { error?: string };
        if (typeof j?.error === 'string') code = j.error;
      } catch {}
      throw new SyncHttpError(res.status, code);
    }
    return (res.status === 204 ? undefined : await res.json()) as T;
  }

  async listChannels(teamId: string): Promise<TeamChannel[]> {
    const res = await this.call<{ channels?: TeamChannel[] }>('GET', `/teams/${enc(teamId)}/channels`);
    return res.channels ?? [];
  }

  async listMessages(
    teamId: string,
    channelId: string,
    opts: { before?: number; limit?: number; parentId?: number } = {},
  ): Promise<{ messages: WireChannelMessage[]; hasMore: boolean; nextBefore: number | null }> {
    const q = new URLSearchParams();
    q.set('limit', String(opts.limit ?? 50));
    if (opts.before) q.set('before', String(opts.before));
    if (opts.parentId) q.set('parentId', String(opts.parentId));
    const res = await this.call<{ messages?: WireChannelMessage[]; hasMore?: boolean; nextBefore?: number | null }>(
      'GET',
      `/teams/${enc(teamId)}/channels/${enc(channelId)}/messages?${q}`,
    );
    return {
      messages: res.messages ?? [],
      hasMore: Boolean(res.hasMore),
      nextBefore: res.nextBefore ?? null,
    };
  }

  postMessage(teamId: string, channelId: string, body: PostChannelMessageBody): Promise<WireChannelMessage> {
    return this.call<WireChannelMessage>('POST', `/teams/${enc(teamId)}/channels/${enc(channelId)}/messages`, body);
  }

  toggleReaction(
    teamId: string,
    channelId: string,
    msgId: number,
    emoji: string,
  ): Promise<{ messageId: number; channelId: string; emoji: string; added: boolean; reactions: ChannelReaction[] }> {
    return this.call('POST', `/teams/${enc(teamId)}/channels/${enc(channelId)}/messages/${msgId}/reactions`, { emoji });
  }

  markRead(teamId: string, channelId: string, lastReadId: number): Promise<{ channelId: string; lastReadId: number }> {
    return this.call('POST', `/teams/${enc(teamId)}/channels/${enc(channelId)}/read`, { lastReadId });
  }

  wsTicket(teamId: string): Promise<{ ticket: string; expiresIn?: number }> {
    return this.call('POST', '/ws-ticket', { scope: 'team-events', teamId });
  }
}

export async function decryptWireMessage(
  keys: TeamKeyRing,
  teamId: string,
  wire: WireChannelMessage,
): Promise<DecryptedChannelMessage> {
  const senderName =
    wire.sender?.name?.trim() ||
    wire.sender?.email?.split('@')[0] ||
    'Team member';

  if (wire.deletedAt || !wire.ciphertext) {
    return {
      id: wire.id,
      channelId: wire.channelId,
      teamId: wire.teamId || teamId,
      senderAccountId: wire.senderAccountId,
      senderName,
      parentId: wire.parentId ?? null,
      keyEpoch: wire.keyEpoch,
      body: '',
      hasMentions: false,
      replyCount: Number(wire.replyCount ?? 0),
      pinned: Boolean(wire.pinned),
      reactions: Array.isArray(wire.reactions) ? wire.reactions : [],
      editedAt: wire.editedAt ?? null,
      deletedAt: wire.deletedAt ?? null,
      createdAt: wire.createdAt,
    };
  }

  let body = '';
  let decryptError = false;
  try {
    body = await keys.openChannelMessage(teamId, wire.channelId, {
      keyEpoch: wire.keyEpoch,
      nonce: wire.nonce,
      ciphertext: wire.ciphertext,
    });
  } catch {
    body = 'Encrypted message (waiting for updated team key)';
    decryptError = true;
  }

  return {
    id: wire.id,
    channelId: wire.channelId,
    teamId: wire.teamId || teamId,
    senderAccountId: wire.senderAccountId,
    senderName,
    parentId: wire.parentId ?? null,
    keyEpoch: wire.keyEpoch,
    body,
    ...(decryptError ? { decryptError: true } : {}),
    hasMentions: Boolean(wire.hasMentions),
    replyCount: Number(wire.replyCount ?? 0),
    pinned: Boolean(wire.pinned),
    reactions: Array.isArray(wire.reactions) ? wire.reactions : [],
    editedAt: wire.editedAt ?? null,
    deletedAt: wire.deletedAt ?? null,
    createdAt: wire.createdAt,
  };
}

interface CachedChannelsState {
  v: 1;
  channels: TeamChannel[];
  messagesByChannel: Record<string, DecryptedChannelMessage[]>;
}

export interface TeamChannelsSessionDeps {
  teamId: string;
  vaultId: string;
  apiBase: string;
  api: TeamChannelsApi;
  keys: TeamKeyRing;
  kv?: ChannelsCacheKv;
  readOnly: () => boolean;
  online: () => boolean;
  wsFactory?: (url: string) => WebSocketLike;
  onChange: () => void;
}

const MAX_CACHED_PER_CHANNEL = 60;

export class TeamChannelsSession {
  state: ChannelsSnapshot = {
    channels: [],
    activeChannelId: null,
    messagesByChannel: {},
    hasMoreByChannel: {},
    wsState: 'disconnected',
    onlineCount: 0,
    offlineCache: false,
    loading: false,
    error: '',
  };

  private ws: WebSocketLike | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private pingTimer: ReturnType<typeof setInterval> | undefined;
  private reconnectAttempt = 0;
  private closed = false;
  private myAccountId: string | null = null;
  private onlineMembers = new Set<string>();

  constructor(private readonly d: TeamChannelsSessionDeps) {}

  private cacheKey(): string {
    return `channels-cache:${this.d.vaultId}`;
  }

  private emit(patch: Partial<ChannelsSnapshot>) {
    this.state = { ...this.state, ...patch };
    this.d.onChange();
  }

  private async loadCache(): Promise<void> {
    if (!this.d.kv) return;
    try {
      const raw = await this.d.kv.getWrapped(this.cacheKey());
      if (!raw) return;
      const parsed = JSON.parse(fromUtf8(raw)) as CachedChannelsState;
      if (parsed?.v === 1 && Array.isArray(parsed.channels)) {
        this.emit({
          channels: parsed.channels,
          messagesByChannel: parsed.messagesByChannel ?? {},
          offlineCache: !this.d.online(),
        });
      }
    } catch {}
  }

  private async saveCache(): Promise<void> {
    if (!this.d.kv) return;
    try {
      const trimmed: Record<string, DecryptedChannelMessage[]> = {};
      for (const [cid, list] of Object.entries(this.state.messagesByChannel)) {
        trimmed[cid] = list.slice(-MAX_CACHED_PER_CHANNEL);
      }
      const payload: CachedChannelsState = {
        v: 1,
        channels: this.state.channels,
        messagesByChannel: trimmed,
      };
      await this.d.kv.putWrapped(this.cacheKey(), utf8(JSON.stringify(payload)));
    } catch {}
  }

  /** Starts the session: loads sealed offline cache immediately, fetches channels, and opens live WebSocket. */
  async start(): Promise<void> {
    await this.loadCache();
    await this.refreshChannels();
    this.connectWs();
  }

  async refreshChannels(): Promise<TeamChannel[]> {
    if (!this.d.online()) {
      this.emit({ wsState: 'offline', offlineCache: true, loading: false });
      return this.state.channels;
    }
    this.emit({ loading: true, error: '' });
    try {
      const channels = await this.d.api.listChannels(this.d.teamId);
      this.emit({ channels, offlineCache: false, loading: false, error: '' });
      void this.saveCache();
      if (this.state.activeChannelId && channels.some((c) => c.id === this.state.activeChannelId)) {
        await this.loadMessages(this.state.activeChannelId);
      }
      return channels;
    } catch (err) {
      const offline = !(err instanceof SyncHttpError) || err.status >= 500;
      this.emit({
        loading: false,
        offlineCache: offline && this.state.channels.length > 0,
        error: offline ? '' : (err as Error).message,
      });
      return this.state.channels;
    }
  }

  async openChannel(channelId: string | null): Promise<void> {
    this.emit({ activeChannelId: channelId, error: '' });
    if (!channelId) return;
    await this.loadMessages(channelId);
  }

  async loadMessages(channelId: string, opts: { before?: number } = {}): Promise<DecryptedChannelMessage[]> {
    if (!this.d.online()) {
      this.emit({ offlineCache: true });
      return this.state.messagesByChannel[channelId] ?? [];
    }
    this.emit({ loading: true, error: '' });
    try {
      const res = await this.d.api.listMessages(this.d.teamId, channelId, { before: opts.before, limit: 50 });
      const decrypted = await Promise.all(res.messages.map((m) => decryptWireMessage(this.d.keys, this.d.teamId, m)));
      // API returns newest-first; sort chronologically ascending for chat display.
      const existing = opts.before ? (this.state.messagesByChannel[channelId] ?? []) : [];
      const merged = mergeMessages(existing, decrypted);
      this.emit({
        messagesByChannel: { ...this.state.messagesByChannel, [channelId]: merged },
        hasMoreByChannel: { ...this.state.hasMoreByChannel, [channelId]: res.hasMore },
        offlineCache: false,
        loading: false,
        error: '',
      });
      void this.saveCache();

      // Mark read when opening the latest page of the active channel.
      if (!opts.before && merged.length > 0 && this.state.activeChannelId === channelId) {
        const lastId = merged[merged.length - 1]!.id;
        void this.markRead(channelId, lastId);
      }
      return merged;
    } catch (err) {
      const offline = !(err instanceof SyncHttpError) || err.status >= 500;
      this.emit({
        loading: false,
        offlineCache: offline,
        error: offline ? '' : (err as Error).message,
      });
      return this.state.messagesByChannel[channelId] ?? [];
    }
  }

  /** Encrypts and sends a message to the channel (viewers strictly blocked). */
  async sendMessage(channelId: string, body: string, parentId?: number | null): Promise<DecryptedChannelMessage> {
    if (this.d.readOnly()) throw new ReadOnlyVaultError('Viewers can read team channels, not send messages.');
    const trimmed = body.trim();
    if (!trimmed) throw new Error('Write a message first.');
    const sealed = await this.d.keys.sealChannelMessage(this.d.teamId, channelId, trimmed);
    const payload = buildPostMessagePayload({
      nonce: sealed.nonce,
      ciphertext: sealed.ciphertext,
      keyEpoch: sealed.keyEpoch,
      ...(parentId ? { parentId } : {}),
      ...(detectMentions(trimmed) ? { hasMentions: true } : {}),
    });
    const wire = await this.d.api.postMessage(this.d.teamId, channelId, payload);
    const decrypted = await decryptWireMessage(this.d.keys, this.d.teamId, wire);
    this.upsertMessage(channelId, decrypted);
    void this.markRead(channelId, decrypted.id);
    return decrypted;
  }

  /** Toggles an emoji reaction on a message (viewers strictly blocked). */
  async toggleReaction(channelId: string, msgId: number, emoji: string): Promise<ChannelReaction[]> {
    if (this.d.readOnly()) throw new ReadOnlyVaultError('Viewers can read team channels, not add reactions.');
    const res = await this.d.api.toggleReaction(this.d.teamId, channelId, msgId, emoji);
    this.updateMessageReactions(channelId, msgId, res.reactions);
    return res.reactions;
  }

  async markRead(channelId: string, lastReadId: number): Promise<void> {
    if (!this.d.online() || lastReadId <= 0) return;
    try {
      const res = await this.d.api.markRead(this.d.teamId, channelId, lastReadId);
      const channels = this.state.channels.map((c) =>
        c.id === channelId ? { ...c, lastReadId: Math.max(c.lastReadId, res.lastReadId), unreadCount: 0 } : c,
      );
      this.emit({ channels });
      void this.saveCache();
    } catch {}
  }

  private upsertMessage(channelId: string, msg: DecryptedChannelMessage) {
    const existing = this.state.messagesByChannel[channelId] ?? [];
    const merged = mergeMessages(existing, [msg]);
    const isActive = this.state.activeChannelId === channelId;
    const isMine = !!this.myAccountId && msg.senderAccountId === this.myAccountId;
    const wasNew = !existing.some((m) => m.id === msg.id);
    const channels = this.state.channels.map((c) => {
      if (c.id !== channelId) return c;
      return {
        ...c,
        lastMessageId: Math.max(c.lastMessageId, msg.id),
        unreadCount: wasNew && !isActive && !isMine ? c.unreadCount + 1 : isActive ? 0 : c.unreadCount,
      };
    });
    this.emit({
      channels,
      messagesByChannel: { ...this.state.messagesByChannel, [channelId]: merged },
    });
    void this.saveCache();
  }

  private updateMessageReactions(channelId: string, msgId: number, reactions: ChannelReaction[]) {
    const list = this.state.messagesByChannel[channelId];
    if (!list) return;
    const next = list.map((m) => (m.id === msgId ? { ...m, reactions } : m));
    this.emit({ messagesByChannel: { ...this.state.messagesByChannel, [channelId]: next } });
    void this.saveCache();
  }

  /** Handles an incoming JSON frame from wss://.../api/v1/teams/:teamId/events. */
  async handleWsEvent(raw: string): Promise<void> {
    let evt: Record<string, unknown>;
    try {
      evt = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }
    const name = typeof evt.event === 'string' ? evt.event : '';
    const type = typeof evt.type === 'string' ? evt.type : '';
    const action = typeof evt.action === 'string' ? evt.action : '';

    if (name === 'presence.snapshot' || (type === 'presence' && action === 'snapshot')) {
      if (typeof evt.you === 'string') this.myAccountId = evt.you;
      const members = Array.isArray(evt.members) ? (evt.members as { accountId?: string }[]) : [];
      this.onlineMembers = new Set(members.map((m) => m.accountId).filter((x): x is string => typeof x === 'string'));
      this.emit({ onlineCount: this.onlineMembers.size });
      return;
    }

    if (name === 'presence.update' || type === 'presence') {
      if (action === 'offline' && typeof evt.accountId === 'string') {
        this.onlineMembers.delete(evt.accountId);
      } else {
        const member = evt.member as { accountId?: string } | undefined;
        if (member?.accountId) this.onlineMembers.add(member.accountId);
      }
      this.emit({ onlineCount: this.onlineMembers.size });
      return;
    }

    if (
      name === 'channel.message' ||
      name === 'channel.message_updated' ||
      (type === 'message' && (action === 'created' || action === 'updated'))
    ) {
      const wire = evt.message as WireChannelMessage | undefined;
      if (!wire || typeof wire.id !== 'number' || typeof wire.channelId !== 'string') return;
      const decrypted = await decryptWireMessage(this.d.keys, this.d.teamId, wire);
      this.upsertMessage(wire.channelId, decrypted);
      if (this.state.activeChannelId === wire.channelId && action === 'created') {
        void this.markRead(wire.channelId, decrypted.id);
      }
      return;
    }

    if (name === 'channel.message_deleted' || (type === 'message' && action === 'deleted')) {
      const channelId = typeof evt.channelId === 'string' ? evt.channelId : '';
      const messageId = typeof evt.messageId === 'number' ? evt.messageId : 0;
      if (!channelId || !messageId) return;
      const list = this.state.messagesByChannel[channelId];
      if (!list) return;
      const deletedAt = typeof evt.deletedAt === 'string' ? evt.deletedAt : new Date().toISOString();
      const next = list.map((m) => (m.id === messageId ? { ...m, body: '', reactions: [], deletedAt } : m));
      this.emit({ messagesByChannel: { ...this.state.messagesByChannel, [channelId]: next } });
      void this.saveCache();
      return;
    }

    if (name === 'channel.reaction' || type === 'channel.reaction') {
      const channelId = typeof evt.channelId === 'string' ? evt.channelId : '';
      const messageId = typeof evt.messageId === 'number' ? evt.messageId : 0;
      const reactions = Array.isArray(evt.reactions) ? (evt.reactions as ChannelReaction[]) : null;
      if (channelId && messageId && reactions) {
        this.updateMessageReactions(channelId, messageId, reactions);
      }
      return;
    }

    if (name === 'channel.read' || type === 'channel.read') {
      const channelId = typeof evt.channelId === 'string' ? evt.channelId : '';
      const accountId = typeof evt.accountId === 'string' ? evt.accountId : '';
      const lastReadId = Number(evt.lastReadId ?? 0);
      if (channelId && this.myAccountId && accountId === this.myAccountId && lastReadId > 0) {
        const channels = this.state.channels.map((c) =>
          c.id === channelId ? { ...c, lastReadId: Math.max(c.lastReadId, lastReadId), unreadCount: 0 } : c,
        );
        this.emit({ channels });
      }
    }
  }

  /** Opens a fresh single-use ticket WebSocket connection to /teams/:teamId/events with automatic backoff reconnect. */
  connectWs(): void {
    if (this.closed) return;
    if (!this.d.online()) {
      this.emit({ wsState: 'offline' });
      return;
    }
    const makeWs =
      this.d.wsFactory ??
      (typeof WebSocket !== 'undefined' ? (url: string) => new WebSocket(url) as unknown as WebSocketLike : null);
    if (!makeWs) return;
    if (this.ws && (this.ws.readyState === 0 || this.ws.readyState === 1)) return;

    clearTimeout(this.reconnectTimer);
    this.emit({ wsState: 'connecting' });

    void (async () => {
      try {
        const { ticket } = await this.d.api.wsTicket(this.d.teamId);
        if (this.closed) return;
        const url = wsUrlForTeamEvents(this.d.apiBase, this.d.teamId, ticket);
        const ws = makeWs(url);
        this.ws = ws;
        ws.onopen = () => {
          if (this.closed || this.ws !== ws) return;
          this.reconnectAttempt = 0;
          this.emit({ wsState: 'connected', offlineCache: false });
          clearInterval(this.pingTimer);
          this.pingTimer = setInterval(() => {
            if (this.ws?.readyState === 1) {
              try {
                this.ws.send(JSON.stringify({ type: 'ping' }));
              } catch {}
            }
          }, 30_000);
        };
        ws.onmessage = (ev) => {
          if (typeof ev.data === 'string') void this.handleWsEvent(ev.data);
        };
        ws.onerror = () => {
          // Close handler will trigger backoff reconnect.
        };
        ws.onclose = (ev) => {
          if (this.ws === ws) this.ws = null;
          clearInterval(this.pingTimer);
          if (this.closed) return;
          // 1008 (policy / kicked / token expired): stop auto-reconnecting immediately.
          if (ev?.code === 1008) {
            this.emit({ wsState: 'disconnected' });
            return;
          }
          this.scheduleReconnect();
        };
      } catch (err) {
        if (this.closed) return;
        if (err instanceof SyncHttpError && (err.status === 401 || err.status === 403 || err.status === 404)) {
          this.emit({ wsState: 'disconnected' });
          return;
        }
        this.scheduleReconnect();
      }
    })();
  }

  private scheduleReconnect() {
    if (this.closed) return;
    if (!this.d.online()) {
      this.emit({ wsState: 'offline' });
      return;
    }
    const delay = Math.min(30_000, 1000 * 2 ** Math.min(this.reconnectAttempt, 5));
    this.reconnectAttempt++;
    this.emit({ wsState: 'disconnected' });
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => this.connectWs(), delay);
  }

  onOnline(): void {
    this.reconnectAttempt = 0;
    void this.refreshChannels();
    this.connectWs();
  }

  onOffline(): void {
    clearTimeout(this.reconnectTimer);
    clearInterval(this.pingTimer);
    try {
      this.ws?.close(1000);
    } catch {}
    this.ws = null;
    this.emit({ wsState: 'offline', offlineCache: this.state.channels.length > 0 });
  }

  close(): void {
    this.closed = true;
    clearTimeout(this.reconnectTimer);
    clearInterval(this.pingTimer);
    try {
      this.ws?.close(1000);
    } catch {}
    this.ws = null;
  }
}

function mergeMessages(
  base: readonly DecryptedChannelMessage[],
  incoming: readonly DecryptedChannelMessage[],
): DecryptedChannelMessage[] {
  const byId = new Map<number, DecryptedChannelMessage>();
  for (const m of base) byId.set(m.id, m);
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}
