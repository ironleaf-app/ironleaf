// SPDX-License-Identifier: AGPL-3.0-or-later
// Nested page-tree & breadcrumb helpers: traces `parent:` frontmatter links (cycle-safe)
// together with vault folder hierarchy into an ordered breadcrumb trail, and lists direct
// child subpages for any note. Pure & portable plain Markdown.

import { isPrivatePath } from './private';

export interface PageTreeNote {
  path: string;
  title: string;
  label?: string;
  props?: Record<string, unknown>;
}

export interface PageBreadcrumbItem {
  kind: 'root' | 'folder' | 'note';
  label: string;
  /** Vault-relative note path when kind === 'note'. */
  path?: string;
  /** Vault-relative folder path when kind === 'folder' or 'root' ('' for root). */
  folder?: string;
  /** True for the current page at the end of the trail. */
  current?: boolean;
}

export interface PageAncestorsResult {
  /** Ordered breadcrumb trail: Root -> folder segments -> parent pages -> current page. */
  items: PageBreadcrumbItem[];
  /** Parent page ancestors traced via `parent:` frontmatter, root-most ancestor first. */
  parentPages: PageTreeNote[];
  /** True when a cycle in `parent:` links was detected and broken safely. */
  hadCycle: boolean;
}

export interface PageChildItem {
  path: string;
  title: string;
  label: string;
  folder: string;
  order: number | null;
}

function normalizeRel(raw: string): string {
  return String(raw ?? '')
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '');
}

function folderOf(rel: string): string {
  const n = normalizeRel(rel);
  const slash = n.lastIndexOf('/');
  return slash >= 0 ? n.slice(0, slash) : '';
}

function stemOf(rel: string): string {
  const n = normalizeRel(rel);
  const base = n.split('/').pop() ?? n;
  return base.replace(/\.md$/i, '').trim();
}

function parseOrder(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim() !== '') {
    const n = Number(raw.trim());
    if (Number.isFinite(n)) return n;
  }
  return null;
}

/**
 * Extracts a cleaned parent reference string from frontmatter `parent:` values.
 * Handles plain titles ("Roadmap"), wikilinks ("[[Work/Roadmap|Roadmap]]"),
 * relative paths ("Work/Roadmap.md"), and single-item lists.
 */
export function parseParentRef(raw: unknown): string | null {
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const parsed = parseParentRef(item);
      if (parsed) return parsed;
    }
    return null;
  }
  if (typeof raw !== 'string') return null;
  let s = raw.trim();
  if (!s) return null;
  const wiki = /^\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]$/.exec(s);
  if (wiki) {
    // Prefer the link target (may carry a folder path) over display alias when resolving.
    s = wiki[1].trim();
  }
  s = s.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').trim();
  if (!s) return null;
  return s;
}

interface IndexedTree {
  visible: PageTreeNote[];
  byPath: Map<string, PageTreeNote>;
  byPathNoExt: Map<string, PageTreeNote>;
  byFolderKey: Map<string, PageTreeNote>;
  byGlobalKey: Map<string, PageTreeNote>;
}

function indexNotes(notes: readonly PageTreeNote[]): IndexedTree {
  const visible: PageTreeNote[] = [];
  const byPath = new Map<string, PageTreeNote>();
  const byPathNoExt = new Map<string, PageTreeNote>();
  const byFolderKey = new Map<string, PageTreeNote>();
  const byGlobalKey = new Map<string, PageTreeNote>();

  for (const raw of notes) {
    const rel = normalizeRel(raw.path);
    if (!rel || isPrivatePath(rel)) continue;
    const note: PageTreeNote = { ...raw, path: rel };
    visible.push(note);

    const pathKey = rel.toLowerCase();
    const noExtKey = rel.replace(/\.md$/i, '').toLowerCase();
    if (!byPath.has(pathKey)) byPath.set(pathKey, note);
    if (!byPathNoExt.has(noExtKey)) byPathNoExt.set(noExtKey, note);

    const dir = folderOf(rel).toLowerCase();
    const keys = new Set<string>();
    const titleKey = String(note.title ?? '').trim().toLowerCase();
    const labelKey = String(note.label ?? '').trim().toLowerCase();
    const stemKey = stemOf(rel).toLowerCase();
    if (titleKey) keys.add(titleKey);
    if (labelKey) keys.add(labelKey);
    if (stemKey) keys.add(stemKey);

    for (const k of keys) {
      const scoped = `${dir}\0${k}`;
      if (!byFolderKey.has(scoped)) byFolderKey.set(scoped, note);
      if (!byGlobalKey.has(k)) byGlobalKey.set(k, note);
    }
  }

  return { visible, byPath, byPathNoExt, byFolderKey, byGlobalKey };
}

function resolveParentWithIndex(note: PageTreeNote, idx: IndexedTree): PageTreeNote | null {
  const ref = parseParentRef(note.props?.parent);
  if (!ref) return null;

  const selfKey = normalizeRel(note.path).toLowerCase();
  const refLower = ref.toLowerCase();
  const refNoExt = refLower.replace(/\.md$/i, '');

  const accept = (candidate: PageTreeNote | undefined): PageTreeNote | null => {
    if (!candidate) return null;
    return candidate.path.toLowerCase() === selfKey ? null : candidate;
  };

  // 1. Exact path match (with or without .md).
  const byExact = accept(idx.byPath.get(refLower) ?? idx.byPathNoExt.get(refNoExt));
  if (byExact) return byExact;

  // 2. Relative path within the current note's folder (e.g. parent: "Sub/Parent").
  const dir = folderOf(note.path).toLowerCase();
  if (dir && ref.includes('/')) {
    const nested = `${dir}/${refNoExt}`;
    const byNested = accept(idx.byPathNoExt.get(nested));
    if (byNested) return byNested;
  }

  // 3. Same-folder match by title, label, or filename stem.
  const leafKey = stemOf(ref).toLowerCase();
  const bySameFolder = accept(idx.byFolderKey.get(`${dir}\0${leafKey}`));
  if (bySameFolder) return bySameFolder;

  // 4. Vault-wide match by title, label, or filename stem.
  return accept(idx.byGlobalKey.get(leafKey));
}

/** Resolves a note's `parent:` frontmatter reference to another visible note, or null. */
export function resolveParentNote(note: PageTreeNote, notes: readonly PageTreeNote[]): PageTreeNote | null {
  return resolveParentWithIndex(note, indexNotes(notes));
}

/**
 * Traces `parent:` frontmatter links (cycle-safe) combined with the vault folder hierarchy
 * into an ordered breadcrumb trail (`Root -> Folders... -> Parent Pages... -> Current Page`).
 */
export function buildPageAncestors(notePath: string, notes: readonly PageTreeNote[]): PageAncestorsResult {
  const rel = normalizeRel(notePath);
  const idx = indexNotes(notes);
  const current =
    idx.byPath.get(rel.toLowerCase()) ?? {
      path: rel,
      title: stemOf(rel) || 'Untitled',
      props: {},
    };

  const parentPages: PageTreeNote[] = [];
  const visited = new Set<string>([current.path.toLowerCase()]);
  let hadCycle = false;

  let cursor: PageTreeNote | null = current;
  // Walk upward through `parent:` references, guarding against self-cycles and multi-hop loops.
  while (cursor) {
    const rawRef = parseParentRef(cursor.props?.parent);
    if (!rawRef) break;

    // Detect explicit self-reference directly before resolution filters out self.
    const cursorKeys = new Set([
      cursor.path.toLowerCase(),
      cursor.path.replace(/\.md$/i, '').toLowerCase(),
      cursor.title.trim().toLowerCase(),
      stemOf(cursor.path).toLowerCase(),
    ]);
    const refNorm = rawRef.replace(/\.md$/i, '').toLowerCase();
    const resolved = resolveParentWithIndex(cursor, idx);
    if (!resolved) {
      if (cursorKeys.has(refNorm) || cursorKeys.has(rawRef.toLowerCase())) {
        hadCycle = true;
      }
      break;
    }

    const nextKey = resolved.path.toLowerCase();
    if (visited.has(nextKey)) {
      hadCycle = true;
      break;
    }
    visited.add(nextKey);
    parentPages.unshift(resolved);
    cursor = resolved;
  }

  const items: PageBreadcrumbItem[] = [{ kind: 'root', label: 'Root', folder: '' }];

  // Trace folder hierarchy from the top-most ancestor page (or current page when unparented).
  const topPage = parentPages[0] ?? current;
  const topFolder = folderOf(topPage.path);
  if (topFolder) {
    const segments = topFolder.split('/').filter(Boolean);
    let acc = '';
    for (const seg of segments) {
      acc = acc ? `${acc}/${seg}` : seg;
      items.push({ kind: 'folder', label: seg, folder: acc });
    }
  }

  for (const parent of parentPages) {
    items.push({ kind: 'note', label: parent.title, path: parent.path });
  }

  items.push({ kind: 'note', label: current.title, path: current.path, current: true });

  return { items, parentPages, hadCycle };
}

/**
 * Returns direct child subpages whose `parent:` frontmatter resolves to `notePath`.
 * Ordered by `binder_order` (ascending) then title (alphabetical).
 */
export function directChildPages(notePath: string, notes: readonly PageTreeNote[]): PageChildItem[] {
  const rel = normalizeRel(notePath);
  if (!rel || isPrivatePath(rel)) return [];
  const targetKey = rel.toLowerCase();
  const idx = indexNotes(notes);
  const out: PageChildItem[] = [];

  for (const note of idx.visible) {
    if (note.path.toLowerCase() === targetKey) continue;
    const parent = resolveParentWithIndex(note, idx);
    if (parent && parent.path.toLowerCase() === targetKey) {
      out.push({
        path: note.path,
        title: note.title,
        label: note.label ?? note.title,
        folder: folderOf(note.path),
        order: parseOrder(note.props?.binder_order),
      });
    }
  }

  out.sort((a, b) => {
    if (a.order !== null && b.order !== null && a.order !== b.order) return a.order - b.order;
    if (a.order !== null && b.order === null) return -1;
    if (a.order === null && b.order !== null) return 1;
    return a.title.localeCompare(b.title);
  });

  return out;
}

/** Generates YAML frontmatter pre-filled with `parent: "<Title>"` for a newly created subpage. */
export function subpageFrontmatter(parentTitle: string): string {
  const clean = String(parentTitle ?? '').replace(/[\r\n]+/g, ' ').trim();
  const safe = JSON.stringify(clean || 'Untitled');
  return `---\nparent: ${safe}\n---\n\n`;
}
