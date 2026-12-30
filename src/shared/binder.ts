// SPDX-License-Identifier: AGPL-3.0-or-later
// What Ironleaf keeps beside a folder's pages, in `<folder>/.section.json`: the folder's colour, the order of its pages
// and its place among the folders beside it, and whether it is a notebook. And how a folder's notes stand as pages, one
// under another (`parent:`). Which folders are notebooks, and what is in one: notebooks.ts.

import { isPrivatePath } from './private';
import { setNoteProp } from './views';

export const SECTION_META_FILE = '.section.json';

/** In the order sections are given them when nobody has chosen. */
export const BINDER_COLORS = ['blue', 'leaf', 'amber', 'indigo', 'rose', 'teal', 'red', 'slate'] as const;
export type BinderColorToken = (typeof BINDER_COLORS)[number];

export interface BinderSectionMeta {
  version: 1;
  color?: BinderColorToken;
  /** Custom page order within the section, stored as plain filenames (e.g. "Roadmap.md"). */
  order?: string[];
  /** Optional custom sort order among sibling sections. */
  sectionOrder?: number;
  /** The folder is a notebook, its folders the sections in it. False: somebody said it is only a folder. */
  notebook?: boolean;
}

export const BINDER_COLOR_LABELS: Record<BinderColorToken, string> = {
  blue: 'Blue',
  leaf: 'Green',
  amber: 'Orange',
  indigo: 'Purple',
  rose: 'Pink',
  teal: 'Teal',
  red: 'Red',
  slate: 'Grey',
};

const COLOR_ALIASES: Record<string, BinderColorToken> = {
  leaf: 'leaf',
  green: 'leaf',
  mint: 'leaf',
  slate: 'slate',
  grey: 'slate',
  gray: 'slate',
  neutral: 'slate',
  amber: 'amber',
  yellow: 'amber',
  gold: 'amber',
  orange: 'amber',
  rose: 'rose',
  pink: 'rose',
  magenta: 'rose',
  red: 'red',
  coral: 'red',
  indigo: 'indigo',
  purple: 'indigo',
  violet: 'indigo',
  blue: 'blue',
  navy: 'blue',
  teal: 'teal',
  cyan: 'teal',
  aqua: 'teal',
};

export function normalizeBinderColor(value: unknown): BinderColorToken | null {
  if (typeof value !== 'string') return null;
  const key = value.trim().toLowerCase();
  return COLOR_ALIASES[key] ?? null;
}

export interface BinderNoteInput {
  path: string;
  title: string;
  label?: string;
  mtime?: number;
  props?: Record<string, unknown>;
}

export interface BinderPageNode {
  path: string;
  title: string;
  label: string;
  folder: string;
  parentTitle: string | null;
  order: number | null;
  mtime: number;
  depth: number;
  children: BinderPageNode[];
}

function normalizeRel(raw: string): string {
  return String(raw ?? '')
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '');
}

/** Extracts the plain filename (e.g. "Roadmap.md") from a vault-relative note path. */
export function pageFileName(relPath: string): string {
  const clean = normalizeRel(relPath);
  return clean.split('/').pop() ?? clean;
}

/** Validates and normalizes a binder section folder path ('' allowed for vault root). */
export function normalizeSectionFolder(raw: unknown): string {
  if (typeof raw !== 'string') throw new Error('Invalid section folder.');
  if (raw.includes('\0')) throw new Error('Invalid section folder.');
  const trimmed = raw.trim().replace(/\\/g, '/');
  if (/^[a-zA-Z]:/.test(trimmed) || trimmed.startsWith('/')) {
    throw new Error('Section folder must be vault-relative.');
  }
  const clean = trimmed.replace(/^\/+|\/+$/g, '');
  if (!clean) return '';
  const segs = clean.split('/');
  if (segs.some((seg) => !seg || seg === '.' || seg === '..' || seg.startsWith('.'))) {
    throw new Error('Section folder contains an invalid segment.');
  }
  if (isPrivatePath(clean)) {
    throw new Error('A private folder can’t be a notebook.');
  }
  return clean;
}

/** Returns the vault-relative `.section.json` path for a section folder. */
export function sectionMetaPathFor(sectionFolder: string): string {
  const clean = normalizeSectionFolder(sectionFolder);
  return clean ? `${clean}/${SECTION_META_FILE}` : SECTION_META_FILE;
}

function cleanOrderName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 260) return null;
  if (trimmed.includes('/') || trimmed.includes('\\') || trimmed.includes('\0') || trimmed === '.' || trimmed === '..' || trimmed.startsWith('.')) {
    return null;
  }
  return trimmed;
}

/** Parses and validates a `.section.json` payload (JSON string or plain object). */
export function parseSectionMeta(raw: unknown): BinderSectionMeta | null {
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      obj = JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const rec = obj as Record<string, unknown>;
  const color = normalizeBinderColor(rec.color);
  const rawOrder = Array.isArray(rec.order) ? rec.order : [];
  const seen = new Set<string>();
  const order: string[] = [];
  for (const item of rawOrder) {
    const clean = cleanOrderName(item);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    order.push(clean);
  }
  const sectionOrder = parseOrder(rec.sectionOrder);
  return {
    version: 1,
    ...(color ? { color } : {}),
    ...(order.length ? { order } : {}),
    ...(sectionOrder !== null ? { sectionOrder } : {}),
    ...(typeof rec.notebook === 'boolean' ? { notebook: rec.notebook } : {}),
  };
}

/** Serializes section metadata for `<sectionFolder>/.section.json`. */
export function serializeSectionMeta(meta: Partial<BinderSectionMeta>): string {
  const parsed = parseSectionMeta({ version: 1, ...meta }) ?? { version: 1 as const };
  return `${JSON.stringify(parsed, null, 2)}\n`;
}

/** Reorders a section's page filename list when dragging one page before or after another. */
export function reorderPageList(
  currentOrder: readonly string[],
  draggedName: string,
  targetName: string,
  position: 'before' | 'after' = 'before',
): string[] {
  const cleanDragged = cleanOrderName(draggedName);
  const cleanTarget = cleanOrderName(targetName);
  const list: string[] = [];
  const seen = new Set<string>();
  for (const raw of currentOrder) {
    const clean = cleanOrderName(raw);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    list.push(clean);
  }
  if (!cleanDragged || !cleanTarget) return list;
  const draggedKey = cleanDragged.toLowerCase();
  const targetKey = cleanTarget.toLowerCase();
  if (draggedKey === targetKey) return list;

  const fromIdx = list.findIndex((n) => n.toLowerCase() === draggedKey);
  const item = fromIdx >= 0 ? list.splice(fromIdx, 1)[0] : cleanDragged;
  const targetIdx = list.findIndex((n) => n.toLowerCase() === targetKey);
  if (targetIdx < 0) {
    list.push(item);
    return list;
  }
  const insertAt = position === 'after' ? targetIdx + 1 : targetIdx;
  list.splice(insertAt, 0, item);
  return list;
}

export function parseOrder(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim() !== '') {
    const n = Number(raw.trim());
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function cleanParentRef(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let s = raw.trim();
  if (!s) return null;
  // Strip wikilink brackets [[Page Title]] or [[Folder/Page|Alias]] -> Page
  const wiki = /^\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]$/.exec(s);
  if (wiki) s = (wiki[2] || wiki[1]).trim();
  s = s.replace(/\\/g, '/').split('/').pop() ?? s;
  s = s.replace(/\.md$/i, '').trim();
  return s || null;
}

export function compareOrderThenTitle(a: { order: number | null; title: string }, b: { order: number | null; title: string }): number {
  const ao = a.order;
  const bo = b.order;
  if (ao !== null && bo !== null && ao !== bo) return ao - bo;
  if (ao !== null && bo === null) return -1;
  if (ao === null && bo !== null) return 1;
  return a.title.localeCompare(b.title, 'en-AU', { numeric: true });
}

/** A folder's notes as pages, those with a `parent:` under it, in the order kept beside them, then by name. */
export function buildSectionPages(
  notes: readonly BinderNoteInput[],
  folder: string,
  sectionOrderList?: readonly string[],
): BinderPageNode[] {
  const explicitOrder = new Map<string, number>();
  if (sectionOrderList?.length) {
    sectionOrderList.forEach((raw, idx) => {
      const nameKey = raw.trim().toLowerCase();
      const stemKey = nameKey.replace(/\.md$/i, '');
      if (nameKey && !explicitOrder.has(nameKey)) explicitOrder.set(nameKey, idx);
      if (stemKey && !explicitOrder.has(stemKey)) explicitOrder.set(stemKey, idx);
    });
  }
  const explicitBaseOffset = explicitOrder.size + 1000;

  const nodes: BinderPageNode[] = notes.map((n) => {
    const rel = normalizeRel(n.path);
    const file = pageFileName(rel).toLowerCase();
    const stem = file.replace(/\.md$/i, '');
    const fromMeta = explicitOrder.get(file) ?? explicitOrder.get(stem);
    const fromFrontmatter = parseOrder(n.props?.binder_order);
    const order =
      fromMeta !== undefined
        ? fromMeta
        : fromFrontmatter !== null
          ? (explicitOrder.size > 0 ? explicitBaseOffset + fromFrontmatter : fromFrontmatter)
          : null;
    return {
      path: rel,
      title: n.title,
      label: n.label ?? n.title,
      folder,
      parentTitle: cleanParentRef(n.props?.parent),
      order,
      mtime: typeof n.mtime === 'number' && Number.isFinite(n.mtime) ? n.mtime : 0,
      depth: 0,
      children: [],
    };
  });

  // Index pages by normalized title, label, and filename stem so `parent: "Page Title"` resolves cleanly.
  const byKey = new Map<string, BinderPageNode>();
  for (const node of nodes) {
    const stem = (node.path.split('/').pop() ?? node.path).replace(/\.md$/i, '').trim().toLowerCase();
    const titleKey = node.title.trim().toLowerCase();
    const labelKey = node.label.trim().toLowerCase();
    if (titleKey && !byKey.has(titleKey)) byKey.set(titleKey, node);
    if (labelKey && !byKey.has(labelKey)) byKey.set(labelKey, node);
    if (stem && !byKey.has(stem)) byKey.set(stem, node);
  }

  // Track parent links to guarantee cycle safety (A -> A, A -> B -> A, A -> B -> C -> A).
  const parentOf = new Map<BinderPageNode, BinderPageNode>();
  const wouldCreateCycle = (child: BinderPageNode, candidateParent: BinderPageNode): boolean => {
    if (child === candidateParent) return true;
    let cursor: BinderPageNode | undefined = candidateParent;
    const seen = new Set<BinderPageNode>([child]);
    while (cursor) {
      if (seen.has(cursor)) return true;
      seen.add(cursor);
      cursor = parentOf.get(cursor);
    }
    return false;
  };

  const roots: BinderPageNode[] = [];
  for (const node of nodes) {
    const parentKey = node.parentTitle?.toLowerCase();
    const candidate = parentKey ? byKey.get(parentKey) : undefined;
    if (candidate && !wouldCreateCycle(node, candidate)) {
      parentOf.set(node, candidate);
      candidate.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortAndDepth = (list: BinderPageNode[], depth: number): void => {
    list.sort(compareOrderThenTitle);
    for (const item of list) {
      item.depth = depth;
      if (item.children.length) sortAndDepth(item.children, depth + 1);
    }
  };
  sortAndDepth(roots, 0);
  return roots;
}

/**
 * The folders that can stand as a chapter with no pages in it: one just made, or one that was given a colour or a place.
 * A folder of pictures is not one, and a folder with chapters in it is already the start of their names.
 */
export function emptyChapters(folders: readonly string[], files: readonly string[], kept: Readonly<Record<string, unknown>> = {}): string[] {
  const full = new Set<string>();
  for (const path of [...files, ...folders]) for (let at = path.lastIndexOf('/'); at > 0; at = path.lastIndexOf('/', at - 1)) full.add(path.slice(0, at));
  return folders.filter((f) => !full.has(f) || kept[f]);
}

/** Flattens a hierarchical list of binder pages in display order while preserving depth. */
export function flattenBinderPages(pages: readonly BinderPageNode[]): BinderPageNode[] {
  const out: BinderPageNode[] = [];
  const walk = (list: readonly BinderPageNode[]) => {
    for (const page of list) {
      out.push(page);
      if (page.children.length) walk(page.children);
    }
  };
  walk(pages);
  return out;
}

/** Sets or removes the `parent` YAML frontmatter property in portable plain Markdown. */
export function setPageParentFrontmatter(markdown: string, parentTitle: string | null): string {
  const clean = typeof parentTitle === 'string' ? parentTitle.trim() : '';
  return setNoteProp(markdown, 'parent', clean ? clean : null);
}

