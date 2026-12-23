// Page columns from the editor (8.8 database depth; src/shared/page-columns.ts): the selected blocks laid side by
// side in two to four columns, or empty columns to fill in. Chosen from the / menu, the Edit menu or the command list.
// Phase 6: includes pure multi-column ratio/parsing/editing helpers shared with editor/columnsVisual.ts while
// keeping zero DOM/asset imports so standalone CodeMirror tests bundle cleanly.

import { EditorSelection } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { buildColumns, columnSeparators, MAX_COLUMNS, MIN_COLUMNS, parseColumns } from '../../../shared/page-columns';
import { insertBlock } from './commands';

const OPEN_RE = /^[ \t]*<!--[ \t]*columns(?::[ \t]*(\d+))?(?:[ \t]+([\d./:\s-]+))?[ \t]*-->[ \t]*$/i;
const SEP_RE = /^[ \t]*<!--[ \t]*column[ \t]*-->[ \t]*$/i;
const CLOSE_RE = /^[ \t]*<!--[ \t]*(?:end[ \t]+columns|\/columns)[ \t]*-->[ \t]*$/i;
const RATIO_COMMENT_RE = /^[ \t]*<!--[ \t]*column-ratios[ \t]*:[ \t]*([\d./:\s-]+)[ \t]*-->[ \t]*$/i;
const FENCE_RE = /^[ \t]*(```|~~~)/;

export const MIN_COLUMN_PERCENT = 15;

export interface VisualColumnBlock {
  /** First and last line (0-based), markers included. */
  start: number;
  end: number;
  count: number;
  /** Each column's Markdown without markers or ratio comment. */
  columns: string[];
  /** Integer percentages summing to 100 (e.g. [50, 50] or [60, 40]). */
  ratios: number[];
  /** True when custom non-equal ratios were explicitly persisted. */
  hasCustomRatios: boolean;
  /** Closing tag style seen in source. */
  closeStyle: 'end columns' | '/columns';
}

/** Equal integer percentage widths summing cleanly to 100 (e.g. 2 -> [50, 50], 3 -> [34, 33, 33]). */
export function equalRatios(count: number): number[] {
  const n = Math.min(Math.max(Math.round(count) || MIN_COLUMNS, MIN_COLUMNS), MAX_COLUMNS);
  const base = Math.floor(100 / n);
  const rem = 100 - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < rem ? 1 : 0));
}

/** Normalizes arbitrary positive numbers into integer percentages summing to 100, respecting `minPercent`. */
export function normalizeColumnRatios(raw: readonly number[], minPercent = MIN_COLUMN_PERCENT): number[] {
  const n = raw.length;
  if (n < MIN_COLUMNS || n > MAX_COLUMNS) return equalRatios(n);
  const clean = raw.map((v) => (Number.isFinite(v) && v > 0 ? v : 1));
  const sum = clean.reduce((a, b) => a + b, 0) || n;
  const floor = Math.min(minPercent, Math.floor(100 / n));
  const scaled = clean.map((v) => Math.max(floor, Math.round((v / sum) * 100)));
  let diff = 100 - scaled.reduce((a, b) => a + b, 0);
  let guard = 0;
  while (diff !== 0 && guard++ < 200) {
    if (diff > 0) {
      let best = 0;
      for (let i = 1; i < n; i++) if (scaled[i]! < scaled[best]!) best = i;
      scaled[best]! += 1;
      diff -= 1;
    } else {
      let best = -1;
      for (let i = 0; i < n; i++) {
        if (scaled[i]! > floor && (best < 0 || scaled[i]! > scaled[best]!)) best = i;
      }
      if (best < 0) break;
      scaled[best]! -= 1;
      diff += 1;
    }
  }
  return scaled;
}

/** True when `ratios` matches the default equal split for its length. */
export function isDefaultRatios(ratios: readonly number[]): boolean {
  const eq = equalRatios(ratios.length);
  return ratios.length === eq.length && ratios.every((v, i) => Math.abs(v - eq[i]!) <= 1);
}

/** Parses a ratio spec like `"60/40"`, `"50/25/25"`, or `"70:30"` into normalized percentages summing to 100. */
export function parseColumnRatios(raw: string | undefined, count: number): number[] | null {
  if (!raw || count < MIN_COLUMNS || count > MAX_COLUMNS) return null;
  const parts = raw
    .trim()
    .split(/[/:\s-]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map(Number);
  if (parts.length !== count || parts.some((n) => !Number.isFinite(n) || n <= 0)) return null;
  return normalizeColumnRatios(parts);
}

/** Formats normalized ratios cleanly as `"60/40"` or `"50/25/25"`. */
export function formatColumnRatios(ratios: readonly number[]): string {
  return normalizeColumnRatios(ratios).join('/');
}

/** Adjusts the split between adjacent columns `dividerIndex` and `dividerIndex + 1` by `deltaPercent`. */
export function adjustColumnRatios(
  ratios: readonly number[],
  dividerIndex: number,
  deltaPercent: number,
  minPercent = MIN_COLUMN_PERCENT,
): number[] {
  const cur = normalizeColumnRatios(ratios, minPercent);
  if (dividerIndex < 0 || dividerIndex >= cur.length - 1 || !Number.isFinite(deltaPercent)) return cur;
  const a = cur[dividerIndex]!;
  const b = cur[dividerIndex + 1]!;
  const pairTotal = a + b;
  const nextA = Math.max(minPercent, Math.min(pairTotal - minPercent, Math.round(a + deltaPercent)));
  const nextB = pairTotal - nextA;
  const next = [...cur];
  next[dividerIndex] = nextA;
  next[dividerIndex + 1] = nextB;
  return next;
}

/** True when a line is any visual multi-column marker or ratio metadata comment. */
export function isVisualColumnMarker(line: string): boolean {
  return OPEN_RE.test(line) || SEP_RE.test(line) || CLOSE_RE.test(line) || RATIO_COMMENT_RE.test(line);
}

/** Parses the visual multi-column block starting at 0-based line `at`, or null when none opens there. */
export function visualColumnBlockAt(lines: readonly string[], at: number): VisualColumnBlock | null {
  const open = OPEN_RE.exec(lines[at] ?? '');
  if (!open) return null;
  if (open[1] !== undefined) {
    const declared = Number(open[1]);
    if (declared < MIN_COLUMNS || declared > MAX_COLUMNS) return null;
  }
  const inlineRatioSpec = open[2]?.trim() || undefined;
  const rawCols: string[][] = [[]];
  let fence: string | null = null;
  for (let i = at + 1; i < lines.length; i++) {
    const line = lines[i]!;
    const f = FENCE_RE.exec(line);
    if (fence) {
      if (f && f[1] === fence) fence = null;
      rawCols[rawCols.length - 1]!.push(line);
      continue;
    }
    if (f) {
      fence = f[1]!;
      rawCols[rawCols.length - 1]!.push(line);
      continue;
    }
    if (CLOSE_RE.test(line)) {
      const count = rawCols.length;
      if (count < MIN_COLUMNS || count > MAX_COLUMNS) return null;
      let companionRatioSpec: string | undefined;
      const firstLines = [...rawCols[0]!];
      const firstNonEmpty = firstLines.findIndex((l) => l.trim().length > 0);
      if (firstNonEmpty >= 0) {
        const rm = RATIO_COMMENT_RE.exec(firstLines[firstNonEmpty]!);
        if (rm) {
          companionRatioSpec = rm[1];
          firstLines.splice(firstNonEmpty, 1);
        }
      }
      const columns = [firstLines, ...rawCols.slice(1)].map((ls) => ls.join('\n').replace(/^\n+|\s+$/g, ''));
      const parsedRatios = parseColumnRatios(companionRatioSpec ?? inlineRatioSpec, count);
      const ratios = parsedRatios ?? equalRatios(count);
      const hasCustomRatios = !!parsedRatios && !isDefaultRatios(parsedRatios);
      const closeStyle: 'end columns' | '/columns' = /\/columns/i.test(line) ? '/columns' : 'end columns';
      return { start: at, end: i, count, columns, ratios, hasCustomRatios, closeStyle };
    }
    if (SEP_RE.test(line)) {
      rawCols.push([]);
      continue;
    }
    rawCols[rawCols.length - 1]!.push(line);
  }
  return null;
}

/** Parses every visual multi-column block in a Markdown document (ignoring markers inside fenced code). */
export function parseVisualColumns(text: string): VisualColumnBlock[] {
  const lines = text.split('\n');
  const out: VisualColumnBlock[] = [];
  let fence: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const f = FENCE_RE.exec(lines[i]!);
    if (fence) {
      if (f && f[1] === fence) fence = null;
      continue;
    }
    if (f) {
      fence = f[1]!;
      continue;
    }
    const block = visualColumnBlockAt(lines, i);
    if (block) {
      out.push(block);
      i = block.end;
    }
  }
  return out;
}

/**
 * Serializes columns back to portable plain Markdown compatible with `src/shared/page-columns.ts`.
 * Equal widths emit exact `<!-- columns:N --> ... <!-- column --> ... <!-- end columns -->`.
 * Custom dragged ratios add a quiet companion `<!-- column-ratios: 60/40 -->` comment right below the opener so
 * both `page-columns.ts` and Reading view continue to parse the block cleanly.
 */
export function buildVisualColumns(columns: readonly string[], ratios?: readonly number[]): string {
  const body = columns.map((c) => c.replace(/^\n+|\s+$/g, ''));
  const n = Math.min(Math.max(body.length, MIN_COLUMNS), MAX_COLUMNS);
  while (body.length < n) body.push('');
  const sliced = body.slice(0, n);
  const normRatios = ratios && ratios.length === n ? normalizeColumnRatios(ratios) : null;
  const ratioLine = normRatios && !isDefaultRatios(normRatios) ? `<!-- column-ratios: ${formatColumnRatios(normRatios)} -->\n` : '';
  return `<!-- columns:${n} -->\n${ratioLine}${sliced.join('\n\n<!-- column -->\n\n')}\n<!-- end columns -->`;
}

function replaceBlockLines(text: string, block: VisualColumnBlock, replacement: string): string {
  const lines = text.split('\n');
  const next = [...lines];
  next.splice(block.start, block.end - block.start + 1, ...replacement.split('\n'));
  return next.join('\n');
}

function findBlockAtLine(text: string, line0: number): VisualColumnBlock | null {
  return parseVisualColumns(text).find((b) => line0 >= b.start && line0 <= b.end) ?? null;
}

/** Adds an empty column to the block covering `line0` (0-based), up to four columns. */
export function addVisualColumnText(text: string, line0: number): string | null {
  const block = findBlockAtLine(text, line0);
  if (!block || block.count >= MAX_COLUMNS) return null;
  return replaceBlockLines(text, block, buildVisualColumns([...block.columns, '']));
}

/** Removes the last column from the block covering `line0` (0-based), down to two columns. */
export function removeVisualColumnText(text: string, line0: number): string | null {
  const block = findBlockAtLine(text, line0);
  if (!block || block.count <= MIN_COLUMNS) return null;
  return replaceBlockLines(text, block, buildVisualColumns(block.columns.slice(0, -1)));
}

/** Unwraps the column block covering `line0` (0-based) into plain sequential Markdown paragraphs. */
export function unwrapVisualColumnsText(text: string, line0: number): string | null {
  const block = findBlockAtLine(text, line0);
  if (!block) return null;
  const words = block.columns.filter((c) => c.trim()).join('\n\n');
  return replaceBlockLines(text, block, words);
}

/** Updates one column cell's Markdown text inside the block starting at `blockStartLine0`, preserving ratios. */
export function updateVisualColumnCellText(
  text: string,
  blockStartLine0: number,
  colIndex: number,
  nextContent: string,
): string | null {
  const block = findBlockAtLine(text, blockStartLine0);
  if (!block || colIndex < 0 || colIndex >= block.count) return null;
  const nextCols = [...block.columns];
  nextCols[colIndex] = nextContent;
  return replaceBlockLines(text, block, buildVisualColumns(nextCols, block.hasCustomRatios ? block.ratios : undefined));
}

/** Updates the width ratios of the block starting at `blockStartLine0`. */
export function updateVisualColumnRatiosText(
  text: string,
  blockStartLine0: number,
  nextRatios: readonly number[],
): string | null {
  const block = findBlockAtLine(text, blockStartLine0);
  if (!block || nextRatios.length !== block.count) return null;
  return replaceBlockLines(text, block, buildVisualColumns(block.columns, nextRatios));
}

/** Builds the CSS Grid track list interleaving column tracks and divider handles (`minmax(0, 60fr) auto minmax(0, 40fr)`). */
export function columnsGridTemplate(ratios: readonly number[]): string {
  const norm = normalizeColumnRatios(ratios);
  return norm.map((r) => `minmax(0, ${r}fr)`).join(' auto ');
}

/** The selection laid out in `n` columns (its paragraphs split across them), or empty columns to fill in. */
export function layOutInColumns(view: EditorView, n: number): void {
  const count = Math.min(Math.max(Math.round(n) || MIN_COLUMNS, MIN_COLUMNS), MAX_COLUMNS);
  const range = view.state.selection.main;
  const words = view.state.sliceDoc(range.from, range.to);
  // A selected slash query (the menu's own words, kept for its picker) is not words to lay out.
  if (!words.trim() || /^\/[\w ]*$/.test(words.trim())) {
    const text = buildColumns(Array.from({ length: count }, () => ''));
    insertBlock(view, text, '<!-- columns:2 -->'.length + 1, /^\/[\w ]*$/.test(words.trim()));
    return;
  }
  const paras = words.replace(/^\n+|\s+$/g, '').split(/\n[ \t]*\n/);
  const size = Math.ceil(paras.length / count);
  const columns: string[] = [];
  for (let i = 0; i < count; i++) columns.push(paras.slice(i * size, (i + 1) * size).join('\n\n'));
  const text = buildColumns(columns);
  // The cursor lands at the end of the last column's words (9.2 uplift F151): the shared block offsets find the
  // last column's content, and the cursor stops where it ends (an empty column: its empty line), never past the
  // closing marker where the next keystroke would break out of the columns.
  const block = parseColumns(text)[0];
  let anchor = range.from + text.length;
  if (block) {
    const lines = text.split('\n');
    const seps = columnSeparators(lines, block);
    const first = (seps.length ? seps[seps.length - 1] : block.start) + 1;
    let line = block.end - 1;
    while (line > first && !lines[line]?.trim()) line--;
    const atLine = lines[line]?.trim() ? line : first;
    const col = lines[line]?.trim() ? (lines[line]?.length ?? 0) : 0;
    anchor = range.from + lines.slice(0, atLine).join('\n').length + (atLine > 0 ? 1 : 0) + col;
  }
  view.dispatch({ changes: { from: range.from, to: range.to, insert: text }, selection: { anchor }, userEvent: 'input' });
  view.focus();
}

/** The block holding a document offset (a divider or a column's words), in the editor's 1-based lines. */
function blockAt(view: EditorView, at: number | null) {
  if (at === null) return null;
  const line0 = view.state.doc.lineAt(at).number - 1;
  const text = view.state.doc.toString();
  const found = parseColumns(text).find((b) => line0 >= b.start && line0 <= b.end);
  return found ? { block: found, lines: text.split('\n') } : null;
}

/** An empty column at the end of the divider's block (nothing at four). */
export function addColumnAt(view: EditorView, at: number | null): void {
  const found = blockAt(view, at);
  if (found) {
    if (found.block.count >= MAX_COLUMNS) return;
    const { block } = found;
    const open = view.state.doc.line(block.start + 1);
    const close = view.state.doc.line(block.end + 1);
    // The cursor lands on the new column's empty line (F151's same rule): at the closing line's head, never past
    // the marker where the next keystroke would break it.
    view.dispatch({
      changes: [
        { from: open.from, to: open.to, insert: `<!-- columns:${block.count + 1} -->` },
        { from: close.from, insert: '\n<!-- column -->\n\n' },
      ],
      selection: { anchor: close.from + '\n<!-- column -->\n'.length },
      scrollIntoView: true,
      userEvent: 'input',
    });
    view.focus();
    return;
  }
  if (at === null) return;
  const line0 = view.state.doc.lineAt(at).number - 1;
  const visual = parseVisualColumns(view.state.doc.toString()).find((b) => line0 >= b.start && line0 <= b.end);
  if (!visual || visual.count >= MAX_COLUMNS) return;
  const from = view.state.doc.line(visual.start + 1).from;
  const to = view.state.doc.line(visual.end + 1).to;
  const next = buildVisualColumns([...visual.columns, '']);
  view.dispatch({ changes: { from, to, insert: next }, scrollIntoView: true, userEvent: 'input' });
  view.focus();
}

/** The last column taken away from the divider's block (nothing at two; undo instead). */
export function removeColumnAt(view: EditorView, at: number | null): void {
  const found = blockAt(view, at);
  if (found) {
    if (found.block.count <= MIN_COLUMNS) return;
    const { block, lines } = found;
    const seps = columnSeparators(lines, block);
    const last = seps[seps.length - 1];
    if (last === undefined) return;
    const open = view.state.doc.line(block.start + 1);
    const from = view.state.doc.line(last + 1).from;
    const to = view.state.doc.line(block.end + 1).from;
    view.dispatch({
      changes: [
        { from: open.from, to: open.to, insert: `<!-- columns:${block.count - 1} -->` },
        { from, to, insert: '' },
      ],
      scrollIntoView: true,
      userEvent: 'input',
    });
    view.focus();
    return;
  }
  if (at === null) return;
  const line0 = view.state.doc.lineAt(at).number - 1;
  const visual = parseVisualColumns(view.state.doc.toString()).find((b) => line0 >= b.start && line0 <= b.end);
  if (!visual || visual.count <= MIN_COLUMNS) return;
  const from = view.state.doc.line(visual.start + 1).from;
  const to = view.state.doc.line(visual.end + 1).to;
  const next = buildVisualColumns(visual.columns.slice(0, -1));
  view.dispatch({ changes: { from, to, insert: next }, scrollIntoView: true, userEvent: 'input' });
  view.focus();
}

/** The divider's block laid out as plain words again, in reading order. */
export function unlayColumnsAt(view: EditorView, at: number | null): void {
  if (at === null) return;
  const line0 = view.state.doc.lineAt(at).number - 1;
  const visual = parseVisualColumns(view.state.doc.toString()).find((b) => line0 >= b.start && line0 <= b.end);
  if (visual) {
    const from = view.state.doc.line(visual.start + 1).from;
    const to = view.state.doc.line(visual.end + 1).to;
    const words = visual.columns.filter((c) => c.trim()).join('\n\n');
    view.dispatch({
      changes: { from, to, insert: words || '' },
      selection: { anchor: from + (words ? words.length : 0) },
      scrollIntoView: true,
      userEvent: 'input',
    });
    view.focus();
    return;
  }
  const found = blockAt(view, at);
  if (!found) return;
  const { block } = found;
  const from = view.state.doc.line(block.start + 1).from;
  const to = view.state.doc.line(block.end + 1).to;
  const words = block.columns.filter((c) => c.trim()).join('\n\n');
  view.dispatch({ changes: { from, to, insert: words || '' }, selection: { anchor: from + (words ? words.length : 0) }, scrollIntoView: true, userEvent: 'input' });
  view.focus();
}

/** Updates column width ratios on the block holding `at`, keeping plain Markdown markers intact. */
export function setColumnRatiosAt(view: EditorView, at: number | null, ratios: readonly number[]): void {
  if (at === null) return;
  const line0 = view.state.doc.lineAt(at).number - 1;
  const visual = parseVisualColumns(view.state.doc.toString()).find((b) => line0 >= b.start && line0 <= b.end);
  if (!visual || ratios.length !== visual.count) return;
  const from = view.state.doc.line(visual.start + 1).from;
  const to = view.state.doc.line(visual.end + 1).to;
  const next = buildVisualColumns(visual.columns, ratios);
  view.dispatch({ changes: { from, to, insert: next }, userEvent: 'input.columns-resize' });
}

/** Places the caret inside the raw Markdown column block so power users can edit markers directly. */
export function editRawColumnsAt(view: EditorView, at: number | null): void {
  if (at === null) return;
  const line0 = view.state.doc.lineAt(at).number - 1;
  const visual = parseVisualColumns(view.state.doc.toString()).find((b) => line0 >= b.start && line0 <= b.end);
  if (!visual) return;
  const lineNum = Math.min(view.state.doc.lines, visual.start + 2);
  const anchor = view.state.doc.line(lineNum).from;
  view.dispatch({ selection: EditorSelection.cursor(anchor), scrollIntoView: true, userEvent: 'select.columns-raw' });
  view.focus();
}
