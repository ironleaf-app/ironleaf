// SPDX-License-Identifier: AGPL-3.0-or-later
// Pure Markdown note editing helpers for Ironleaf Phone: lossless YAML frontmatter preservation,
// thumb-friendly formatting bar transformations, 1-tap checkbox toggling, and local link/asset resolution.

export type FormatAction =
  | 'heading'
  | 'bold'
  | 'italic'
  | 'checklist'
  | 'bullet'
  | 'wikilink'
  | 'quote'
  | 'code';

export interface SplitFrontmatterResult {
  /** Exact leading YAML frontmatter block including both `---` fences and trailing newline, or empty string. */
  frontmatter: string;
  /** Markdown body after the frontmatter block. */
  body: string;
  /** Number of lines occupied by frontmatter before line 0 of `body`. */
  frontmatterLines: number;
  /** Approximate number of top-level YAML property lines inside frontmatter. */
  fieldCount: number;
}

const FM_RE = /^(---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$))/;

/** Separates leading YAML frontmatter from the editable Markdown body without modifying either side. */
export function splitFrontmatter(md: string): SplitFrontmatterResult {
  const m = FM_RE.exec(md);
  if (!m) {
    return { frontmatter: '', body: md, frontmatterLines: 0, fieldCount: 0 };
  }
  const frontmatter = m[1]!;
  const body = md.slice(frontmatter.length);
  const rawLines = frontmatter.split(/\r?\n/);
  const frontmatterLines = /\r?\n$/.test(frontmatter) ? rawLines.length - 1 : rawLines.length;
  // Count top-level `key:` lines between the two `---` delimiters.
  const inner = rawLines.slice(1, frontmatterLines - 1);
  const fieldCount = inner.filter((line) => /^[A-Za-z0-9_.-]+\s*:/.test(line)).length;
  return { frontmatter, body, frontmatterLines, fieldCount };
}

/** Recombines preserved YAML frontmatter with an edited Markdown body safely. */
export function joinFrontmatter(frontmatter: string, body: string): string {
  if (!frontmatter) return body;
  if (!body) return frontmatter;
  const eol = frontmatter.includes('\r\n') ? '\r\n' : '\n';
  const sep = /\r?\n$/.test(frontmatter) ? '' : eol;
  return `${frontmatter}${sep}${body}`;
}

export interface FormatEditResult {
  value: string;
  selectionStart: number;
  selectionEnd: number;
}

function wrapSelection(
  value: string,
  start: number,
  end: number,
  before: string,
  after: string,
  placeholder: string,
): FormatEditResult {
  const selected = value.slice(start, end);
  if (selected) {
    // Toggle off if already wrapped directly inside the selection.
    if (selected.startsWith(before) && selected.endsWith(after) && selected.length > before.length + after.length) {
      const unwrapped = selected.slice(before.length, selected.length - after.length);
      return {
        value: value.slice(0, start) + unwrapped + value.slice(end),
        selectionStart: start,
        selectionEnd: start + unwrapped.length,
      };
    }
    const wrapped = `${before}${selected}${after}`;
    return {
      value: value.slice(0, start) + wrapped + value.slice(end),
      selectionStart: start + before.length,
      selectionEnd: start + before.length + selected.length,
    };
  }
  const inserted = `${before}${placeholder}${after}`;
  return {
    value: value.slice(0, start) + inserted + value.slice(end),
    selectionStart: start + before.length,
    selectionEnd: start + before.length + placeholder.length,
  };
}

function prefixSelectedLines(
  value: string,
  start: number,
  end: number,
  transform: (line: string) => string,
): FormatEditResult {
  const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
  const nextNl = value.indexOf('\n', end);
  const lineEnd = nextNl < 0 ? value.length : nextNl;
  const block = value.slice(lineStart, lineEnd);
  const lines = block.split('\n');
  const updated = lines.map(transform).join('\n');
  const nextVal = value.slice(0, lineStart) + updated + value.slice(lineEnd);
  const delta = updated.length - block.length;
  if (start === end) {
    const pos = Math.max(lineStart, Math.min(nextVal.length, end + delta));
    return { value: nextVal, selectionStart: pos, selectionEnd: pos };
  }
  return {
    value: nextVal,
    selectionStart: lineStart,
    selectionEnd: lineStart + updated.length,
  };
}

/** Applies one of the mobile Markdown editor formatting bar actions cleanly to a textarea selection. */
export function applyFormatAction(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  action: FormatAction,
): FormatEditResult {
  const start = Math.max(0, Math.min(selectionStart, value.length));
  const end = Math.max(start, Math.min(selectionEnd, value.length));

  switch (action) {
    case 'heading':
      return prefixSelectedLines(value, start, end, (line) => {
        const m = /^(#{1,6})\s+(.*)$/.exec(line);
        if (!m) return `## ${line}`;
        const level = m[1]!.length;
        if (level >= 3) return m[2]!;
        return `${'#'.repeat(level + 1)} ${m[2]!}`;
      });
    case 'bold':
      return wrapSelection(value, start, end, '**', '**', 'bold');
    case 'italic':
      return wrapSelection(value, start, end, '*', '*', 'italic');
    case 'checklist':
      return prefixSelectedLines(value, start, end, (line) => {
        if (/^\s*-\s+\[[ xX]\]\s*/.test(line)) return line.replace(/^(\s*)-\s+\[[ xX]\]\s*/, '$1');
        if (/^\s*[-*+]\s+/.test(line)) return line.replace(/^(\s*)[-*+]\s+/, '$1- [ ] ');
        return `- [ ] ${line}`;
      });
    case 'bullet':
      return prefixSelectedLines(value, start, end, (line) => {
        if (/^\s*-\s+(?!\[[ xX]\])/.test(line)) return line.replace(/^(\s*)-\s+/, '$1');
        return `- ${line}`;
      });
    case 'wikilink':
      return wrapSelection(value, start, end, '[[', ']]', 'Note');
    case 'quote':
      return prefixSelectedLines(value, start, end, (line) => {
        if (/^\s*>\s?/.test(line)) return line.replace(/^(\s*)>\s?/, '$1');
        return `> ${line}`;
      });
    case 'code': {
      const selected = value.slice(start, end);
      if (selected.includes('\n')) {
        return wrapSelection(value, start, end, '```\n', '\n```', 'code');
      }
      return wrapSelection(value, start, end, '`', '`', 'code');
    }
  }
}

const CHECKBOX_LINE_RE = /^((?:\s{0,3}>\s?)*\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\]\s*)(.*)$/;

export interface CheckboxToggleResult {
  text: string;
  done: boolean;
  taskText: string;
}

/** Toggles a Markdown checkbox (`- [ ]` <-> `- [x]`) at a 0-based line index in the full file. */
export function toggleCheckboxAtLine(md: string, lineIndex: number): CheckboxToggleResult | null {
  const eol = md.includes('\r\n') ? '\r\n' : '\n';
  const lines = md.split(/\r?\n/);
  if (lineIndex < 0 || lineIndex >= lines.length) return null;
  const line = lines[lineIndex]!;
  const m = CHECKBOX_LINE_RE.exec(line);
  if (!m) return null;
  const wasDone = m[2]!.toLowerCase() === 'x';
  const nextDone = !wasDone;
  lines[lineIndex] = `${m[1]}${nextDone ? 'x' : ' '}${m[3]}${m[4]}`;
  return {
    text: lines.join(eol),
    done: nextDone,
    taskText: m[4]!.trim(),
  };
}

/** Resolves a `[[wikilink]]` target to the best matching synced note path (case-insensitive). */
export function resolveWikilinkTarget(
  target: string,
  notes: readonly { path: string; title: string }[],
): string | null {
  const clean = target.trim().replace(/^\/+/, '').replace(/\\/g, '/');
  if (!clean) return null;
  const lower = clean.toLowerCase();
  const withMd = lower.endsWith('.md') ? lower : `${lower}.md`;

  for (const n of notes) {
    if (n.path.toLowerCase() === withMd || n.path.toLowerCase() === lower) return n.path;
  }
  const base = lower.split('/').pop()!.replace(/\.md$/i, '');
  for (const n of notes) {
    const nBase = (n.path.split('/').pop() ?? n.path).replace(/\.md$/i, '').toLowerCase();
    if (nBase === base || n.title.toLowerCase() === base) return n.path;
  }
  for (const n of notes) {
    if (n.path.toLowerCase().endsWith(`/${withMd}`)) return n.path;
  }
  return null;
}

/** Resolves a local vault asset reference (e.g. `photo.png`, `./Files/pic.jpg`, `Attachments/img.webp`) against synced files. */
export function resolveVaultAssetPath(
  notePath: string,
  rawRef: string,
  files: readonly { path: string }[],
): string | null {
  let ref = rawRef.trim();
  if (!ref) return null;
  try {
    ref = decodeURIComponent(ref);
  } catch {}
  ref = ref.replace(/\\/g, '/');
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(ref)) return null;

  const byLower = new Map(files.map((f) => [f.path.toLowerCase(), f.path]));

  // 1. Resolve relative to current note folder
  const noteDir = notePath.includes('/') ? notePath.slice(0, notePath.lastIndexOf('/')) : '';
  const combined = ref.startsWith('/') ? ref.slice(1) : noteDir ? `${noteDir}/${ref}` : ref;
  const parts: string[] = [];
  for (const seg of combined.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (!parts.length) return null;
      parts.pop();
    } else {
      parts.push(seg);
    }
  }
  const normalized = parts.join('/');
  if (byLower.has(normalized.toLowerCase())) return byLower.get(normalized.toLowerCase())!;

  // 2. Direct vault-root path
  const direct = ref.replace(/^\.\//, '').replace(/^\/+/, '');
  if (byLower.has(direct.toLowerCase())) return byLower.get(direct.toLowerCase())!;

  // 3. Suffix or basename match (common for `![[photo.png]]` in vault attachments folders)
  const targetLower = direct.toLowerCase();
  const baseLower = targetLower.split('/').pop()!;
  for (const f of files) {
    const pLow = f.path.toLowerCase();
    if (pLow.endsWith(`/${targetLower}`) || pLow.split('/').pop() === baseLower) return f.path;
  }
  return null;
}

const IMAGE_MIMES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
};

/** Safe image MIME type for synced vault images (excludes SVG to prevent active script content in image blobs). */
export function safeImageMime(path: string): string | null {
  const dot = path.lastIndexOf('.');
  if (dot < 0) return null;
  return IMAGE_MIMES[path.slice(dot + 1).toLowerCase()] ?? null;
}
