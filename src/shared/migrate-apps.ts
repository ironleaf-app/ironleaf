// SPDX-License-Identifier: AGPL-3.0-or-later
// Pure 1-click workspace migrator utilities for Notion (.zip or folder) and Markdown vaults.
// Zero Node-only imports so both main and renderer can share types and parsers.

import type { BinderColorToken } from './binder';

export type MigratorKind = 'notion' | 'markdown-vault';

export interface MigratePreviewSection {
  folder: string;
  color: BinderColorToken;
  pageCount: number;
}

export interface MigrateDryRunReport {
  kind: MigratorKind;
  sourcePath: string;
  sourceName: string;
  targetFolder: string;
  noteCount: number;
  databaseCount: number;
  sectionCount: number;
  attachmentCount: number;
  rewrittenLinks: number;
  duplicateSkipped: number;
  renamedCollisions: number;
  warnings: string[];
  samplePaths: string[];
  sections: MigratePreviewSection[];
}

export interface MigrateImportResult extends MigrateDryRunReport {
  importedPaths: string[];
  createdAttachments: string[];
  elapsedMs: number;
}

export interface NotionCsvConversion {
  markdown: string;
  rowCount: number;
  linkedSubpages: number;
  columns: string[];
  tags: string[];
  statuses: string[];
  owners: string[];
}

// ── Path & filename helpers ──────────────────────────────────────────────────────────────────────────────────────

const ILLEGAL_NAME_CHARS = /[<>:"|?*\x00-\x1f]/g;
const NOTION_FILE_ID_RE = /^(.*?)(?:[\s_-]+)([0-9a-f]{32})(?:_all)?(\.[^./\\]+)$/i;
const NOTION_BARE_ID_RE = /^(.*?)(?:[\s_-]+)([0-9a-f]{32})(?:_all)?$/i;
const PURE_HEX32_RE = /^([0-9a-f]{32})(?:_all)?(\.[^./\\]+)?$/i;

/** Sanitizes a single path segment into a clean cross-platform filename/folder name. */
export function sanitizeSegment(raw: string, fallback = 'Untitled'): string {
  const cleaned = raw
    .replace(ILLEGAL_NAME_CHARS, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .trim();
  if (!cleaned || cleaned === '.' || cleaned === '..') return fallback;
  return cleaned.slice(0, 140);
}

/**
 * Strips Notion's 32-character hexadecimal suffix from a folder, Markdown note, CSV database, or asset segment.
 * Examples:
 * - "Project Roadmap 8a9f1234567890abcdef1234567890ab.md" -> "Project Roadmap.md"
 * - "Tasks 8a9f1234567890abcdef1234567890ab_all.csv" -> "Tasks.csv"
 * - "Engineering 8a9f1234567890abcdef1234567890ab" -> "Engineering"
 */
export function stripNotionId(segment: string): string {
  const trimmed = segment.trim();
  if (!trimmed) return 'Untitled';

  const pure = PURE_HEX32_RE.exec(trimmed);
  if (pure) {
    return `Untitled${pure[2] ?? ''}`;
  }

  const withExt = NOTION_FILE_ID_RE.exec(trimmed);
  if (withExt) {
    const base = sanitizeSegment(withExt[1], 'Untitled');
    return `${base}${withExt[3]}`;
  }

  const bare = NOTION_BARE_ID_RE.exec(trimmed);
  if (bare) {
    return sanitizeSegment(bare[1], 'Untitled');
  }

  const dotIdx = trimmed.lastIndexOf('.');
  if (dotIdx > 0 && dotIdx < trimmed.length - 1) {
    const base = sanitizeSegment(trimmed.slice(0, dotIdx), 'Untitled');
    const ext = trimmed.slice(dotIdx).replace(ILLEGAL_NAME_CHARS, '');
    return `${base}${ext}`;
  }
  return sanitizeSegment(trimmed, 'Untitled');
}

/** Strips Notion hex suffixes from every segment of a relative path. */
export function stripNotionPath(relPath: string): string {
  return relPath
    .replace(/\\/g, '/')
    .split('/')
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .map((seg) => stripNotionId(seg))
    .join('/');
}

/**
 * Resolves a duplicate target path cleanly by appending " (2)", " (3)", ... before the file extension.
 * Mutates `usedLower` to reserve the returned path.
 */
export function dedupeTargetPath(desiredRel: string, usedLower: Set<string>): { path: string; renamed: boolean } {
  const clean = desiredRel.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!usedLower.has(clean.toLowerCase())) {
    usedLower.add(clean.toLowerCase());
    return { path: clean, renamed: false };
  }
  const slash = clean.lastIndexOf('/');
  const dir = slash >= 0 ? clean.slice(0, slash) : '';
  const name = slash >= 0 ? clean.slice(slash + 1) : clean;
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';

  for (let n = 2; n < 10_000; n++) {
    const candidateName = `${stem} (${n})${ext}`;
    const candidate = dir ? `${dir}/${candidateName}` : candidateName;
    if (!usedLower.has(candidate.toLowerCase())) {
      usedLower.add(candidate.toLowerCase());
      return { path: candidate, renamed: true };
    }
  }
  const fallback = dir ? `${dir}/${stem}-${Date.now()}${ext}` : `${stem}-${Date.now()}${ext}`;
  usedLower.add(fallback.toLowerCase());
  return { path: fallback, renamed: true };
}

/** Computes a clean relative path between two vault-relative POSIX paths (`fromDir` -> `toRel`). */
export function posixRelativePath(fromDir: string, toRel: string): string {
  const fromParts = fromDir.replace(/\\/g, '/').split('/').filter(Boolean);
  const toParts = toRel.replace(/\\/g, '/').split('/').filter(Boolean);
  let i = 0;
  while (i < fromParts.length && i < toParts.length && fromParts[i].toLowerCase() === toParts[i].toLowerCase()) {
    i++;
  }
  const up = Array.from({ length: fromParts.length - i }, () => '..');
  const down = toParts.slice(i);
  return [...up, ...down].join('/') || toParts[toParts.length - 1] || '';
}

/** Percent-encodes path segments safely for Markdown links (including parentheses) while preserving `/` separators. */
export function encodeMarkdownRelPath(relPath: string): string {
  return relPath
    .replace(/\\/g, '/')
    .split('/')
    .map((seg) => encodeURIComponent(seg).replace(/%2E/gi, '.').replace(/\(/g, '%28').replace(/\)/g, '%29'))
    .join('/');
}

/** Safely decodes percent-encoded link targets without throwing on malformed `%` sequences. */
export function safeDecodeUri(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw.replace(/%20/gi, ' ');
  }
}

// ── Notion CSV Database -> Ironleaf Markdown ─────────────────────────────────────────────────────────────────────

/** RFC 4180 CSV parser supporting BOM, quoted fields, embedded commas, newlines, and escaped double quotes. */
export function parseCsvRows(csvText: string): string[][] {
  const text = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"' && cell.length === 0) {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      if (row.some((c) => c.trim().length > 0)) rows.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => c.trim().length > 0)) rows.push(row);
  return rows;
}

function escapeYamlScalar(value: string): string {
  const clean = value.replace(/\r?\n/g, ' ').trim();
  if (!clean) return '""';
  if (/[:#[\]{}&*!|>'"%@`,?-]|^\s|\s$/.test(clean)) {
    return JSON.stringify(clean);
  }
  return clean;
}

function escapePipeCell(raw: string): string {
  return raw
    .replace(/\r?\n/g, ' ')
    .replace(/\|/g, '\\|')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Converts a Notion CSV database export into a structured Ironleaf Markdown index note
 * with YAML frontmatter properties (status, owner, due date, tags) and clean row subpage links.
 */
export function notionCsvToMarkdown(opts: {
  title: string;
  csvText: string;
  subpageLinks?: ReadonlyMap<string, string>;
  noteDir?: string;
}): NotionCsvConversion {
  const rows = parseCsvRows(opts.csvText);
  const title = sanitizeSegment(opts.title, 'Database');
  if (rows.length === 0) {
    return {
      markdown: `---\ntitle: ${escapeYamlScalar(title)}\ntype: database\nsource: notion\nrows: 0\n---\n\n# ${title}\n\nNo rows in exported table.\n`,
      rowCount: 0,
      linkedSubpages: 0,
      columns: [],
      tags: [],
      statuses: [],
      owners: [],
    };
  }

  const headers = rows[0].map((h, idx) => h.trim() || `Column ${idx + 1}`);
  const dataRows = rows.slice(1);
  const lowerHeaders = headers.map((h) => h.toLowerCase());

  const statusIdx = lowerHeaders.findIndex((h) => /^(status|stage|state)$/.test(h));
  const ownerIdx = lowerHeaders.findIndex((h) => /^(owner|assignee|assigned|person|lead)$/.test(h));
  const dueIdx = lowerHeaders.findIndex((h) => /^(due|due date|deadline|target date|date)$/.test(h));
  const tagsIdx = lowerHeaders.findIndex((h) => /^(tags?|labels?|category|categories)$/.test(h));

  const statuses = new Set<string>();
  const owners = new Set<string>();
  const tags = new Set<string>();
  const dueDates: string[] = [];

  for (const r of dataRows) {
    if (statusIdx >= 0 && r[statusIdx]?.trim()) statuses.add(r[statusIdx].trim());
    if (ownerIdx >= 0 && r[ownerIdx]?.trim()) {
      for (const person of r[ownerIdx].split(',')) {
        const clean = person.trim();
        if (clean) owners.add(clean);
      }
    }
    if (tagsIdx >= 0 && r[tagsIdx]?.trim()) {
      for (const tag of r[tagsIdx].split(',')) {
        const clean = tag.trim().replace(/^#/, '');
        if (clean) tags.add(clean);
      }
    }
    if (dueIdx >= 0 && r[dueIdx]?.trim()) {
      dueDates.push(r[dueIdx].trim());
    }
  }

  const fm: string[] = [
    '---',
    `title: ${escapeYamlScalar(title)}`,
    'type: database',
    'source: notion',
    `rows: ${dataRows.length}`,
    `columns: [${headers.map((h) => escapeYamlScalar(h)).join(', ')}]`,
  ];
  if (statuses.size > 0) fm.push(`statuses: [${[...statuses].map(escapeYamlScalar).join(', ')}]`);
  if (owners.size > 0) fm.push(`owners: [${[...owners].map(escapeYamlScalar).join(', ')}]`);
  if (tags.size > 0) fm.push(`tags: [${[...tags].map(escapeYamlScalar).join(', ')}]`);
  if (dueDates.length > 0) fm.push(`due_dates: ${dueDates.length}`);
  fm.push('---');

  let linkedSubpages = 0;
  const noteDir = opts.noteDir ?? '';
  const tableLines: string[] = [
    `| ${headers.map(escapePipeCell).join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
  ];

  for (const r of dataRows) {
    const cells = headers.map((_, colIdx) => {
      const rawVal = (r[colIdx] ?? '').trim();
      if (colIdx === 0 && rawVal && opts.subpageLinks) {
        const key = sanitizeSegment(stripNotionId(rawVal), rawVal).toLowerCase();
        const target = opts.subpageLinks.get(key) ?? opts.subpageLinks.get(rawVal.toLowerCase());
        if (target) {
          linkedSubpages++;
          const rel = noteDir ? posixRelativePath(noteDir, target) : target;
          return `[${escapePipeCell(rawVal)}](${encodeMarkdownRelPath(rel)})`;
        }
      }
      return escapePipeCell(rawVal);
    });
    tableLines.push(`| ${cells.join(' | ')} |`);
  }

  const markdown = `${fm.join('\n')}\n\n# ${title}\n\n${tableLines.join('\n')}\n`;
  return {
    markdown,
    rowCount: dataRows.length,
    linkedSubpages,
    columns: headers,
    tags: [...tags],
    statuses: [...statuses],
    owners: [...owners],
  };
}

// ── Notion Markdown Link & Image Rewriter ────────────────────────────────────────────────────────────────────────

const EXTERNAL_SCHEME_RE = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i;

/**
 * Rewrites percent-encoded relative links and image embeds inside a migrated Notion Markdown note
 * so they point to their clean, ID-stripped landed paths with zero broken references.
 */
export function rewriteNotionLinks(
  markdown: string,
  currentDir: string,
  resolveTarget: (rawTarget: string, currentDir: string) => string | null,
): { text: string; rewrittenCount: number } {
  let rewrittenCount = 0;

  // Match Markdown links/images: ![alt](target "opt title") or [text](<target>)
  const mdLinkRe = /(!?)\[([^\]]*)\]\((\s*<([^>]+)>|([^)\s]+))(\s+"[^"]*")?\s*\)/g;
  let out = markdown.replace(mdLinkRe, (full, bang: string, label: string, _whole: string, angleTarget: string | undefined, bareTarget: string | undefined, titlePart: string | undefined) => {
    const rawTarget = (angleTarget ?? bareTarget ?? '').trim();
    if (!rawTarget || EXTERNAL_SCHEME_RE.test(rawTarget)) return full;

    const hashIdx = rawTarget.indexOf('#');
    const pathPart = hashIdx >= 0 ? rawTarget.slice(0, hashIdx) : rawTarget;
    const fragment = hashIdx >= 0 ? rawTarget.slice(hashIdx) : '';
    if (!pathPart) return full;

    const resolved = resolveTarget(pathPart, currentDir);
    if (!resolved) return full;

    const encoded = encodeMarkdownRelPath(resolved);
    const next = `${bang}[${label}](${encoded}${fragment}${titlePart ?? ''})`;
    if (next !== full) rewrittenCount++;
    return next;
  });

  // Also tidy wikilinks containing Notion 32-hex IDs: [[Roadmap 8a9f...]] -> [[Roadmap]]
  const wikiRe = /(!?)\[\[([^\]|#]+)(#[^\]|]*)?(\|[^\]]*)?\]\]/g;
  out = out.replace(wikiRe, (full, bang: string, target: string, heading: string | undefined, alias: string | undefined) => {
    const cleaned = stripNotionPath(target);
    if (cleaned === target) return full;
    rewrittenCount++;
    return `${bang}[[${cleaned}${heading ?? ''}${alias ?? ''}]]`;
  });

  return { text: out, rewrittenCount };
}
