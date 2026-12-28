// Unified local full-text index across every clickable entity in an Ironleaf vault: notes & properties, client
// practice entities & ABNs, .canvas whiteboards & card links, comment sidecars, people cards (including people with
// no Markdown note), saved views, tags, notebooks, PDFs/OCR text, and external project files.
//
// Backed by Node's built-in `node:sqlite` (DatabaseSync + FTS5) stored as a rebuildable cache under
// `<dataDir>/omni/<libraryKey>.sqlite` (or `:memory:` when no dbPath is supplied), with a clean automatic in-memory
// fallback if `node:sqlite` is unavailable or fails to open. Private notes are never indexed.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { promises as fsp } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { canvasFileRefs } from '../shared/canvas-refs';
import { readClient } from '../shared/client-practice';
import { mentionsIn, readComments, type NoteComments } from '../shared/comments';
import { entityRefKey, isEntityKind, type EntityKind, type EntityRef, type OmniHit, type OmniSearchOptions, type OmniStatus } from '../shared/entity-ref';
import { kindWords, lookedFor, titleFromName } from '../shared/file-records';
import { foldDiacritics, titleFromPath } from '../shared/markdown';
import { NOTEBOOK_FOLDER } from '../shared/notebook';
import { isNotebookChatPath } from '../shared/notebook-chats';
import { ocrEntryText, type OcrEntry } from '../shared/ocr';
import { folderOfPath } from '../shared/paths';
import { personCards, type PersonCard } from '../shared/people';
import { isPrivatePath } from '../shared/private';
import type { VaultIndex } from './indexer';

const SCHEMA_VERSION = 3;
/** After this in a body: what a thing is found by but nobody reads (its path, its fields, its headings run together). */
const UNSAID = '\u001f';
const MAX_BODY_CHARS = 48_000;
const MAX_TOKENS = 16;
const MAX_INDEX_TOKENS = 8_000;

/** Safe ASCII SQLite/FTS5 key derived from canonical entityRefKey (avoids embedded NUL bytes in SQLite text bindings). */
const storageKey = (ref: EntityRef): string => createHash('sha1').update(entityRefKey(ref), 'utf8').digest('hex');

// ── Public snapshot & option shapes ──────────────────────────────────────────────────────────────────────────────

export interface OmniNoteEntry {
  path: string;
  title: string;
  label?: string;
  aliases: string[];
  tags: string[];
  headings: string[];
  props: Record<string, unknown>;
  content: string;
  mtime?: number;
}

export interface OmniCanvasEntry {
  path: string;
  content: string;
  mtime?: number;
}

export interface OmniCommentEntry {
  notePath: string;
  noteTitle?: string;
  comments: NoteComments;
}

export interface OmniViewEntry {
  path: string;
  title?: string;
  content?: string;
  mtime?: number;
}

export interface OmniOcrEntry {
  path: string;
  kind: 'pdf' | 'image';
  text: string;
  mtime?: number;
}

export interface OmniExternalFileEntry {
  project: string;
  projectName: string;
  rel: string;
  name: string;
  ext: string;
  text?: string;
  modified?: number;
}

export interface OmniSnapshot {
  /** Vault root folder (optional; used to read canvases/comments/views from disk when not pre-collected). */
  vaultRoot?: string;
  /** VaultIndex convenience source; used whenever explicit notes/files/people are not supplied. */
  index?: VaultIndex;
  /** Explicit notes to index (overrides pulling from `index`). */
  notes?: OmniNoteEntry[];
  /** Non-note vault-relative file paths (`.canvas`, `.view.json`, `.base`, `.pdf`, etc.). */
  files?: string[];
  /** Pre-loaded `.canvas` files (if omitted, read from `vaultRoot` for `.canvas` entries in `files`). */
  canvases?: OmniCanvasEntry[];
  /** Pre-loaded comment sidecars (if omitted, scanned from `<vaultRoot>/.neuralvault/comments/`). */
  comments?: OmniCommentEntry[];
  /** Additional shared-space comment directories (`{ folder, dir }`, matching waveA.ts). */
  commentRoots?: { folder: string; dir: string }[];
  /** Explicit people cards (overrides `buildPeople` and `index.records`). */
  people?: PersonCard[];
  /** Optional callback to build people cards (e.g. applying `purposefulCard` filtering). */
  buildPeople?: () => PersonCard[];
  /** Pre-loaded saved views (`.view.json`, `.base`). */
  views?: OmniViewEntry[];
  /** Pre-loaded OCR text entries (or pass `ocrEntries` directly from `OcrStore.all()`). */
  ocr?: OmniOcrEntry[];
  /** Raw `OcrEntry[]` from `OcrStore.all()`. */
  ocrEntries?: OcrEntry[];
  /** External project files (from `FileIndex.allEntries()`). */
  externalFiles?: OmniExternalFileEntry[];
  /** Exclusion predicate (private paths are always excluded regardless). */
  isExcluded?: (rel: string) => boolean;
  /** Templates folder name (forwarded to `index.records`). */
  templatesFolder?: string;
}

export interface OmniIndexOptions {
  /** Path to SQLite file (e.g. `<dataDir>/omni/<key>.sqlite`), or omit / `:memory:` for in-memory SQLite. */
  dbPath?: string;
  /** Force the pure-JS in-memory fallback engine (useful for testing the fallback directly). */
  forceMemory?: boolean;
  /** Optional diagnostic logger. */
  log?: (message: string) => void;
}

export interface CanvasHoldingHit {
  path: string;
  title: string;
}

// ── Minimal runtime shape of `node:sqlite` ───────────────────────────────────────────────────────────────────────

interface SqliteStatementLike {
  run(...params: unknown[]): unknown;
  get(...params: unknown[]): Record<string, unknown> | undefined;
  all(...params: unknown[]): Record<string, unknown>[];
}

interface SqliteDatabaseLike {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatementLike;
  close(): void;
}

interface SqliteModuleLike {
  DatabaseSync: new (location: string) => SqliteDatabaseLike;
}

let cachedSqliteMod: SqliteModuleLike | null | undefined;

function loadNodeSqlite(): SqliteModuleLike | null {
  if (cachedSqliteMod !== undefined) return cachedSqliteMod;
  // Built dynamically so bundlers never fail if a runtime lacks `node:sqlite`.
  const modName = ['node', 'sqlite'].join(':');
  const candidates: string[] = [];
  if (typeof __filename === 'string' && __filename) candidates.push(__filename);
  if (typeof import.meta?.url === 'string' && import.meta.url) candidates.push(import.meta.url);
  candidates.push(path.join(process.cwd(), 'package.json'));
  for (const from of candidates) {
    try {
      const req = createRequire(from);
      const mod = req(modName) as SqliteModuleLike;
      if (mod && typeof mod.DatabaseSync === 'function') {
        cachedSqliteMod = mod;
        return mod;
      }
    } catch {
      // Try next loader origin.
    }
  }
  cachedSqliteMod = null;
  return null;
}

// ── Internal document representation & normalisation ─────────────────────────────────────────────────────────────

interface IndexedOmniDoc {
  docKey: string;
  kind: EntityKind;
  /** Owning vault-relative path for incremental updates ('' for derived/global facets like tags/notebooks/noteless people). */
  sourcePath: string;
  title: string;
  subtitle: string;
  aliases: string;
  aliasList: string[];
  tags: string;
  tagList: string[];
  body: string;
  ref: EntityRef;
  boost: number;
  updatedAt: number;
}

interface CanvasLinkRow {
  canvasPath: string;
  canvasTitle: string;
  targetPath: string;
  targetNorm: string;
  cardId: string;
}

const DERIVED_KINDS: readonly EntityKind[] = ['tag', 'notebook', 'person'];

const normPath = (rel: string): string => rel.replace(/\\/g, '/').replace(/^\/+/, '');
const normLower = (s: string): string => foldDiacritics(String(s ?? '')).toLowerCase().replace(/\s+/g, ' ').trim();
const digitsOnly = (s: string): string => s.replace(/\D+/g, '');

const strProp = (v: unknown): string => {
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return v.map(strProp).filter(Boolean).join(', ');
  return '';
};

const stripFrontmatter = (text: string): string => {
  const s = String(text ?? '');
  if (!/^---[ \t]*\r?\n/.test(s)) return s;
  const m = /^---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(s);
  return m ? s.slice(m[0].length) : s;
};

const cleanExcerpt = (text: string, max = 160): string => {
  const one = String(text ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/[#>*_`~]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return one.length > max ? `${one.slice(0, max - 1).trimEnd()}…` : one;
};

/** Splits arbitrary user query text into safe Unicode alphanumeric tokens (bounded to MAX_TOKENS). */
export function queryTokens(raw: string): string[] {
  const norm = foldDiacritics(String(raw ?? '')).toLowerCase();
  const matches = norm.match(/[\p{L}\p{N}_]+/gu);
  if (!matches) return [];
  const out: string[] = [];
  for (const m of matches) {
    if (!m) continue;
    out.push(m);
    if (out.length >= MAX_TOKENS) break;
  }
  return out;
}

/** Splits indexed document text into Unicode alphanumeric tokens (used by MemoryOmniEngine across full bodies). */
function indexTokens(raw: string): string[] {
  const norm = foldDiacritics(String(raw ?? '')).toLowerCase();
  const matches = norm.match(/[\p{L}\p{N}_]+/gu);
  if (!matches) return [];
  return matches.length > MAX_INDEX_TOKENS ? matches.slice(0, MAX_INDEX_TOKENS) : matches;
}

/**
 * Builds a safe SQLite FTS5 MATCH expression from any arbitrary user query.
 * Every token is double-quoted (preventing syntax errors from punctuation, quotes, `-`, `:`, `#`, `@`, or FTS5
 * keywords like `AND`/`OR`/`NOT`/`NEAR`), and the last token gets a prefix wildcard (`*`).
 */
export function buildFtsQuery(raw: string): string {
  const tokens = queryTokens(raw);
  if (!tokens.length) return '';
  return tokens
    .map((t, i) => {
      const escaped = t.replace(/"/g, '""');
      return i === tokens.length - 1 ? `"${escaped}"*` : `"${escaped}"`;
    })
    .join(' ');
}

/** The line shown under a result: the one that says most of what was typed, else the first, else none. A long one is cut
 *  to the end of a word, and from the start of a sentence near what was typed, else of a word: never in the middle of one. */
export function lineOf(body: string, tokens: readonly string[], maxLen = 160): string | undefined {
  const lines = body
    .split(UNSAID, 1)[0]
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => /[\p{L}\p{N}]/u.test(l));
  if (!lines.length) return undefined;
  const typed = tokens.map((t) => new RegExp(`(?<![\\p{L}\\p{N}])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u'));
  // A sentence says more than a row of a table, and a row more than a heading.
  const less = (l: string) => (/^#{1,6}\s/.test(l) ? 0.5 : l.startsWith('|') ? 0.25 : 0);
  let clean = lines[0];
  let at = -1;
  let most = -1;
  for (const line of lines) {
    const folded = foldDiacritics(line).toLowerCase();
    const found = typed.map((t) => folded.search(t)).filter((x) => x >= 0);
    const worth = found.length - less(line);
    if (worth <= most) continue;
    [clean, at, most] = [line, found.length ? Math.min(...found) : -1, worth];
  }
  const upTo = (n: number) => (n >= clean.length ? clean.length : clean.lastIndexOf(' ', n) > n - 40 ? clean.lastIndexOf(' ', n) : n);
  if (at < 0) return clean.length > maxLen ? `${clean.slice(0, upTo(maxLen - 1)).trimEnd()}…` : clean;
  const from = clean.length > maxLen ? Math.max(0, at - 48) : 0;
  const lead = from ? clean.slice(from, at) : '';
  const sentence = /^.*[.!?]\s(?=\S|$)/.exec(lead)?.[0].length;
  const start = from + (sentence ?? /^\S*\s/.exec(lead)?.[0].length ?? 0);
  const end = upTo(start + maxLen);
  const prefix = start > 0 && sentence === undefined ? '…' : '';
  const suffix = end < clean.length ? '…' : '';
  return `${prefix}${clean.slice(start, end).trim()}${suffix}`;
}

interface Match {
  hit: OmniHit;
  body: string;
}
/** What was found, best first, each with a line of it. What was written comes before the templates notes are made from. */
function bestOf(found: Iterable<Match>, most: number, tokens: readonly string[], templates: string): OmniHit[] {
  const all = [...found];
  for (const { hit } of all) if (hit.ref.path?.toLowerCase().startsWith(templates)) hit.score /= 4;
  return all
    .sort(({ hit: a }, { hit: b }) => b.score - a.score || a.title.localeCompare(b.title))
    .slice(0, most)
    .map(({ hit, body }) => {
      const snippet = lineOf(body, tokens);
      return snippet ? { ...hit, snippet } : hit;
    });
}

/**
 * Computes Quick Switcher match tier boost so exact title/alias/ABN > prefix > word-start > substring > FTS5 body.
 */
function quickBoost(rawQuery: string, doc: Pick<IndexedOmniDoc, 'kind' | 'title' | 'aliasList' | 'tagList' | 'subtitle' | 'ref'>): number {
  const trimmed = rawQuery.trim();
  if (!trimmed) return 0;
  const qNorm = normLower(trimmed.replace(/^[#@]+/, ''));
  if (!qNorm) return 0;
  const qDigits = digitsOnly(trimmed);
  const isAbnLike = qDigits.length >= 4 && /^[\d\s-]+$/.test(trimmed);

  const candidates = [doc.title, ...doc.aliasList, ...doc.tagList];
  let best = 0;

  for (const cand of candidates) {
    const cNorm = normLower(cand.replace(/^#/, ''));
    if (!cNorm) continue;
    if (cNorm === qNorm) {
      best = Math.max(best, 1000);
      continue;
    }
    if (cNorm.startsWith(qNorm)) {
      best = Math.max(best, 500);
      continue;
    }
    // Word-start match inside title or alias (e.g. "bakery" in "Harbour Bakery").
    const words = cNorm.split(/[\s/_.-]+/).filter(Boolean);
    if (words.some((w) => w.startsWith(qNorm))) {
      best = Math.max(best, 200);
      continue;
    }
    if (cNorm.includes(qNorm)) {
      best = Math.max(best, 80);
    }
  }

  // Exact or prefix ABN digit match (handles both "51 824 753 556" and "51824753556").
  if (isAbnLike) {
    const abnFields = [...doc.aliasList, doc.subtitle, doc.title];
    for (const f of abnFields) {
      const fd = digitsOnly(f);
      if (fd.length < 9) continue;
      if (fd === qDigits) best = Math.max(best, 1000);
      else if (fd.startsWith(qDigits)) best = Math.max(best, 500);
      else if (fd.includes(qDigits)) best = Math.max(best, 200);
    }
  }

  // Prefer primary top-level entities over canvas sub-cards (`nodeId`) & comment threads when title-match tiers tie.
  if (best > 0 && !doc.ref.nodeId && doc.kind !== 'comment') best += 55;

  // Subtle intent boosts for explicit #tag or @person/@comment prefixes.
  if (trimmed.startsWith('#') && doc.kind === 'tag') best += 35;
  if (trimmed.startsWith('@') && doc.kind === 'person') best += 35;
  if (trimmed.startsWith('@') && doc.kind === 'comment') best += 15;

  return best;
}

// ── Snapshot extraction (pure & disk helpers) ────────────────────────────────────────────────────────────────────

function noteKindOf(props: Record<string, unknown>): EntityKind {
  const raw = strProp(props.type).toLowerCase();
  if (raw === 'client') return 'client';
  if (raw === 'project') return 'project';
  if (raw === 'meeting') return 'meeting';
  if (raw === 'person') return 'person';
  return 'note';
}

function readDiskTextSafe(abs: string, maxBytes = 4 * 1024 * 1024): string | null {
  try {
    const text = readFileSync(abs, 'utf8');
    return text.length > maxBytes ? text.slice(0, maxBytes) : text;
  } catch {
    return null;
  }
}

function collectCommentsSync(rootDir: string, folder: string, noteTitles: ReadonlyMap<string, string>): OmniCommentEntry[] {
  const out: OmniCommentEntry[] = [];
  const walk = (dir: string) => {
    let entries: import('node:fs').Dirent[] = [];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.isFile() && e.name.endsWith('.json')) {
        const raw = readDiskTextSafe(full, 2 * 1024 * 1024);
        if (!raw) continue;
        try {
          const comments = readComments(JSON.parse(raw));
          if (!comments.threads.length) continue;
          const rel = path.relative(rootDir, full).split(path.sep).join('/').replace(/\.json$/i, '');
          const notePath = normPath(folder ? `${folder}/${rel}` : rel);
          if (isPrivatePath(rel) || isPrivatePath(notePath)) continue;
          out.push({ notePath, noteTitle: noteTitles.get(notePath) ?? titleFromPath(notePath), comments });
        } catch {
          // Ignore malformed sidecar.
        }
      }
    }
  };
  walk(rootDir);
  return out;
}

async function collectCommentsAsync(rootDir: string, folder: string, noteTitles: ReadonlyMap<string, string>): Promise<OmniCommentEntry[]> {
  const out: OmniCommentEntry[] = [];
  const walk = async (dir: string): Promise<void> => {
    let entries: import('node:fs').Dirent[] = [];
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) await walk(full);
      else if (e.isFile() && e.name.endsWith('.json')) {
        try {
          const raw = await fsp.readFile(full, 'utf8');
          const comments = readComments(JSON.parse(raw));
          if (!comments.threads.length) continue;
          const rel = path.relative(rootDir, full).split(path.sep).join('/').replace(/\.json$/i, '');
          const notePath = normPath(folder ? `${folder}/${rel}` : rel);
          if (isPrivatePath(rel) || isPrivatePath(notePath)) continue;
          out.push({ notePath, noteTitle: noteTitles.get(notePath) ?? titleFromPath(notePath), comments });
        } catch {
          // Ignore malformed sidecar.
        }
      }
    }
  };
  await walk(rootDir);
  return out;
}

/**
 * Non-blocking snapshot collector for Electron main process (`app.ts`): reads `.canvas`, `.view.json`/`.base`,
 * and `.neuralvault/comments/*.json` files asynchronously before feeding them into `OmniIndex.rebuild` / `upsertPaths`.
 */
export async function collectOmniSnapshot(opts: {
  vaultRoot: string;
  index: VaultIndex;
  files?: string[];
  commentRoots?: { folder: string; dir: string }[];
  buildPeople?: () => PersonCard[];
  ocrEntries?: OcrEntry[];
  externalFiles?: OmniExternalFileEntry[];
  isExcluded?: (rel: string) => boolean;
  templatesFolder?: string;
  onlyPaths?: readonly string[];
}): Promise<OmniSnapshot> {
  const isExcluded = opts.isExcluded ?? ((p: string) => opts.index.isExcluded(p));
  const files = (opts.files ?? opts.index.otherFiles()).map(normPath).filter((p) => !isPrivatePath(p) && !isExcluded(p));
  const onlySet = opts.onlyPaths ? new Set(opts.onlyPaths.map((p) => normPath(p).toLowerCase())) : null;
  const wantsFile = (rel: string) => !onlySet || onlySet.has(rel.toLowerCase());

  const noteTitles = new Map<string, string>();
  for (const m of opts.index.allMeta()) noteTitles.set(m.path, m.label || m.title);

  const canvases: OmniCanvasEntry[] = [];
  const views: OmniViewEntry[] = [];

  const targetFiles = files.filter((f) => wantsFile(f) && (/\.(canvas|view\.json|base)$/i.test(f)));
  for (let i = 0; i < targetFiles.length; i += 16) {
    await Promise.all(
      targetFiles.slice(i, i + 16).map(async (rel) => {
        const abs = path.join(opts.vaultRoot, ...rel.split('/'));
        try {
          const [content, st] = await Promise.all([fsp.readFile(abs, 'utf8'), fsp.stat(abs)]);
          if (/\.canvas$/i.test(rel)) canvases.push({ path: rel, content, mtime: st.mtimeMs });
          else views.push({ path: rel, content, mtime: st.mtimeMs });
        } catch {
          // File may have been moved/deleted mid-scan.
        }
      }),
    );
  }

  let comments: OmniCommentEntry[] = [];
  if (!onlySet) {
    const roots = [{ folder: '', dir: path.join(opts.vaultRoot, '.neuralvault', 'comments') }, ...(opts.commentRoots ?? [])];
    for (const r of roots) comments.push(...(await collectCommentsAsync(r.dir, r.folder, noteTitles)));
  } else {
    const roots = [{ folder: '', dir: path.join(opts.vaultRoot, '.neuralvault', 'comments') }, ...(opts.commentRoots ?? [])];
    for (const rel of opts.onlyPaths ?? []) {
      const clean = normPath(rel);
      if (isPrivatePath(clean) || isExcluded(clean)) continue;
      for (const r of roots) {
        const inside = r.folder ? (clean.startsWith(`${r.folder}/`) ? clean.slice(r.folder.length + 1) : null) : clean;
        if (!inside) continue;
        const sidecar = path.join(r.dir, ...inside.split('/')) + '.json';
        try {
          const raw = await fsp.readFile(sidecar, 'utf8');
          const parsed = readComments(JSON.parse(raw));
          if (parsed.threads.length) comments.push({ notePath: clean, noteTitle: noteTitles.get(clean) ?? titleFromPath(clean), comments: parsed });
        } catch {
          // No sidecar for this note.
        }
      }
    }
  }

  return {
    vaultRoot: opts.vaultRoot,
    index: opts.index,
    files,
    canvases,
    comments,
    commentRoots: opts.commentRoots,
    buildPeople: opts.buildPeople,
    views,
    ocrEntries: opts.ocrEntries,
    externalFiles: opts.externalFiles,
    isExcluded,
    templatesFolder: opts.templatesFolder,
  };
}

// ── Building indexed documents from a snapshot ───────────────────────────────────────────────────────────────────

function notesFromSnapshot(snapshot: OmniSnapshot): OmniNoteEntry[] {
  const isExcluded = snapshot.isExcluded ?? (snapshot.index ? (p: string) => snapshot.index!.isExcluded(p) : () => false);
  if (snapshot.notes) {
    return snapshot.notes
      .map((n) => ({ ...n, path: normPath(n.path) }))
      .filter((n) => n.path && !isPrivatePath(n.path) && !isExcluded(n.path));
  }
  if (!snapshot.index) return [];
  const out: OmniNoteEntry[] = [];
  for (const m of snapshot.index.allMeta()) {
    if (isPrivatePath(m.path) || isExcluded(m.path)) continue;
    out.push({
      path: m.path,
      title: m.title,
      label: m.label,
      aliases: m.aliases,
      tags: m.tags,
      headings: m.headings,
      props: m.props,
      content: snapshot.index.content(m.path) ?? '',
      mtime: m.mtime,
    });
  }
  return out;
}

function peopleFromSnapshot(snapshot: OmniSnapshot): PersonCard[] {
  if (snapshot.people) return snapshot.people;
  if (snapshot.buildPeople) {
    try {
      return snapshot.buildPeople();
    } catch {
      return [];
    }
  }
  if (!snapshot.index) return [];
  try {
    const model = snapshot.index.records({ templatesFolder: snapshot.templatesFolder });
    return personCards(model, (p) => snapshot.index!.get(p)?.props);
  } catch {
    return [];
  }
}

function buildNoteDoc(note: OmniNoteEntry, personCardMatch?: PersonCard): IndexedOmniDoc {
  const kind = noteKindOf(note.props);
  const title = (note.label && note.label.trim()) || note.title || titleFromPath(note.path);
  const folder = folderOfPath(note.path);
  const aliases = new Set<string>();
  if (note.title && note.title !== title) aliases.add(note.title);
  for (const a of note.aliases) if (a.trim()) aliases.add(a.trim());

  const propStatus = strProp(note.props.status);
  const propClient = strProp(note.props.client);
  const propAbn = strProp(note.props.abn);
  const propEntity = strProp(note.props.entity);
  const propType = strProp(note.props.type);
  if (propEntity) aliases.add(propEntity);
  if (propClient) aliases.add(propClient);
  if (propAbn) {
    aliases.add(propAbn);
    const compact = digitsOnly(propAbn);
    if (compact.length >= 9) aliases.add(compact);
  }

  const extraBodyParts: string[] = [];
  if (note.headings.length) extraBodyParts.push(note.headings.join(' '));
  for (const v of [propType, propStatus, propClient, propAbn, propEntity]) if (v) extraBodyParts.push(v);

  let subtitle = folder;

  // Client practice enrichment: entities, ABNs (spaced + compact), contacts, services.
  if (kind === 'client') {
    const client = readClient({ path: note.path, title, props: note.props, content: note.content });
    const abns: string[] = [];
    for (const ent of client.entities) {
      if (ent.name) {
        aliases.add(ent.name);
        extraBodyParts.push(ent.name);
      }
      if (ent.abn) {
        aliases.add(ent.abn);
        const compact = digitsOnly(ent.abn);
        if (compact.length >= 9) aliases.add(compact);
        abns.push(ent.abn);
        extraBodyParts.push(`ABN ${ent.abn} ${compact}`);
      }
      if (ent.type) extraBodyParts.push(ent.type);
      if (ent.bas && ent.bas !== 'None') extraBodyParts.push(`BAS ${ent.bas}`);
    }
    if (client.contact) {
      aliases.add(client.contact);
      extraBodyParts.push(client.contact);
    }
    if (client.email) extraBodyParts.push(client.email);
    if (client.phone) extraBodyParts.push(client.phone);
    for (const c of client.contacts) {
      if (c.name) aliases.add(c.name);
      extraBodyParts.push([c.name, c.role, c.email, c.phone].filter(Boolean).join(' '));
    }
    if (client.services.length) extraBodyParts.push(client.services.join(' '));
    const subParts: string[] = [];
    if (abns[0]) subParts.push(`ABN ${abns[0]}`);
    if (client.contact) subParts.push(client.contact);
    else if (client.entities[0] && client.entities[0].name !== title) subParts.push(client.entities[0].name);
    if (!subParts.length && folder) subParts.push(folder);
    subtitle = subParts.join(' · ') || 'Client';
  } else if (kind === 'person' && personCardMatch) {
    for (const nm of personCardMatch.names) if (nm && nm !== title) aliases.add(nm);
    if (personCardMatch.email) aliases.add(personCardMatch.email);
    extraBodyParts.push(
      [
        personCardMatch.role,
        personCardMatch.orgName,
        personCardMatch.email,
        personCardMatch.phone,
        ...personCardMatch.projects.map((p) => p.title),
        ...personCardMatch.meetings.map((m) => m.title),
      ]
        .filter(Boolean)
        .join(' '),
    );
    subtitle = roleAndOrg(personCardMatch) || folder || 'Person';
  } else {
    const subParts: string[] = [];
    if (folder) subParts.push(folder);
    if (propStatus) subParts.push(propStatus);
    if (propClient && !subParts.includes(propClient)) subParts.push(propClient);
    subtitle = subParts.join(' · ');
  }

  // A picture or a file shown in the note is found by its name, and never read out as words of it.
  const shown = stripFrontmatter(note.content).replace(/!\[\[([^\]|#\n]+\.\w{2,7})(?:[|#][^\]\n]*)?\]\]/g, (_, file: string) => {
    extraBodyParts.push(file);
    return '';
  });
  const body = `${shown}\n${UNSAID}${extraBodyParts.join(' ')}\n${note.path}`.slice(0, MAX_BODY_CHARS);
  const aliasList = [...aliases];
  const tagList = [...new Set(note.tags.map((t) => t.replace(/^#/, '').trim()).filter(Boolean))];

  const ref: EntityRef = {
    kind,
    path: note.path,
    title,
    ...(subtitle ? { subtitle } : {}),
    ...(kind === 'person' && personCardMatch ? { id: personCardMatch.id, name: personCardMatch.name } : {}),
  };

  return {
    docKey: storageKey(ref),
    kind,
    sourcePath: note.path,
    title,
    subtitle,
    aliases: aliasList.join(' '),
    aliasList,
    tags: tagList.map((t) => `${t} #${t}`).join(' '),
    tagList,
    body,
    ref,
    boost: 0,
    updatedAt: note.mtime ?? 0,
  };
}

/** What someone does and where they work, the place said once when the role names it. */
const roleAndOrg = (c: PersonCard): string => [c.role, c.role?.toLowerCase().includes(c.orgName?.toLowerCase() ?? '') ? '' : c.orgName].filter(Boolean).join(' · ');

function buildPersonOnlyDoc(card: PersonCard): IndexedOmniDoc {
  const subtitle = roleAndOrg(card) || (card.namedIn ? `Named in ${titleFromPath(card.namedIn)}` : 'Person');
  const aliasList = [...new Set([...card.names.filter((n) => n && n !== card.name), ...(card.email ? [card.email] : []), ...(card.phone ? [card.phone] : [])])];
  const body = [
    UNSAID,
    card.name,
    ...card.names,
    card.role,
    card.orgName,
    card.email,
    card.phone,
    ...card.projects.map((p) => p.title),
    ...card.meetings.map((m) => m.title),
    ...card.notes.map((n) => n.title),
  ]
    .filter(Boolean)
    .join(' ')
    .slice(0, MAX_BODY_CHARS);
  const ref: EntityRef = {
    kind: 'person',
    id: card.id,
    name: card.name,
    ...(card.path ? { path: card.path } : {}),
    title: card.name,
    subtitle,
  };
  return {
    docKey: storageKey(ref),
    kind: 'person',
    sourcePath: card.path ?? '',
    title: card.name,
    subtitle,
    aliases: aliasList.join(' '),
    aliasList,
    tags: '',
    tagList: [],
    body,
    ref,
    boost: 0,
    updatedAt: 0,
  };
}

function buildCanvasDocsAndLinks(entry: OmniCanvasEntry): { docs: IndexedOmniDoc[]; links: CanvasLinkRow[] } {
  const canvasPath = normPath(entry.path);
  const canvasTitle = path.posix.basename(canvasPath).replace(/\.canvas$/i, '');
  const folder = folderOfPath(canvasPath);
  const docs: IndexedOmniDoc[] = [];
  const links: CanvasLinkRow[] = [];

  // Canvas file links for <1 ms canvasesHolding() lookup (reusing shared canvasFileRefs contract).
  for (const r of canvasFileRefs(entry.content)) {
    const cleanTarget = normPath(r.path);
    if (!cleanTarget || isPrivatePath(cleanTarget)) continue;
    links.push({
      canvasPath,
      canvasTitle,
      targetPath: cleanTarget,
      targetNorm: cleanTarget.toLowerCase(),
      cardId: r.card,
    });
  }

  let nodes: unknown[] = [];
  try {
    const parsed = JSON.parse(entry.content || '{}') as { nodes?: unknown };
    if (Array.isArray(parsed?.nodes)) nodes = parsed.nodes;
  } catch {
    nodes = [];
  }

  const boardSnippets: string[] = [];
  const boardLinks: string[] = [];
  for (const raw of nodes) {
    if (!raw || typeof raw !== 'object') continue;
    const n = raw as Record<string, unknown>;
    const nodeId = typeof n.id === 'string' && n.id.trim() ? n.id.trim() : '';
    if (!nodeId) continue;
    const nodeType = typeof n.type === 'string' ? n.type : '';

    if (nodeType === 'text' && typeof n.text === 'string' && n.text.trim()) {
      const text = n.text.trim();
      const firstLine = cleanExcerpt(text.split(/\r?\n/).find((l) => l.trim()) ?? text, 90) || canvasTitle;
      boardSnippets.push(text);
      const ref: EntityRef = { kind: 'canvas', path: canvasPath, nodeId, title: firstLine, subtitle: canvasTitle };
      docs.push({
        docKey: storageKey(ref),
        kind: 'canvas',
        sourcePath: canvasPath,
        title: firstLine,
        subtitle: `${canvasTitle} · Card`,
        aliases: canvasTitle,
        aliasList: [canvasTitle],
        tags: '',
        tagList: [],
        body: text.slice(0, MAX_BODY_CHARS),
        ref,
        boost: 0,
        updatedAt: entry.mtime ?? 0,
      });
    } else if (nodeType === 'group' && typeof n.label === 'string' && n.label.trim()) {
      const label = n.label.trim();
      boardSnippets.push(label);
      const ref: EntityRef = { kind: 'canvas', path: canvasPath, nodeId, title: label, subtitle: canvasTitle };
      docs.push({
        docKey: storageKey(ref),
        kind: 'canvas',
        sourcePath: canvasPath,
        title: label,
        subtitle: `${canvasTitle} · Frame`,
        aliases: canvasTitle,
        aliasList: [canvasTitle],
        tags: '',
        tagList: [],
        body: `${UNSAID}${label} ${canvasTitle}`,
        ref,
        boost: 0,
        updatedAt: entry.mtime ?? 0,
      });
    } else if (nodeType === 'file' && typeof n.file === 'string' && n.file.trim()) {
      const linked = normPath(n.file.trim());
      if (isPrivatePath(linked)) continue;
      const base = titleFromPath(linked);
      boardLinks.push(`${base} ${linked}`);
      const ref: EntityRef = { kind: 'canvas', path: canvasPath, nodeId, title: base, subtitle: canvasTitle };
      docs.push({
        docKey: storageKey(ref),
        kind: 'canvas',
        sourcePath: canvasPath,
        title: base,
        subtitle: `${canvasTitle} · Linked note`,
        aliases: `${linked} ${canvasTitle}`,
        aliasList: [linked, canvasTitle],
        tags: '',
        tagList: [],
        body: `${UNSAID}${base} ${linked} ${canvasTitle}`,
        ref,
        boost: 0,
        updatedAt: entry.mtime ?? 0,
      });
    } else if (nodeType === 'link' && typeof n.url === 'string' && n.url.trim()) {
      boardSnippets.push(n.url.trim());
    }
  }

  // Board-level entry so searching the canvas name itself opens the canvas directly.
  const boardRef: EntityRef = { kind: 'canvas', path: canvasPath, title: canvasTitle, subtitle: folder || 'Canvas' };
  docs.unshift({
    docKey: storageKey(boardRef),
    kind: 'canvas',
    sourcePath: canvasPath,
    title: canvasTitle,
    subtitle: folder ? `${folder} · Canvas` : 'Canvas',
    aliases: canvasPath,
    aliasList: [canvasPath],
    tags: '',
    tagList: [],
    body: `${boardSnippets.join(' ')} ${UNSAID}${canvasTitle} ${boardLinks.join(' ')}`.slice(0, MAX_BODY_CHARS),
    ref: boardRef,
    boost: 0,
    updatedAt: entry.mtime ?? 0,
  });

  return { docs, links };
}

function buildCommentDocs(entry: OmniCommentEntry): IndexedOmniDoc[] {
  const notePath = normPath(entry.notePath);
  if (!notePath || isPrivatePath(notePath)) return [];
  const noteTitle = entry.noteTitle?.trim() || titleFromPath(notePath);
  const docs: IndexedOmniDoc[] = [];

  for (const thread of entry.comments.threads) {
    if (!thread.id) continue;
    const status = thread.resolved ? 'Resolved' : 'Open';
    const quote = thread.anchor.quote.trim();
    const authors = [...new Set(thread.messages.map((m) => m.author.trim()).filter(Boolean))];
    const mentions = [...new Set(thread.messages.flatMap((m) => mentionsIn(m.text)))];
    const replyTexts = thread.messages.map((m) => m.text.trim()).filter(Boolean);
    const title = cleanExcerpt(replyTexts[0] || quote || `Comment on ${noteTitle}`, 90);
    const subtitle = `${noteTitle} · ${status}`;
    const body = [
      quote,
      ...replyTexts,
      UNSAID,
      ...authors,
      ...mentions.map((m) => `${m} @${m}`),
      noteTitle,
      status,
    ]
      .filter(Boolean)
      .join('\n')
      .slice(0, MAX_BODY_CHARS);
    const aliasList = [...authors, ...mentions, ...mentions.map((m) => `@${m}`)];
    const lastAt = thread.messages.length ? Date.parse(thread.messages[thread.messages.length - 1].at) || 0 : 0;

    const ref: EntityRef = {
      kind: 'comment',
      path: notePath,
      threadId: thread.id,
      title,
      subtitle,
      ...(quote ? { quote: quote.slice(0, 200) } : {}),
    };

    docs.push({
      docKey: storageKey(ref),
      kind: 'comment',
      sourcePath: notePath,
      title,
      subtitle,
      aliases: aliasList.join(' '),
      aliasList,
      tags: '',
      tagList: [],
      body,
      ref,
      boost: 0,
      updatedAt: lastAt,
    });
  }

  return docs;
}

function buildViewDoc(view: OmniViewEntry): IndexedOmniDoc {
  const rel = normPath(view.path);
  const fallbackName = path.posix.basename(rel).replace(/\.(view\.json|base)$/i, '');
  let title = view.title?.trim() || fallbackName;
  if (!view.title && view.content && /\.view\.json$/i.test(rel)) {
    try {
      const parsed = JSON.parse(view.content) as { title?: unknown; name?: unknown };
      if (typeof parsed.title === 'string' && parsed.title.trim()) title = parsed.title.trim();
      else if (typeof parsed.name === 'string' && parsed.name.trim()) title = parsed.name.trim();
    } catch {
      // Keep filename title.
    }
  }
  const folder = folderOfPath(rel);
  const subtitle = folder ? `${folder} · Saved view` : 'Saved view';
  const ref: EntityRef = { kind: 'view', path: rel, title, subtitle };
  return {
    docKey: storageKey(ref),
    kind: 'view',
    sourcePath: rel,
    title,
    subtitle,
    aliases: fallbackName !== title ? fallbackName : '',
    aliasList: fallbackName !== title ? [fallbackName] : [],
    tags: '',
    tagList: [],
    body: `${UNSAID}${title} ${rel} ${(view.content ?? '').slice(0, 16_000)}`.slice(0, MAX_BODY_CHARS),
    ref,
    boost: 0,
    updatedAt: view.mtime ?? 0,
  };
}

function buildTagDocs(notes: readonly OmniNoteEntry[]): IndexedOmniDoc[] {
  const counts = new Map<string, number>();
  for (const n of notes) {
    for (const raw of n.tags) {
      const t = raw.replace(/^#/, '').trim();
      if (!t) continue;
      counts.set(t, (counts.get(t) ?? 0) + 1);
    }
  }
  const docs: IndexedOmniDoc[] = [];
  for (const [tag, count] of [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
    const subtitle = `${count} ${count === 1 ? 'note' : 'notes'}`;
    const ref: EntityRef = { kind: 'tag', tag, title: `#${tag}`, subtitle };
    docs.push({
      docKey: storageKey(ref),
      kind: 'tag',
      sourcePath: '',
      title: `#${tag}`,
      subtitle,
      aliases: tag,
      aliasList: [tag],
      tags: `${tag} #${tag}`,
      tagList: [tag],
      body: `${UNSAID}${tag} #${tag} ${subtitle}`,
      ref,
      boost: 0,
      updatedAt: 0,
    });
  }
  return docs;
}

function buildNotebookDocs(notes: readonly OmniNoteEntry[]): IndexedOmniDoc[] {
  const folderCounts = new Map<string, number>();
  for (const n of notes) {
    if (isNotebookChatPath(n.path)) continue;
    const folder = folderOfPath(n.path);
    if (!folder) continue;
    // Skip internal Notebook output/chat folders themselves.
    if (folder.split('/').includes(NOTEBOOK_FOLDER)) continue;
    folderCounts.set(folder, (folderCounts.get(folder) ?? 0) + 1);
  }
  const docs: IndexedOmniDoc[] = [];
  for (const [folder, count] of [...folderCounts.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const title = folder.split('/').pop()!;
    const countLabel = `${count} ${count === 1 ? 'note' : 'notes'}`;
    const subtitle = folder.includes('/') ? `${folder} · ${countLabel}` : `${countLabel} · Notebook`;
    const ref: EntityRef = { kind: 'notebook', folder, title, subtitle };
    docs.push({
      docKey: storageKey(ref),
      kind: 'notebook',
      sourcePath: '',
      title,
      subtitle,
      aliases: folder,
      aliasList: [folder],
      tags: '',
      tagList: [],
      body: `${UNSAID}${title} ${folder} notebook ${countLabel}`,
      ref,
      boost: 0,
      updatedAt: 0,
    });
  }
  return docs;
}

/** Files that aren't notes: each by its name, with the words read in it when it is a picture or a scan. */
function buildFileDocs(files: readonly string[], ocrList: readonly OmniOcrEntry[]): IndexedOmniDoc[] {
  const byPath = new Map<string, { kind: 'pdf' | 'file'; text: string; mtime: number }>();
  for (const rel of files) {
    const clean = normPath(rel);
    if (!clean || isPrivatePath(clean)) continue;
    if (lookedFor(clean)) byPath.set(clean, { kind: /\.pdf$/i.test(clean) ? 'pdf' : 'file', text: '', mtime: 0 });
  }
  for (const entry of ocrList) {
    const clean = normPath(entry.path);
    if (!clean || isPrivatePath(clean)) continue;
    const kind = entry.kind === 'pdf' || /\.pdf$/i.test(clean) ? 'pdf' : 'file';
    const prev = byPath.get(clean);
    byPath.set(clean, { kind, text: entry.text || prev?.text || '', mtime: entry.mtime ?? prev?.mtime ?? 0 });
  }
  const docs: IndexedOmniDoc[] = [];
  for (const [rel, info] of byPath) {
    const base = path.posix.basename(rel);
    // "Harbour_Quote_v2.xlsx" is found, and read, as "Harbour Quote v2"; what sort of file it is stands beside it.
    const title = titleFromName(base) || base;
    const folder = folderOfPath(rel);
    const subtitle = [folder, kindWords(base)].filter(Boolean).join(' · ');
    const ref: EntityRef = { kind: info.kind, path: rel, title, subtitle };
    docs.push({
      docKey: storageKey(ref),
      kind: info.kind,
      sourcePath: rel,
      title,
      subtitle,
      aliases: base !== title ? base : '',
      aliasList: base !== title ? [base] : [],
      tags: '',
      tagList: [],
      body: `${info.text.slice(0, MAX_BODY_CHARS - 800)}\n${UNSAID}${base} ${rel}`,
      ref,
      boost: 0,
      updatedAt: info.mtime,
    });
  }
  return docs;
}

function buildExternalFileDocs(entries: readonly OmniExternalFileEntry[]): IndexedOmniDoc[] {
  const docs: IndexedOmniDoc[] = [];
  for (const f of entries) {
    const project = normPath(f.project);
    const rel = normPath(f.rel);
    if (!project || !rel || isPrivatePath(project)) continue;
    const title = f.name || path.posix.basename(rel);
    const subtitle = `${f.projectName} · ${rel}`;
    const ref: EntityRef = { kind: 'folder-file', path: project, folderFile: rel, title, subtitle };
    docs.push({
      docKey: storageKey(ref),
      kind: 'folder-file',
      sourcePath: '',
      title,
      subtitle,
      aliases: rel,
      aliasList: [rel, f.projectName],
      tags: '',
      tagList: [],
      body: `${(f.text ?? '').slice(0, MAX_BODY_CHARS - 800)}\n${UNSAID}${title} ${rel} ${f.projectName}`,
      ref,
      boost: 0,
      updatedAt: f.modified ?? 0,
    });
  }
  return docs;
}

function normalizeOcrList(snapshot: OmniSnapshot, isExcluded: (p: string) => boolean): OmniOcrEntry[] {
  const out: OmniOcrEntry[] = [];
  if (snapshot.ocr) {
    for (const o of snapshot.ocr) {
      const p = normPath(o.path);
      if (p && !isPrivatePath(p) && !isExcluded(p)) out.push({ ...o, path: p });
    }
  }
  if (snapshot.ocrEntries) {
    for (const e of snapshot.ocrEntries) {
      const p = normPath(e.rel);
      if (!p || isPrivatePath(p) || isExcluded(p)) continue;
      const text = ocrEntryText(e);
      if (!text) continue;
      out.push({ path: p, kind: /\.pdf$/i.test(p) ? 'pdf' : 'image', text, mtime: e.mtime });
    }
  }
  return out;
}

function buildAllFromSnapshot(snapshot: OmniSnapshot): { docs: IndexedOmniDoc[]; canvasLinks: CanvasLinkRow[] } {
  const isExcluded = snapshot.isExcluded ?? (snapshot.index ? (p: string) => snapshot.index!.isExcluded(p) : () => false);
  const notes = notesFromSnapshot(snapshot);
  const files = (snapshot.files ?? snapshot.index?.otherFiles() ?? []).map(normPath).filter((p) => p && !isPrivatePath(p) && !isExcluded(p));
  const noteTitles = new Map<string, string>(notes.map((n) => [n.path, n.label || n.title]));

  // People cards (both backed by a note and mentioned-only without a Markdown note).
  const allPeople = peopleFromSnapshot(snapshot).filter((p) => p.type === 'person' && (!p.path || (!isPrivatePath(p.path) && !isExcluded(p.path))));
  const personByPath = new Map<string, PersonCard>();
  const notelessPeople: PersonCard[] = [];
  for (const card of allPeople) {
    if (card.path) personByPath.set(normPath(card.path).toLowerCase(), card);
    else notelessPeople.push(card);
  }

  const docs: IndexedOmniDoc[] = [];
  const canvasLinks: CanvasLinkRow[] = [];

  // 1. Notes (including clients/ABNs, projects, meetings, and person notes merged with PersonCard metadata).
  const coveredPersonPaths = new Set<string>();
  for (const n of notes) {
    const matchedCard = personByPath.get(n.path.toLowerCase());
    if (matchedCard && noteKindOf(n.props) === 'person') coveredPersonPaths.add(n.path.toLowerCase());
    docs.push(buildNoteDoc(n, matchedCard));
  }

  // 2. People cards without a Markdown note (plus any person card whose path wasn't classified as type: person).
  for (const card of notelessPeople) docs.push(buildPersonOnlyDoc(card));
  for (const [lowerPath, card] of personByPath) {
    if (!coveredPersonPaths.has(lowerPath)) docs.push(buildPersonOnlyDoc(card));
  }

  // 3. Canvases (.canvas) + canvas_links.
  let canvases: OmniCanvasEntry[] = [];
  if (snapshot.canvases) {
    canvases = snapshot.canvases.map((c) => ({ ...c, path: normPath(c.path) })).filter((c) => c.path && !isPrivatePath(c.path) && !isExcluded(c.path));
  } else if (snapshot.vaultRoot) {
    for (const rel of files) {
      if (!/\.canvas$/i.test(rel)) continue;
      const content = readDiskTextSafe(path.join(snapshot.vaultRoot, ...rel.split('/')));
      if (content !== null) canvases.push({ path: rel, content });
    }
  }
  for (const c of canvases) {
    const built = buildCanvasDocsAndLinks(c);
    docs.push(...built.docs);
    canvasLinks.push(...built.links);
  }

  // 4. Comment sidecars (.neuralvault/comments/*.json).
  let comments: OmniCommentEntry[] = [];
  if (snapshot.comments) {
    comments = snapshot.comments.filter((c) => c.notePath && !isPrivatePath(c.notePath) && !isExcluded(c.notePath));
  } else if (snapshot.vaultRoot) {
    const roots = [{ folder: '', dir: path.join(snapshot.vaultRoot, '.neuralvault', 'comments') }, ...(snapshot.commentRoots ?? [])];
    for (const r of roots) comments.push(...collectCommentsSync(r.dir, r.folder, noteTitles));
  }
  for (const c of comments) docs.push(...buildCommentDocs(c));

  // 5. Saved views (.view.json, .base).
  let views: OmniViewEntry[] = [];
  if (snapshot.views) {
    views = snapshot.views.map((v) => ({ ...v, path: normPath(v.path) })).filter((v) => v.path && !isPrivatePath(v.path) && !isExcluded(v.path));
  } else {
    for (const rel of files) {
      if (!/\.(view\.json|base)$/i.test(rel)) continue;
      const content = snapshot.vaultRoot ? (readDiskTextSafe(path.join(snapshot.vaultRoot, ...rel.split('/'))) ?? '') : '';
      views.push({ path: rel, content });
    }
  }
  for (const v of views) docs.push(buildViewDoc(v));

  // 6. Tags & Notebooks (derived from notes).
  docs.push(...buildTagDocs(notes));
  docs.push(...buildNotebookDocs(notes));

  // 7. PDFs & OCR text.
  docs.push(...buildFileDocs(files, normalizeOcrList(snapshot, isExcluded)));

  // 8. External project files.
  if (snapshot.externalFiles?.length) docs.push(...buildExternalFileDocs(snapshot.externalFiles));

  // Deduplicate by canonical EntityRef key (first wins, notes/enriched entries prioritized above).
  const seen = new Set<string>();
  const deduped: IndexedOmniDoc[] = [];
  for (const d of docs) {
    if (seen.has(d.docKey)) continue;
    seen.add(d.docKey);
    deduped.push(d);
  }

  return { docs: deduped, canvasLinks };
}

// ── Backend engines (SQLite FTS5 & pure-JS Memory fallback) ──────────────────────────────────────────────────────

interface OmniEngine {
  readonly kind: 'sqlite-fts5' | 'memory';
  /** The templates' folder in small letters, with its slash. */
  templates: string;
  replaceAll(docs: readonly IndexedOmniDoc[], canvasLinks: readonly CanvasLinkRow[]): void;
  replaceForPaths(
    paths: readonly string[],
    pathDocs: readonly IndexedOmniDoc[],
    pathCanvasLinks: readonly CanvasLinkRow[],
    derivedDocs: readonly IndexedOmniDoc[],
  ): void;
  replaceComments(notePath: string, commentDocs: readonly IndexedOmniDoc[]): void;
  search(query: string, opts?: OmniSearchOptions): OmniHit[];
  quick(query: string, limit: number): OmniHit[];
  canvasesHolding(notePath: string): CanvasHoldingHit[];
  counts(): { total: number; byKind: Partial<Record<EntityKind, number>> };
  close(): void;
}

class SqliteOmniEngine implements OmniEngine {
  readonly kind = 'sqlite-fts5' as const;
  templates = 'templates/';
  private db: SqliteDatabaseLike;
  private closed = false;

  constructor(mod: SqliteModuleLike, dbPath: string) {
    if (dbPath !== ':memory:') mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new mod.DatabaseSync(dbPath);
    try {
      if (dbPath !== ':memory:') {
        this.db.exec('PRAGMA journal_mode = WAL;');
        this.db.exec('PRAGMA synchronous = NORMAL;');
      }
      this.db.exec('PRAGMA temp_store = MEMORY;');
      this.ensureSchema();
    } catch (err) {
      this.close();
      throw err;
    }
  }

  private ensureSchema(): void {
    const row = this.db.prepare('PRAGMA user_version').get();
    const version = Number(row?.user_version ?? 0);
    if (version !== SCHEMA_VERSION) {
      this.db.exec(`
        DROP TABLE IF EXISTS omni_fts;
        DROP TABLE IF EXISTS omni_docs;
        DROP TABLE IF EXISTS canvas_links;
      `);
    }
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS omni_docs (
        doc_key TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        source_path TEXT NOT NULL,
        title TEXT NOT NULL,
        subtitle TEXT NOT NULL,
        aliases TEXT NOT NULL,
        alias_json TEXT NOT NULL,
        tags TEXT NOT NULL,
        tags_json TEXT NOT NULL,
        body TEXT NOT NULL,
        ref_json TEXT NOT NULL,
        boost REAL NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_omni_docs_source ON omni_docs(source_path);
      CREATE INDEX IF NOT EXISTS idx_omni_docs_kind ON omni_docs(kind);

      CREATE VIRTUAL TABLE IF NOT EXISTS omni_fts USING fts5(
        doc_key UNINDEXED,
        kind UNINDEXED,
        title,
        aliases,
        subtitle,
        tags,
        body,
        tokenize = 'unicode61 remove_diacritics 2'
      );

      CREATE TABLE IF NOT EXISTS canvas_links (
        canvas_path TEXT NOT NULL,
        canvas_title TEXT NOT NULL,
        target_path TEXT NOT NULL,
        target_norm TEXT NOT NULL,
        card_id TEXT NOT NULL,
        PRIMARY KEY (canvas_path, target_norm, card_id)
      );
      CREATE INDEX IF NOT EXISTS idx_canvas_links_target ON canvas_links(target_norm);
      CREATE INDEX IF NOT EXISTS idx_canvas_links_canvas ON canvas_links(canvas_path);
    `);
    if (version !== SCHEMA_VERSION) this.db.exec(`PRAGMA user_version = ${SCHEMA_VERSION};`);
  }

  private tx(fn: () => void): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      fn();
      this.db.exec('COMMIT');
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore rollback failure.
      }
      throw err;
    }
  }

  private insertDocs(docs: readonly IndexedOmniDoc[]): void {
    if (!docs.length) return;
    const insDoc = this.db.prepare(
      `INSERT OR REPLACE INTO omni_docs (doc_key, kind, source_path, title, subtitle, aliases, alias_json, tags, tags_json, body, ref_json, boost, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const delFts = this.db.prepare('DELETE FROM omni_fts WHERE doc_key = ?');
    const insFts = this.db.prepare(
      'INSERT INTO omni_fts (doc_key, kind, title, aliases, subtitle, tags, body) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    for (const d of docs) {
      insDoc.run(
        d.docKey,
        d.kind,
        d.sourcePath,
        d.title,
        d.subtitle,
        d.aliases,
        JSON.stringify(d.aliasList),
        d.tags,
        JSON.stringify(d.tagList),
        d.body,
        JSON.stringify(d.ref),
        d.boost,
        d.updatedAt,
      );
      delFts.run(d.docKey);
      insFts.run(d.docKey, d.kind, d.title, d.aliases, d.subtitle, d.tags, d.body);
    }
  }

  private insertCanvasLinks(links: readonly CanvasLinkRow[]): void {
    if (!links.length) return;
    const ins = this.db.prepare(
      'INSERT OR REPLACE INTO canvas_links (canvas_path, canvas_title, target_path, target_norm, card_id) VALUES (?, ?, ?, ?, ?)',
    );
    for (const l of links) ins.run(l.canvasPath, l.canvasTitle, l.targetPath, l.targetNorm, l.cardId);
  }

  replaceAll(docs: readonly IndexedOmniDoc[], canvasLinks: readonly CanvasLinkRow[]): void {
    if (this.closed) return;
    this.tx(() => {
      this.db.exec('DELETE FROM omni_docs; DELETE FROM omni_fts; DELETE FROM canvas_links;');
      this.insertDocs(docs);
      this.insertCanvasLinks(canvasLinks);
    });
  }

  replaceForPaths(
    paths: readonly string[],
    pathDocs: readonly IndexedOmniDoc[],
    pathCanvasLinks: readonly CanvasLinkRow[],
    derivedDocs: readonly IndexedOmniDoc[],
  ): void {
    if (this.closed) return;
    this.tx(() => {
      const selBySource = this.db.prepare('SELECT doc_key FROM omni_docs WHERE source_path = ?');
      const delDoc = this.db.prepare('DELETE FROM omni_docs WHERE doc_key = ?');
      const delFts = this.db.prepare('DELETE FROM omni_fts WHERE doc_key = ?');
      const delLinks = this.db.prepare('DELETE FROM canvas_links WHERE canvas_path = ?');

      for (const p of paths) {
        for (const row of selBySource.all(p)) {
          const key = String(row.doc_key);
          delDoc.run(key);
          delFts.run(key);
        }
        delLinks.run(p);
      }

      // Refresh derived/global facets (tags, notebooks, and noteless people).
      const selDerived = this.db.prepare("SELECT doc_key FROM omni_docs WHERE source_path = '' AND kind IN ('tag', 'notebook', 'person')");
      for (const row of selDerived.all()) {
        const key = String(row.doc_key);
        delDoc.run(key);
        delFts.run(key);
      }

      this.insertDocs(pathDocs);
      this.insertDocs(derivedDocs);
      this.insertCanvasLinks(pathCanvasLinks);
    });
  }

  replaceComments(notePath: string, commentDocs: readonly IndexedOmniDoc[]): void {
    if (this.closed) return;
    this.tx(() => {
      const sel = this.db.prepare("SELECT doc_key FROM omni_docs WHERE source_path = ? AND kind = 'comment'");
      const delDoc = this.db.prepare('DELETE FROM omni_docs WHERE doc_key = ?');
      const delFts = this.db.prepare('DELETE FROM omni_fts WHERE doc_key = ?');
      for (const row of sel.all(notePath)) {
        const key = String(row.doc_key);
        delDoc.run(key);
        delFts.run(key);
      }
      this.insertDocs(commentDocs);
    });
  }

  private rowToHit(row: Record<string, unknown>, score: number): OmniHit | null {
    try {
      const ref = JSON.parse(String(row.ref_json)) as EntityRef;
      const tagList = JSON.parse(String(row.tags_json || '[]')) as string[];
      return {
        ref,
        title: String(row.title ?? ''),
        subtitle: String(row.subtitle ?? ''),
        score,
        ...(tagList.length ? { tags: tagList } : {}),
      };
    } catch {
      return null;
    }
  }

  search(query: string, opts?: OmniSearchOptions): OmniHit[] {
    if (this.closed) return [];
    const limit = Math.max(1, Math.min(200, opts?.limit ?? 30));
    const kinds = opts?.kinds?.filter(isEntityKind);
    const ftsQuery = buildFtsQuery(query);
    if (!ftsQuery) return [];
    const tokens = queryTokens(query);

    const kindSql = kinds && kinds.length ? `AND d.kind IN (${kinds.map(() => '?').join(', ')})` : '';
    const sql = `
      SELECT
        d.doc_key, d.kind, d.title, d.subtitle, d.alias_json, d.tags_json, d.body, d.ref_json, d.updated_at,
        bm25(omni_fts, 0.0, 0.0, 10.0, 8.0, 3.0, 4.0, 1.0) AS rank_score
      FROM omni_fts
      JOIN omni_docs d ON d.doc_key = omni_fts.doc_key
      WHERE omni_fts MATCH ?
      ${kindSql}
      ORDER BY rank_score ASC
      LIMIT ?
    `;

    let rows: Record<string, unknown>[] = [];
    try {
      rows = this.db.prepare(sql).all(ftsQuery, ...(kinds ?? []), Math.max(limit * 3, 60));
    } catch {
      return [];
    }

    const seen = new Set<string>();
    const out: Match[] = [];
    for (const row of rows) {
      const rawRank = Number(row.rank_score ?? 0);
      const bm25Score = Number.isFinite(rawRank) ? Math.max(0.01, -rawRank) : 0.01;
      const aliasList = safeJsonArray(row.alias_json);
      const tagList = safeJsonArray(row.tags_json);
      const hit = this.rowToHit(row, bm25Score);
      if (!hit) continue;
      const boost = quickBoost(query, {
        kind: String(row.kind) as EntityKind,
        title: String(row.title ?? ''),
        aliasList,
        tagList,
        subtitle: String(row.subtitle ?? ''),
        ref: hit.ref,
      });
      hit.score = boost * 0.05 + bm25Score;
      const k = entityRefKey(hit.ref);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ hit, body: String(row.body ?? '') });
    }

    return bestOf(out, limit, tokens, this.templates);
  }

  quick(query: string, limit: number): OmniHit[] {
    if (this.closed) return [];
    const cap = Math.max(1, Math.min(100, limit));
    const trimmed = query.trim();

    if (!trimmed) {
      const rows = this.db
        .prepare(
          `SELECT doc_key, kind, title, subtitle, alias_json, tags_json, body, ref_json, updated_at
           FROM omni_docs
           WHERE kind IN ('note', 'project', 'client', 'meeting', 'person', 'canvas', 'notebook', 'view')
           ORDER BY updated_at DESC, title COLLATE NOCASE ASC
           LIMIT ?`,
        )
        .all(cap);
      const out: OmniHit[] = [];
      const seen = new Set<string>();
      for (const row of rows) {
        const hit = this.rowToHit(row, 1);
        if (!hit) continue;
        const k = entityRefKey(hit.ref);
        if (seen.has(k)) continue;
        seen.add(k);
        const snippet = lineOf(String(row.body ?? ''), []);
        out.push(snippet ? { ...hit, snippet } : hit);
      }
      return out;
    }

    const ftsQuery = buildFtsQuery(trimmed);
    const tokens = queryTokens(trimmed);
    const byKey = new Map<string, Match>();

    // 1. FTS5 candidate retrieval.
    if (ftsQuery) {
      try {
        const rows = this.db
          .prepare(
            `SELECT
               d.doc_key, d.kind, d.title, d.subtitle, d.alias_json, d.tags_json, d.body, d.ref_json, d.updated_at,
               bm25(omni_fts, 0.0, 0.0, 10.0, 8.0, 3.0, 4.0, 1.0) AS rank_score
             FROM omni_fts
             JOIN omni_docs d ON d.doc_key = omni_fts.doc_key
             WHERE omni_fts MATCH ?
             ORDER BY rank_score ASC
             LIMIT ?`,
          )
          .all(ftsQuery, Math.max(cap * 5, 100));

        for (const row of rows) {
          const rawRank = Number(row.rank_score ?? 0);
          // Scale BM25 into (0..50] so quickBoost tiers (1000 exact > 500 prefix > 200 word-start > 80 substr > FTS5) stay strict.
          const bm25Norm = Math.min(50, Math.max(0.01, Number.isFinite(rawRank) ? -rawRank * 4 : 0.01));
          const hit = this.rowToHit(row, bm25Norm);
          if (!hit) continue;
          const boost = quickBoost(trimmed, {
            kind: String(row.kind) as EntityKind,
            title: String(row.title ?? ''),
            aliasList: safeJsonArray(row.alias_json),
            tagList: safeJsonArray(row.tags_json),
            subtitle: String(row.subtitle ?? ''),
            ref: hit.ref,
          });
          hit.score = boost + bm25Norm;
          const k = entityRefKey(hit.ref);
          const prev = byKey.get(k);
          if (!prev || hit.score > prev.hit.score) byKey.set(k, { hit, body: String(row.body ?? '') });
        }
      } catch {
        // Ignore FTS failure on pathological query.
      }
    }

    // 2. Fast title / alias / ABN substring check so compact ABNs or partial tokens never miss exact/prefix boost.
    const qDigits = digitsOnly(trimmed);
    const likeTerm = qDigits.length >= 4 && /^[\d\s-]+$/.test(trimmed) ? `%${qDigits}%` : `%${trimmed.replace(/^[#@]+/, '').replace(/[%_\\]/g, '')}%`;
    if (likeTerm.length > 2) {
      try {
        const directRows = this.db
          .prepare(
            `SELECT doc_key, kind, title, subtitle, alias_json, tags_json, body, ref_json, updated_at
             FROM omni_docs
             WHERE title LIKE ? COLLATE NOCASE OR aliases LIKE ? COLLATE NOCASE
             LIMIT ?`,
          )
          .all(likeTerm, likeTerm, Math.max(cap * 3, 60));
        for (const row of directRows) {
          const hit = this.rowToHit(row, 0);
          if (!hit) continue;
          const boost = quickBoost(trimmed, {
            kind: String(row.kind) as EntityKind,
            title: String(row.title ?? ''),
            aliasList: safeJsonArray(row.alias_json),
            tagList: safeJsonArray(row.tags_json),
            subtitle: String(row.subtitle ?? ''),
            ref: hit.ref,
          });
          if (boost <= 0) continue;
          hit.score = boost;
          const k = entityRefKey(hit.ref);
          const prev = byKey.get(k);
          if (!prev || hit.score > prev.hit.score) byKey.set(k, { hit, body: String(row.body ?? '') });
        }
      } catch {
        // Ignore LIKE fallback error.
      }
    }

    return bestOf(byKey.values(), cap, tokens, this.templates);
  }

  canvasesHolding(notePath: string): CanvasHoldingHit[] {
    if (this.closed) return [];
    const targetNorm = normPath(notePath).toLowerCase();
    if (!targetNorm) return [];
    const rows = this.db
      .prepare('SELECT DISTINCT canvas_path, canvas_title FROM canvas_links WHERE target_norm = ? ORDER BY canvas_title COLLATE NOCASE ASC')
      .all(targetNorm);
    return rows.map((r) => ({ path: String(r.canvas_path), title: String(r.canvas_title) }));
  }

  counts(): { total: number; byKind: Partial<Record<EntityKind, number>> } {
    if (this.closed) return { total: 0, byKind: {} };
    const rows = this.db.prepare('SELECT kind, COUNT(*) AS c FROM omni_docs GROUP BY kind').all();
    const byKind: Partial<Record<EntityKind, number>> = {};
    let total = 0;
    for (const r of rows) {
      const k = String(r.kind);
      const c = Number(r.c ?? 0);
      if (isEntityKind(k)) byKind[k] = c;
      total += c;
    }
    return { total, byKind };
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    try {
      this.db.close();
    } catch {
      // Already closed.
    }
  }
}

function safeJsonArray(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

// ── In-memory fallback engine (same contract, zero native deps) ──────────────────────────────────────────────────

interface MemoryDocEntry {
  doc: IndexedOmniDoc;
  tf: Map<string, number>;
  len: number;
}

class MemoryOmniEngine implements OmniEngine {
  readonly kind = 'memory' as const;
  templates = 'templates/';
  private docs = new Map<string, MemoryDocEntry>();
  private canvasLinks = new Map<string, CanvasLinkRow[]>(); // canvasPath -> links
  private byTarget = new Map<string, Map<string, string>>(); // targetNorm -> (canvasPath -> canvasTitle)
  private df = new Map<string, number>();
  private avgLen = 1;
  private statsDirty = true;

  private compile(doc: IndexedOmniDoc): MemoryDocEntry {
    const tf = new Map<string, number>();
    const add = (toks: string[], w: number) => {
      for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + w);
    };
    add(indexTokens(doc.title), 10);
    add(indexTokens(doc.aliases), 8);
    add(indexTokens(doc.tags), 4);
    add(indexTokens(doc.subtitle), 3);
    add(indexTokens(doc.body), 1);
    let len = 0;
    for (const v of tf.values()) len += v;
    return { doc, tf, len: Math.max(1, len) };
  }

  private rebuildLinkIndex(): void {
    this.byTarget.clear();
    for (const list of this.canvasLinks.values()) {
      for (const l of list) {
        let m = this.byTarget.get(l.targetNorm);
        if (!m) {
          m = new Map();
          this.byTarget.set(l.targetNorm, m);
        }
        m.set(l.canvasPath, l.canvasTitle);
      }
    }
  }

  private ensureStats(): void {
    if (!this.statsDirty) return;
    this.df.clear();
    let totalLen = 0;
    for (const e of this.docs.values()) {
      totalLen += e.len;
      for (const t of e.tf.keys()) this.df.set(t, (this.df.get(t) ?? 0) + 1);
    }
    this.avgLen = this.docs.size ? totalLen / this.docs.size : 1;
    this.statsDirty = false;
  }

  replaceAll(docs: readonly IndexedOmniDoc[], canvasLinks: readonly CanvasLinkRow[]): void {
    this.docs.clear();
    for (const d of docs) this.docs.set(d.docKey, this.compile(d));
    this.canvasLinks.clear();
    for (const l of canvasLinks) {
      const list = this.canvasLinks.get(l.canvasPath) ?? [];
      list.push(l);
      this.canvasLinks.set(l.canvasPath, list);
    }
    this.rebuildLinkIndex();
    this.statsDirty = true;
  }

  replaceForPaths(
    paths: readonly string[],
    pathDocs: readonly IndexedOmniDoc[],
    pathCanvasLinks: readonly CanvasLinkRow[],
    derivedDocs: readonly IndexedOmniDoc[],
  ): void {
    const pathSet = new Set(paths);
    for (const [k, entry] of [...this.docs.entries()]) {
      if (pathSet.has(entry.doc.sourcePath)) this.docs.delete(k);
      else if (entry.doc.sourcePath === '' && DERIVED_KINDS.includes(entry.doc.kind)) this.docs.delete(k);
    }
    for (const p of paths) this.canvasLinks.delete(p);
    for (const d of pathDocs) this.docs.set(d.docKey, this.compile(d));
    for (const d of derivedDocs) this.docs.set(d.docKey, this.compile(d));
    for (const l of pathCanvasLinks) {
      const list = this.canvasLinks.get(l.canvasPath) ?? [];
      list.push(l);
      this.canvasLinks.set(l.canvasPath, list);
    }
    this.rebuildLinkIndex();
    this.statsDirty = true;
  }

  replaceComments(notePath: string, commentDocs: readonly IndexedOmniDoc[]): void {
    for (const [k, entry] of [...this.docs.entries()]) {
      if (entry.doc.sourcePath === notePath && entry.doc.kind === 'comment') this.docs.delete(k);
    }
    for (const d of commentDocs) this.docs.set(d.docKey, this.compile(d));
    this.statsDirty = true;
  }

  private bm25Match(entry: MemoryDocEntry, tokens: readonly string[]): number {
    if (!tokens.length) return 0;
    const N = Math.max(1, this.docs.size);
    const k1 = 1.2;
    const b = 0.75;
    let total = 0;

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      const isLast = i === tokens.length - 1;
      let f = entry.tf.get(tok) ?? 0;
      let matchedKey = tok;
      if (!f && isLast) {
        for (const [k, v] of entry.tf) {
          if (k.startsWith(tok) && v > f) {
            f = v;
            matchedKey = k;
          }
        }
      }
      if (!f) return 0; // All tokens must match (AND semantics like FTS5).
      const df = this.df.get(matchedKey) ?? 1;
      const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
      total += (idf * f * (k1 + 1)) / (f + k1 * (1 - b + (b * entry.len) / this.avgLen));
    }
    return total;
  }

  search(query: string, opts?: OmniSearchOptions): OmniHit[] {
    const limit = Math.max(1, Math.min(200, opts?.limit ?? 30));
    const kinds = opts?.kinds?.length ? new Set(opts.kinds.filter(isEntityKind)) : null;
    const tokens = queryTokens(query);
    if (!tokens.length) return [];
    this.ensureStats();

    const hits: Match[] = [];
    const seen = new Set<string>();
    for (const entry of this.docs.values()) {
      if (kinds && !kinds.has(entry.doc.kind)) continue;
      const bm = this.bm25Match(entry, tokens);
      if (bm <= 0) continue;
      const boost = quickBoost(query, entry.doc);
      const score = boost * 0.05 + bm;
      const k = entityRefKey(entry.doc.ref);
      if (seen.has(k)) continue;
      seen.add(k);
      hits.push({
        hit: { ref: entry.doc.ref, title: entry.doc.title, subtitle: entry.doc.subtitle, score, ...(entry.doc.tagList.length ? { tags: entry.doc.tagList } : {}) },
        body: entry.doc.body,
      });
    }
    return bestOf(hits, limit, tokens, this.templates);
  }

  quick(query: string, limit: number): OmniHit[] {
    const cap = Math.max(1, Math.min(100, limit));
    const trimmed = query.trim();
    if (!trimmed) {
      const allowed = new Set<EntityKind>(['note', 'project', 'client', 'meeting', 'person', 'canvas', 'notebook', 'view']);
      return [...this.docs.values()]
        .filter((e) => allowed.has(e.doc.kind))
        .sort((a, b) => b.doc.updatedAt - a.doc.updatedAt || a.doc.title.localeCompare(b.doc.title))
        .slice(0, cap)
        .map((e) => ({
          ref: e.doc.ref,
          title: e.doc.title,
          subtitle: e.doc.subtitle,
          score: 1,
          ...(e.doc.tagList.length ? { tags: e.doc.tagList } : {}),
        }));
    }

    const tokens = queryTokens(trimmed);
    this.ensureStats();
    const byKey = new Map<string, Match>();
    for (const entry of this.docs.values()) {
      const boost = quickBoost(trimmed, entry.doc);
      const bm = tokens.length ? this.bm25Match(entry, tokens) : 0;
      if (boost <= 0 && bm <= 0) continue;
      const score = boost + Math.min(50, bm * 4);
      const k = entityRefKey(entry.doc.ref);
      const hit: OmniHit = { ref: entry.doc.ref, title: entry.doc.title, subtitle: entry.doc.subtitle, score, ...(entry.doc.tagList.length ? { tags: entry.doc.tagList } : {}) };
      const prev = byKey.get(k);
      if (!prev || hit.score > prev.hit.score) byKey.set(k, { hit, body: entry.doc.body });
    }
    return bestOf(byKey.values(), cap, tokens, this.templates);
  }

  canvasesHolding(notePath: string): CanvasHoldingHit[] {
    const m = this.byTarget.get(normPath(notePath).toLowerCase());
    if (!m) return [];
    return [...m.entries()]
      .map(([p, title]) => ({ path: p, title }))
      .sort((a, b) => a.title.localeCompare(b.title));
  }

  counts(): { total: number; byKind: Partial<Record<EntityKind, number>> } {
    const byKind: Partial<Record<EntityKind, number>> = {};
    for (const e of this.docs.values()) byKind[e.doc.kind] = (byKind[e.doc.kind] ?? 0) + 1;
    return { total: this.docs.size, byKind };
  }

  close(): void {
    this.docs.clear();
    this.canvasLinks.clear();
    this.byTarget.clear();
    this.df.clear();
  }
}

// ── Public OmniIndex facade ──────────────────────────────────────────────────────────────────────────────────────

export class OmniIndex {
  private engine: OmniEngine;
  private ready = false;
  private updatedAt = 0;

  constructor(opts: OmniIndexOptions = {}) {
    this.engine = this.openEngine(opts);
  }

  private openEngine(opts: OmniIndexOptions): OmniEngine {
    if (opts.forceMemory) return new MemoryOmniEngine();
    const mod = loadNodeSqlite();
    if (!mod) {
      opts.log?.('OmniIndex: node:sqlite unavailable, using in-memory fallback.');
      return new MemoryOmniEngine();
    }
    const dbPath = opts.dbPath || ':memory:';
    try {
      return new SqliteOmniEngine(mod, dbPath);
    } catch (err) {
      // Attempt one clean recreate when a file-backed cache is corrupt.
      if (dbPath !== ':memory:' && existsSync(dbPath)) {
        try {
          rmSync(dbPath, { force: true });
          rmSync(`${dbPath}-wal`, { force: true });
          rmSync(`${dbPath}-shm`, { force: true });
          return new SqliteOmniEngine(mod, dbPath);
        } catch {
          // Fall through to in-memory fallback.
        }
      }
      opts.log?.(`OmniIndex: SQLite open failed (${err instanceof Error ? err.message : String(err)}), using in-memory fallback.`);
      return new MemoryOmniEngine();
    }
  }

  /** Rebuilds the entire index from a snapshot across all entity sources. */
  rebuild(snapshot: OmniSnapshot): OmniStatus {
    const { docs, canvasLinks } = buildAllFromSnapshot(snapshot);
    this.engine.templates = `${normPath(snapshot.templatesFolder || 'Templates').toLowerCase()}/`;
    this.engine.replaceAll(docs, canvasLinks);
    this.ready = true;
    this.updatedAt = Date.now();
    return this.status();
  }

  /**
   * Incrementally updates the given vault-relative paths (notes, canvases, views, PDFs, comments) and refreshes
   * lightweight derived facets (tags, notebooks, people without notes).
   */
  upsertPaths(paths: readonly string[], snapshot: OmniSnapshot): OmniStatus {
    const cleanPaths = [...new Set(paths.map(normPath).filter(Boolean))];
    if (!cleanPaths.length) return this.status();
    if (!this.ready) return this.rebuild(snapshot);

    const isExcluded = snapshot.isExcluded ?? (snapshot.index ? (p: string) => snapshot.index!.isExcluded(p) : () => false);
    const notes = notesFromSnapshot(snapshot);
    const noteByPath = new Map<string, OmniNoteEntry>(notes.map((n) => [n.path, n]));
    const noteTitles = new Map<string, string>(notes.map((n) => [n.path, n.label || n.title]));
    const allPeople = peopleFromSnapshot(snapshot).filter((p) => p.type === 'person' && (!p.path || (!isPrivatePath(p.path) && !isExcluded(p.path))));
    const personByPath = new Map<string, PersonCard>();
    const notelessPeople: PersonCard[] = [];
    for (const card of allPeople) {
      if (card.path) personByPath.set(normPath(card.path).toLowerCase(), card);
      else notelessPeople.push(card);
    }

    const canvasByPath = new Map<string, OmniCanvasEntry>((snapshot.canvases ?? []).map((c) => [normPath(c.path), { ...c, path: normPath(c.path) }]));
    const viewByPath = new Map<string, OmniViewEntry>((snapshot.views ?? []).map((v) => [normPath(v.path), { ...v, path: normPath(v.path) }]));
    const commentsByPath = new Map<string, OmniCommentEntry[]>();
    for (const c of snapshot.comments ?? []) {
      const p = normPath(c.notePath);
      const list = commentsByPath.get(p) ?? [];
      list.push({ ...c, notePath: p });
      commentsByPath.set(p, list);
    }
    const ocrByPath = new Map<string, OmniOcrEntry>();
    for (const o of normalizeOcrList(snapshot, isExcluded)) ocrByPath.set(o.path, o);

    const pathDocs: IndexedOmniDoc[] = [];
    const pathCanvasLinks: CanvasLinkRow[] = [];

    for (const rel of cleanPaths) {
      if (isPrivatePath(rel) || isExcluded(rel)) continue;

      if (/\.md$/i.test(rel)) {
        const note = noteByPath.get(rel);
        if (note) pathDocs.push(buildNoteDoc(note, personByPath.get(rel.toLowerCase())));
        // Preserve comment threads attached to this note.
        const commentEntries = commentsByPath.get(rel);
        if (commentEntries) {
          for (const ce of commentEntries) pathDocs.push(...buildCommentDocs(ce));
        } else if (snapshot.vaultRoot) {
          const roots = [{ folder: '', dir: path.join(snapshot.vaultRoot, '.neuralvault', 'comments') }, ...(snapshot.commentRoots ?? [])];
          for (const r of roots) {
            const inside = r.folder ? (rel.startsWith(`${r.folder}/`) ? rel.slice(r.folder.length + 1) : null) : rel;
            if (!inside) continue;
            const raw = readDiskTextSafe(path.join(r.dir, ...inside.split('/')) + '.json', 2 * 1024 * 1024);
            if (!raw) continue;
            try {
              const parsed = readComments(JSON.parse(raw));
              if (parsed.threads.length) pathDocs.push(...buildCommentDocs({ notePath: rel, noteTitle: noteTitles.get(rel), comments: parsed }));
            } catch {
              // Ignore malformed sidecar.
            }
          }
        }
      } else if (/\.canvas$/i.test(rel)) {
        let entry = canvasByPath.get(rel);
        if (!entry && snapshot.vaultRoot) {
          const content = readDiskTextSafe(path.join(snapshot.vaultRoot, ...rel.split('/')));
          if (content !== null) entry = { path: rel, content };
        }
        if (entry) {
          const built = buildCanvasDocsAndLinks(entry);
          pathDocs.push(...built.docs);
          pathCanvasLinks.push(...built.links);
        }
      } else if (/\.(view\.json|base)$/i.test(rel)) {
        let entry = viewByPath.get(rel);
        if (!entry && snapshot.vaultRoot) {
          const content = readDiskTextSafe(path.join(snapshot.vaultRoot, ...rel.split('/')));
          if (content !== null) entry = { path: rel, content };
        }
        if (entry) pathDocs.push(buildViewDoc(entry));
      } else if (lookedFor(rel) || ocrByPath.has(rel)) {
        const ocr = ocrByPath.get(rel);
        const exists = snapshot.files ? snapshot.files.some((f) => normPath(f) === rel) : snapshot.index ? snapshot.index.otherFiles().includes(rel) : !!ocr;
        if (exists || ocr) pathDocs.push(...buildFileDocs(exists ? [rel] : [], ocr ? [ocr] : []));
      }
    }

    // Derived facets (tags, notebooks, people without notes).
    const derivedDocs: IndexedOmniDoc[] = [...buildTagDocs(notes), ...buildNotebookDocs(notes)];
    for (const card of notelessPeople) derivedDocs.push(buildPersonOnlyDoc(card));

    this.engine.replaceForPaths(cleanPaths, pathDocs, pathCanvasLinks, derivedDocs);
    this.updatedAt = Date.now();
    return this.status();
  }

  /** Fast incremental update for a single note's comment sidecar (called on comments:write). */
  upsertComments(notePath: string, comments: NoteComments, noteTitle?: string): void {
    const clean = normPath(notePath);
    if (!clean || isPrivatePath(clean)) return;
    const docs = buildCommentDocs({ notePath: clean, noteTitle, comments });
    this.engine.replaceComments(clean, docs);
    this.updatedAt = Date.now();
  }

  /** Full-text FTS5 BM25 search across all (or selected) entity kinds, safely escaped and deduplicated. */
  search(query: string, opts?: OmniSearchOptions): OmniHit[] {
    return this.engine.search(String(query ?? ''), opts);
  }

  /** Quick Switcher search across ALL kinds, boosting exact title/alias/ABN > prefix > word-start > FTS5 match. */
  quick(query: string, limit = 20): OmniHit[] {
    return this.engine.quick(String(query ?? ''), limit);
  }

  /** Fast (<1 ms) lookup of `.canvas` files referencing `notePath`. */
  canvasesHolding(notePath: string): CanvasHoldingHit[] {
    return this.engine.canvasesHolding(String(notePath ?? ''));
  }

  status(): OmniStatus {
    const { total, byKind } = this.engine.counts();
    return {
      engine: this.engine.kind,
      total,
      byKind,
      ready: this.ready,
      updatedAt: this.updatedAt,
    };
  }

  close(): void {
    this.ready = false;
    this.engine.close();
  }
}
