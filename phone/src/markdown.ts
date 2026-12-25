// SPDX-License-Identifier: AGPL-3.0-or-later
// Full XSS-safe DOM-constructing Markdown renderer for Ironleaf Phone.
// Security invariant: NEVER assigns innerHTML or parses raw HTML. Every node is constructed explicitly
// with createElement / createTextNode, and every external URL is validated against an http/https/mailto allowlist.

import { dayWords } from '../../src/renderer/src/desk/words';
import { splitFrontmatter } from './editor';

export interface TaskToggleEvent {
  /** 0-based line index in the full Markdown file (including YAML frontmatter). */
  line: number;
  /** Raw task text after `- [ ] ` for safe sync matching. */
  text: string;
  /** Desired next checked state. */
  done: boolean;
}

export interface ResolvedImage {
  url: string;
  alt?: string;
}

export interface RenderMarkdownOptions {
  /** Document factory (defaults to global `document`; injectable for unit tests). */
  doc?: Document;
  /** View-only mode disables interactive task checkboxes. */
  readOnly?: boolean;
  /** Called when the user taps a `- [ ]` / `- [x]` checkbox in Read Mode. */
  onToggleTask?: (ev: TaskToggleEvent) => void;
  /** Called when the user taps a `[[wikilink]]`. */
  onOpenWikilink?: (target: string, heading?: string) => void;
  /** Called when the user taps a `#tag` chip. */
  onTagClick?: (tag: string) => void;
  /** Resolves a local synced vault image path to an object/blob URL (cached first, or fetched when `fetchIfMissing` is true). */
  resolveImage?: (ref: string, fetchIfMissing: boolean) => Promise<ResolvedImage | null>;
  /** Set true to skip frontmatter stripping (for e.g. channel messages). */
  preserveFrontmatter?: boolean;
  /** Set true to suppress the empty-note placeholder (for short channel messages). */
  compact?: boolean;
}

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);
const IMAGE_EXT_RE = /\.(?:png|jpe?g|gif|webp|avif|bmp|ico)$/i;
const CALLOUT_LABELS: Record<string, string> = {
  note: 'Note',
  info: 'Info',
  tip: 'Tip',
  hint: 'Tip',
  important: 'Important',
  warning: 'Warning',
  caution: 'Caution',
  danger: 'Danger',
  bug: 'Bug',
  todo: 'To do',
  success: 'Success',
  done: 'Done',
  question: 'Question',
  example: 'Example',
  quote: 'Quote',
  abstract: 'Summary',
  summary: 'Summary',
};

/** Validates an external URL strictly against http:, https:, and mailto: (rejects javascript:, data:, vbscript:, etc.). */
export function sanitizeHref(raw: string): string | null {
  const cleaned = raw.trim();
  if (!cleaned || /[\u0000-\u001f\u007f]/.test(cleaned)) return null;
  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    return null;
  }
  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) return null;
  return parsed.href;
}

function makeEl<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function makeCheckSvg(doc: Document): SVGSVGElement | HTMLElement {
  if (typeof doc.createElementNS === 'function') {
    const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2.6');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'md-check-icon');
    const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M5 13l4 4L19 7');
    svg.appendChild(path);
    return svg;
  }
  return makeEl(doc, 'span', 'md-check-icon', '✓');
}

function parseWikilinkInner(raw: string): { target: string; heading?: string; display: string } {
  const pipe = raw.indexOf('|');
  const left = (pipe >= 0 ? raw.slice(0, pipe) : raw).trim();
  const alias = pipe >= 0 ? raw.slice(pipe + 1).trim() : '';
  const hash = left.indexOf('#');
  const target = (hash >= 0 ? left.slice(0, hash) : left).trim();
  const heading = hash >= 0 ? left.slice(hash + 1).trim() || undefined : undefined;
  // A note named for its day is called by the day in words, or by what follows it.
  const name = target.split('/').pop()!.replace(/\.(?:md|view\.json|canvas|nvdraw)$/i, '');
  const dated = /^(\d{4}-\d{2}-\d{2})(?:[ _-]+(.+))?$/.exec(name);
  const fallback = dated ? dated[2] ?? dayWords(dated[1]!) : name || (heading ?? raw);
  return {
    target,
    ...(heading ? { heading } : {}),
    display: alias || (heading && target ? `${fallback} > ${heading}` : fallback),
  };
}

function attachVaultImage(
  doc: Document,
  parent: HTMLElement,
  ref: string,
  alt: string,
  opts: RenderMarkdownOptions,
): void {
  const figure = makeEl(doc, 'figure', 'md-image');
  const label = alt || ref.split('/').pop() || 'Image';

  if (!opts.resolveImage) {
    figure.appendChild(makeEl(doc, 'figcaption', 'md-image-caption', label));
    parent.appendChild(figure);
    return;
  }

  const showImg = (resolved: ResolvedImage) => {
    figure.textContent = '';
    const img = makeEl(doc, 'img', 'md-img');
    img.setAttribute('src', resolved.url);
    img.setAttribute('alt', resolved.alt || label);
    img.setAttribute('loading', 'lazy');
    figure.appendChild(img);
    if (alt) figure.appendChild(makeEl(doc, 'figcaption', 'md-image-caption', alt));
  };

  const showLoadBtn = (message?: string) => {
    figure.textContent = '';
    const btn = makeEl(doc, 'button', 'btn md-image-load', message ?? `Fetch the picture: ${label}`);
    btn.setAttribute('type', 'button');
    btn.addEventListener('click', () => {
      btn.setAttribute('disabled', 'true');
      btn.textContent = 'Fetching the picture';
      void opts
        .resolveImage!(ref, true)
        .then((res) => {
          if (res) showImg(res);
          else showLoadBtn(`${label} isn’t on this phone yet. Try again when you’re online`);
        })
        .catch(() => showLoadBtn(`${label} couldn’t be fetched. Try again`));
    });
    figure.appendChild(btn);
  };

  figure.appendChild(makeEl(doc, 'span', 'md-image-caption', label));
  parent.appendChild(figure);

  void opts
    .resolveImage(ref, false)
    .then((res) => {
      if (res) showImg(res);
      else showLoadBtn();
    })
    .catch(() => showLoadBtn());
}

/** Finds matching closing delimiter index, respecting escapes and nested brackets/backticks. */
function findClosing(text: string, from: number, marker: string): number {
  let i = from;
  while (i < text.length) {
    if (text[i] === '\\') {
      i += 2;
      continue;
    }
    if (text[i] === '`') {
      let ticks = 0;
      while (text[i + ticks] === '`') ticks++;
      const close = text.indexOf('`'.repeat(ticks), i + ticks);
      if (close >= 0) {
        i = close + ticks;
        continue;
      }
    }
    if (text.startsWith(marker, i)) return i;
    i++;
  }
  return -1;
}

function isWordChar(ch: string | undefined): boolean {
  return !!ch && /[A-Za-z0-9_]/.test(ch);
}

/** Renders Markdown inline tokens strictly as DOM nodes (never innerHTML). */
export function renderInline(
  text: string,
  parent: HTMLElement,
  opts: RenderMarkdownOptions,
  inLink = false,
): void {
  const doc = opts.doc ?? document;
  let i = 0;
  let buf = '';

  const flush = () => {
    if (!buf) return;
    parent.appendChild(doc.createTextNode(buf));
    buf = '';
  };

  while (i < text.length) {
    const ch = text[i]!;

    // 1. Backslash escape
    if (ch === '\\' && i + 1 < text.length && /[\\`*_{}[\]()#+\-.!~|=<>]/.test(text[i + 1]!)) {
      buf += text[i + 1]!;
      i += 2;
      continue;
    }

    // 2. Inline code (`code` or ``code``)
    if (ch === '`') {
      let ticks = 0;
      while (text[i + ticks] === '`') ticks++;
      const delim = '`'.repeat(ticks);
      const close = text.indexOf(delim, i + ticks);
      if (close >= 0) {
        flush();
        let code = text.slice(i + ticks, close);
        if (code.length >= 2 && code.startsWith(' ') && code.endsWith(' ') && code.trim().length > 0) {
          code = code.slice(1, -1);
        }
        parent.appendChild(makeEl(doc, 'code', 'md-inline-code', code));
        i = close + ticks;
        continue;
      }
    }

    // 3. Vault embed ![[target|alt]]
    if (ch === '!' && text.startsWith('![[', i)) {
      const close = text.indexOf(']]', i + 3);
      if (close > i + 3) {
        const inner = text.slice(i + 3, close);
        const parsed = parseWikilinkInner(inner);
        flush();
        if (IMAGE_EXT_RE.test(parsed.target)) {
          const explicitAlt = inner.includes('|') ? inner.slice(inner.indexOf('|') + 1).trim() : '';
          attachVaultImage(doc, parent, parsed.target, explicitAlt, opts);
        } else {
          const btn = makeEl(doc, 'button', 'md-wikilink', parsed.display);
          btn.setAttribute('type', 'button');
          btn.setAttribute('data-wikilink', parsed.target);
          if (parsed.heading) btn.setAttribute('data-heading', parsed.heading);
          btn.addEventListener('click', () => opts.onOpenWikilink?.(parsed.target, parsed.heading));
          parent.appendChild(btn);
        }
        i = close + 2;
        continue;
      }
    }

    // 4. Standard image ![alt](src)
    if (ch === '!' && text[i + 1] === '[') {
      const closeBracket = findClosing(text, i + 2, ']');
      if (closeBracket >= 0 && text[closeBracket + 1] === '(') {
        const closeParen = findClosing(text, closeBracket + 2, ')');
        if (closeParen >= 0) {
          const alt = text.slice(i + 2, closeBracket).trim();
          const rawSrc = text.slice(closeBracket + 2, closeParen).trim().replace(/^<|>$/g, '');
          const srcToken = rawSrc.split(/\s+/)[0] ?? '';
          flush();
          if (srcToken && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(srcToken)) {
            attachVaultImage(doc, parent, srcToken, alt, opts);
          } else {
            const safeUrl = sanitizeHref(srcToken);
            if (safeUrl && !inLink) {
              const a = makeEl(doc, 'a', 'md-link', alt || safeUrl);
              a.setAttribute('href', safeUrl);
              a.setAttribute('target', '_blank');
              a.setAttribute('rel', 'noopener noreferrer');
              parent.appendChild(a);
            } else {
              parent.appendChild(doc.createTextNode(alt || ''));
            }
          }
          i = closeParen + 1;
          continue;
        }
      }
    }

    // 5. Clickable [[wikilink]]
    if (ch === '[' && text[i + 1] === '[') {
      const close = text.indexOf(']]', i + 2);
      if (close > i + 2) {
        const inner = text.slice(i + 2, close);
        if (!inner.includes('\n')) {
          const parsed = parseWikilinkInner(inner);
          flush();
          const btn = makeEl(doc, 'button', 'md-wikilink', parsed.display);
          btn.setAttribute('type', 'button');
          btn.setAttribute('data-wikilink', parsed.target);
          if (parsed.heading) btn.setAttribute('data-heading', parsed.heading);
          btn.addEventListener('click', () => opts.onOpenWikilink?.(parsed.target, parsed.heading));
          parent.appendChild(btn);
          i = close + 2;
          continue;
        }
      }
    }

    // 6. Standard link [label](url)
    if (ch === '[' && !inLink) {
      const closeBracket = findClosing(text, i + 1, ']');
      if (closeBracket > i + 1 && text[closeBracket + 1] === '(') {
        const closeParen = findClosing(text, closeBracket + 2, ')');
        if (closeParen >= 0) {
          const label = text.slice(i + 1, closeBracket);
          const rawUrl = text.slice(closeBracket + 2, closeParen).trim().replace(/^<|>$/g, '');
          const urlToken = rawUrl.split(/\s+/)[0] ?? '';
          const safe = sanitizeHref(urlToken);
          flush();
          if (safe) {
            const a = makeEl(doc, 'a', 'md-link');
            a.setAttribute('href', safe);
            a.setAttribute('target', '_blank');
            a.setAttribute('rel', 'noopener noreferrer');
            renderInline(label, a, opts, true);
            parent.appendChild(a);
          } else {
            // Unsafe scheme (e.g. javascript:, data:) is downgraded to inert plain text.
            renderInline(label, parent, opts, true);
          }
          i = closeParen + 1;
          continue;
        }
      }
    }

    // 7. Bold + Italic (***text*** or ___text___)
    if ((text.startsWith('***', i) || (text.startsWith('___', i) && !isWordChar(text[i - 1]))) && text[i + 3] !== ' ') {
      const marker = text.slice(i, i + 3);
      const close = findClosing(text, i + 3, marker);
      if (close > i + 3 && text[close - 1] !== ' ' && (marker !== '___' || !isWordChar(text[close + 3]))) {
        flush();
        const strong = makeEl(doc, 'strong');
        const em = makeEl(doc, 'em');
        renderInline(text.slice(i + 3, close), em, opts, inLink);
        strong.appendChild(em);
        parent.appendChild(strong);
        i = close + 3;
        continue;
      }
    }

    // 8. Bold (**text** or __text__)
    if ((text.startsWith('**', i) || (text.startsWith('__', i) && !isWordChar(text[i - 1]))) && text[i + 2] !== ' ') {
      const marker = text.slice(i, i + 2);
      const close = findClosing(text, i + 2, marker);
      if (close > i + 2 && text[close - 1] !== ' ' && (marker !== '__' || !isWordChar(text[close + 2]))) {
        flush();
        const strong = makeEl(doc, 'strong');
        renderInline(text.slice(i + 2, close), strong, opts, inLink);
        parent.appendChild(strong);
        i = close + 2;
        continue;
      }
    }

    // 9. Strikethrough (~~text~~)
    if (text.startsWith('~~', i) && text[i + 2] !== ' ') {
      const close = findClosing(text, i + 2, '~~');
      if (close > i + 2 && text[close - 1] !== ' ') {
        flush();
        const del = makeEl(doc, 'del');
        renderInline(text.slice(i + 2, close), del, opts, inLink);
        parent.appendChild(del);
        i = close + 2;
        continue;
      }
    }

    // 10. Highlight (==text==)
    if (text.startsWith('==', i) && text[i + 2] !== ' ') {
      const close = findClosing(text, i + 2, '==');
      if (close > i + 2 && text[close - 1] !== ' ') {
        flush();
        const mark = makeEl(doc, 'mark', 'md-mark');
        renderInline(text.slice(i + 2, close), mark, opts, inLink);
        parent.appendChild(mark);
        i = close + 2;
        continue;
      }
    }

    // 11. Italic (*text* or _text_)
    if ((ch === '*' || (ch === '_' && !isWordChar(text[i - 1]))) && text[i + 1] !== ch && text[i + 1] !== ' ') {
      const close = findClosing(text, i + 1, ch);
      if (close > i + 1 && text[close - 1] !== ' ' && (ch !== '_' || !isWordChar(text[close + 1]))) {
        flush();
        const em = makeEl(doc, 'em');
        renderInline(text.slice(i + 1, close), em, opts, inLink);
        parent.appendChild(em);
        i = close + 1;
        continue;
      }
    }

    // 12. #tag chip (at start or preceded by whitespace / opening punctuation)
    if (ch === '#' && (i === 0 || /[\s([{]/.test(text[i - 1]!))) {
      const m = /^#([A-Za-z][A-Za-z0-9_/-]{0,63})/.exec(text.slice(i));
      if (m) {
        flush();
        const tag = m[1]!;
        const chip = makeEl(doc, 'button', 'md-tag', `#${tag}`);
        chip.setAttribute('type', 'button');
        chip.setAttribute('data-tag', tag);
        chip.addEventListener('click', () => opts.onTagClick?.(tag));
        parent.appendChild(chip);
        i += m[0].length;
        continue;
      }
    }

    // 13. Auto-linked bare http(s):// URL
    if (!inLink && (text.startsWith('https://', i) || text.startsWith('http://', i)) && (i === 0 || /[\s([{]/.test(text[i - 1]!))) {
      const m = /^https?:\/\/[^\s<>()]+/.exec(text.slice(i));
      if (m) {
        let rawUrl = m[0];
        while (/[.,;:!?'"\])]/.test(rawUrl[rawUrl.length - 1] ?? '')) {
          rawUrl = rawUrl.slice(0, -1);
        }
        const safe = sanitizeHref(rawUrl);
        if (safe) {
          flush();
          const a = makeEl(doc, 'a', 'md-link', rawUrl);
          a.setAttribute('href', safe);
          a.setAttribute('target', '_blank');
          a.setAttribute('rel', 'noopener noreferrer');
          parent.appendChild(a);
          i += rawUrl.length;
          continue;
        }
      }
    }

    buf += ch;
    i++;
  }

  flush();
}

const FENCE_RE = /^(\s*)(`{3,}|~{3,})\s*([^\s`]*)\s*$/;
const HEADING_RE = /^(#{1,6})\s+(.+?)\s*#*$/;
const HR_RE = /^\s*(?:[-*_]\s*){3,}$/;
const QUOTE_RE = /^\s*>\s?(.*)$/;
const TASK_RE = /^(\s*)(?:[-*+]|\d+[.)])\s+\[([ xX])\](?:\s+(.*))?$/;
const UL_RE = /^(\s*)[-*+]\s+(.*)$/;
const OL_RE = /^(\s*)(\d+)[.)]\s+(.*)$/;
const TABLE_SEP_RE = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|?\s*$/;

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
  const cells: string[] = [];
  let cur = '';
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === '\\' && trimmed[i + 1] === '|') {
      cur += '|';
      i++;
      continue;
    }
    if (trimmed[i] === '|') {
      cells.push(cur.trim());
      cur = '';
      continue;
    }
    cur += trimmed[i]!;
  }
  cells.push(cur.trim());
  return cells;
}

function parseTableAlignments(sepLine: string): ('left' | 'center' | 'right' | '')[] {
  return splitTableRow(sepLine).map((cell) => {
    const left = cell.startsWith(':');
    const right = cell.endsWith(':');
    if (left && right) return 'center';
    if (right) return 'right';
    if (left) return 'left';
    return '';
  });
}

function isTableStart(lines: string[], idx: number): boolean {
  if (idx + 1 >= lines.length) return false;
  const header = lines[idx]!;
  const sep = lines[idx + 1]!;
  if (!header.includes('|') || !sep.includes('|') && !sep.includes('-')) return false;
  if (!TABLE_SEP_RE.test(sep)) return false;
  return splitTableRow(header).length > 0 && splitTableRow(sep).length > 0;
}

function isBlockStart(lines: string[], idx: number): boolean {
  const line = lines[idx]!;
  return (
    FENCE_RE.test(line) ||
    HEADING_RE.test(line) ||
    HR_RE.test(line) ||
    QUOTE_RE.test(line) ||
    TASK_RE.test(line) ||
    UL_RE.test(line) ||
    OL_RE.test(line) ||
    isTableStart(lines, idx)
  );
}

function renderBlocks(
  lines: string[],
  lineOffset: number,
  container: HTMLElement,
  opts: RenderMarkdownOptions,
): void {
  const doc = opts.doc ?? document;
  let i = 0;

  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.trim()) {
      i++;
      continue;
    }

    // 1. Fenced code block
    const fence = FENCE_RE.exec(line);
    if (fence) {
      const markerChar = fence[2]![0]!;
      const markerLen = fence[2]!.length;
      const lang = fence[3]!.trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length) {
        const closeLine = lines[i]!;
        const trimmed = closeLine.trim();
        if (trimmed.length >= markerLen && [...trimmed].every((c) => c === markerChar)) {
          i++;
          break;
        }
        codeLines.push(closeLine);
        i++;
      }
      const box = makeEl(doc, 'div', 'md-codeblock');
      if (lang) box.appendChild(makeEl(doc, 'div', 'md-code-lang', lang));
      const pre = makeEl(doc, 'pre');
      const code = makeEl(doc, 'code', undefined, codeLines.join('\n'));
      pre.appendChild(code);
      box.appendChild(pre);
      container.appendChild(box);
      continue;
    }

    // 2. Headings (# to ######)
    const heading = HEADING_RE.exec(line);
    if (heading) {
      const level = Math.min(6, Math.max(1, heading[1]!.length)) as 1 | 2 | 3 | 4 | 5 | 6;
      const h = makeEl(doc, `h${level}`);
      renderInline(heading[2]!.trim(), h, opts);
      container.appendChild(h);
      i++;
      continue;
    }

    // 3. Horizontal rule
    if (HR_RE.test(line)) {
      container.appendChild(makeEl(doc, 'hr', 'md-hr'));
      i++;
      continue;
    }

    // 4. Blockquote & Callouts (> [!note] Title)
    if (QUOTE_RE.test(line)) {
      const quoteStart = i;
      const quoteLines: string[] = [];
      while (i < lines.length) {
        const qm = QUOTE_RE.exec(lines[i]!);
        if (!qm) break;
        quoteLines.push(qm[1]!);
        i++;
      }
      const callout = /^\[!([A-Za-z][A-Za-z0-9_-]*)\]([+-])?(?:\s+(.*))?$/.exec((quoteLines[0] ?? '').trim());
      if (callout) {
        const rawKind = callout[1]!.toLowerCase();
        const kind = rawKind.replace(/[^a-z0-9_-]/g, '') || 'note';
        const title = (callout[3] ?? '').trim() || CALLOUT_LABELS[kind] || `${kind[0]!.toUpperCase()}${kind.slice(1)}`;
        const aside = makeEl(doc, 'aside', `md-callout md-callout-${kind}`);
        aside.setAttribute('data-callout', kind);
        aside.appendChild(makeEl(doc, 'div', 'md-callout-title', title));
        const body = makeEl(doc, 'div', 'md-callout-body');
        renderBlocks(quoteLines.slice(1), lineOffset + quoteStart + 1, body, opts);
        if (body.childNodes.length) aside.appendChild(body);
        container.appendChild(aside);
      } else {
        const bq = makeEl(doc, 'blockquote', 'md-quote');
        renderBlocks(quoteLines, lineOffset + quoteStart, bq, opts);
        container.appendChild(bq);
      }
      continue;
    }

    // 5. Markdown pipe table
    if (isTableStart(lines, i)) {
      const headers = splitTableRow(lines[i]!);
      const aligns = parseTableAlignments(lines[i + 1]!);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i]!.trim() && lines[i]!.includes('|')) {
        rows.push(splitTableRow(lines[i]!));
        i++;
      }
      const wrap = makeEl(doc, 'div', 'md-table-wrap');
      const table = makeEl(doc, 'table', 'md-table');
      const thead = makeEl(doc, 'thead');
      const hr = makeEl(doc, 'tr');
      headers.forEach((cell, idx) => {
        const th = makeEl(doc, 'th');
        if (aligns[idx]) th.style.textAlign = aligns[idx]!;
        renderInline(cell, th, opts);
        hr.appendChild(th);
      });
      thead.appendChild(hr);
      table.appendChild(thead);

      if (rows.length) {
        const tbody = makeEl(doc, 'tbody');
        for (const row of rows) {
          const tr = makeEl(doc, 'tr');
          const cols = Math.max(headers.length, row.length);
          for (let c = 0; c < cols; c++) {
            const td = makeEl(doc, 'td');
            if (aligns[c]) td.style.textAlign = aligns[c]!;
            renderInline(row[c] ?? '', td, opts);
            tr.appendChild(td);
          }
          tbody.appendChild(tr);
        }
        table.appendChild(tbody);
      }
      wrap.appendChild(table);
      container.appendChild(wrap);
      continue;
    }

    // 6. Task checklist (- [ ] / - [x])
    if (TASK_RE.test(line)) {
      const ul = makeEl(doc, 'ul', 'md-checklist');
      while (i < lines.length) {
        const tm = TASK_RE.exec(lines[i]!);
        if (!tm) break;
        const indent = Math.min(3, Math.floor((tm[1]!.replace(/\t/g, '  ').length) / 2));
        const checked = tm[2]!.toLowerCase() === 'x';
        const rawText = (tm[3] ?? '').trim();
        const fileLine = lineOffset + i;

        const li = makeEl(doc, 'li', indent > 0 ? `md-check-item md-indent-${indent}` : 'md-check-item');
        const btn = makeEl(doc, 'button', checked ? 'md-check-box checked' : 'md-check-box');
        btn.setAttribute('type', 'button');
        btn.setAttribute('role', 'checkbox');
        btn.setAttribute('aria-checked', String(checked));
        btn.setAttribute('aria-label', checked ? `Mark ${rawText || 'task'} incomplete` : `Mark ${rawText || 'task'} complete`);
        btn.setAttribute('data-task-line', String(fileLine));
        if (opts.readOnly) {
          btn.setAttribute('disabled', 'true');
        } else if (opts.onToggleTask) {
          btn.addEventListener('click', () => {
            opts.onToggleTask!({ line: fileLine, text: rawText, done: !checked });
          });
        }
        if (checked) btn.appendChild(makeCheckSvg(doc));

        const labelSpan = makeEl(doc, 'span', checked ? 'md-check-text done' : 'md-check-text');
        renderInline(rawText, labelSpan, opts);

        li.appendChild(btn);
        li.appendChild(labelSpan);
        ul.appendChild(li);
        i++;
      }
      container.appendChild(ul);
      continue;
    }

    // 7. Unordered bullet list
    if (UL_RE.test(line)) {
      const ul = makeEl(doc, 'ul', 'md-list');
      while (i < lines.length) {
        if (TASK_RE.test(lines[i]!)) break;
        const um = UL_RE.exec(lines[i]!);
        if (!um) break;
        const indent = Math.min(3, Math.floor((um[1]!.replace(/\t/g, '  ').length) / 2));
        const li = makeEl(doc, 'li', indent > 0 ? `md-indent-${indent}` : undefined);
        renderInline(um[2]!, li, opts);
        ul.appendChild(li);
        i++;
      }
      container.appendChild(ul);
      continue;
    }

    // 8. Ordered numbered list
    if (OL_RE.test(line)) {
      const first = OL_RE.exec(line)!;
      const startNum = Number(first[2]);
      const ol = makeEl(doc, 'ol', 'md-list');
      if (startNum > 1) ol.setAttribute('start', String(startNum));
      while (i < lines.length) {
        if (TASK_RE.test(lines[i]!)) break;
        const om = OL_RE.exec(lines[i]!);
        if (!om) break;
        const indent = Math.min(3, Math.floor((om[1]!.replace(/\t/g, '  ').length) / 2));
        const li = makeEl(doc, 'li', indent > 0 ? `md-indent-${indent}` : undefined);
        renderInline(om[3]!, li, opts);
        ol.appendChild(li);
        i++;
      }
      container.appendChild(ol);
      continue;
    }

    // 9. Paragraph (collect consecutive plain lines)
    const paraLines: string[] = [line];
    i++;
    while (i < lines.length && lines[i]!.trim() && !isBlockStart(lines, i)) {
      paraLines.push(lines[i]!);
      i++;
    }
    const p = makeEl(doc, 'p');
    paraLines.forEach((pLine, idx) => {
      if (idx > 0) p.appendChild(makeEl(doc, 'br'));
      renderInline(pLine, p, opts);
    });
    container.appendChild(p);
  }
}

/** Renders Markdown safely into a detached DOM container (zero innerHTML, full GFM + Ironleaf wikilinks/tags/callouts/checklists). */
export function renderMarkdown(md: string, opts: RenderMarkdownOptions = {}): HTMLElement {
  const doc = opts.doc ?? document;
  const wrap = makeEl(doc, 'div', opts.compact ? 'md-body md-compact' : 'md-body');
  const { body, frontmatterLines } = opts.preserveFrontmatter
    ? { body: md, frontmatterLines: 0 }
    : splitFrontmatter(md);
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  renderBlocks(lines, frontmatterLines, wrap, opts);
  if (!wrap.childNodes.length && !opts.compact) {
    wrap.appendChild(makeEl(doc, 'p', 'muted', 'This note is empty.'));
  }
  return wrap;
}
