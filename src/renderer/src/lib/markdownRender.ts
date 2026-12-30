// Notes as pages (Reading mode, previews, embeds, chat answers): Markdown with [[links]] and ![[embeds]], callouts,
// ==highlights== (and our coloured <mark class="nv-green"> ones), %%comments%% (hidden), maths, footnotes, tick-boxes,
// #tags and Mermaid diagrams. Raw HTML in the note is never run (markdown-it reads it as text; only our own coloured
// highlight tags and the looks in shared/text-style.ts are read, as exactly those), so the output is safe to put in the page.

import katex from 'katex';
import { matchesHeading, blockOf, lineBlockId, withoutBlockId } from '../../../shared/blocks';
import { columnBlockAt, openColumns } from '../../../shared/page-columns';
import createMarkdownIt, { type MarkdownIt, type StateBlock, type StateCore, type StateInline, type Token } from 'markdown-it';
import footnote from 'markdown-it-footnote';
import { isBoxDone } from '../../../shared/finished';
import { openFree, type Read } from '../../../shared/free-page';
import { frontMatterRange } from '../../../shared/frontmatter';
import { isNotATag, maskCode, parseWikilink, partWords, TASK_ITEM } from '../../../shared/markdown';
import { codeClass } from '../../../shared/code-said';
import { dueChipTone, marksIn, taskChips } from '../../../shared/note-task';
import { CALLOUT_TYPES, calloutKind } from './callouts';
import { isDrawnFile } from './drawnFile';
import { COLOUR_CLOSE, COLOUR_OPEN } from './highlights';
import { lookAttrs } from './look';
import { contentsOf, isContents, isPageBreak, MOST_CONTENTS, type Contents } from '../../../shared/page-parts';
import { smallAt, styleAt } from '../../../shared/text-style';
import { fileUrl, isAudio, isImage, isPdf, isVideo, resolveAny, resolveFile } from './resolve';
import { BLOCKED_REMOTE_FILE, isRemoteFileSource } from '../../../shared/remote-file';
import { cellSays, plainText } from '../../../shared/plain-text';
import { inCards, leastRoom, longColumns, roomStep, SHORT_CELL } from '../../../shared/table-room';
import { BESIDE_WIDTH, isBeside, readPicture, type PictureLook } from '../../../shared/picture';
import { cellParts, isTableNote, readTableNote } from '../../../shared/table-edit';
import { isViewPath } from '../../../shared/views';
import { dayWords } from '../desk/words';
import { pdfPageBox, pdfPageOf } from '../parts/pen/read';
import { numberBefore, readNote } from '../../../shared/sums';
import { PART_FENCES, partWordRules } from '../parts/read';

export type RenderEnv = {
  /** The note being shown (for links relative to it). */
  from?: string;
  /** Tick-boxes can be clicked (Reading mode of the note itself, not previews). */
  interactive?: boolean;
  /** The note itself, on screen and not on paper: what a part makes of it may come alive (parts/). */
  live?: boolean;
  /** The note's properties shown as the text they are (Settings › Writing › Properties in notes: As text). */
  propertiesAsText?: boolean;
  /** The day due spans read against (tests pin it; the window reads now). */
  now?: Date;
  /** False for words the AI wrote: a web picture becomes a link to open, never fetched as the answer shows (an address
   *  in it could carry what the answer read to someone else's server). Notes keep drawing them. */
  remoteImages?: boolean;
  /** A page laid out freely (free-page.ts), shown as it is laid out. Without it, its boxes are read one under the other. */
  free?: boolean;
};

/**
 * Settings › Writing › Show single line breaks: off by default (strict), lines join until a blank line, as Markdown does;
 * on, one Enter starts a new line in Reading too, as it does in the editor.
 */
let breaks = true;
export function setLineBreaks(on: boolean): void {
  if (on === breaks) return;
  breaks = on;
  renderer = null;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// The kinds and how a callout's first line is read live in callouts.ts (the editor and the tests use them too).
export { CALLOUT_TYPES, calloutKind };

// Small inline drawings of our own icons for callout titles (the same paths as Icon.tsx draws).
const ICON_PATHS: Record<string, string> = {
  pencil: 'M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3',
  outline: 'M9 6h11M11 12h9M11 18h9M4 6h1.5M6 12h1.5M6 18h1.5',
  info: 'M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17zM12 11v5.5M12 8h.01',
  task: 'M5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4zM8 12.2l2.8 2.8 5.2-6',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  help: 'M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17zM9.6 9.6a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1.1.8-1.1 1.5v.6M12 17h.01',
  warning: 'M12 3.5 21.5 20h-19zM12 10v5M12 17.5h.01',
  close: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.5M4.5 12h.5M4.5 18h.5',
  quote: 'M6 10.5h4V16H5v-4a6 6 0 0 1 3-5.2M15 10.5h4V16h-5v-4a6 6 0 0 1 3-5.2',
  chevron: 'M9 6l6 6-6 6',
  copy: 'M9.5 8h9A1.5 1.5 0 0 1 20 9.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 8 18.5v-9A1.5 1.5 0 0 1 9.5 8zM5 16V5.5A1.5 1.5 0 0 1 6.5 4H16',
};

export function iconSvg(name: string, size = 16): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON_PATHS[name] ?? ICON_PATHS.pencil}"/></svg>`;
}

/** Comments (%%…%%) and the properties block become blank lines, so every line keeps its number. */
/** In a table's row, the bar in [[note|name]] is the link's, not the end of its cell. */
function barsInLinks(text: string): string {
  if (!/^[ \t]*\|.*\[\[[^\]\n]*\|/m.test(text)) return text;
  let out = '';
  let last = 0;
  for (const m of maskCode(text).matchAll(/^[ \t]*\|.*$/gm)) {
    const end = m.index + m[0].length;
    out += text.slice(last, m.index) + text.slice(m.index, end).replace(/\[\[[^\]\n]*\]\]/g, (link) => link.replace(/(?<!\\)\|/g, '\\|'));
    last = end;
  }
  return out + text.slice(last);
}

function prepare(source: string, propertiesAsText = false): string {
  let text = barsInLinks(source);
  const fm = frontMatterRange(text);
  // The properties: left out (they show above the note), or as a block of their text (same lines, so places still match).
  if (fm && propertiesAsText) {
    const lines = text.slice(0, fm.to).replace(/\r?\n$/, '').split(/\r?\n/);
    lines[0] = '```yaml';
    lines[lines.length - 1] = '```';
    text = lines.join('\n') + '\n' + text.slice(fm.to);
  } else if (fm) text = text.slice(0, fm.to).replace(/[^\n]/g, '') + text.slice(fm.to);
  const masked = maskCode(text);
  let out = '';
  let last = 0;
  // HTML comments (<!-- … -->) are notes to the writer, hidden as %%…%% are (3.1, 9 Dec 2026: a roll-up's
  // "keeps the part below up to date" read as raw text at the top of Reading and previews). The page columns'
  // own markers stay, for their rule.
  for (const m of masked.matchAll(/%%[\s\S]*?%%|<!--(?![ \t]*(?:(?:\/[ \t]*|end[ \t]+)?(?:columns?|tabs?)\b|table:))[\s\S]*?-->/gi)) {
    const start = m.index ?? 0;
    // A working number's own comment goes on to its rule (parts/sums/read.ts).
    if (m[0].length < 324 && m[0][0] === '<' && readNote(m[0].slice(4, -3)) && numberBefore(masked.slice(Math.max(0, start - 80), start), Math.min(80, start))) continue;
    out += text.slice(last, start) + m[0].replace(/[^\n]/g, '');
    last = start + m[0].length;
  }
  return hideBlockIds(out + text.slice(last));
}

/** Block ids (" ^id" at a line's end, or alone on a line; V12, 28 Oct 2026) are the place a link points at, not words to
 *  read: left out of the reading view, every line kept. */
function hideBlockIds(text: string): string {
  if (!text.includes('^')) return text;
  const masked = maskCode(text).split('\n');
  return text
    .split('\n')
    .map((l, i) => (l.includes('^') && lineBlockId(masked[i] ?? '') ? withoutBlockId(l) : l))
    .join('\n');
}

function wikilinkRule(state: StateInline, silent: boolean): boolean {
  const src = state.src;
  let pos = state.pos;
  let embed = false;
  if (src.charCodeAt(pos) === 0x21 && src.charCodeAt(pos + 1) === 0x5b && src.charCodeAt(pos + 2) === 0x5b) {
    embed = true;
    pos++;
  } else if (src.charCodeAt(pos) !== 0x5b || src.charCodeAt(pos + 1) !== 0x5b) return false;
  const close = src.indexOf(']]', pos + 2);
  if (close < 0 || close > state.posMax) return false;
  const inner = src.slice(pos + 2, close);
  if (!inner.trim() || /[[\]\n]/.test(inner)) return false;
  if (!silent) {
    const token = state.push(embed ? 'nv_embed' : 'nv_wikilink', '', 0);
    token.meta = parseWikilink(inner) as unknown as Record<string, unknown>;
    token.content = inner;
  }
  state.pos = close + 2;
  return true;
}

function highlightRule(state: StateInline, silent: boolean): boolean {
  const src = state.src;
  const start = state.pos;
  if (src.charCodeAt(start) !== 0x3d || src.charCodeAt(start + 1) !== 0x3d || src.charCodeAt(start + 2) === 0x3d) return false;
  const end = src.indexOf('==', start + 2);
  if (end < 0 || end > state.posMax || end === start + 2 || /\s/.test(src[start + 2]) || /\s/.test(src[end - 1])) return false;
  if (!silent) {
    state.push('mark_open', 'mark', 1);
    const max = state.posMax;
    state.pos = start + 2;
    state.posMax = end;
    state.md.inline.tokenize(state);
    state.posMax = max;
    state.push('mark_close', 'mark', -1);
  }
  state.pos = end + 2;
  return true;
}

/** <mark class="nv-green">words</mark>: a highlight in one of our six colours (lib/highlights.ts); nothing else in angle
 *  brackets is read. */
function colourMarkRule(state: StateInline, silent: boolean): boolean {
  const src = state.src;
  const start = state.pos;
  if (src.charCodeAt(start) !== 0x3c) return false;
  const open = COLOUR_OPEN.exec(src.slice(start, Math.min(state.posMax, start + 32)));
  if (!open) return false;
  const from = start + open[0].length;
  const end = src.indexOf(COLOUR_CLOSE, from);
  if (end < 0 || end + COLOUR_CLOSE.length > state.posMax || end === from) return false;
  if (!silent) {
    const token = state.push('mark_open', 'mark', 1);
    token.attrSet('class', `nv-${open[1]}`);
    const max = state.posMax;
    state.pos = from;
    state.posMax = end;
    state.md.inline.tokenize(state);
    state.posMax = max;
    state.push('mark_close', 'mark', -1);
  }
  state.pos = end + COLOUR_CLOSE.length;
  return true;
}

/** The looks Markdown has no mark for (src/shared/text-style.ts), underlined words, and keys, raised, lowered and small
 *  words: read as exactly those tags. Any other stays the text it is. */
function lookRule(state: StateInline, silent: boolean): boolean {
  const src = state.src;
  const start = state.pos;
  if (src.charCodeAt(start) !== 0x3c) return false;
  // A new line inside a table's cell.
  const br = /^<br\s*\/?>/i.exec(src.slice(start, start + 8));
  if (br) {
    if (!silent) state.push('hardbreak', 'br', 0);
    state.pos += br[0].length;
    return true;
  }
  const found = styleAt(src, start, state.posMax);
  const small = found ? null : smallAt(src, start, state.posMax);
  const at = found ?? (small && small.tag !== 'mark' && !small.fill ? small : null);
  if (!at) return false;
  const tag = small ? small.tag : found!.style.under ? 'u' : 'span';
  if (!silent) {
    const token = state.push('nv_look_open', tag, 1);
    if (found && tag === 'span') {
      const look = lookAttrs(found.style);
      token.attrSet('class', `nv-look${look.class ? ` ${look.class}` : ''}${found.style.align || found.style.lead ? ' is-line' : ''}`);
      if (look.style) token.attrSet('style', look.style);
    }
    const max = state.posMax;
    state.pos = at.innerFrom;
    state.posMax = at.innerTo;
    if (at.innerTo > at.innerFrom) state.md.inline.tokenize(state);
    state.posMax = max;
    state.push('nv_look_close', tag, -1);
  }
  state.pos = at.to;
  return true;
}

function inlineMathRule(state: StateInline, silent: boolean): boolean {
  const src = state.src;
  const start = state.pos;
  if (src.charCodeAt(start) !== 0x24 || src.charCodeAt(start + 1) === 0x24) return false;
  const first = src[start + 1];
  if (!first || /\s/.test(first)) return false;
  for (let i = start + 1; i < state.posMax; i++) {
    const c = src[i];
    if (c === '\\') {
      i++;
      continue;
    }
    if (c === '\n') return false;
    if (c !== '$') continue;
    if (/\s/.test(src[i - 1]) || /\d/.test(src[i + 1] ?? '')) continue;
    if (!silent) {
      const token = state.push('nv_math_inline', 'span', 0);
      token.content = src.slice(start + 1, i);
    }
    state.pos = i + 1;
    return true;
  }
  return false;
}

function tagRule(state: StateInline, silent: boolean): boolean {
  const src = state.src;
  const start = state.pos;
  if (src.charCodeAt(start) !== 0x23) return false;
  if (start > 0 && !/[\s(]/.test(src[start - 1])) return false;
  const m = /^[\p{L}\p{N}_/-]+/u.exec(src.slice(start + 1, state.posMax));
  if (!m || /^[\d/-]+$/.test(m[0]) || isNotATag(m[0])) return false;
  if (!silent) {
    const token = state.push('nv_tag', 'a', 0);
    token.content = m[0];
  }
  state.pos = start + 1 + m[0].length;
  return true;
}

function mathBlockRule(state: StateBlock, startLine: number, endLine: number, silent: boolean): boolean {
  const start = state.bMarks[startLine] + state.tShift[startLine];
  const max = state.eMarks[startLine];
  const first = state.src.slice(start, max);
  if (!first.startsWith('$$')) return false;
  if (silent) return true;
  let content = '';
  let line = startLine;
  const rest = first.slice(2);
  if (rest.trimEnd().endsWith('$$') && rest.trim().length > 2) {
    content = rest.trimEnd().slice(0, -2);
  } else {
    const parts = [rest];
    for (line = startLine + 1; line < endLine; line++) {
      const text = state.src.slice(state.bMarks[line] + state.tShift[line], state.eMarks[line]);
      if (text.trimEnd().endsWith('$$')) {
        parts.push(text.trimEnd().slice(0, -2));
        break;
      }
      parts.push(text);
    }
    content = parts.join('\n');
  }
  state.line = Math.min(line, endLine - 1) + 1;
  const token = state.push('nv_math_block', 'div', 0);
  token.content = content;
  token.map = [startLine, state.line];
  return true;
}

/** Callouts: a quote that starts with [!kind] becomes a titled box (folded when written [!kind]-). */
function calloutRule(state: StateCore): void {
  const tokens = state.tokens;
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type !== 'blockquote_open') continue;
    const inline = tokens[i + 2];
    if (tokens[i + 1]?.type !== 'paragraph_open' || inline?.type !== 'inline') continue;
    const m = /^\[!([\w-]+)\]([+-]?)[ \t]*(.*)$/m.exec(inline.content.split('\n')[0]);
    if (!m || inline.content.indexOf(m[0]) !== 0) continue;
    const kind = calloutKind(m[1]);
    const fold = m[2];
    const title = m[3].trim() || kind.label;
    const open = tokens[i];
    open.tag = 'div';
    open.attrSet('class', `callout callout-${kind.type}${fold === '-' ? ' is-collapsed' : ''}${fold ? ' is-foldable' : ''}`);
    open.attrSet('data-callout', m[1].toLowerCase());
    // The matching close becomes a div too.
    let depth = 0;
    for (let j = i; j < tokens.length; j++) {
      if (tokens[j].type === 'blockquote_open') depth++;
      if (tokens[j].type === 'blockquote_close' && --depth === 0) {
        tokens[j].tag = 'div';
        const end = new state.Token('nv_callout_body_close', 'div', -1);
        tokens.splice(j, 0, end);
        break;
      }
    }
    const rest = inline.content.split('\n').slice(1).join('\n');
    const titleToken = new state.Token('nv_callout_title', 'div', 0);
    titleToken.content = title;
    titleToken.meta = { icon: kind.icon, fold };
    const bodyOpen = new state.Token('nv_callout_body_open', 'div', 1);
    if (rest.trim()) {
      inline.content = rest;
      inline.children = [];
      state.md.inline.parse(rest, state.md, state.env, inline.children);
      tokens.splice(i + 1, 0, titleToken, bodyOpen);
    } else {
      // Only a title: its paragraph goes.
      tokens.splice(i + 1, 3, titleToken, bodyOpen);
    }
  }
}

/** Tick-boxes: list items that start with [ ] or [x]. A task's due day reads as the same chip words Live shows
 *  (10.0 third round F9, one reader for both modes): the written span becomes a reading-due span, the written
 *  words kept on hover. */
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
/** A table's cell that holds a day alone, said: "13 Mar 2027". */
export const sayCell = (cell: string): string => (ISO_DAY.test(cell.trim()) ? dayWords(cell.trim()) : cell);

/** A picture with a side or a caption of its own; any other is the picture alone, as it always was. */
function pictureHtml(img: string, look: PictureLook, row: boolean): string {
  if (!look.place && !look.caption && !row) return img;
  const wide = look.width && !row && !isBeside(look.place) ? ` style="width:${look.width}px"` : '';
  return `<span class="nv-pic" data-place="${look.place ?? ''}"${wide}><span class="nv-pic-frame">${img}</span>${look.caption ? `<span class="nv-pic-say">${esc(look.words)}</span>` : ''}</span>`;
}
/** Two or more pictures alone on a line stand side by side; one beside words makes room for them. */
function pictureRule(state: StateCore): void {
  state.tokens.forEach((t, i) => {
    const p = state.tokens[i - 1];
    if (t.type !== 'inline' || p?.type !== 'paragraph_open' || !t.children?.some((c) => c.type === 'image' || c.type === 'nv_embed')) return;
    const lookOf = (c: (typeof state.tokens)[number]): PictureLook | null => {
      const file = c.type === 'image' ? '' : c.type === 'nv_embed' ? resolveFile(String(c.meta?.target ?? ''), (state.env as RenderEnv)?.from) : null;
      return file === null || (file && !isImage(file)) ? null : readPicture(c.type === 'image' ? c.content : String(c.meta?.alias ?? ''));
    };
    const pics = t.children.filter((c) => lookOf(c));
    if (pics.length > 1 && t.children.every((c) => pics.includes(c) || (c.type === 'text' && !c.content.trim()))) {
      p.attrJoin('class', 'nv-pics');
      for (const c of pics) c.meta = { ...c.meta, row: true };
      return;
    }
    const look = pics.map((c) => lookOf(c)!).find((l) => isBeside(l.place));
    if (!look) return;
    p.attrJoin('class', look.place === 'beside-right' ? 'nv-beside is-right' : 'nv-beside');
    p.attrSet('style', `--pic:${look.width ?? BESIDE_WIDTH}px`);
  });
}

/** A cell's own colour, its tick-box, and a day alone in it; the widths a table was given, and its foot when it has totals. */
function cellRule(state: StateCore): void {
  state.tokens.forEach((t, i) => {
    const before = state.tokens[i - 1];
    if (t.type === 'table_open' && before?.type === 'nv_table_note') {
      const { widths, totals } = before.meta as unknown as ReturnType<typeof readTableNote> & object;
      t.meta = { ...t.meta, widths };
      if (widths) t.attrJoin('class', 'has-widths');
      if (Object.keys(totals).length) t.attrSet('data-totals', '');
    }
    if (t.type !== 'inline' || !/^t[dh]_open$/.test(before?.type ?? '')) return;
    const { tick, shade, words } = cellParts(t.content);
    if (shade || tick !== null) {
      const look = shade ? lookAttrs({ shade }) : null;
      if (look) {
        before.attrJoin('class', look.class);
        before.attrSet('style', [before.attrGet('style'), look.style].filter(Boolean).join(';'));
      }
      t.children = [];
      state.md.inline.parse(words, state.md, state.env, t.children);
      if (tick !== null) {
        const box = new state.Token('nv_cell_tick', 'input', 0);
        box.meta = { tick };
        t.children.unshift(box);
      }
    }
    const only = t.children?.length === 1 ? t.children[0] : null;
    if (only?.type === 'text') only.content = sayCell(only.content);
  });
}

/** A table with more to say than a page is wide says so, and each cell carries its column's name for when its row is
 *  shown as a thing with its facts under it. */
function wordyRule(state: StateCore): void {
  const { tokens } = state;
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type !== 'table_open') continue;
    const rows: { open: (typeof tokens)[number]; words: string }[][] = [];
    let end = i + 1;
    for (; end < tokens.length && tokens[end].type !== 'table_close'; end++) {
      if (tokens[end].type === 'tr_open') rows.push([]);
      else if (/^t[hd]_open$/.test(tokens[end].type)) rows[rows.length - 1]?.push({ open: tokens[end], words: cellSays(tokens[end + 1]?.content ?? '') });
    }
    const head = (rows[0] ?? []).map((c) => c.words);
    const said = rows.slice(1).map((r) => r.map((c) => c.words));
    const widths = tokens[i].meta?.widths as number[] | undefined;
    if (widths && tokens[end]) tokens[end].meta = { widths };
    // A date or a name of a word or two keeps to one line, as it does while the table is being typed in.
    if (!widths && head.length <= 5) for (const row of rows.slice(1)) for (const c of row) if (c.words && c.words.length <= 12) c.open.attrJoin('class', 'is-whole');
    if (widths) tokens[i].attrSet('style', `--least:${leastRoom(head, said, widths)}px`);
    if (tokens[end] && inCards(head, said)) {
      const long = longColumns(said);
      tokens[i].meta = tokens[end].meta = { widths, wordy: roomStep(head, said, widths) };
      for (const row of rows.slice(1))
        row.forEach((c, col) => {
          if (col) c.open.attrSet('data-name', head[col] ?? '');
          if (long[col]) c.open.attrSet('data-long', '');
          else if (c.words.length <= SHORT_CELL) c.open.attrSet('data-short', '');
        });
    }
    i = end;
  }
}

function taskRule(state: StateCore): void {
  const tokens = state.tokens;
  const lines = state.src.split('\n');
  const now = ((state.env ?? {}) as RenderEnv).now ?? new Date();
  for (let i = 2; i < tokens.length; i++) {
    const inline = tokens[i];
    if (inline.type !== 'inline' || tokens[i - 1].type !== 'paragraph_open' || tokens[i - 2].type !== 'list_item_open') continue;
    const m = /^\[([ xX/\-><!?*])\][ \t]/.exec(inline.content) ?? (/^\[([ xX/\-><!?*])\]$/.exec(inline.content));
    if (!m) continue;
    const item = tokens[i - 2];
    // Done-ness reads the one box rule (5 Nov 2026, u3 moving-in: `[/]` in-progress used to render ticked); the mark
    // rides along for its glyph (a half box, a cancelled box).
    const done = isBoxDone(m[1]);
    item.attrJoin('class', `task-list-item${done ? ' is-checked' : ''}`);
    item.attrSet('data-task', m[1]);
    const first = inline.children?.[0];
    if (first?.type === 'text') first.content = first.content.slice(m[0].length);
    const box = new state.Token('nv_checkbox', 'input', 0);
    const words = plainText(inline.content.slice(m[0].length)).trim();
    box.meta = { done, line: item.map?.[0] ?? -1, mark: m[1], name: words.length > 90 ? `${words.slice(0, 90).replace(/\s+\S*$/, '')} and so on` : words };
    inline.children?.unshift(box);
    dueChipInline(state, inline, item, lines, m[0].length, now);
    marksInline(state, inline, now);
  }
}

/** The other marks on a task's line, in the words Live says them in; a machine's own mark isn't shown. */
function marksInline(state: StateCore, inline: Token, now: Date): void {
  inline.children = (inline.children ?? []).flatMap((c) => {
    const marks = c.type === 'text' ? marksIn(c.content, now) : [];
    if (!marks.length) return [c];
    const out: Token[] = [];
    const text = (s: string) => {
      if (s) out.push(Object.assign(new state.Token('text', '', 0), { content: s }));
    };
    let at = 0;
    for (const m of marks) {
      text(c.content.slice(at, m.at));
      if (m.words) out.push(Object.assign(new state.Token('nv_due', 'span', 0), { meta: { words: m.words, tone: 'done', written: c.content.slice(m.at, m.end).trim() } }));
      at = m.end;
    }
    text(c.content.slice(at));
    return out;
  });
}

/** A task line's written due day as the Live chip words: the due span taskChips read becomes an nv_due span with
 *  the chip words and tone (the same helper Live tones through). Only plain-text spans rewrite: a day in code,
 *  or split across markup the offsets cannot cover, stays as written. `stripped` is the "[ ] " head taskRule
 *  took off the inline children. */
function dueChipInline(state: StateCore, inline: Token, item: Token, lines: string[], stripped: number, now: Date): void {
  const atLine = item.map?.[0];
  if (atLine === undefined) return;
  const srcLine = lines[atLine];
  if (!srcLine) return;
  const contentStart = srcLine.indexOf('[');
  if (contentStart < 0) return;
  const chips = taskChips(srcLine, now);
  if (!chips?.due || !chips.dueSpan || !chips.dueWords) return;
  // Found by its words: the marks round other words (**, a code mark, a link's address) are not in the line as it is drawn,
  // so its place in the source says nothing here. Words the drawing splits stay as written.
  const written = srcLine.slice(chips.dueSpan[0], chips.dueSpan[1]);
  if (!written.trim()) return;
  const before = srcLine.slice(contentStart + stripped, chips.dueSpan[0]).split(written).length - 1;
  const kids = inline.children ?? [];
  const found = kids.flatMap((c, k) => {
    const at: { k: number; a: number; b: number }[] = [];
    if (c.type === 'text') for (let a = c.content.indexOf(written); a >= 0; a = c.content.indexOf(written, a + written.length)) at.push({ k, a, b: a + written.length });
    return at;
  });
  const spot = found[before] ?? found.at(-1);
  if (!spot) return;
  const edits = [spot];
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const span = new state.Token('nv_due', 'span', 0);
  span.meta = { words: chips.dueWords, tone: dueChipTone(chips.due, todayIso, chips.done), written };
  const out: Token[] = [];
  let placed = false;
  for (let k = 0; k < kids.length; k++) {
    const e = edits.find((x) => x.k === k);
    if (!e) {
      out.push(kids[k]);
      continue;
    }
    const c = kids[k];
    if (e.a > 0) {
      const before = new state.Token('text', '', 0);
      before.content = c.content.slice(0, e.a);
      out.push(before);
    }
    if (!placed) {
      out.push(span);
      placed = true;
    }
    if (e.b < c.content.length) {
      const after = new state.Token('text', '', 0);
      after.content = c.content.slice(e.b);
      out.push(after);
    }
  }
  inline.children = out;
}

/** Every block gets its line in the note (to tick boxes, follow the outline and keep the place between modes). */
function lineRule(state: StateCore): void {
  for (const token of state.tokens) {
    if (token.map && token.nesting >= 0 && token.type !== 'inline') token.attrSet('data-line', String(token.map[0]));
  }
}

/** Page columns (8.8): <!-- columns:2 --> … <!-- column --> … <!-- end columns --> drawn side by side. Top-level
 *  only, so lists and quotes keep their own shape; each column's Markdown is rendered as a note of its own. */
function columnBlockRule(state: StateBlock, startLine: number, endLine: number, silent: boolean): boolean {
  if (state.level !== 0) return false;
  const first = state.src.slice(state.bMarks[startLine] + state.tShift[startLine], state.eMarks[startLine]);
  if (openColumns(first) === null) return false;
  const lines: string[] = [];
  for (let l = startLine; l < endLine; l++) lines.push(state.src.slice(state.bMarks[l], state.eMarks[l]));
  const block = columnBlockAt(lines, 0);
  if (!block) return false;
  if (silent) return true;
  state.line = startLine + block.end + 1;
  const token = state.push('nv_columns', 'div', 0);
  token.map = [startLine, state.line];
  token.meta = { count: block.count, columns: block.columns } as unknown as Record<string, unknown>;
  return true;
}

/** A page break and a contents list (editor/pageParts.ts), each a line of its own. */
function pagePartRule(state: StateBlock, startLine: number, _endLine: number, silent: boolean): boolean {
  if (state.level !== 0) return false;
  const line = state.src.slice(state.bMarks[startLine] + state.tShift[startLine], state.eMarks[startLine]);
  const type = isPageBreak(line) ? 'nv_page_break' : isContents(line) ? 'nv_toc' : isTableNote(line) ? 'nv_table_note' : null;
  if (!type) return false;
  if (silent) return true;
  state.line = startLine + 1;
  const token = state.push(type, 'div', 0);
  token.map = [startLine, state.line];
  if (type === 'nv_table_note') token.meta = readTableNote(line) as unknown as Record<string, unknown>;
  if (type === 'nv_toc') token.meta = (state.tokens.filter((t) => t.type === type).length > MOST_CONTENTS ? [] : contentsOf(state.src)) as unknown as Record<string, unknown>;
  return true;
}

/** Words under a task's own words are its words, not code (editor/markdown-ext.ts UnderTask): the run is read four nearer. */
function underTaskRule(state: StateBlock, start: number, end: number): boolean {
  const near = (n: number): number => state.sCount[n] - state.blkIndent;
  if (state.parentType !== 'list' || near(start) < 4 || near(start) >= 8) return false;
  let item: Token | undefined;
  for (let i = state.tokens.length - 1; i >= 0 && !item; i--) if (state.tokens[i].type === 'list_item_open' && state.tokens[i].level === state.level - 1) item = state.tokens[i];
  const at = item?.map?.[0];
  if (at === undefined || !TASK_ITEM.test(state.src.slice(state.bMarks[at], state.eMarks[at]).trimStart())) return false;
  for (let n = start; n < end && (state.isEmpty(n) || near(n) >= 4); n++) {
    if (state.isEmpty(n)) continue;
    let [to, col] = [state.bMarks[n], 0];
    for (; col < 4 && /[ \t]/.test(state.src[to]); to++) col += state.src[to] === '\t' ? 4 - (col % 4) : 1;
    state.tShift[n] -= to - state.bMarks[n];
    state.bMarks[n] = to;
    state.sCount[n] -= 4;
  }
  return false;
}

function makeRenderer(): MarkdownIt {
  const md = createMarkdownIt({ html: false, linkify: true, breaks, typographer: false });
  md.use(footnote as unknown as (md: MarkdownIt) => void);
  md.block.ruler.before('fence', 'nv_columns', columnBlockRule, { alt: ['paragraph', 'reference', 'blockquote', 'list'] });
  md.block.ruler.before('fence', 'nv_page_parts', pagePartRule, { alt: ['paragraph', 'reference', 'blockquote', 'list'] });
  md.block.ruler.before('code', 'nv_under_task', underTaskRule);
  md.inline.ruler.before('link', 'nv_wikilink', wikilinkRule);
  md.inline.ruler.before('emphasis', 'nv_mark', highlightRule);
  md.inline.ruler.before('emphasis', 'nv_colour_mark', colourMarkRule);
  md.inline.ruler.before('emphasis', 'nv_look', lookRule);
  md.inline.ruler.before('emphasis', 'nv_math_inline', inlineMathRule);
  md.inline.ruler.push('nv_tag', tagRule);
  md.block.ruler.before('fence', 'nv_math_block', mathBlockRule, { alt: ['paragraph', 'reference', 'blockquote', 'list'] });
  md.core.ruler.push('nv_callouts', calloutRule);
  md.core.ruler.push('nv_tasks', taskRule);
  md.core.ruler.push('nv_pics', pictureRule);
  md.core.ruler.push('nv_cells', cellRule);
  md.core.ruler.push('nv_wordy', wordyRule);
  md.core.ruler.push('nv_lines', lineRule);

  const rules = md.renderer.rules;
  rules.table_open = (tokens, idx, o, _env, self) => {
    const { wordy, widths } = (tokens[idx].meta ?? {}) as { wordy?: string; widths?: number[] };
    return `${wordy ? `<div class="nv-wordy" data-needs="${wordy}">` : widths ? '<div class="nv-wide">' : ''}${self.renderToken(tokens, idx, o)}${widths ? `<colgroup>${widths.map((w) => `<col style="width:${w}%">`).join('')}</colgroup>` : ''}`;
  };
  rules.code_inline = (tokens, idx) => {
    const said = codeClass(tokens[idx].content);
    return `<code${said ? ` class="${said}"` : ''}>${esc(tokens[idx].content)}</code>`;
  };
  rules.nv_table_note = () => '';
  rules.nv_cell_tick = (tokens, idx) => `<input class="cm-nv-checkbox" type="checkbox" disabled${tokens[idx].meta?.tick ? ' checked' : ''} aria-label="${tokens[idx].meta?.tick ? 'Done' : 'Not done'}">`;
  rules.table_close = (tokens, idx, o, _env, self) => `${self.renderToken(tokens, idx, o)}${tokens[idx].meta?.wordy || tokens[idx].meta?.widths ? '</div>' : ''}`;
  rules.nv_wikilink = (tokens, idx, _o, envIn) => {
    const env = envIn as RenderEnv;
    const { target, heading, alias } = tokens[idx].meta as { target: string; heading?: string; alias?: string };
    // A link reads as the note's name, never its path (5 Nov 2026, the audit: Reading showed "People/Alex Chen"
    // where Live Preview chips "Alex Chen"); the address stays the full target.
    const name = target.includes('/') ? target.slice(target.lastIndexOf('/') + 1) : target;
    const label = alias ?? (!heading && ISO_DAY.test(name) ? dayWords(name) : heading ? (target ? `${name}${partWords(heading)}` : heading.startsWith('^') ? partWords(heading).replace(' › ', '') || 'this line' : heading) : name);
    const resolved = target ? resolveAny(target, env?.from) : env?.from ?? null;
    const href = target + (heading ? `#${heading}` : '');
    return `<a class="internal-link${resolved ? '' : ' is-unresolved'}" data-href="${esc(href)}" href="#">${esc(label)}</a>`;
  };
  rules.nv_embed = (tokens, idx, _o, envIn) => {
    const env = envIn as RenderEnv;
    const { target, heading, alias } = tokens[idx].meta as { target: string; heading?: string; alias?: string };
    const file = target ? resolveFile(target, env?.from) : null;
    const look = readPicture(alias ?? '');
    const dims = look.width ? ` width="${look.width}"${look.height ? ` height="${look.height}"` : ''}` : '';
    if (file && isImage(file)) return pictureHtml(`<img class="nv-embed-image" src="${esc(fileUrl(file))}" alt="${esc(look.words || (alias ? '' : target))}"${dims} data-path="${esc(file)}">`, look, !!tokens[idx].meta?.row);
    const page = file && isPdf(file) ? pdfPageOf(heading) : null;
    if (file && page) return pdfPageBox(file, page, esc);
    if (file && isPdf(file)) return `<iframe class="nv-embed-pdf" src="${esc(fileUrl(file))}${heading ? `#${esc(heading)}` : ''}" title="${esc(target)}"></iframe>`;
    if (file && isAudio(file)) return `<audio class="nv-embed-audio" controls preload="metadata" src="${esc(fileUrl(file))}"></audio>`;
    if (file && isVideo(file)) return `<video class="nv-embed-video" controls preload="metadata" src="${esc(fileUrl(file))}"${dims}></video>`;
    // A view over notes (21 Oct 2026): filled in by hydrate() once the page is on screen.
    if (file && isViewPath(file)) return `<span class="nv-embed nv-embed-view" data-path="${esc(file)}" data-part="${esc(heading ?? '')}"></span>`;
    if (file && isDrawnFile(file)) return `<a class="internal-link nv-embed nv-embed-drawn" data-href="${esc(target)}" data-path="${esc(file)}" href="#"></a>`;
    return `<span class="nv-embed nv-embed-note" data-target="${esc(target)}" data-heading="${esc(heading ?? '')}" data-from="${esc(env?.from ?? '')}"></span>`;
  };
  rules.nv_page_break = () => '<div class="nv-page-break">Page break</div>';
  rules.nv_toc = (tokens, idx) => {
    const list = tokens[idx].meta as unknown as Contents[];
    if (!list.length) return '';
    return `<nav class="nv-toc" aria-label="In this note">${list.map((h) => `<a class="internal-link" data-deep="${Math.min(3, h.deep)}" data-href="#${esc(h.text)}" href="#">${esc(h.name)}</a>`).join('')}</nav>`;
  };
  rules.nv_math_inline = (tokens, idx) => katex.renderToString(tokens[idx].content, { throwOnError: false, displayMode: false });
  rules.nv_math_block = (tokens, idx) => `<div class="math-block" data-line="${tokens[idx].map?.[0] ?? ''}">${katex.renderToString(tokens[idx].content, { throwOnError: false, displayMode: true })}</div>`;
  rules.nv_columns = (tokens, idx, _o, envIn) => {
    const env = envIn as RenderEnv;
    const { count, columns } = tokens[idx].meta as { count: number; columns: string[] };
    // Each column reads as a note of its own; its tick-boxes stay untickable here (their lines are the column's, not
    // the note's), ticked in the editor instead.
    const cells = columns.map((c) => `<div class="nv-column">${c.trim() ? renderMarkdown(c, { ...env, interactive: false }) : ''}</div>`).join('');
    return `<div class="nv-columns" style="--nv-cols:${count}" data-line="${tokens[idx].map?.[0] ?? ''}">${cells}</div>`;
  };
  rules.nv_tag = (tokens, idx) => `<a class="tag" data-tag="${esc(tokens[idx].content)}" href="#">#${esc(tokens[idx].content)}</a>`;
  rules.nv_checkbox = (tokens, idx, _o, envIn) => {
    const env = envIn as RenderEnv;
    const { done, line, mark, name } = tokens[idx].meta as { done: boolean; line: number; mark: string; name?: string };
    return `<input type="checkbox" class="task-checkbox" data-line="${line}" data-mark="${esc(mark ?? (done ? 'x' : ' '))}"${done ? ' checked' : ''}${env?.interactive ? '' : ' disabled'}${name ? ` aria-label="${esc(name)}"` : ''}>`;
  };
  rules.nv_due = (tokens, idx) => {
    const { words, tone, written } = tokens[idx].meta as { words: string; tone: string; written: string };
    return `<span class="reading-due${tone ? ` is-${tone}` : ''}" title="Written “${esc(written)}”">${esc(words)}</span>`;
  };
  rules.nv_callout_title = (tokens, idx) => {
    const { icon, fold } = tokens[idx].meta as { icon: string; fold: string };
    return `<div class="callout-title"><span class="callout-icon">${iconSvg(icon)}</span><span class="callout-title-text">${md.renderInline(tokens[idx].content)}</span>${fold ? `<span class="callout-fold">${iconSvg('chevron', 14)}</span>` : ''}</div>`;
  };
  rules.nv_callout_body_open = () => '<div class="callout-content">';
  rules.nv_callout_body_close = () => '</div>';

  partWordRules(md);
  const fence = rules.fence!;
  rules.fence = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const lang = token.info.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
    const line = token.map?.[0] ?? '';
    if (lang === 'mermaid') return `<div class="nv-mermaid" data-line="${line}" data-src="${esc(token.content)}"></div>`;
    // A chart block (src/shared/chart-kit.ts): drawn live from the notes it names (lib/charts.ts).
    if (lang === 'chart') return `<div class="nv-chart" data-line="${line}" data-src="${esc(token.content)}"></div>`;
    // A live task list (3.1, lib/taskBlock.ts): the tasks its words ask for, tickable.
    if (lang === 'tasks') return `<div class="nv-tasks" data-line="${line}" data-src="${esc(token.content)}"></div>`;
    if (lang === 'query' || lang === 'journal' || lang === 'button') return `<div class="nv-query" data-lang="${lang}" data-line="${line}" data-src="${esc(token.content)}"></div>`; // wave B
    if (Object.hasOwn(PART_FENCES, lang)) return PART_FENCES[lang](token.content, line, esc, token.info.trim());
    if (!lang) return fence(tokens, idx, options, env, self);
    return `<div class="code-block" data-line="${line}"><div class="code-block-head"><span>${esc(lang)}</span><button class="code-copy" title="Copy">${iconSvg('copy', 14)}</button></div><pre data-lang="${esc(lang)}"><code>${esc(token.content)}</code></pre></div>`;
  };

  const image = rules.image!;
  rules.image = (tokens, idx, options, envIn, self) => {
    const env = envIn as RenderEnv;
    const token = tokens[idx];
    const src = String(token.attrGet('src') ?? '');
    // A picture on another computer (//host/x.png, \\host\share\x.png, file://host/…) is never asked for: on Windows
    // that opens an SMB connection which sends this PC's sign-in to the host (src/shared/remote-file.ts).
    if (isRemoteFileSource(src)) return `<span class="nv-blocked-file" title="${esc(BLOCKED_REMOTE_FILE)}: ${esc(src)}">${esc(BLOCKED_REMOTE_FILE)}${token.content ? `: ${esc(token.content.replace(/\|\d+(x\d+)?$/, ''))}` : ''}</span>`;
    if (env?.remoteImages === false && /^https?:/i.test(src.trim())) {
      const words = token.content.replace(/\|\d+(x\d+)?$/, '') || src;
      return `<a href="${esc(src)}" class="external-link" target="_blank" rel="noopener noreferrer">${esc(words)}</a>`;
    }
    if (!/^[a-z][a-z0-9+.-]*:/i.test(src)) {
      let decoded = src;
      try {
        decoded = decodeURI(src);
      } catch {
        // Kept as written.
      }
      const file = resolveFile(decoded, env?.from);
      if (file) token.attrSet('src', fileUrl(file));
    }
    // ![alt|300](picture.png) sets the width.
    const alt = token.content;
    const look = readPicture(alt.includes('|') ? alt : `${alt}|`);
    if (look.width) token.attrSet('width', String(look.width));
    if (look.height) token.attrSet('height', String(look.height));
    if (alt.includes('|')) {
      const [said] = token.children ?? [];
      token.children = said ? [Object.assign(said, { type: 'text', content: look.words })] : null;
    }
    return pictureHtml(image(tokens, idx, options, envIn, self), look, !!token.meta?.row);
  };

  rules.link_open = (tokens, idx, options, _env, self) => {
    const token = tokens[idx];
    const href = String(token.attrGet('href') ?? '');
    if (/^nv-file:/i.test(href)) {
      // A file in a project's folder (the assistant's links, src/shared/file-index.ts): opened by the chat.
      token.attrJoin('class', 'project-file-link');
      token.attrSet('data-file', href);
      token.attrSet('href', '#');
    } else if (/^(https?:|mailto:)/i.test(href)) {
      token.attrJoin('class', 'external-link');
      token.attrSet('target', '_blank');
      token.attrSet('rel', 'noopener noreferrer');
    } else if (!/^[a-z][a-z0-9+.-]*:/i.test(href) && href.length > 0 && href !== '#' && !href.startsWith('//')) {
      let decoded = href;
      try {
        decoded = decodeURI(href);
      } catch {
        // Kept as written.
      }
      token.attrJoin('class', 'internal-link');
      token.attrSet('data-href', decoded.replace(/\.md(#|$)/i, '$1'));
      token.attrSet('href', '#');
    }
    return self.renderToken(tokens, idx, options);
  };
  return md;
}

let renderer: MarkdownIt | null = null;

export function renderMarkdown(source: string, env: RenderEnv = {}): string {
  renderer ??= makeRenderer();
  if (env.free) return drawFree(source, env);
  return renderer.render(prepare(source, env.propertiesAsText), { ...env });
}

/** A page laid out freely, every box where it stands. Each is read as a page of its own, with the lines before it empty, so
 *  a tick, a link or a drawing still finds its line of the note. */
function drawFree(source: string, env: RenderEnv): string {
  const { free: _, ...own } = env;
  const before = (at: number): string => '\n'.repeat(source.slice(0, at).split('\n').length - 1);
  const box = ({ left, top, width, text, from }: Read): string =>
    `<div class="fp-box" style="--left:${left}px;--top:${top}px;--wide:${width}px">${renderMarkdown(before(from) + text, own)}</div>`;
  return `<div class="fp-paper">${openFree(source).boxes.map(box).join('')}</div>`;
}

export function renderInline(source: string, env: RenderEnv = {}): string {
  renderer ??= makeRenderer();
  return renderer.renderInline(source, { ...env });
}

/** If a click landed on a rendered [[link]] (or a Markdown link to a note), the note it names. */
export function wikilinkFromClick(event: { target: EventTarget | null }): string | null {
  const anchor = (event.target as HTMLElement | null)?.closest?.('a.internal-link');
  return anchor?.getAttribute('data-href') ?? null;
}

/** The part of a note under one heading (to its next heading of the same or a higher level). */
export function sectionOf(text: string, heading: string): string | null {
  const lines = text.split(/\r?\n/);
  const want = heading.trim().toLowerCase();
  let start = -1;
  let level = 0;
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^(```|~~~)/.test(lines[i])) fence = !fence;
    if (fence) continue;
    const h = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(lines[i]);
    if (!h) continue;
    if (start < 0 && matchesHeading(h[2], want)) {
      start = i;
      level = h[1].length;
    } else if (start >= 0 && h[1].length <= level) {
      return lines.slice(start, i).join('\n');
    }
  }
  if (start >= 0) return lines.slice(start).join('\n');
  // A block reference: the whole block its ^id names (a paragraph, a list item with its own items, a quote, a table).
  return blockOf(text, heading)?.text ?? null;
}
