// SPDX-License-Identifier: AGPL-3.0-or-later
// Pure 1-click workspace migrator utilities for Notion (.zip or folder),
// OneNote (.mht / .mhtml / .html / section folders), and Markdown vaults.
// Zero Node-only imports so both main and renderer can share types and parsers.

import type { BinderColorToken } from './binder';

export type MigratorKind = 'notion' | 'onenote' | 'markdown-vault';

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
  createdSections: string[];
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

export interface MhtmlPart {
  contentType: string;
  mimeType: string;
  charset: string;
  transferEncoding: string;
  contentLocation: string;
  contentId: string;
  filename: string;
  text?: string;
  bytes?: Uint8Array;
}

export interface ParsedMhtmlArchive {
  parts: MhtmlPart[];
  htmlPart: MhtmlPart | null;
  attachments: MhtmlPart[];
}

export interface OneNoteHtmlConversion {
  title: string;
  markdown: string;
  checkboxes: number;
  tables: number;
  imagesRewritten: number;
  inlineDataImages: { placeholder: string; mime: string; bytes: Uint8Array; ext: string }[];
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

// ── OneNote MHTML / MIME Decoder ─────────────────────────────────────────────────────────────────────────────────

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/=]/g, '');
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(clean, 'base64'));
  }
  const binary = atob(clean);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

/** Decodes RFC 2045 quoted-printable content into raw bytes (handling soft line breaks and `=XX` hex octets). */
export function decodeQuotedPrintable(input: string): Uint8Array {
  const unfolded = input.replace(/=\r?\n/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < unfolded.length; i++) {
    const ch = unfolded[i];
    if (ch === '=' && i + 2 < unfolded.length) {
      const hex = unfolded.slice(i + 1, i + 3);
      if (/^[0-9a-fA-F]{2}$/.test(hex)) {
        bytes.push(parseInt(hex, 16));
        i += 2;
        continue;
      }
    }
    const code = unfolded.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else {
      const encoded = new TextEncoder().encode(ch);
      for (const b of encoded) bytes.push(b);
    }
  }
  return new Uint8Array(bytes);
}

/** Decodes quoted-printable text using the declared charset (defaults to utf-8). */
export function decodeQuotedPrintableText(input: string, charset = 'utf-8'): string {
  const bytes = decodeQuotedPrintable(input);
  try {
    return new TextDecoder(charset || 'utf-8', { fatal: false }).decode(bytes);
  } catch {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }
}

function parseMimeHeaders(headerBlock: string): Record<string, string> {
  const lines = headerBlock.replace(/\r\n/g, '\n').split('\n');
  const unfolded: string[] = [];
  for (const line of lines) {
    if (/^[ \t]/.test(line) && unfolded.length > 0) {
      unfolded[unfolded.length - 1] += ` ${line.trim()}`;
    } else if (line.trim()) {
      unfolded.push(line);
    }
  }
  const map: Record<string, string> = {};
  for (const line of unfolded) {
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    map[key] = value;
  }
  return map;
}

function mimeExt(mimeType: string): string {
  const m = mimeType.toLowerCase().trim();
  if (m === 'image/png') return '.png';
  if (m === 'image/jpeg' || m === 'image/jpg') return '.jpg';
  if (m === 'image/gif') return '.gif';
  if (m === 'image/webp') return '.webp';
  if (m === 'image/svg+xml') return '.svg';
  if (m === 'image/bmp') return '.bmp';
  if (m === 'application/pdf') return '.pdf';
  if (m === 'text/plain') return '.txt';
  return '.bin';
}

function derivePartFilename(headers: Record<string, string>, mimeType: string, index: number): string {
  const disp = headers['content-disposition'] ?? '';
  const dispName = /filename="?([^";\r\n]+)"?/i.exec(disp)?.[1];
  if (dispName) return sanitizeSegment(dispName, `attachment-${index}${mimeExt(mimeType)}`);

  const loc = (headers['content-location'] ?? '').replace(/^<|>$/g, '').trim();
  if (loc) {
    const base = safeDecodeUri(loc.split(/[?#]/)[0].split(/[\\/]/).pop() ?? '');
    if (base && /\.[a-z0-9]{2,6}$/i.test(base)) {
      return sanitizeSegment(base, `attachment-${index}${mimeExt(mimeType)}`);
    }
  }

  const cid = (headers['content-id'] ?? '').replace(/^<|>$/g, '').split('@')[0].trim();
  if (cid) {
    const clean = sanitizeSegment(cid, `image-${index}`);
    return /\.[a-z0-9]{2,6}$/i.test(clean) ? clean : `${clean}${mimeExt(mimeType)}`;
  }

  return `attachment-${index}${mimeExt(mimeType)}`;
}

/**
 * Parses a OneNote `.mht` / `.mhtml` multipart MIME archive into its primary HTML part
 * and decoded binary attachments (base64 & quoted-printable).
 */
export function parseMhtmlArchive(rawText: string): ParsedMhtmlArchive {
  const normalized = rawText.replace(/\r\n/g, '\n');
  const splitIdx = normalized.indexOf('\n\n');
  if (splitIdx < 0) {
    const htmlPart: MhtmlPart = {
      contentType: 'text/html; charset=utf-8',
      mimeType: 'text/html',
      charset: 'utf-8',
      transferEncoding: '8bit',
      contentLocation: '',
      contentId: '',
      filename: 'index.html',
      text: rawText,
    };
    return { parts: [htmlPart], htmlPart, attachments: [] };
  }

  const topHeaders = parseMimeHeaders(normalized.slice(0, splitIdx));
  const ct = topHeaders['content-type'] ?? '';
  const boundaryMatch = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(ct);
  if (!boundaryMatch) {
    const encoding = (topHeaders['content-transfer-encoding'] ?? '8bit').toLowerCase();
    const charset = /charset="?([^";\s]+)"?/i.exec(ct)?.[1] ?? 'utf-8';
    const body = normalized.slice(splitIdx + 2);
    const decoded = encoding === 'quoted-printable' ? decodeQuotedPrintableText(body, charset) : body;
    const htmlPart: MhtmlPart = {
      contentType: ct || 'text/html; charset=utf-8',
      mimeType: (ct.split(';')[0] || 'text/html').trim().toLowerCase(),
      charset,
      transferEncoding: encoding,
      contentLocation: topHeaders['content-location'] ?? '',
      contentId: topHeaders['content-id'] ?? '',
      filename: 'index.html',
      text: decoded,
    };
    return { parts: [htmlPart], htmlPart, attachments: [] };
  }

  const boundary = boundaryMatch[1] ?? boundaryMatch[2];
  const delimiter = `--${boundary}`;
  const bodyAll = normalized.slice(splitIdx + 2);
  const rawChunks = bodyAll.split(delimiter);
  const parts: MhtmlPart[] = [];

  for (let i = 1; i < rawChunks.length; i++) {
    let chunk = rawChunks[i];
    if (chunk.startsWith('--')) break;
    if (chunk.startsWith('\n')) chunk = chunk.slice(1);
    chunk = chunk.replace(/\n$/, '');
    const sep = chunk.indexOf('\n\n');
    if (sep < 0) continue;

    const headers = parseMimeHeaders(chunk.slice(0, sep));
    const partBody = chunk.slice(sep + 2);
    const partCt = headers['content-type'] ?? 'application/octet-stream';
    const mimeType = partCt.split(';')[0].trim().toLowerCase();
    const charset = /charset="?([^";\s]+)"?/i.exec(partCt)?.[1] ?? 'utf-8';
    const transferEncoding = (headers['content-transfer-encoding'] ?? '8bit').trim().toLowerCase();
    const contentLocation = (headers['content-location'] ?? '').replace(/^<|>$/g, '').trim();
    const contentId = (headers['content-id'] ?? '').replace(/^<|>$/g, '').trim();
    const filename = derivePartFilename(headers, mimeType, parts.length + 1);

    const isText = mimeType.startsWith('text/') || mimeType === 'application/xhtml+xml';
    if (isText) {
      let text = partBody;
      if (transferEncoding === 'quoted-printable') {
        text = decodeQuotedPrintableText(partBody, charset);
      } else if (transferEncoding === 'base64') {
        const b = base64ToBytes(partBody);
        try {
          text = new TextDecoder(charset || 'utf-8', { fatal: false }).decode(b);
        } catch {
          text = new TextDecoder('utf-8', { fatal: false }).decode(b);
        }
      }
      parts.push({ contentType: partCt, mimeType, charset, transferEncoding, contentLocation, contentId, filename, text });
    } else {
      let bytes: Uint8Array;
      if (transferEncoding === 'base64') {
        bytes = base64ToBytes(partBody);
      } else if (transferEncoding === 'quoted-printable') {
        bytes = decodeQuotedPrintable(partBody);
      } else {
        bytes = new TextEncoder().encode(partBody);
      }
      parts.push({ contentType: partCt, mimeType, charset, transferEncoding, contentLocation, contentId, filename, bytes });
    }
  }

  const htmlPart = parts.find((p) => p.mimeType === 'text/html' || p.mimeType === 'application/xhtml+xml') ?? null;
  const attachments = parts.filter((p) => p !== htmlPart && p.bytes && p.bytes.length > 0 && p.mimeType !== 'text/css' && p.mimeType !== 'text/xml');
  return { parts, htmlPart, attachments };
}

// ── OneNote HTML -> Structured Markdown ──────────────────────────────────────────────────────────────────────────

const HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '-',
  mdash: ', ',
  rsquo: "'",
  lsquo: "'",
  ldquo: '"',
  rdquo: '"',
  hellip: '...',
  bull: '-',
  copy: '(c)',
};

export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (full, ent: string) => {
    const low = ent.toLowerCase();
    if (low.startsWith('#x')) {
      const code = parseInt(low.slice(2), 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : full;
    }
    if (low.startsWith('#')) {
      const code = parseInt(low.slice(1), 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : full;
    }
    return HTML_ENTITIES[low] ?? full;
  });
}

function getAttr(attrs: string, name: string): string {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = re.exec(attrs);
  return m ? decodeHtmlEntities(m[1] ?? m[2] ?? m[3] ?? '') : '';
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

/**
 * Converts OneNote exported HTML into clean structured Markdown preserving headings,
 * bold/italic/strikethrough, GFM tables, checkboxes & to-do tags, callouts, lists, and image links.
 */
export function oneNoteHtmlToMarkdown(
  html: string,
  options: { resolveResource?: (src: string) => string | null; defaultTitle?: string } = {},
): OneNoteHtmlConversion {
  let checkboxes = 0;
  let tables = 0;
  let imagesRewritten = 0;
  const inlineDataImages: OneNoteHtmlConversion['inlineDataImages'] = [];

  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const h1Match = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  const rawTitle = stripTags(titleMatch?.[1] ?? '') || stripTags(h1Match?.[1] ?? '') || options.defaultTitle || 'Imported page';
  const title = sanitizeSegment(rawTitle, options.defaultTitle || 'Imported page');

  let work = html
    .replace(/\r\n/g, '\n')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, '')
    .replace(/<(script|style|xml|noscript|o:p)\b[^>]*>[\s\S]*?<\/\1>/gi, '');

  const bodyMatch = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(work);
  if (bodyMatch) work = bodyMatch[1];

  const convertInline = (fragment: string): string => {
    let s = fragment;
    // Inline code & pre
    s = s.replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_m, inner: string) => `\`${decodeHtmlEntities(inner.replace(/<[^>]+>/g, '')).trim()}\``);
    // Images (including inline data URIs and MHTML cid / Content-Location)
    s = s.replace(/<img\b([^>]*)>/gi, (_m, attrs: string) => {
      const src = getAttr(attrs, 'src').trim();
      const alt = getAttr(attrs, 'alt').trim() || 'Image';
      if (!src) return '';
      const dataMatch = /^data:(image\/[a-z0-9.+-]+);base64,([a-z0-9+/=\s]+)$/i.exec(src);
      if (dataMatch) {
        const mime = dataMatch[1].toLowerCase();
        const ext = mimeExt(mime);
        const placeholder = `__inline_img_${inlineDataImages.length}__`;
        inlineDataImages.push({ placeholder, mime, bytes: base64ToBytes(dataMatch[2]), ext });
        imagesRewritten++;
        return `![${alt}](${placeholder})`;
      }
      const mapped = options.resolveResource?.(src);
      if (mapped) {
        imagesRewritten++;
        return `![${alt}](${encodeMarkdownRelPath(mapped)})`;
      }
      if (/^https?:\/\//i.test(src)) return `![${alt}](${src})`;
      return `![${alt}](${encodeMarkdownRelPath(src)})`;
    });
    // Links
    s = s.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (_m, attrs: string, inner: string) => {
      const href = getAttr(attrs, 'href').trim();
      const label = convertInline(inner).trim();
      if (!href || /^(?:javascript|vbscript|data):/i.test(href)) return label;
      return label ? `[${label}](${href})` : href;
    });
    // Inline checkboxes
    s = s.replace(/<input\b([^>]*)>/gi, (_m, attrs: string) => {
      if (getAttr(attrs, 'type').toLowerCase() !== 'checkbox') return '';
      checkboxes++;
      const checked = /\bchecked\b/i.test(attrs);
      return checked ? '[x] ' : '[ ] ';
    });
    // Strong / italic / strike / mark
    s = s.replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_m, _t: string, inner: string) => {
      const t = convertInline(inner).trim();
      return t ? `**${t}**` : '';
    });
    s = s.replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_m, _t: string, inner: string) => {
      const t = convertInline(inner).trim();
      return t ? `*${t}*` : '';
    });
    s = s.replace(/<(del|s|strike)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_m, _t: string, inner: string) => {
      const t = convertInline(inner).trim();
      return t ? `~~${t}~~` : '';
    });
    s = s.replace(/<mark\b[^>]*>([\s\S]*?)<\/mark>/gi, (_m, inner: string) => {
      const t = convertInline(inner).trim();
      return t ? `==${t}==` : '';
    });
    s = s.replace(/<br\s*\/?>/gi, '\n');
    s = s.replace(/<[^>]+>/g, '');
    return decodeHtmlEntities(s).replace(/(?<![ \t])[ \t]+\n/g, '\n').replace(/[ \t]{2,}/g, ' ');
  };

  // Code blocks
  work = work.replace(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi, (_m, inner: string) => {
    const code = decodeHtmlEntities(inner.replace(/<[^>]+>/g, '')).replace(/^\n+|\n+$/g, '');
    return `\n\n\`\`\`\n${code}\n\`\`\`\n\n`;
  });

  // Tables -> GFM pipe tables
  work = work.replace(/<table\b[^>]*>([\s\S]*?)<\/table>/gi, (_m, tableHtml: string) => {
    const rowMatches = [...tableHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];
    if (rowMatches.length === 0) return '';
    const grid: string[][] = [];
    for (const rm of rowMatches) {
      const cells = [...rm[1].matchAll(/<(?:th|td)\b[^>]*>([\s\S]*?)<\/(?:th|td)>/gi)].map((cm) =>
        escapePipeCell(convertInline(cm[1]).trim()),
      );
      if (cells.length > 0) grid.push(cells);
    }
    if (grid.length === 0) return '';
    tables++;
    const width = Math.max(...grid.map((r) => r.length));
    const pad = (r: string[]) => Array.from({ length: width }, (_, i) => r[i] ?? '');
    const head = pad(grid[0]);
    const lines = [
      `| ${head.join(' | ')} |`,
      `| ${head.map(() => '---').join(' | ')} |`,
      ...grid.slice(1).map((r) => `| ${pad(r).join(' | ')} |`),
    ];
    return `\n\n${lines.join('\n')}\n\n`;
  });

  // Callouts & blockquotes
  work = work.replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, inner: string) => {
    const text = convertInline(inner.replace(/<\/(?:p|div)>/gi, '\n')).trim();
    if (!text) return '';
    const quoted = text.split('\n').map((l) => `> ${l.trim()}`).join('\n');
    return `\n\n${quoted}\n\n`;
  });

  // OneNote callout divs with data-tag="important" or data-tag="note" or class="callout"
  work = work.replace(/<div\b([^>]*?(?:data-tag="(?:important|note|remember-for-later)"|class="[^"]*callout[^"]*")[^>]*)>([\s\S]*?)<\/div>/gi, (_m, attrs: string, inner: string) => {
    const tag = getAttr(attrs, 'data-tag').toLowerCase();
    const kind = tag === 'important' ? 'important' : 'note';
    const text = convertInline(inner.replace(/<\/(?:p|div)>/gi, '\n')).trim();
    if (!text) return '';
    const lines = text.split('\n').filter((l) => l.trim()).map((l) => `> ${l.trim()}`);
    return `\n\n> [!${kind}]\n${lines.join('\n')}\n\n`;
  });

  // Headings
  work = work.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, level: string, inner: string) => {
    const t = convertInline(inner).trim();
    return t ? `\n\n${'#'.repeat(Number(level))} ${t}\n\n` : '';
  });

  // Ordered lists
  work = work.replace(/<ol\b[^>]*>([\s\S]*?)<\/ol>/gi, (_m, inner: string) => {
    let idx = 0;
    const items = [...inner.matchAll(/<li\b([^>]*)>([\s\S]*?)<\/li>/gi)].map((lm) => {
      idx++;
      const t = convertInline(lm[2]).replace(/\n+/g, ' ').trim();
      return t ? `${idx}. ${t}` : '';
    }).filter(Boolean);
    return items.length ? `\n\n${items.join('\n')}\n\n` : '';
  });

  // Unordered lists (including OneNote data-tag="to-do")
  work = work.replace(/<ul\b[^>]*>([\s\S]*?)<\/ul>/gi, (_m, inner: string) => {
    const items = [...inner.matchAll(/<li\b([^>]*)>([\s\S]*?)<\/li>/gi)].map((lm) => {
      const attrs = lm[1];
      const tag = getAttr(attrs, 'data-tag').toLowerCase();
      const t = convertInline(lm[2]).replace(/\n+/g, ' ').trim();
      if (!t) return '';
      if (tag.includes('to-do:completed')) {
        checkboxes++;
        return `- [x] ${t}`;
      }
      if (tag.includes('to-do')) {
        checkboxes++;
        return `- [ ] ${t}`;
      }
      if (/^\[[ xX]\]\s+/.test(t)) return `- ${t}`;
      return `- ${t}`;
    }).filter(Boolean);
    return items.length ? `\n\n${items.join('\n')}\n\n` : '';
  });

  // Paragraphs (including OneNote to-do paragraphs: <p data-tag="to-do">...)
  work = work.replace(/<p\b([^>]*)>([\s\S]*?)<\/p>/gi, (_m, attrs: string, inner: string) => {
    const tag = getAttr(attrs, 'data-tag').toLowerCase();
    const t = convertInline(inner).trim();
    if (!t) return '';
    if (tag.includes('to-do:completed')) {
      checkboxes++;
      return `\n- [x] ${t}\n`;
    }
    if (tag.includes('to-do')) {
      checkboxes++;
      return `\n- [ ] ${t}\n`;
    }
    if (t.startsWith('☐ ')) {
      checkboxes++;
      return `\n- [ ] ${t.slice(2).trim()}\n`;
    }
    if (t.startsWith('☑ ') || t.startsWith('☒ ')) {
      checkboxes++;
      return `\n- [x] ${t.slice(2).trim()}\n`;
    }
    if (/^\[[ xX]\]\s+/.test(t)) return `\n- ${t}\n`;
    return `\n\n${t}\n\n`;
  });

  // Horizontal rules & remaining divs/inline
  work = work.replace(/<hr\b[^>]*\/?>/gi, '\n\n---\n\n');
  work = work.replace(/<\/div>/gi, '\n');
  const body = convertInline(work)
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const hasLeadingH1 = /^#\s+/m.test(body.split('\n')[0] ?? '');
  const markdown = hasLeadingH1 ? `${body}\n` : `# ${title}\n\n${body}\n`;

  return {
    title,
    markdown: markdown.replace(/\n{3,}/g, '\n\n'),
    checkboxes,
    tables,
    imagesRewritten,
    inlineDataImages,
  };
}
