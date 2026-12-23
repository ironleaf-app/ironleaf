// SPDX-License-Identifier: AGPL-3.0-or-later
// Portable plain-Markdown Floating Sticky Notes stored in `Inbox/Stickies/<slug>.md`
// with YAML frontmatter (`type: sticky`, `sticky_color`, `pinned`, `updated`).

import { parseFrontMatter } from './markdown';
import { cleanFileName } from './paths';

export const STICKIES_DIR = 'Inbox/Stickies';

export const STICKY_COLORS = ['amber', 'leaf', 'blue', 'rose', 'slate'] as const;
export type StickyColor = (typeof STICKY_COLORS)[number];

export const STICKY_COLOR_LABELS: Record<StickyColor, string> = {
  amber: 'Amber',
  leaf: 'Leaf',
  blue: 'Blue',
  rose: 'Rose',
  slate: 'Slate',
};

export interface StickyNote {
  /** Vault-relative path inside `Inbox/Stickies/<slug>.md`. */
  path: string;
  /** Filename stem without `.md`. */
  slug: string;
  /** Plain Markdown body without YAML frontmatter. */
  text: string;
  color: StickyColor;
  pinned: boolean;
  /** Epoch milliseconds of last update. */
  updated: number;
}

export interface StickySerializeInput {
  text: string;
  color?: StickyColor;
  pinned?: boolean;
  updated?: number | string;
}

export function isStickyColor(value: unknown): value is StickyColor {
  return typeof value === 'string' && (STICKY_COLORS as readonly string[]).includes(value);
}

/** Derives a safe, filesystem-friendly slug from the first non-empty line of a sticky note. */
export function stickySlugFromText(text: string, fallback = 'sticky'): string {
  const firstLine =
    String(text ?? '')
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map((l) => l.replace(/^\s*(?:#{1,6}|[-*+]|>+|\d+[.)])\s+/, '').trim())
      .find(Boolean) ?? '';
  const ascii = firstLine
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/, '');
  return cleanFileName(ascii || fallback, fallback, 48).replace(/\s+/g, '-').toLowerCase();
}

/** Builds a safe vault-relative path inside `Inbox/Stickies/<slug>.md`. */
export function stickyPathForSlug(slug: string): string {
  const safe = stickySlugFromText(slug, 'sticky');
  return `${STICKIES_DIR}/${safe}.md`;
}

/** True when `rel` is a valid, non-traversing Markdown file directly inside `Inbox/Stickies/`. */
export function isStickyPath(rel: string): boolean {
  const clean = String(rel ?? '').replace(/\\/g, '/').trim();
  if (!clean || clean.includes('\0') || clean.startsWith('/') || /^[a-z]:/i.test(clean)) return false;
  const parts = clean.split('/');
  if (parts.length !== 3) return false;
  if (parts.some((seg) => !seg || seg === '.' || seg === '..')) return false;
  return (
    parts[0].toLowerCase() === 'inbox' &&
    parts[1].toLowerCase() === 'stickies' &&
    /\.md$/i.test(parts[2]) &&
    parts[2].length > 3
  );
}

function formatUpdatedStamp(updated: number | string | undefined): string {
  if (typeof updated === 'string' && updated.trim()) {
    const parsed = Date.parse(updated.trim());
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  }
  const ms = typeof updated === 'number' && Number.isFinite(updated) && updated > 0 ? updated : Date.now();
  return new Date(ms).toISOString();
}

/** Serializes a sticky note into portable plain Markdown with YAML frontmatter. */
export function serializeStickyMarkdown(input: StickySerializeInput): string {
  const color: StickyColor = isStickyColor(input.color) ? input.color : 'amber';
  const pinned = input.pinned !== false;
  const updated = formatUpdatedStamp(input.updated);
  const body = String(input.text ?? '').replace(/\r\n?/g, '\n').replace(/\s+$/, '');
  const lines = [
    '---',
    'type: sticky',
    `sticky_color: ${color}`,
    `pinned: ${pinned ? 'true' : 'false'}`,
    `updated: ${updated}`,
    '---',
  ];
  return body ? `${lines.join('\n')}\n\n${body}\n` : `${lines.join('\n')}\n`;
}

function stripFrontMatter(markdown: string): string {
  const normalized = markdown.replace(/\r\n?/g, '\n');
  if (!normalized.startsWith('---')) return normalized.trim();
  const firstBreak = normalized.indexOf('\n');
  if (firstBreak < 0 || normalized.slice(0, firstBreak).trim() !== '---') return normalized.trim();
  const rest = normalized.slice(firstBreak + 1);
  const close = /^(---|\.\.\.)[ \t]*$/m.exec(rest);
  if (!close) return normalized.trim();
  return rest.slice(close.index + close[0].length).replace(/^\n+/, '').replace(/\s+$/, '');
}

/** Parses a plain-Markdown sticky file back into a `StickyNote` record. */
export function parseStickyMarkdown(filePath: string, markdown: string, fallbackUpdated = 0): StickyNote {
  const normalizedPath = String(filePath ?? '').replace(/\\/g, '/').replace(/^\/+/, '');
  const base = normalizedPath.split('/').pop() ?? 'sticky.md';
  const slug = base.replace(/\.md$/i, '');
  const fm = parseFrontMatter(markdown);
  const rawColor = Array.isArray(fm.sticky_color) ? fm.sticky_color[0] : fm.sticky_color;
  const color: StickyColor = isStickyColor(rawColor) ? rawColor : 'amber';
  const rawPinned = Array.isArray(fm.pinned) ? fm.pinned[0] : fm.pinned;
  const pinned = typeof rawPinned === 'string' ? rawPinned.trim().toLowerCase() !== 'false' : true;
  const rawUpdated = Array.isArray(fm.updated) ? fm.updated[0] : fm.updated;
  const parsedUpdated = typeof rawUpdated === 'string' ? Date.parse(rawUpdated.trim()) : Number.NaN;
  const updated = Number.isFinite(parsedUpdated) ? parsedUpdated : fallbackUpdated;
  const text = stripFrontMatter(markdown);

  return {
    path: normalizedPath,
    slug,
    text,
    color,
    pinned,
    updated,
  };
}

/** Converts a sticky note into a clean standalone vault note title and Markdown body. */
export function stickyToNoteContent(sticky: Pick<StickyNote, 'text' | 'slug'>): { title: string; markdown: string } {
  const body = sticky.text.trim();
  const lines = body ? body.split(/\r?\n/) : [];
  const firstRaw = lines.find((l) => l.trim()) ?? sticky.slug;
  const title = cleanFileName(
    firstRaw.replace(/^\s*(?:#{1,6}|[-*+]|>+)\s+/, '').trim(),
    'Sticky note',
    72,
  );
  const markdown = body ? `# ${title}\n\n${body}\n` : `# ${title}\n`;
  return { title, markdown };
}

/** Converts a sticky note into a Markdown task checkbox line (`- [ ] ...`). */
export function stickyToTaskLine(sticky: Pick<StickyNote, 'text' | 'slug'>): string {
  const firstLine =
    sticky.text
      .split(/\r?\n/)
      .map((l) => l.replace(/^\s*(?:#{1,6}|[-*+]|>+)\s+/, '').replace(/^\[[ xX]\]\s+/, '').trim())
      .find(Boolean) ?? sticky.slug;
  return `- [ ] ${firstLine}`;
}
