// SPDX-License-Identifier: AGPL-3.0-or-later
// Tactile Binder model: maps plain vault folders, `<sectionFolder>/.section.json`
// metadata (`color`, `order`, `sectionOrder`), and legacy YAML frontmatter
// (`section_color`, `parent`, `binder_order`) into a 4-level hierarchy:
// Notebook (top-level folder) -> Coloured Section Tabs -> Pages -> Nested Subpages.
// Stays 100% portable plain Markdown with no proprietary database required.

import { isPrivatePath } from './private';
import { setNoteProp } from './views';

export const SECTION_META_FILE = '.section.json';

export const BINDER_COLORS = ['leaf', 'slate', 'amber', 'rose', 'indigo', 'teal'] as const;
export type BinderColorToken = (typeof BINDER_COLORS)[number];

export interface BinderSectionMeta {
  version: 1;
  color?: BinderColorToken;
  /** Custom page order within the section, stored as plain filenames (e.g. "Roadmap.md"). */
  order?: string[];
  /** Optional custom sort order among sibling sections. */
  sectionOrder?: number;
}

export const BINDER_COLOR_LABELS: Record<BinderColorToken, string> = {
  leaf: 'Leaf',
  slate: 'Slate',
  amber: 'Amber',
  rose: 'Rose',
  indigo: 'Indigo',
  teal: 'Teal',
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
  red: 'rose',
  coral: 'rose',
  indigo: 'indigo',
  purple: 'indigo',
  violet: 'indigo',
  blue: 'indigo',
  teal: 'teal',
  cyan: 'teal',
  aqua: 'teal',
};

export function isBinderColorToken(value: unknown): value is BinderColorToken {
  return typeof value === 'string' && (BINDER_COLORS as readonly string[]).includes(value);
}

export function normalizeBinderColor(value: unknown): BinderColorToken | null {
  if (typeof value !== 'string') return null;
  const key = value.trim().toLowerCase();
  return COLOR_ALIASES[key] ?? null;
}

/** Deterministic theme colour token for a section without an explicit `section_color`. */
export function defaultSectionColor(seed: string, fallbackIndex = 0): BinderColorToken {
  const s = seed.trim().toLowerCase();
  if (!s) return BINDER_COLORS[((fallbackIndex % BINDER_COLORS.length) + BINDER_COLORS.length) % BINDER_COLORS.length];
  let hash = 0;
  for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
  return BINDER_COLORS[hash % BINDER_COLORS.length];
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

export interface BinderSection {
  id: string;
  notebookId: string;
  name: string;
  folder: string;
  color: BinderColorToken;
  order: number | null;
  isRoot: boolean;
  pages: BinderPageNode[];
  pageCount: number;
}

export interface BinderNotebook {
  id: string;
  name: string;
  folder: string;
  sections: BinderSection[];
  pageCount: number;
}

export interface BinderTree {
  notebooks: BinderNotebook[];
  totalPages: number;
}

const ROOT_NOTEBOOK_ID = '';
const ROOT_NOTEBOOK_NAME = 'Vault';
const ROOT_SECTION_NAME = 'General';

function normalizeRel(raw: string): string {
  return String(raw ?? '')
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '');
}

function isHiddenRel(rel: string): boolean {
  if (!rel) return false;
  return rel.split('/').some((seg) => seg.startsWith('.'));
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
    throw new Error('Private folders cannot store binder section metadata.');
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

function parseOrder(raw: unknown): number | null {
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

function compareOrderThenTitle(a: { order: number | null; title: string }, b: { order: number | null; title: string }): number {
  const ao = a.order;
  const bo = b.order;
  if (ao !== null && bo !== null && ao !== bo) return ao - bo;
  if (ao !== null && bo === null) return -1;
  if (ao === null && bo !== null) return 1;
  return a.title.localeCompare(b.title);
}

function compareSections(a: BinderSection, b: BinderSection): number {
  if (a.order !== null && b.order !== null && a.order !== b.order) return a.order - b.order;
  if (a.order !== null && b.order === null) return -1;
  if (a.order === null && b.order !== null) return 1;
  if (a.isRoot !== b.isRoot) return a.isRoot ? -1 : 1;
  return a.name.localeCompare(b.name);
}

interface SectionBucket {
  id: string;
  notebookId: string;
  name: string;
  folder: string;
  isRoot: boolean;
  notes: BinderNoteInput[];
}

function buildSectionPages(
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
 * Builds the 4-level binder hierarchy (Notebook -> Coloured Section Tabs -> Pages -> Subpages)
 * from plain vault notes, folders, and optional `.section.json` metadata per folder.
 */
export function buildBinderTree(
  notes: readonly BinderNoteInput[],
  folders: readonly string[] = [],
  sectionMetaByFolder?: Readonly<Record<string, BinderSectionMeta | null | undefined>>,
): BinderTree {
  const notebookNames = new Map<string, string>();
  const sectionsById = new Map<string, SectionBucket>();

  const ensureNotebook = (notebookId: string): void => {
    if (!notebookNames.has(notebookId)) {
      notebookNames.set(notebookId, notebookId === ROOT_NOTEBOOK_ID ? ROOT_NOTEBOOK_NAME : notebookId);
    }
  };

  const ensureSection = (notebookId: string, sectionRel: string, sectionName: string, isRoot: boolean): SectionBucket => {
    ensureNotebook(notebookId);
    const id = isRoot ? `${notebookId}/__root__` : sectionRel;
    let bucket = sectionsById.get(id);
    if (!bucket) {
      bucket = {
        id,
        notebookId,
        name: sectionName,
        folder: sectionRel,
        isRoot,
        notes: [],
      };
      sectionsById.set(id, bucket);
    }
    return bucket;
  };

  for (const rawFolder of folders) {
    const clean = normalizeRel(rawFolder);
    if (!clean || isPrivatePath(clean) || isHiddenRel(clean)) continue;
    const parts = clean.split('/');
    const notebookId = parts[0];
    ensureNotebook(notebookId);
    if (parts.length >= 2) {
      const sectionName = parts.slice(1).join(' / ');
      ensureSection(notebookId, clean, sectionName, false);
    } else {
      ensureSection(notebookId, notebookId, ROOT_SECTION_NAME, true);
    }
  }

  let totalPages = 0;
  for (const note of notes) {
    const clean = normalizeRel(note.path);
    if (!clean || isPrivatePath(clean) || isHiddenRel(clean)) continue;
    totalPages++;
    const parts = clean.split('/');
    if (parts.length === 1) {
      const bucket = ensureSection(ROOT_NOTEBOOK_ID, '', ROOT_SECTION_NAME, true);
      bucket.notes.push(note);
    } else if (parts.length === 2) {
      const notebookId = parts[0];
      const bucket = ensureSection(notebookId, notebookId, ROOT_SECTION_NAME, true);
      bucket.notes.push(note);
    } else {
      const notebookId = parts[0];
      const folderRel = parts.slice(0, -1).join('/');
      const sectionName = parts.slice(1, -1).join(' / ');
      const bucket = ensureSection(notebookId, folderRel, sectionName, false);
      bucket.notes.push(note);
    }
  }

  const sectionsByNotebook = new Map<string, BinderSection[]>();
  let colorSeedIndex = 0;
  for (const bucket of sectionsById.values()) {
    const meta = sectionMetaByFolder?.[bucket.folder] ?? null;
    const pages = buildSectionPages(bucket.notes, bucket.folder, meta?.order);
    // Prefer `.section.json` metadata; fall back to legacy `section_color` / `section_order` YAML frontmatter.
    const sortedForMeta = [...bucket.notes].sort((a, b) =>
      compareOrderThenTitle(
        { order: parseOrder(a.props?.binder_order), title: a.title },
        { order: parseOrder(b.props?.binder_order), title: b.title },
      ),
    );
    let explicitColor: BinderColorToken | null = meta?.color ? normalizeBinderColor(meta.color) : null;
    let sectionOrder: number | null = meta?.sectionOrder !== undefined ? parseOrder(meta.sectionOrder) : null;
    for (const n of sortedForMeta) {
      if (!explicitColor) explicitColor = normalizeBinderColor(n.props?.section_color);
      if (sectionOrder === null) {
        const so = parseOrder(n.props?.section_order);
        if (so !== null) sectionOrder = so;
      }
    }
    const section: BinderSection = {
      id: bucket.id,
      notebookId: bucket.notebookId,
      name: bucket.name,
      folder: bucket.folder,
      color: explicitColor ?? defaultSectionColor(`${bucket.notebookId}/${bucket.name}`, colorSeedIndex++),
      order: sectionOrder,
      isRoot: bucket.isRoot,
      pages,
      pageCount: bucket.notes.length,
    };
    const list = sectionsByNotebook.get(bucket.notebookId) ?? [];
    list.push(section);
    sectionsByNotebook.set(bucket.notebookId, list);
  }

  const notebooks: BinderNotebook[] = [];
  for (const [id, name] of notebookNames.entries()) {
    let sections = (sectionsByNotebook.get(id) ?? []).sort(compareSections);
    // Hide an empty root "General" section when the notebook already has named subfolder sections.
    if (sections.length > 1) {
      sections = sections.filter((s) => !s.isRoot || s.pageCount > 0);
    }
    if (!sections.length) {
      sections = [
        {
          id: `${id}/__root__`,
          notebookId: id,
          name: ROOT_SECTION_NAME,
          folder: id,
          color: defaultSectionColor(`${id}/${ROOT_SECTION_NAME}`),
          order: null,
          isRoot: true,
          pages: [],
          pageCount: 0,
        },
      ];
    }
    const pageCount = sections.reduce((sum, s) => sum + s.pageCount, 0);
    notebooks.push({ id, name, folder: id, sections, pageCount });
  }

  notebooks.sort((a, b) => {
    if (a.id === ROOT_NOTEBOOK_ID && b.id !== ROOT_NOTEBOOK_ID) return 1;
    if (b.id === ROOT_NOTEBOOK_ID && a.id !== ROOT_NOTEBOOK_ID) return -1;
    return a.name.localeCompare(b.name);
  });

  return { notebooks, totalPages };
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

/** Sets or removes the `section_color` YAML frontmatter token in portable plain Markdown. */
export function setSectionColorMeta(markdown: string, color: BinderColorToken | null): string {
  if (color === null) return setNoteProp(markdown, 'section_color', null);
  const normalized = normalizeBinderColor(color);
  if (!normalized) return markdown;
  return setNoteProp(markdown, 'section_color', normalized);
}

/** Sets or removes the `binder_order` numeric YAML frontmatter property in portable plain Markdown. */
export function setBinderOrderMeta(markdown: string, order: number | null): string {
  if (order === null || !Number.isFinite(order)) return setNoteProp(markdown, 'binder_order', null);
  return setNoteProp(markdown, 'binder_order', Math.round(order));
}
