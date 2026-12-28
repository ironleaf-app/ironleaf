// SPDX-License-Identifier: AGPL-3.0-or-later
// Resilient real-time WebSocket client for Ironleaf Cloud `/api/v1/teams/:teamId/events`.
// Obtains a short-lived single-use ticket via `POST /api/v1/ws-ticket` (falling back to bearer
// auth when needed), maintains automatic exponential-backoff reconnects, sends periodic keepalive
// pings, tracks live team presence (Online / Away / In a meeting), and dispatches incoming E2EE
// channel message events & cloud notifications without requiring page refreshes.

import type { TeamPresenceMember, TeamPresenceStatus } from '../../shared/team-channels';
import type { HuddleLiveEvent, HuddleParticipant, HuddleSignalType } from '../../shared/team-huddles';
import type { CloudChannelMessageRow } from './channels';

export interface EventsSocketLike {
  readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: { code?: number; reason?: string }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}

export type EventsSocketFactory = (url: string, opts?: { headers?: Record<string, string>; protocols?: string[] }) => EventsSocketLike;

export type IncomingCloudMessageEvent =
  | { action: 'created' | 'updated'; teamId: string; channelId: string; message: CloudChannelMessageRow }
  | { action: 'deleted'; teamId: string; channelId: string; messageId: number; deletedAt: string | null };

export interface IncomingCloudNotificationEvent {
  teamId: string;
  notification: {
    id: string;
    accountId?: string;
    teamId?: string | null;
    kind?: string;
    entityUri?: string;
    title?: string;
    preview?: string;
    readAt?: string | null;
    createdAt?: string;
  };
}

export interface TeamEventsClientDeps {
  /** Ironleaf Cloud API base URL (e.g. `https://ironleaf.kaitiaki-it.com/api/v1`). */
  apiBase: () => string;
  /** Returns a valid bearer access token, or null when signed out. */
  token: () => Promise<string | null>;
  /** Optional registered device id (sent to `POST /ws-ticket`). */
  deviceId?: () => string | undefined;
  fetchFn?: typeof fetch;
  /** Custom WebSocket factory (defaults to Node/Electron global `WebSocket`). */
  createSocket?: EventsSocketFactory;
  onMessage?: (event: IncomingCloudMessageEvent) => Promise<void> | void;
  onNotification?: (event: IncomingCloudNotificationEvent) => Promise<void> | void;
  onPresence?: (teamId: string, members: TeamPresenceMember[]) => void;
  onHuddle?: (event: HuddleLiveEvent) => Promise<void> | void;
  log?: (message: string) => void;
  initialBackoffMs?: number;
  maxBackoffMs?: number;
  pingIntervalMs?: number;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEVICE_RE = /^[A-Za-z0-9_-]{8,64}$/;
const DEFAULT_INITIAL_BACKOFF_MS = 1_000;
const DEFAULT_MAX_BACKOFF_MS = 30_000;
const DEFAULT_PING_INTERVAL_MS = 25_000;

function toPresenceMember(raw: unknown): TeamPresenceMember | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.accountId !== 'string' || !o.accountId) return null;
  const status: TeamPresenceStatus =
    o.status === 'active' || o.status === 'away' || o.status === 'online' ? o.status : 'online';
  const activeRoom = typeof o.activeRoom === 'string' && o.activeRoom.trim() ? o.activeRoom.trim() : null;
  return {
    accountId: o.accountId,
    name: typeof o.name === 'string' ? o.name : null,
    role: typeof o.role === 'string' ? o.role : 'member',
    status,
    activeRoom,
    inMeeting: activeRoom ? /^meeting(?::|$)|^in-meeting$/i.test(activeRoom) : false,
    connections: typeof o.connections === 'number' && Number.isFinite(o.connections) ? o.connections : 1,
    updatedAt: typeof o.updatedAt === 'string' ? o.updatedAt : new Date().toISOString(),
  };
}

function toHuddleParticipant(raw: unknown): HuddleParticipant | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const accountId =
    typeof o.accountId === 'string' && o.accountId.trim()
      ? o.accountId.trim()
      : typeof o.userId === 'string' && o.userId.trim()
        ? o.userId.trim()
        : '';
  if (!accountId) return null;
  const name = typeof o.name === 'string' && o.name.trim() ? o.name.trim() : 'Teammate';
  return {
    accountId,
    name,
    muted: Boolean(o.muted),
    screenSharing: Boolean(o.screenSharing),
    ...(typeof o.speaking === 'boolean' ? { speaking: o.speaking } : {}),
    joinedAt: typeof o.joinedAt === 'string' && o.joinedAt.trim() ? o.joinedAt : new Date().toISOString(),
  };
}

function parseHuddleSignalType(raw: unknown): HuddleSignalType | null {
  if (raw === 'offer' || raw === 'answer' || raw === 'ice') return raw;
  return null;
}

function parseHuddleFrame(teamId: string, frame: Record<string, unknown>): HuddleLiveEvent | null {
  const frameType = typeof frame.type === 'string' ? frame.type : '';
  const action = typeof frame.action === 'string' ? frame.action : '';
  const normalizedKind =
    frameType === 'huddle.joined' || (frameType === 'huddle' && action === 'joined')
      ? 'huddle.joined'
      : frameType === 'huddle.left' || (frameType === 'huddle' && action === 'left')
        ? 'huddle.left'
        : frameType === 'huddle.state' || (frameType === 'huddle' && action === 'state')
          ? 'huddle.state'
          : frameType === 'huddle.signal' || (frameType === 'huddle' && action === 'signal')
            ? 'huddle.signal'
            : null;
  if (!normalizedKind) return null;

  const frameTeam = typeof frame.teamId === 'string' && frame.teamId.trim() ? frame.teamId.trim() : teamId;
  const channelId = typeof frame.channelId === 'string' ? frame.channelId.trim() : '';
  if (!channelId) return null;

  if (normalizedKind === 'huddle.joined') {
    const participant = toHuddleParticipant(frame.participant ?? frame);
    if (!participant) return null;
    return {
      type: 'huddle.joined',
      teamId: frameTeam,
      channelId,
      participant,
      ...(typeof frame.startedAt === 'string' && frame.startedAt ? { startedAt: frame.startedAt } : {}),
    };
  }

  if (normalizedKind === 'huddle.left') {
    const accountId =
      typeof frame.accountId === 'string' && frame.accountId.trim()
        ? frame.accountId.trim()
        : typeof frame.userId === 'string' && frame.userId.trim()
          ? frame.userId.trim()
          : '';
    if (!accountId) return null;
    return {
      type: 'huddle.left',
      teamId: frameTeam,
      channelId,
      accountId,
    };
  }

  if (normalizedKind === 'huddle.state') {
    const accountId =
      typeof frame.accountId === 'string' && frame.accountId.trim()
        ? frame.accountId.trim()
        : typeof frame.userId === 'string' && frame.userId.trim()
          ? frame.userId.trim()
          : '';
    if (!accountId) return null;
    const stateObj =
      frame.state && typeof frame.state === 'object' ? (frame.state as Record<string, unknown>) : frame;
    return {
      type: 'huddle.state',
      teamId: frameTeam,
      channelId,
      accountId,
      ...(typeof stateObj.muted === 'boolean' ? { muted: stateObj.muted } : {}),
      ...(typeof stateObj.screenSharing === 'boolean' ? { screenSharing: stateObj.screenSharing } : {}),
      ...(typeof stateObj.speaking === 'boolean' ? { speaking: stateObj.speaking } : {}),
    };
  }

  const fromUserId =
    typeof frame.fromUserId === 'string' && frame.fromUserId.trim()
      ? frame.fromUserId.trim()
      : typeof frame.fromAccountId === 'string' && frame.fromAccountId.trim()
        ? frame.fromAccountId.trim()
        : '';
  const toUserId =
    typeof frame.toUserId === 'string' && frame.toUserId.trim()
      ? frame.toUserId.trim()
      : typeof frame.toAccountId === 'string' && frame.toAccountId.trim()
        ? frame.toAccountId.trim()
        : '';
  const signalType = parseHuddleSignalType(frame.signalType ?? frame.kind);
  if (!fromUserId || !toUserId || !signalType) return null;
  return {
    type: 'huddle.signal',
    teamId: frameTeam,
    channelId,
    fromUserId,
    ...(typeof frame.fromName === 'string' && frame.fromName.trim() ? { fromName: frame.fromName.trim() } : {}),
    toUserId,
    signalType,
    payload: frame.payload,
    ...(typeof frame.ts === 'string' && frame.ts ? { ts: frame.ts } : {}),
  };
}

function defaultSocketFactory(url: string, opts?: { headers?: Record<string, string>; protocols?: string[] }): EventsSocketLike {
  const WS = (globalThis as { WebSocket?: new (...args: unknown[]) => EventsSocketLike }).WebSocket;
  if (!WS) throw new Error('WebSocket is not available in this runtime.');
  if (opts?.headers && Object.keys(opts.headers).length > 0) {
    try {
      return new WS(url, { headers: opts.headers });
    } catch {
      // Fallback for WHATWG WebSocket implementations that accept subprotocols rather than options object
      if (opts.protocols?.length) return new WS(url, opts.protocols);
    }
  }
  if (opts?.protocols?.length) return new WS(url, opts.protocols);
  return new WS(url);
}

/** Builds a safe `ws:` / `wss:` URL for `/teams/:teamId/events` (rejecting insecure non-local `http:`). */
export function buildTeamEventsWsUrl(apiBase: string, teamId: string, ticket?: string | null): string {
  const base = apiBase.replace(/\/$/, '');
  const u = new URL(`${base}/teams/${encodeURIComponent(teamId)}/events`);
  const local =
    u.protocol === 'http:' &&
    (u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '[::1]');
  if (u.protocol !== 'https:' && !local) {
    throw new Error('Team live events require a secure HTTPS connection.');
  }
  u.protocol = local ? 'ws:' : 'wss:';
  if (ticket) u.searchParams.set('ticket', ticket);
  return u.toString();
}

export class TeamEventsClient {
  private teamId: string | null = null;
  private socket: EventsSocketLike | null = null;
  private closed = false;
  private connecting = false;
  private generation = 0;
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private presenceByTeam = new Map<string, Map<string, TeamPresenceMember>>();
  private localPresence: { status: TeamPresenceStatus; activeRoom: string | null } = {
    status: 'online',
    activeRoom: null,
  };

  constructor(private readonly d: TeamEventsClientDeps) {}

  private fetchFn(): typeof fetch {
    return this.d.fetchFn ?? fetch;
  }

  private createSocket(): EventsSocketFactory {
    return this.d.createSocket ?? defaultSocketFactory;
  }

  private initialBackoff(): number {
    return Math.max(20, this.d.initialBackoffMs ?? DEFAULT_INITIAL_BACKOFF_MS);
  }

  private maxBackoff(): number {
    return Math.max(this.initialBackoff(), this.d.maxBackoffMs ?? DEFAULT_MAX_BACKOFF_MS);
  }

  private pingInterval(): number {
    return Math.max(500, this.d.pingIntervalMs ?? DEFAULT_PING_INTERVAL_MS);
  }

  /** Returns the current live presence snapshot for `teamId`. */
  presenceFor(teamId: string): TeamPresenceMember[] {
    const map = this.presenceByTeam.get(teamId);
    if (!map) return [];
    return [...map.values()].sort((a, b) => (a.name || a.accountId).localeCompare(b.name || b.accountId));
  }

  /** Connects to (or switches to) `teamId`, or disconnects cleanly when `null`. */
  setTeam(teamId: string | null): void {
    const clean = typeof teamId === 'string' && UUID_RE.test(teamId.trim()) ? teamId.trim() : null;
    if (this.closed) return;
    if (clean === this.teamId && (this.socket || this.connecting || this.reconnectTimer)) return;
    this.teardownSocket();
    this.clearReconnect();
    this.reconnectAttempt = 0;
    this.teamId = clean;
    if (clean) {
      void this.connectOnce(clean, ++this.generation);
    }
  }

  /** Updates this client's presence (`online`, `active`, `away`, plus optional `activeRoom` like `'meeting'`). */
  setPresence(update: { status?: TeamPresenceStatus; activeRoom?: string | null }): void {
    if (update.status) this.localPresence.status = update.status;
    if (update.activeRoom !== undefined) this.localPresence.activeRoom = update.activeRoom;
    this.pushPresence();
  }

  /** Relays an outbound WebRTC huddle signal frame over the active team events WebSocket. */
  sendSignal(
    teamId: string,
    payload: { channelId: string; toUserId: string; signalType: HuddleSignalType; payload: unknown },
  ): boolean {
    const sock = this.socket;
    if (!sock || sock.readyState !== 1) return false;
    const cleanTeam = typeof teamId === 'string' ? teamId.trim() : '';
    if (!cleanTeam || (this.teamId && cleanTeam !== this.teamId)) return false;
    const channelId = typeof payload.channelId === 'string' ? payload.channelId.trim() : '';
    const toUserId = typeof payload.toUserId === 'string' ? payload.toUserId.trim() : '';
    if (!channelId || !toUserId) return false;
    try {
      sock.send(
        JSON.stringify({
          type: 'huddle.signal',
          teamId: cleanTeam,
          channelId,
          toUserId,
          signalType: payload.signalType,
          payload: payload.payload,
        }),
      );
      return true;
    } catch {
      return false;
    }
  }

  /** Permanently closes the client and cancels all timers. */
  close(): void {
    this.closed = true;
    this.generation++;
    this.teamId = null;
    this.clearReconnect();
    this.teardownSocket();
    this.presenceByTeam.clear();
  }

  /** Exposed for diagnostics and tests. */
  isConnected(): boolean {
    return !!this.socket && this.socket.readyState === 1;
  }

  private clearReconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private clearPing(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private teardownSocket(): void {
    this.clearPing();
    const sock = this.socket;
    this.socket = null;
    if (!sock) return;
    sock.onopen = null;
    sock.onmessage = null;
    sock.onclose = null;
    sock.onerror = null;
    try {
      if (sock.readyState === 0 || sock.readyState === 1) sock.close(1000);
    } catch {
      // ignore close errors
    }
  }

  private pushPresence(): void {
    const sock = this.socket;
    if (!sock || sock.readyState !== 1) return;
    try {
      sock.send(
        JSON.stringify({
          type: 'presence',
          status: this.localPresence.status,
          activeRoom: this.localPresence.activeRoom,
        }),
      );
    } catch {
      // ignore send errors on closing sockets
    }
  }

  /** Requests a single-use WS ticket from `POST /ws-ticket` matching cloud's `z.strictObject`. */
  async requestWsTicket(teamId: string, bearer: string): Promise<string | null> {
    const base = this.d.apiBase().replace(/\/$/, '');
    if (!base) return null;
    const rawDev = this.d.deviceId?.()?.trim();
    const body: Record<string, string> = { scope: 'team-events', teamId };
    if (rawDev && DEVICE_RE.test(rawDev)) body.deviceId = rawDev;
    try {
      const res = await this.fetchFn()(`${base}/ws-ticket`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${bearer}`,
          accept: 'application/json',
          'content-type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) return null;
      const data = (await res.json().catch(() => null)) as { ticket?: unknown } | null;
      return typeof data?.ticket === 'string' && data.ticket.length >= 20 ? data.ticket : null;
    } catch {
      return null;
    }
  }

  private scheduleReconnect(teamId: string, gen: number): void {
    if (this.closed || this.teamId !== teamId || gen !== this.generation) return;
    if (this.reconnectTimer) return;
    const delay = Math.min(this.maxBackoff(), Math.round(this.initialBackoff() * 2 ** Math.min(this.reconnectAttempt, 10)));
    this.reconnectAttempt++;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.closed || this.teamId !== teamId || gen !== this.generation) return;
      void this.connectOnce(teamId, gen);
    }, delay);
    this.reconnectTimer.unref?.();
  }

  private async connectOnce(teamId: string, gen: number): Promise<void> {
    if (this.closed || this.teamId !== teamId || gen !== this.generation) return;
    this.connecting = true;
    try {
      const apiBase = this.d.apiBase().trim();
      const token = await this.d.token().catch(() => null);
      if (this.closed || this.teamId !== teamId || gen !== this.generation) return;
      if (!apiBase || !token) {
        this.scheduleReconnect(teamId, gen);
        return;
      }

      const ticket = await this.requestWsTicket(teamId, token);
      if (this.closed || this.teamId !== teamId || gen !== this.generation) return;

      const url = buildTeamEventsWsUrl(apiBase, teamId, ticket);
      const sock = ticket
        ? this.createSocket()(url)
        : this.createSocket()(url, {
            headers: { authorization: `Bearer ${token}` },
            protocols: [`bearer.${Buffer.from(token, 'utf8').toString('base64url')}`],
          });

      this.socket = sock;

      sock.onopen = () => {
        if (this.socket !== sock || this.closed || gen !== this.generation) {
          try {
            sock.close(1000);
          } catch {}
          return;
        }
        this.reconnectAttempt = 0;
        this.pushPresence();
        this.clearPing();
        this.pingTimer = setInterval(() => {
          if (this.socket === sock && sock.readyState === 1) {
            try {
              sock.send(JSON.stringify({ type: 'ping' }));
            } catch {}
          }
        }, this.pingInterval());
        this.pingTimer.unref?.();
      };

      sock.onmessage = (ev) => {
        if (this.socket !== sock || this.closed) return;
        this.handleRawFrame(teamId, ev.data);
      };

      sock.onerror = () => {
        // Close event follows onerror in standard WS implementations; reconnect is scheduled on close.
      };

      sock.onclose = () => {
        if (this.socket !== sock) return;
        this.teardownSocket();
        this.scheduleReconnect(teamId, gen);
      };
    } catch (err) {
      this.d.log?.(`Team events WS connect failed: ${err instanceof Error ? err.message : String(err)}`);
      this.scheduleReconnect(teamId, gen);
    } finally {
      this.connecting = false;
    }
  }

  private handleRawFrame(teamId: string, raw: unknown): void {
    const text =
      typeof raw === 'string'
        ? raw
        : raw instanceof ArrayBuffer
          ? Buffer.from(raw).toString('utf8')
          : ArrayBuffer.isView(raw)
            ? Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength).toString('utf8')
            : '';
    if (!text) return;
    let frame: Record<string, unknown>;
    try {
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object') return;
      frame = parsed as Record<string, unknown>;
    } catch {
      return;
    }

    if (frame.type === 'pong' || frame.type === 'error') return;

    if (frame.type === 'presence') {
      const frameTeam = typeof frame.teamId === 'string' ? frame.teamId : teamId;
      let map = this.presenceByTeam.get(frameTeam);
      if (!map) {
        map = new Map();
        this.presenceByTeam.set(frameTeam, map);
      }
      if (frame.action === 'snapshot' && Array.isArray(frame.members)) {
        map.clear();
        for (const rawMember of frame.members) {
          const m = toPresenceMember(rawMember);
          if (m) map.set(m.accountId, m);
        }
        this.d.onPresence?.(frameTeam, this.presenceFor(frameTeam));
      } else if (frame.action === 'update') {
        const m = toPresenceMember(frame.member);
        if (m) {
          map.set(m.accountId, m);
          this.d.onPresence?.(frameTeam, this.presenceFor(frameTeam));
        }
      } else if (frame.action === 'offline' && typeof frame.accountId === 'string') {
        map.delete(frame.accountId);
        this.d.onPresence?.(frameTeam, this.presenceFor(frameTeam));
      }
      return;
    }

    if (frame.type === 'message') {
      const frameTeam = typeof frame.teamId === 'string' ? frame.teamId : teamId;
      const channelId = typeof frame.channelId === 'string' ? frame.channelId : '';
      if (!channelId) return;
      if ((frame.action === 'created' || frame.action === 'updated') && frame.message && typeof frame.message === 'object') {
        void Promise.resolve(
          this.d.onMessage?.({
            action: frame.action,
            teamId: frameTeam,
            channelId,
            message: frame.message as CloudChannelMessageRow,
          }),
        ).catch(() => undefined);
      } else if (frame.action === 'deleted' && (typeof frame.messageId === 'number' || typeof frame.messageId === 'string')) {
        const msgId = Number(frame.messageId);
        if (Number.isSafeInteger(msgId) && msgId >= 1) {
          void Promise.resolve(
            this.d.onMessage?.({
              action: 'deleted',
              teamId: frameTeam,
              channelId,
              messageId: msgId,
              deletedAt: typeof frame.deletedAt === 'string' ? frame.deletedAt : null,
            }),
          ).catch(() => undefined);
        }
      }
      return;
    }

    if (frame.type === 'notification' && frame.notification && typeof frame.notification === 'object') {
      const frameTeam = typeof frame.teamId === 'string' ? frame.teamId : teamId;
      void Promise.resolve(
        this.d.onNotification?.({
          teamId: frameTeam,
          notification: frame.notification as IncomingCloudNotificationEvent['notification'],
        }),
      ).catch(() => undefined);
      return;
    }

    const huddleEvent = parseHuddleFrame(teamId, frame);
    if (huddleEvent) {
      void Promise.resolve(this.d.onHuddle?.(huddleEvent)).catch(() => undefined);
    }
  }
}
