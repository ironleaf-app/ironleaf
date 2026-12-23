import { randomInt } from 'node:crypto';
import * as Y from 'yjs';
import { LIVE_DOCUMENT_BYTES } from '../../shared/biz-live-wire';
import { rebaseLiveEdits } from '../../shared/biz-live-edits';
import { createStructuredLiveDoc, type StructuredLiveDoc, type StructuredLiveKind } from '../../shared/biz-live-structured';
import { readComments, type CommentThread, type NoteComments } from '../../shared/comments';
import { sha256hex } from './crypto';

const SEED_BIT = 0x80000000;
const LOCAL = Symbol('edit');
const REMOTE = Symbol('receive');
type Position = [number, number, number] | [null, null, number];
export type LiveDocumentKind = 'note' | StructuredLiveKind;

function relative(pos: Y.RelativePosition): Position {
  return [pos.item?.client ?? null, pos.item?.clock ?? null, pos.assoc] as Position;
}

/** One document (`.md` note, `.canvas` whiteboard, or `.view.json` board), edited in the main process.
 *  Offsets cross the window bridge for notes. Relative positions and Yjs updates cross the relay. */
export class LiveDocument {
  private readonly doc = new Y.Doc();
  private readonly note = this.doc.getText('note');
  private readonly fields = this.doc.getMap('comments');
  private readonly structured: StructuredLiveDoc | null;
  readonly kind: LiveDocumentKind;
  readonly id = randomInt(1, SEED_BIT);
  root = '';

  constructor(private readonly changed: (update: Uint8Array | null) => void, kind: LiveDocumentKind = 'note') {
    this.kind = kind;
    this.doc.clientID = this.id;
    if (kind === 'canvas' || kind === 'view') {
      this.structured = createStructuredLiveDoc(kind, {
        doc: this.doc,
        clientId: this.id,
        onLocalUpdate: (update) => this.changed(update),
      });
    } else {
      this.structured = null;
      this.doc.on('update', (update: Uint8Array, origin: unknown) => this.changed(origin === LOCAL ? update : null));
    }
  }

  get text(): string {
    return this.structured ? this.structured.toJson() : this.note.toString();
  }

  get comments(): NoteComments {
    const threads = new Map<string, CommentThread>();
    for (const [key, value] of this.fields) {
      if (!key.startsWith('thread:') || !value || typeof value !== 'object') continue;
      const id = key.slice(7);
      threads.set(id, { id, resolved: this.fields.get('resolved:' + id) === true, anchor: value as CommentThread['anchor'], messages: [] });
    }
    for (const [key, value] of this.fields) {
      if (!key.startsWith('reply:')) continue;
      const [, thread] = key.split(':', 3);
      if (value && typeof value === 'object') threads.get(thread)?.messages.push(value as CommentThread['messages'][number]);
    }
    for (const thread of threads.values()) thread.messages.sort((a, b) => String(a.at).localeCompare(String(b.at)) || String(a.id).localeCompare(String(b.id)));
    return readComments({ threads: [...threads.values()].sort((a, b) => a.id.localeCompare(b.id)) });
  }

  seed(text: string): void {
    if (this.root) return;
    const hash = Buffer.from(sha256hex(Buffer.from(text)), 'hex');
    this.root = hash.toString('hex');
    if (this.structured) {
      this.structured.seed(text);
      this.structured.root = this.root;
      return;
    }
    if (!text) return;
    const source = new Y.Doc();
    source.clientID = hash.readUInt32BE(0) % SEED_BIT + SEED_BIT;
    source.getText('note').insert(0, text);
    this.apply(Y.encodeStateAsUpdate(source));
    source.destroy();
  }

  edit(before: string, after: string): void {
    if (Buffer.byteLength(after) > LIVE_DOCUMENT_BYTES) throw new Error('This document is too large for live editing.');
    if (this.structured) {
      this.structured.applyJsonDiff(after);
      return;
    }
    const edits = rebaseLiveEdits(before, after, this.text);
    this.doc.transact(() => {
      for (const { from, to, insert } of edits.reverse()) {
        if (to > from) this.note.delete(from, to - from);
        if (insert) this.note.insert(from, insert);
      }
    }, LOCAL);
  }

  editComments(before: NoteComments, after: NoteComments): void {
    if (this.structured) return;
    const previous = new Map(before.threads.map((thread) => [thread.id, thread]));
    this.doc.transact(() => {
      for (const thread of after.threads) {
        // IDs are made on the authoring device. Delimiters belong to the map keys.
        if (!/^[\w-]{1,100}$/.test(thread.id)) continue;
        const old = previous.get(thread.id);
        previous.delete(thread.id);
        if (!old || JSON.stringify(old.anchor) !== JSON.stringify(thread.anchor)) this.fields.set('thread:' + thread.id, thread.anchor);
        if (!old || old.resolved !== thread.resolved) this.fields.set('resolved:' + thread.id, thread.resolved);
        const ids = new Set(old?.messages.map((message) => message.id));
        for (const message of thread.messages) if (!ids.has(message.id) && /^[\w-]{1,100}$/.test(message.id)) this.fields.set(`reply:${thread.id}:${message.id}`, message);
      }
      for (const id of previous.keys()) this.fields.delete('thread:' + id);
    }, LOCAL);
  }

  vector(): Uint8Array {
    return Y.encodeStateVector(this.doc);
  }

  update(vector?: Uint8Array): Uint8Array {
    return Y.encodeStateAsUpdate(this.doc, vector);
  }

  apply(bytes: Uint8Array): void {
    Y.applyUpdate(this.doc, bytes, REMOTE);
  }

  position(offset: number): Position {
    if (this.structured) return [null, null, 0];
    return relative(Y.createRelativePositionFromTypeIndex(this.note, Math.max(0, Math.min(offset, this.note.length))));
  }

  offset(value: unknown): number | null {
    if (this.structured) return null;
    if (!Array.isArray(value) || value.length !== 3 || (value[0] !== null && (!Number.isSafeInteger(value[0]) || !Number.isSafeInteger(value[1]))) || !Number.isSafeInteger(value[2])) return null;
    const position = Y.createRelativePositionFromJSON({ tname: 'note', item: value[0] === null ? null : { client: value[0], clock: value[1] }, assoc: value[2] });
    const found = Y.createAbsolutePositionFromRelativePosition(position, this.doc);
    return found?.type === this.note ? found.index : null;
  }

  dispose(): void {
    this.structured?.dispose();
    this.doc.destroy();
  }
}
