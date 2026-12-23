// SPDX-License-Identifier: AGPL-3.0-or-later
// Conflict-free Yjs synchronization for structured JSON files: `.canvas` whiteboards (`CanvasLiveDoc`)
// and `.view.json` boards (`ViewLiveDoc`). Pure TypeScript (no Node fs / Electron), compatible with
// the end-to-end encrypted LiveCipher relay and Cloud sync_live_snapshots checkpoints.

import * as Y from 'yjs';

const SEED_BIT = 0x80000000;
const LOCAL = Symbol('structured-local');
const REMOTE = Symbol('structured-remote');

export type StructuredLiveKind = 'canvas' | 'view';

export function isStructuredLivePath(rel: string): boolean {
  return /\.(?:canvas|view\.json)$/i.test(String(rel ?? ''));
}

export function structuredDocKind(rel: string): StructuredLiveKind | null {
  const s = String(rel ?? '');
  if (/\.canvas$/i.test(s)) return 'canvas';
  if (/\.view\.json$/i.test(s)) return 'view';
  return null;
}

/** Deterministic 32-bit FNV-1a hash used for deterministic Yjs seeding when two peers open the same base file. */
function hash32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function stableJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => stableJson(v)).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(',')}}`;
}

function clonePlain<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => clonePlain(item)) as unknown as T;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v !== undefined) out[k] = clonePlain(v);
  }
  return out as T;
}

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** Syncs a flat or nested JSON record into a Y.Map, touching only keys whose values actually changed. */
function syncRecordIntoYMap(map: Y.Map<unknown>, next: Record<string, unknown>): void {
  const nextKeys = new Set(Object.keys(next));
  for (const key of [...map.keys()]) {
    if (!nextKeys.has(key) || next[key] === undefined) {
      map.delete(key);
    }
  }
  for (const [key, val] of Object.entries(next)) {
    if (val === undefined) continue;
    const prev = map.get(key);
    if (prev instanceof Y.Map && isPlainRecord(val)) {
      syncRecordIntoYMap(prev, val);
    } else if (stableJson(yValueToPlain(prev)) !== stableJson(val)) {
      map.set(key, clonePlain(val));
    }
  }
}

function yValueToPlain(value: unknown): unknown {
  if (value instanceof Y.Map) {
    const out: Record<string, unknown> = {};
    for (const key of [...value.keys()].sort((a, b) => a.localeCompare(b))) {
      const item = yValueToPlain(value.get(key));
      if (item !== undefined) out[key] = item;
    }
    return out;
  }
  if (value instanceof Y.Array) {
    return value.toArray().map((item) => yValueToPlain(item));
  }
  return clonePlain(value);
}

function setKeyedSubMap(parent: Y.Map<Y.Map<unknown>>, id: string, record: Record<string, unknown>): void {
  let sub = parent.get(id);
  if (!(sub instanceof Y.Map)) {
    sub = new Y.Map<unknown>();
    parent.set(id, sub);
  }
  syncRecordIntoYMap(sub, record);
}

function parseJsonSafe(raw: string | Record<string, unknown>): Record<string, unknown> | null {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return {};
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      return isPlainRecord(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  return isPlainRecord(raw) ? raw : null;
}

export interface StructuredLiveDoc {
  readonly kind: StructuredLiveKind;
  readonly doc: Y.Doc;
  readonly clientId: number;
  root: string;
  seed(raw: string | Record<string, unknown>): void;
  applyJsonDiff(next: string | Record<string, unknown>): void;
  toJson(): string;
  encodeState(stateVector?: Uint8Array): Uint8Array;
  encodeStateVector(): Uint8Array;
  applyUpdate(bytes: Uint8Array): void;
  dispose(): void;
}

// ── CanvasLiveDoc (.canvas JSON) ─────────────────────────────────────────────────────────────────────────────────────

export interface CanvasBoardShape {
  nodes: Record<string, unknown>[];
  edges: Record<string, unknown>[];
  [key: string]: unknown;
}

/**
 * Maps a JSON Canvas (`.canvas`) file onto `Y.Map('nodes')`, `Y.Map('edges')`, and `Y.Map('meta')`.
 * Each node and edge is itself a nested `Y.Map` keyed by its ID, so concurrent peers adding stickies,
 * moving different cards, editing different fields of the same card, or drawing ink strokes merge cleanly.
 */
export class CanvasLiveDoc implements StructuredLiveDoc {
  readonly kind = 'canvas' as const;
  readonly doc: Y.Doc;
  readonly nodes: Y.Map<Y.Map<unknown>>;
  readonly edges: Y.Map<Y.Map<unknown>>;
  readonly meta: Y.Map<unknown>;
  readonly clientId: number;
  root = '';
  private readonly ownsDoc: boolean;

  constructor(opts: { doc?: Y.Doc; clientId?: number; onLocalUpdate?: (update: Uint8Array | null) => void } = {}) {
    this.ownsDoc = !opts.doc;
    this.doc = opts.doc ?? new Y.Doc();
    if (opts.clientId !== undefined) this.doc.clientID = opts.clientId;
    this.clientId = this.doc.clientID;
    this.nodes = this.doc.getMap<Y.Map<unknown>>('nodes');
    this.edges = this.doc.getMap<Y.Map<unknown>>('edges');
    this.meta = this.doc.getMap<unknown>('meta');
    if (opts.onLocalUpdate) {
      this.doc.on('update', (update: Uint8Array, origin: unknown) => {
        opts.onLocalUpdate!(origin === LOCAL ? update : null);
      });
    }
  }

  seed(raw: string | Record<string, unknown>): void {
    if (this.root) return;
    const obj = parseJsonSafe(raw) ?? { nodes: [], edges: [] };
    const canonical = stableJson(obj);
    const h = hash32(canonical);
    this.root = `${h.toString(16).padStart(8, '0')}${hash32(`canvas:${canonical}`).toString(16).padStart(8, '0')}`;
    const source = new Y.Doc();
    source.clientID = (h % SEED_BIT) + SEED_BIT;
    const seedHelper = new CanvasLiveDoc({ doc: source });
    seedHelper.applyObjectInternal(obj, REMOTE);
    Y.applyUpdate(this.doc, Y.encodeStateAsUpdate(source), REMOTE);
    source.destroy();
  }

  applyJsonDiff(next: string | Record<string, unknown>): void {
    const obj = parseJsonSafe(next);
    if (!obj) return;
    this.applyObjectInternal(obj, LOCAL);
  }

  private applyObjectInternal(obj: Record<string, unknown>, origin: symbol): void {
    const nextNodes = Array.isArray(obj.nodes)
      ? obj.nodes.filter((n): n is Record<string, unknown> => isPlainRecord(n) && typeof n.id === 'string' && n.id.length > 0)
      : [];
    const nextEdges = Array.isArray(obj.edges)
      ? obj.edges.filter((e): e is Record<string, unknown> => isPlainRecord(e) && typeof e.id === 'string' && e.id.length > 0)
      : [];
    const nextMeta: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (k !== 'nodes' && k !== 'edges' && v !== undefined) nextMeta[k] = v;
    }

    this.doc.transact(() => {
      const nodeIds = new Set(nextNodes.map((n) => String(n.id)));
      for (const existingId of [...this.nodes.keys()]) {
        if (!nodeIds.has(existingId)) this.nodes.delete(existingId);
      }
      for (const node of nextNodes) {
        setKeyedSubMap(this.nodes, String(node.id), node);
      }

      const edgeIds = new Set(nextEdges.map((e) => String(e.id)));
      for (const existingId of [...this.edges.keys()]) {
        if (!edgeIds.has(existingId)) this.edges.delete(existingId);
      }
      for (const edge of nextEdges) {
        setKeyedSubMap(this.edges, String(edge.id), edge);
      }

      syncRecordIntoYMap(this.meta, nextMeta);
    }, origin);
  }

  toBoard(): CanvasBoardShape {
    const metaPlain = yValueToPlain(this.meta) as Record<string, unknown>;
    const nodes = [...this.nodes.keys()]
      .sort((a, b) => a.localeCompare(b))
      .map((id) => yValueToPlain(this.nodes.get(id)) as Record<string, unknown>)
      .filter((n) => isPlainRecord(n) && typeof n.id === 'string');
    const edges = [...this.edges.keys()]
      .sort((a, b) => a.localeCompare(b))
      .map((id) => yValueToPlain(this.edges.get(id)) as Record<string, unknown>)
      .filter((e) => isPlainRecord(e) && typeof e.id === 'string');
    return {
      ...metaPlain,
      nodes,
      edges,
    };
  }

  toJson(): string {
    return `${JSON.stringify(this.toBoard(), null, 2)}\n`;
  }

  encodeState(stateVector?: Uint8Array): Uint8Array {
    return Y.encodeStateAsUpdate(this.doc, stateVector);
  }

  encodeStateVector(): Uint8Array {
    return Y.encodeStateVector(this.doc);
  }

  applyUpdate(bytes: Uint8Array): void {
    Y.applyUpdate(this.doc, bytes, REMOTE);
  }

  dispose(): void {
    if (this.ownsDoc) this.doc.destroy();
  }
}

// ── ViewLiveDoc (.view.json Boards & Views) ──────────────────────────────────────────────────────────────────────────

export interface ViewColumnEntry {
  key: string;
  order: number;
  label?: string;
  meta?: Record<string, unknown>;
}

/**
 * Maps a `.view.json` board/view onto `Y.Map('view')` and `Y.Map('columns')` (plus optional per-card
 * metadata in `Y.Map('cards')`). Concurrent edits to columns, filters, sort settings, and board card
 * metadata merge cleanly without producing conflict copies.
 */
export class ViewLiveDoc implements StructuredLiveDoc {
  readonly kind = 'view' as const;
  readonly doc: Y.Doc;
  readonly view: Y.Map<unknown>;
  readonly columns: Y.Map<Y.Map<unknown>>;
  readonly filters: Y.Map<Y.Map<unknown>>;
  readonly cards: Y.Map<Y.Map<unknown>>;
  readonly clientId: number;
  root = '';
  private readonly ownsDoc: boolean;

  constructor(opts: { doc?: Y.Doc; clientId?: number; onLocalUpdate?: (update: Uint8Array | null) => void } = {}) {
    this.ownsDoc = !opts.doc;
    this.doc = opts.doc ?? new Y.Doc();
    if (opts.clientId !== undefined) this.doc.clientID = opts.clientId;
    this.clientId = this.doc.clientID;
    this.view = this.doc.getMap<unknown>('view');
    this.columns = this.doc.getMap<Y.Map<unknown>>('columns');
    this.filters = this.doc.getMap<Y.Map<unknown>>('filters');
    this.cards = this.doc.getMap<Y.Map<unknown>>('cards');
    if (opts.onLocalUpdate) {
      this.doc.on('update', (update: Uint8Array, origin: unknown) => {
        opts.onLocalUpdate!(origin === LOCAL ? update : null);
      });
    }
  }

  seed(raw: string | Record<string, unknown>): void {
    if (this.root) return;
    const obj = parseJsonSafe(raw) ?? {};
    const canonical = stableJson(obj);
    const h = hash32(canonical);
    this.root = `${h.toString(16).padStart(8, '0')}${hash32(`view:${canonical}`).toString(16).padStart(8, '0')}`;
    const source = new Y.Doc();
    source.clientID = (h % SEED_BIT) + SEED_BIT;
    const seedHelper = new ViewLiveDoc({ doc: source });
    seedHelper.applyObjectInternal(obj, REMOTE);
    Y.applyUpdate(this.doc, Y.encodeStateAsUpdate(source), REMOTE);
    source.destroy();
  }

  applyJsonDiff(next: string | Record<string, unknown>): void {
    const obj = parseJsonSafe(next);
    if (!obj) return;
    this.applyObjectInternal(obj, LOCAL);
  }

  private filterKey(item: Record<string, unknown>, idx: number): string {
    if (typeof item.id === 'string' && item.id) return item.id;
    const prop = typeof item.prop === 'string' ? item.prop : typeof item.key === 'string' ? item.key : '';
    const op = typeof item.op === 'string' ? item.op : '';
    return prop ? `${prop}:${op}:${idx}` : `filter-${idx}`;
  }

  private applyObjectInternal(obj: Record<string, unknown>, origin: symbol): void {
    const nextView: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (k === 'columns' || k === 'filters' || k === 'cards') continue;
      if (v !== undefined) nextView[k] = v;
    }

    // Columns can be string[] (standard .view.json) or object[] (board column definitions).
    const rawCols = Array.isArray(obj.columns) ? obj.columns : null;
    const colFormat = rawCols === null ? 'none' : rawCols.every((c) => typeof c === 'string') ? 'strings' : 'objects';
    if (colFormat !== 'none') nextView.__colFormat = colFormat;

    const rawFilters = Array.isArray(obj.filters) ? obj.filters : null;
    const rawCards = isPlainRecord(obj.cards) ? obj.cards : null;

    this.doc.transact(() => {
      syncRecordIntoYMap(this.view, nextView);

      if (rawCols !== null) {
        const nextColIds = new Set<string>();
        rawCols.forEach((col, index) => {
          if (typeof col === 'string') {
            const key = col;
            nextColIds.add(key);
            setKeyedSubMap(this.columns, key, { key, order: index });
          } else if (isPlainRecord(col)) {
            const key = String(col.id ?? col.key ?? col.name ?? `col-${index}`);
            nextColIds.add(key);
            setKeyedSubMap(this.columns, key, { ...col, key, order: typeof col.order === 'number' ? col.order : index });
          }
        });
        for (const existing of [...this.columns.keys()]) {
          if (!nextColIds.has(existing)) this.columns.delete(existing);
        }
      } else {
        for (const existing of [...this.columns.keys()]) this.columns.delete(existing);
      }

      if (rawFilters !== null) {
        const nextFilterIds = new Set<string>();
        rawFilters.forEach((f, idx) => {
          if (!isPlainRecord(f)) return;
          const id = this.filterKey(f, idx);
          nextFilterIds.add(id);
          setKeyedSubMap(this.filters, id, { ...f, __order: idx });
        });
        for (const existing of [...this.filters.keys()]) {
          if (!nextFilterIds.has(existing)) this.filters.delete(existing);
        }
      } else {
        for (const existing of [...this.filters.keys()]) this.filters.delete(existing);
      }

      if (rawCards !== null) {
        const nextCardIds = new Set(Object.keys(rawCards));
        for (const existing of [...this.cards.keys()]) {
          if (!nextCardIds.has(existing)) this.cards.delete(existing);
        }
        for (const [cardId, meta] of Object.entries(rawCards)) {
          if (isPlainRecord(meta)) setKeyedSubMap(this.cards, cardId, meta);
        }
      } else {
        for (const existing of [...this.cards.keys()]) this.cards.delete(existing);
      }
    }, origin);
  }

  toObject(): Record<string, unknown> {
    const viewPlain = yValueToPlain(this.view) as Record<string, unknown>;
    const colFormat = viewPlain.__colFormat as 'strings' | 'objects' | undefined;
    delete viewPlain.__colFormat;

    const out: Record<string, unknown> = { ...viewPlain };

    const colEntries = [...this.columns.keys()]
      .map((k) => yValueToPlain(this.columns.get(k)) as Record<string, unknown>)
      .filter((c) => isPlainRecord(c))
      .sort((a, b) => (Number(a.order ?? 0) - Number(b.order ?? 0)) || String(a.key ?? '').localeCompare(String(b.key ?? '')));
    if (colEntries.length > 0 || colFormat === 'strings' || colFormat === 'objects') {
      if (colFormat === 'strings' && colEntries.every((c) => Object.keys(c).every((k) => k === 'key' || k === 'order'))) {
        out.columns = colEntries.map((c) => String(c.key));
      } else {
        out.columns = colEntries.map((c) => {
          const copy = { ...c };
          return copy;
        });
      }
    }

    const filterEntries = [...this.filters.keys()]
      .map((k) => yValueToPlain(this.filters.get(k)) as Record<string, unknown>)
      .filter((f) => isPlainRecord(f))
      .sort((a, b) => Number(a.__order ?? 0) - Number(b.__order ?? 0));
    if (filterEntries.length > 0) {
      out.filters = filterEntries.map((f) => {
        const copy = { ...f };
        delete copy.__order;
        return copy;
      });
    }

    const cardKeys = [...this.cards.keys()].sort((a, b) => a.localeCompare(b));
    if (cardKeys.length > 0) {
      const cardsObj: Record<string, unknown> = {};
      for (const k of cardKeys) cardsObj[k] = yValueToPlain(this.cards.get(k));
      out.cards = cardsObj;
    }

    return out;
  }

  toJson(): string {
    return `${JSON.stringify(this.toObject(), null, 2)}\n`;
  }

  encodeState(stateVector?: Uint8Array): Uint8Array {
    return Y.encodeStateAsUpdate(this.doc, stateVector);
  }

  encodeStateVector(): Uint8Array {
    return Y.encodeStateVector(this.doc);
  }

  applyUpdate(bytes: Uint8Array): void {
    Y.applyUpdate(this.doc, bytes, REMOTE);
  }

  dispose(): void {
    if (this.ownsDoc) this.doc.destroy();
  }
}

export function createStructuredLiveDoc(
  kind: StructuredLiveKind,
  opts?: { doc?: Y.Doc; clientId?: number; onLocalUpdate?: (update: Uint8Array | null) => void },
): StructuredLiveDoc {
  return kind === 'canvas' ? new CanvasLiveDoc(opts) : new ViewLiveDoc(opts);
}

/** Encodes a full Yjs state checkpoint as base64url (for Cloud sync_live_snapshots or LiveCipher frames). */
export function encodeSnapshotCheckpoint(doc: Pick<StructuredLiveDoc, 'encodeState'>): string {
  const bytes = doc.encodeState();
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Decodes a base64url Yjs state checkpoint back to raw bytes. */
export function decodeSnapshotCheckpoint(encoded: string): Uint8Array {
  const normalized = String(encoded ?? '').replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
