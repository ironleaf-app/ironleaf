// Unified entity references and omni-search hit shapes shared across main, preload, renderer and tests.
// Every clickable item in Ironleaf (notes, people, clients, projects, meetings, tasks, canvases, PDFs, views,
// notebooks, tags, comments, external files and days) speaks one canonical EntityRef contract.

import { URI_SCHEME } from './uri';

export type EntityKind =
  | 'note'
  | 'person'
  | 'client'
  | 'project'
  | 'meeting'
  | 'task'
  | 'canvas'
  | 'pdf'
  | 'view'
  | 'notebook'
  | 'tag'
  | 'comment'
  | 'file'
  | 'folder-file'
  | 'day';

export const ENTITY_KINDS: readonly EntityKind[] = [
  'note',
  'person',
  'client',
  'project',
  'meeting',
  'task',
  'canvas',
  'pdf',
  'view',
  'notebook',
  'tag',
  'comment',
  'file',
  'folder-file',
  'day',
];

export const isEntityKind = (v: string): v is EntityKind => (ENTITY_KINDS as readonly string[]).includes(v);

export interface EntityRef {
  kind: EntityKind;
  /** Stable identifier when an entity has no single note path (e.g. a person card id or record id). */
  id?: string;
  /** Vault-relative path to the backing file (`.md`, `.canvas`, `.pdf`, `.view.json`, `.base`, etc.). */
  path?: string;
  /** Display title for hover previews, breadcrumbs and fallback labels. */
  title?: string;
  /** Secondary context (folder, client entity, ABN, date, author). */
  subtitle?: string;
  /** 1-based source line for tasks, citations and search hits. */
  line?: number;
  /** Optional end line for multi-line passage highlights. */
  endLine?: number;
  /** Heading or PDF anchor fragment. */
  heading?: string;
  /** Block reference id (`^block-id`). */
  block?: string;
  /** 1-based PDF page number. */
  page?: number;
  /** Quoted text snippet to highlight on open. */
  quote?: string;
  /** Canvas card / node id inside a `.canvas` file. */
  nodeId?: string;
  /** Comment thread id inside a note's comment sidecar. */
  threadId?: string;
  /** Vault-relative folder path (for notebooks or folder filters). */
  folder?: string;
  /** Relative path inside a project's external PC folder. */
  folderFile?: string;
  /** Tag name without leading `#`. */
  tag?: string;
  /** ISO calendar date (`YYYY-MM-DD`) for Today / daily note targets. */
  date?: string;
  /** Person or organisation display name when opening by name. */
  name?: string;
}

export interface OmniHit {
  ref: EntityRef;
  title: string;
  subtitle: string;
  snippet?: string;
  score: number;
  tags?: string[];
}

export interface OmniSearchOptions {
  kinds?: EntityKind[];
  limit?: number;
}

export interface OmniStatus {
  engine: 'sqlite-fts5' | 'memory';
  total: number;
  byKind: Partial<Record<EntityKind, number>>;
  ready: boolean;
  updatedAt: number;
}

const cleanSegment = (raw: string | undefined, max = 500): string =>
  String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, max);

const safeRelPath = (raw: string | undefined): string => {
  const s = cleanSegment(raw, 600).replace(/\\/g, '/').replace(/^\/+/, '');
  if (!s || /^[a-z]:/i.test(s)) return '';
  if (s.split('/').some((seg) => seg === '..' || seg === '.')) return '';
  return s;
};

/** Serialises an EntityRef into a canonical `ironleaf://entity/<kind>?...` URI. */
export function entityRefToUri(ref: EntityRef): string {
  const q = new URLSearchParams();
  const put = (k: string, v: string | number | undefined) => {
    if (v === undefined || v === null || v === '') return;
    q.set(k, String(v));
  };
  put('id', cleanSegment(ref.id, 180));
  put('path', safeRelPath(ref.path));
  put('title', cleanSegment(ref.title, 200));
  put('line', ref.line && ref.line > 0 ? Math.floor(ref.line) : undefined);
  put('endLine', ref.endLine && ref.endLine > 0 ? Math.floor(ref.endLine) : undefined);
  put('heading', cleanSegment(ref.heading, 180));
  put('block', cleanSegment(ref.block, 120));
  put('page', ref.page && ref.page > 0 ? Math.floor(ref.page) : undefined);
  put('quote', cleanSegment(ref.quote, 240));
  put('nodeId', cleanSegment(ref.nodeId, 120));
  put('threadId', cleanSegment(ref.threadId, 120));
  put('folder', ref.folder === '' ? '' : safeRelPath(ref.folder));
  if (ref.kind === 'notebook' && ref.folder === '') q.set('folder', '');
  put('folderFile', safeRelPath(ref.folderFile));
  put('tag', cleanSegment(ref.tag, 120).replace(/^#/, ''));
  put('date', /^\d{4}-\d{2}-\d{2}$/.test(ref.date ?? '') ? ref.date : undefined);
  put('name', cleanSegment(ref.name, 160));
  const qs = q.toString();
  return `${URI_SCHEME}://entity/${ref.kind}${qs ? `?${qs}` : ''}`;
}

/** Parses a canonical `ironleaf://entity/<kind>?...` (or legacy `neuralvault://entity/...`) URI into an EntityRef. */
export function uriToEntityRef(uri: string): EntityRef | null {
  const raw = String(uri ?? '').trim();
  if (!raw || raw.length > 4096) return null;
  const m = /^(?:ironleaf|neuralvault):\/\/entity\/([a-z-]+)\/?(?:\?([^#]*))?$/i.exec(raw);
  if (!m) return null;
  const kind = m[1].toLowerCase();
  if (!isEntityKind(kind)) return null;
  let q: URLSearchParams;
  try {
    q = new URLSearchParams(m[2] ?? '');
  } catch {
    return null;
  }
  const intOpt = (k: string): number | undefined => {
    const n = Number(q.get(k));
    return Number.isInteger(n) && n > 0 ? n : undefined;
  };
  const strOpt = (k: string, max = 200): string | undefined => {
    const v = cleanSegment(q.get(k) ?? undefined, max);
    return v || undefined;
  };
  const pathRaw = q.get('path');
  const pathVal = pathRaw !== null ? safeRelPath(pathRaw) : undefined;
  if (pathRaw !== null && pathRaw.trim() && !pathVal) return null;

  const folderRaw = q.get('folder');
  const folderVal = folderRaw === '' ? '' : folderRaw !== null ? safeRelPath(folderRaw) : undefined;
  if (folderRaw !== null && folderRaw.trim() && !folderVal) return null;

  const folderFileRaw = q.get('folderFile');
  const folderFileVal = folderFileRaw !== null ? safeRelPath(folderFileRaw) : undefined;
  if (folderFileRaw !== null && folderFileRaw.trim() && !folderFileVal) return null;

  const dateRaw = strOpt('date', 20);
  const dateVal = dateRaw && /^\d{4}-\d{2}-\d{2}$/.test(dateRaw) ? dateRaw : undefined;

  const ref: EntityRef = { kind };
  const id = strOpt('id', 180);
  if (id) ref.id = id;
  if (pathVal) ref.path = pathVal;
  const title = strOpt('title', 200);
  if (title) ref.title = title;
  const line = intOpt('line');
  if (line) ref.line = line;
  const endLine = intOpt('endLine');
  if (endLine) ref.endLine = endLine;
  const heading = strOpt('heading', 180);
  if (heading) ref.heading = heading;
  const block = strOpt('block', 120);
  if (block) ref.block = block;
  const page = intOpt('page');
  if (page) ref.page = page;
  const quote = strOpt('quote', 240);
  if (quote) ref.quote = quote;
  const nodeId = strOpt('nodeId', 120);
  if (nodeId) ref.nodeId = nodeId;
  const threadId = strOpt('threadId', 120);
  if (threadId) ref.threadId = threadId;
  if (folderVal !== undefined) ref.folder = folderVal;
  if (folderFileVal) ref.folderFile = folderFileVal;
  const tag = strOpt('tag', 120)?.replace(/^#/, '');
  if (tag) ref.tag = tag;
  if (dateVal) ref.date = dateVal;
  const name = strOpt('name', 160);
  if (name) ref.name = name;
  return ref;
}

/** Stable deduplication key for an EntityRef across search results and navigation histories. */
export function entityRefKey(ref: EntityRef): string {
  return [
    ref.kind,
    ref.path ?? '',
    ref.id ?? '',
    ref.nodeId ?? '',
    ref.threadId ?? '',
    ref.folder ?? '',
    ref.folderFile ?? '',
    ref.tag ?? '',
    ref.date ?? '',
    ref.name ?? '',
    ref.line ?? '',
  ].join('\0');
}
