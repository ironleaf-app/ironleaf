import { randomBytes } from 'node:crypto';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { liveRoom, LiveCipher } from './biz-live-crypto';
import { LiveDocument } from './biz-live-document';
import { structuredDocKind } from '../../shared/biz-live-structured';
import { LIVE_DOCUMENT_BYTES, LIVE_FRAME_BYTES, LIVE_PEER, LIVE_PROTOCOL, LIVE_ROOM, type LiveCursor, type LiveRoster, type PacketKind } from '../../shared/biz-live-wire';
import { EMPTY_COMMENTS, type NoteComments } from '../../shared/comments';
import { sha256hex, type VaultKeys } from './crypto';

export interface LiveSessionOptions {
  keys: VaultKeys;
  epoch: number;
  path: string;
  base: string;
  text: string;
  comments: NoteComments;
  name: string;
  changed(): void;
  writable(): boolean;
}

const digest = (text: string) => sha256hex(Buffer.from(text));
const record = (raw: unknown) => raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
const CHALLENGE = /^[A-Za-z0-9_-]{22}$/;
const decode = (raw: unknown) => typeof raw === 'string' && raw.length < LIVE_FRAME_BYTES && /^[A-Za-z0-9_-]*$/.test(raw) ? Buffer.from(raw, 'base64url') : null;

/** Transport-independent joining and repair. The relay gives every connection a fresh ID and an ordered roster. */
export class LiveSession {
  private roomId: string;
  private document: LiveDocument;
  private peers = new Map<string, boolean>();
  private presence = new Map<string, { name: string; anchor: unknown; head: unknown; id: number; seq: number }>();
  private cipher: LiveCipher | null = null;
  private sender = '';
  private owner = '';
  /** Fresh on every connection: a joiner takes only the full copy that answers its own request, so a relay can't
   *  replay a full copy from an earlier session (the packets' sealing binds room, sender and sequence, not the session). */
  private challenge = '';
  private sendFrame: ((frame: string) => void) | null = null;
  private joining = true;
  private viewer = false;
  private opened = false;
  private quiet = false;
  private pendingText: string;
  private pendingBase: string;
  private pendingComments: NoteComments;
  private commentsBase: NoteComments = EMPTY_COMMENTS;
  private position: { anchor: number; head: number } | null = null;
  private known = new Map<string, string>();
  private knownSize = 0;
  private readonly contributors = new Set<string>();
  private applyingAuthors: string[] = [];
  private attributed = '';

  constructor(private readonly o: LiveSessionOptions) {
    this.roomId = liveRoom(o.keys, o.path);
    this.pendingBase = o.base;
    this.pendingText = o.text;
    this.pendingComments = o.comments;
    this.document = this.createDocument();
  }

  get room(): string {
    return this.roomId;
  }

  rekey(keys: VaultKeys, epoch: number): void {
    this.o.keys = keys;
    this.o.epoch = epoch;
    this.roomId = liveRoom(keys, this.o.path);
  }

  get text(): string {
    return this.opened ? this.document.text : this.pendingText;
  }

  get comments(): NoteComments {
    return this.opened ? this.document.comments : this.pendingComments;
  }

  get readonly(): boolean {
    return this.viewer || !this.o.writable();
  }

  get canUpload(): boolean {
    if (this.readonly) return false;
    if (!this.cipher) return !this.sendFrame;
    if (this.joining) return false;
    return [...this.peers].every(([peer, write]) => {
      if (!write || peer === this.sender) return true;
      const id = this.presence.get(peer)?.id;
      return id !== undefined && (id > this.document.id || (id === this.document.id && peer > this.sender));
    });
  }

  matches(local: string, remote: string): boolean {
    return !!this.cipher && this.opened && this.known.has(local) && this.known.has(remote);
  }

  diskReady(sha: string): boolean {
    return !this.cipher || sha === digest(this.text);
  }

  recognises(current: string, disk: string): boolean {
    return this.opened && !this.joining && current === this.text && this.known.has(digest(disk));
  }

  author(): string | undefined {
    return this.contributors.size ? [...this.contributors].join(', ').slice(0, 80) : undefined;
  }

  snapshot(sha: string): string | undefined {
    return this.known.get(sha);
  }

  get cursors(): LiveCursor[] {
    return [...this.presence].map(([id, p]) => ({ id, name: p.name, anchor: this.document.offset(p.anchor), head: this.document.offset(p.head) }));
  }

  private createDocument(): LiveDocument {
    const kind = structuredDocKind(this.o.path) ?? 'note';
    return new LiveDocument((update) => {
      if (this.quiet || this.joining) return;
      const now = this.document.text;
      if (now !== this.attributed) {
        this.attributed = now;
        for (const author of update ? [this.o.name] : this.applyingAuthors) this.contributors.add(author);
        while (this.contributors.size > 8) this.contributors.delete(this.contributors.values().next().value!);
      }
      if (update && this.document.root) this.write(update);
      this.changed();
    }, kind);
  }

  private changed(): void {
    const text = this.text;
    const hash = digest(text);
    if (!this.known.has(hash)) {
      this.known.set(hash, text);
      this.knownSize += Buffer.byteLength(text);
      while (this.known.size > 256 || (this.knownSize > 8 * 1024 * 1024 && this.known.size > 1)) {
        const [oldHash, oldText] = this.known.entries().next().value!;
        this.known.delete(oldHash);
        this.knownSize -= Buffer.byteLength(oldText);
      }
    }
    this.o.changed();
  }

  edit(before: string, after: string): void {
    if (before === after || this.readonly || !this.o.writable()) return;
    if (!this.opened) this.pendingText = after;
    else this.document.edit(before, after);
  }

  editComments(before: NoteComments, after: NoteComments): void {
    if (this.readonly || !this.o.writable()) return;
    if (!this.opened) this.pendingComments = after;
    else this.document.editComments(before, after);
  }

  select(position: { anchor: number; head: number } | null): void {
    this.position = position;
  }

  connect(send: (frame: string) => void): void {
    this.sendFrame = send;
    this.challenge = randomBytes(16).toString('base64url');
  }

  disconnect(): void {
    this.sendFrame = null;
    this.cipher = null;
    this.sender = '';
    this.owner = '';
    this.challenge = '';
    this.peers.clear();
    this.presence.clear();
    this.joining = true;
    this.o.changed();
  }

  dispose(): void {
    this.disconnect();
    this.document.dispose();
  }

  private send(kind: PacketKind, body: unknown): void {
    if (!this.cipher || !this.sendFrame) return;
    const frame = JSON.stringify(this.cipher.encode(kind, body));
    if (Buffer.byteLength(frame) <= LIVE_FRAME_BYTES) this.sendFrame(frame);
  }

  private write(update: Uint8Array, to?: string, full = false, echo?: string): void {
    if (this.readonly || !this.o.writable()) return;
    if (update.length === 2 && update[0] === 0 && update[1] === 0 && !to && !full) return;
    const packed = update.length > 32_768;
    const bytes = packed ? deflateRawSync(update, { level: 1 }) : Buffer.from(update);
    this.send('write', { root: this.document.root, to, packed, full, echo, authors: [...this.contributors], update: bytes.toString('base64url') });
  }

  pulsePresence(): void {
    if (!this.cipher) return;
    const p = this.position;
    this.send('presence', { name: this.o.name, id: this.document.id, anchor: p && this.opened ? this.document.position(p.anchor) : null, head: p && this.opened ? this.document.position(p.head) : null });
  }

  pulse(): void {
    this.pulsePresence();
    this.send('request', { root: this.joining ? '' : this.document.root, vector: !this.joining && this.opened ? Buffer.from(this.document.vector()).toString('base64url') : '', ...(this.joining ? { challenge: this.challenge } : {}) });
  }

  private roster(value: Record<string, unknown>): void {
    const frame = value as unknown as LiveRoster;
    if (typeof frame.you !== 'string' || !LIVE_PEER.test(frame.you) || !Array.isArray(frame.members) || frame.members.length > 64) return;
    const peers = new Map<string, boolean>();
    for (const m of frame.members) if (m && typeof m.id === 'string' && LIVE_PEER.test(m.id) && typeof m.write === 'boolean') peers.set(m.id, m.write);
    if (!peers.has(frame.you) || (this.sender && frame.you !== this.sender)) return;
    this.peers = peers;
    this.viewer = peers.get(frame.you) === false;
    this.sender = frame.you;
    this.owner = [...peers].find(([, write]) => write)?.[0] ?? '';
    this.cipher ??= new LiveCipher(this.o.keys, this.room, this.o.epoch, this.sender);
    this.cipher.retain(peers);
    for (const id of this.presence.keys()) if (!peers.has(id)) this.presence.delete(id);
    if (this.joining && this.owner === this.sender && this.o.writable()) {
      if (!this.opened) {
        this.quiet = true;
        try {
          this.document.seed(this.pendingBase);
          this.document.edit(this.pendingBase, this.pendingText);
          this.document.editComments(EMPTY_COMMENTS, this.pendingComments);
        } finally {
          this.quiet = false;
        }
        this.opened = true;
        this.attributed = this.document.text;
        if (this.pendingBase !== this.pendingText) this.contributors.add(this.o.name);
      }
      this.joining = false;
      this.write(this.document.update(), undefined, true);
    }
    this.pulse();
    this.changed();
  }

  receive(frame: string): boolean | void {
    if (frame.length > LIVE_FRAME_BYTES) return;
    try {
      const raw = record(JSON.parse(frame));
      if (raw.type === 'roster') {
        this.roster(raw);
        return !!this.cipher;
      }
      const decoded = this.cipher?.decode(raw, this.peers);
      if (!decoded) return;
      const { packet, message } = decoded;
      const m = record(message);
      if (packet.kind === 'presence') {
        const old = this.presence.get(packet.sender);
        if (old && old.seq >= packet.seq) return;
        if (typeof m.name !== 'string' || !Number.isSafeInteger(m.id) || (m.id as number) < 1 || (m.id as number) >= 0x80000000) return;
        this.presence.set(packet.sender, { name: m.name.slice(0, 80), id: m.id as number, anchor: m.anchor, head: m.head, seq: packet.seq });
        this.o.changed();
      } else if (packet.kind === 'request') {
        if (!this.opened || this.joining || (!m.root && this.owner !== this.sender)) return;
        const vector = m.root === this.document.root && m.vector ? decode(m.vector) : null;
        if (m.root && m.root !== this.document.root) return;
        const echo = typeof m.challenge === 'string' && CHALLENGE.test(m.challenge) ? m.challenge : undefined;
        this.write(this.document.update(vector ?? undefined), packet.sender, !vector, echo);
      } else {
        if (m.to !== undefined && m.to !== this.sender) return;
        if (typeof m.root !== 'string' || !LIVE_ROOM.test(m.root)) return;
        const bytes = decode(m.update);
        if (!bytes) return;
        const update = m.packed === true ? inflateRawSync(bytes, { maxOutputLength: 16 * 1024 * 1024 }) : bytes;
        this.applyingAuthors = Array.isArray(m.authors) ? m.authors.slice(0, 8).flatMap((name) => typeof name === 'string' ? [name.slice(0, 80)] : []) : [];
        if (this.joining) {
          // Only the first writer's answer to this connection's own request (never a broadcast or an old answer).
          if (packet.sender !== this.owner || m.full !== true || m.to !== this.sender || !this.challenge || m.echo !== this.challenge) return;
          this.join(m.root, update);
        } else if (m.root === this.document.root) this.document.apply(update);
      }
    } catch {
      // A damaged packet is ignored, and the next state-vector exchange can supply the missing update.
    } finally {
      this.applyingAuthors = [];
    }
  }

  private join(root: string, update: Uint8Array): void {
    const old = this.document;
    const sameHistory = this.opened && old.root === root;
    const next = sameHistory ? old : this.createDocument();
    const before = this.opened ? this.pendingBase : this.o.base;
    const mine = this.text;
    const comments = this.comments;
    this.quiet = true;
    try {
      next.root = root;
      next.apply(update);
      if (Buffer.byteLength(next.text) > LIVE_DOCUMENT_BYTES) throw new Error('Note size');
      if (!sameHistory && !this.readonly && this.o.writable()) {
        next.edit(before, mine);
        next.editComments(this.commentsBase, comments);
      }
      this.document = next;
      this.attributed = next.text;
      for (const author of this.applyingAuthors) this.contributors.add(author);
      if (!sameHistory && mine !== before && !this.readonly) this.contributors.add(this.o.name);
      if (!sameHistory) old.dispose();
    } catch (error) {
      if (!sameHistory) next.dispose();
      throw error;
    } finally {
      this.quiet = false;
    }
    this.opened = true;
    this.joining = false;
    this.checkpoint();
    this.write(this.document.update());
    this.pulse();
    this.changed();
  }

  synced(sha: string): void {
    if (!this.opened || this.joining || sha !== digest(this.text)) return;
    this.contributors.clear();
    this.checkpoint();
  }

  private checkpoint(): void {
    if (!this.opened || this.joining) return;
    this.pendingBase = this.document.text;
    this.commentsBase = this.document.comments;
  }
}

export function openLiveSocket(api: string, vault: string, token: string, device: string, epoch: number, room: string, keyDevice?: string): WebSocket {
  const url = new URL(api.replace(/\/$/, '') + '/sync/' + encodeURIComponent(vault) + '/live');
  const local = url.protocol === 'http:' && (url.hostname === '127.0.0.1' || url.hostname === 'localhost' || url.hostname === '[::1]');
  if (url.protocol !== 'https:' && !local) throw new Error('Live editing needs a secure connection.');
  url.protocol = local ? 'ws:' : 'wss:';
  url.search = new URLSearchParams({ device, epoch: String(epoch), room, ...(keyDevice ? { keyDevice } : {}) }).toString();
  return new WebSocket(url, [LIVE_PROTOCOL, 'bearer.' + Buffer.from(token).toString('base64url')]);
}
