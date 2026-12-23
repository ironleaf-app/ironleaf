// SPDX-License-Identifier: AGPL-3.0-or-later
// Notion-grade block handles & turn-into gutter for CodeMirror 6:
//   - Pure logical Markdown block range detection (`blockRangeAtLine`, `listBlocks`)
//   - Pure atomic block transforms (`moveBlockUp`, `moveBlockDown`, `moveBlockToLine`,
//     `duplicateBlock`, `turnBlockInto`, `deleteBlock`) exported for direct unit testing
//   - Lightweight CodeMirror 6 gutter rendering a subtle `⋮⋮` drag/action handle beside
//     the hovered or active block, opening Ironleaf's native `openMenu` and supporting
//     drag-to-reorder between blocks.

import { EditorSelection, EditorState, RangeSet, RangeSetBuilder, StateEffect, StateField, type Extension } from '@codemirror/state';
import { Decoration, EditorView, gutter, GutterMarker, type DecorationSet } from '@codemirror/view';
import { openMenu, type MenuItem } from '../components/Menu';

export type BlockKind =
  | 'frontmatter'
  | 'heading'
  | 'code'
  | 'callout'
  | 'quote'
  | 'list'
  | 'table'
  | 'hr'
  | 'paragraph'
  | 'blank';

export type BlockTurnTarget =
  | 'heading1'
  | 'heading2'
  | 'bullet'
  | 'task'
  | 'quote'
  | 'callout'
  | 'paragraph';

export interface BlockRange {
  /** 1-based first line number (inclusive). */
  fromLine: number;
  /** 1-based last line number (inclusive). */
  toLine: number;
  /** 0-based character offset of the start of `fromLine`. */
  from: number;
  /** 0-based character offset of the end of `toLine`. */
  to: number;
  /** Detected Markdown block kind. */
  kind: BlockKind;
}

export interface BlockTransformResult {
  /** Full resulting document text. */
  text: string;
  /** Minimal atomic change spec suitable for `EditorView.dispatch`. */
  changes: { from: number; to: number; insert: string };
  /** 1-based line range of the resulting block (or landing line on delete). */
  fromLine: number;
  toLine: number;
  /** Suggested 0-based cursor offset in the updated document. */
  anchor: number;
}

/** Accepts either a CodeMirror `Text` document or a plain string. */
export type BlockDocInput = string | { lines: number; line(n: number): { from: number; to: number; text: string }; toString(): string };

interface LineMeta {
  number: number;
  from: number;
  to: number;
  text: string;
}

interface ParsedDoc {
  raw: string;
  lines: LineMeta[];
  frontmatterEnd: number; // 0 when no frontmatter, else 1-based closing line
  fences: { start: number; end: number }[];
}

const HEADING_RE = /^[ \t]{0,3}#{1,6}[ \t]+/;
const FENCE_RE = /^[ \t]{0,3}(`{3,}|~{3,})/;
const QUOTE_RE = /^[ \t]{0,3}>/;
const CALLOUT_HEAD_RE = /^[ \t]{0,3}>[ \t]*\[![\w-]+\][+-]?/;
const LIST_ITEM_RE = /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+/;
const HR_RE = /^[ \t]{0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const TABLE_SEP_RE = /^[ \t]*\|?[ \t]*:?-{2,}:?[ \t]*(?:\|[ \t]*:?-{2,}:?[ \t]*)+\|?[ \t]*$/;
const TABLE_ROW_RE = /^[ \t]*\|.*\|[ \t]*$/;

function parseDoc(doc: BlockDocInput): ParsedDoc {
  const raw = typeof doc === 'string' ? doc : doc.toString();
  const lines: LineMeta[] = [];
  if (typeof doc === 'string') {
    const parts = raw.split('\n');
    let offset = 0;
    for (let i = 0; i < parts.length; i++) {
      const text = parts[i]!;
      const from = offset;
      const to = offset + text.length;
      lines.push({ number: i + 1, from, to, text });
      offset = to + 1;
    }
  } else {
    for (let i = 1; i <= doc.lines; i++) {
      const l = doc.line(i);
      lines.push({ number: i, from: l.from, to: l.to, text: l.text });
    }
  }

  // Detect YAML frontmatter on line 1..N.
  let frontmatterEnd = 0;
  if (lines.length >= 2 && /^---[ \t]*$/.test(lines[0]!.text)) {
    for (let i = 2; i <= lines.length; i++) {
      if (/^(?:---|\.\.\.)[ \t]*$/.test(lines[i - 1]!.text)) {
        frontmatterEnd = i;
        break;
      }
    }
  }

  // Detect fenced code blocks outside frontmatter.
  const fences: { start: number; end: number }[] = [];
  let openFence: { char: string; len: number; start: number } | null = null;
  for (let i = frontmatterEnd + 1; i <= lines.length; i++) {
    const text = lines[i - 1]!.text;
    const m = FENCE_RE.exec(text);
    if (!openFence) {
      if (m) {
        const marker = m[1]!;
        openFence = { char: marker[0]!, len: marker.length, start: i };
      }
    } else {
      const closeRe = new RegExp(`^[ \\t]{0,3}${openFence.char}{${openFence.len},}[ \\t]*$`);
      if (closeRe.test(text)) {
        fences.push({ start: openFence.start, end: i });
        openFence = null;
      }
    }
  }
  if (openFence) {
    fences.push({ start: openFence.start, end: lines.length });
  }

  return { raw, lines, frontmatterEnd, fences };
}

function isBlank(text: string): boolean {
  return text.trim().length === 0;
}

function isFenceLine(parsed: ParsedDoc, lineNum: number): { start: number; end: number } | null {
  for (const f of parsed.fences) {
    if (lineNum >= f.start && lineNum <= f.end) return f;
  }
  return null;
}

function isTableLine(parsed: ParsedDoc, lineNum: number): boolean {
  if (lineNum <= parsed.frontmatterEnd || lineNum < 1 || lineNum > parsed.lines.length) return false;
  if (isFenceLine(parsed, lineNum)) return false;
  const text = parsed.lines[lineNum - 1]!.text;
  if (TABLE_ROW_RE.test(text) || TABLE_SEP_RE.test(text)) return true;
  if (text.includes('|') && !isBlank(text)) {
    const prev = lineNum > 1 ? parsed.lines[lineNum - 2]!.text : '';
    const next = lineNum < parsed.lines.length ? parsed.lines[lineNum]!.text : '';
    if (TABLE_SEP_RE.test(prev) || TABLE_SEP_RE.test(next) || TABLE_ROW_RE.test(prev) || TABLE_ROW_RE.test(next)) {
      return true;
    }
  }
  return false;
}

function isSpecialLine(parsed: ParsedDoc, lineNum: number): boolean {
  if (lineNum <= parsed.frontmatterEnd) return true;
  if (isFenceLine(parsed, lineNum)) return true;
  const text = parsed.lines[lineNum - 1]!.text;
  return (
    isBlank(text) ||
    HEADING_RE.test(text) ||
    HR_RE.test(text) ||
    QUOTE_RE.test(text) ||
    LIST_ITEM_RE.test(text) ||
    isTableLine(parsed, lineNum)
  );
}

function isListLineOrContinuation(parsed: ParsedDoc, lineNum: number): boolean {
  if (lineNum <= parsed.frontmatterEnd || lineNum < 1 || lineNum > parsed.lines.length) return false;
  if (isFenceLine(parsed, lineNum)) return false;
  const text = parsed.lines[lineNum - 1]!.text;
  if (isBlank(text)) return false;
  if (LIST_ITEM_RE.test(text)) return true;
  // Indented continuation line directly belonging to a list block above.
  if (/^(?:[ \t]{2,})/.test(text) && !HEADING_RE.test(text) && !QUOTE_RE.test(text) && !isTableLine(parsed, lineNum)) {
    for (let i = lineNum - 1; i > parsed.frontmatterEnd; i--) {
      if (isFenceLine(parsed, i)) return false;
      const t = parsed.lines[i - 1]!.text;
      if (isBlank(t)) return false;
      if (LIST_ITEM_RE.test(t)) return true;
      if (!/^(?:[ \t]{2,})/.test(t)) return false;
    }
  }
  return false;
}

function makeRange(parsed: ParsedDoc, fromLine: number, toLine: number, kind: BlockKind): BlockRange {
  const first = parsed.lines[fromLine - 1]!;
  const last = parsed.lines[toLine - 1]!;
  return { fromLine, toLine, from: first.from, to: last.to, kind };
}

function blockRangeParsed(parsed: ParsedDoc, lineNum: number): BlockRange {
  const total = parsed.lines.length;
  const n = Math.max(1, Math.min(total, Math.floor(lineNum)));

  if (parsed.frontmatterEnd > 0 && n <= parsed.frontmatterEnd) {
    return makeRange(parsed, 1, parsed.frontmatterEnd, 'frontmatter');
  }

  const fence = isFenceLine(parsed, n);
  if (fence) {
    return makeRange(parsed, fence.start, fence.end, 'code');
  }

  const text = parsed.lines[n - 1]!.text;
  if (isBlank(text)) {
    return makeRange(parsed, n, n, 'blank');
  }

  if (HEADING_RE.test(text)) {
    return makeRange(parsed, n, n, 'heading');
  }

  if (HR_RE.test(text) && !LIST_ITEM_RE.test(text)) {
    return makeRange(parsed, n, n, 'hr');
  }

  if (QUOTE_RE.test(text)) {
    let from = n;
    let to = n;
    while (from > parsed.frontmatterEnd + 1 && !isFenceLine(parsed, from - 1) && QUOTE_RE.test(parsed.lines[from - 2]!.text)) {
      from--;
    }
    while (to < total && !isFenceLine(parsed, to + 1) && QUOTE_RE.test(parsed.lines[to]!.text)) {
      to++;
    }
    const kind: BlockKind = CALLOUT_HEAD_RE.test(parsed.lines[from - 1]!.text) ? 'callout' : 'quote';
    return makeRange(parsed, from, to, kind);
  }

  if (isTableLine(parsed, n)) {
    let from = n;
    let to = n;
    while (from > parsed.frontmatterEnd + 1 && isTableLine(parsed, from - 1)) from--;
    while (to < total && isTableLine(parsed, to + 1)) to++;
    return makeRange(parsed, from, to, 'table');
  }

  if (isListLineOrContinuation(parsed, n)) {
    let from = n;
    let to = n;
    while (from > parsed.frontmatterEnd + 1 && isListLineOrContinuation(parsed, from - 1)) from--;
    while (to < total && isListLineOrContinuation(parsed, to + 1)) to++;
    return makeRange(parsed, from, to, 'list');
  }

  // Paragraph: contiguous plain text lines.
  let from = n;
  let to = n;
  while (from > parsed.frontmatterEnd + 1 && !isSpecialLine(parsed, from - 1)) from--;
  while (to < total && !isSpecialLine(parsed, to + 1)) to++;
  return makeRange(parsed, from, to, 'paragraph');
}

/**
 * Identifies the logical Markdown block containing 1-based `lineNum`
 * (frontmatter, heading, fenced code, callout/quote, contiguous list, table, rule, or paragraph).
 */
export function blockRangeAtLine(doc: BlockDocInput, lineNum: number): BlockRange {
  return blockRangeParsed(parseDoc(doc), lineNum);
}

/** Returns all movable/editable logical blocks (excluding frontmatter and blank separator lines) in document order. */
export function listBlocks(doc: BlockDocInput): BlockRange[] {
  const parsed = parseDoc(doc);
  const out: BlockRange[] = [];
  let line = parsed.frontmatterEnd + 1;
  while (line <= parsed.lines.length) {
    const b = blockRangeParsed(parsed, line);
    if (b.kind !== 'blank' && b.kind !== 'frontmatter') out.push(b);
    line = b.toLine + 1;
  }
  return out;
}

function resolveEditableBlock(parsed: ParsedDoc, target: number | BlockRange): BlockRange | null {
  const b = typeof target === 'number' ? blockRangeParsed(parsed, target) : blockRangeParsed(parsed, target.fromLine);
  if (b.kind === 'blank' || b.kind === 'frontmatter') return null;
  return b;
}

function lineOffset(lines: string[], lineNum: number): number {
  const clamped = Math.max(1, Math.min(lines.length, lineNum));
  let offset = 0;
  for (let i = 0; i < clamped - 1; i++) offset += lines[i]!.length + 1;
  return offset;
}

function minimalChange(before: string, after: string): { from: number; to: number; insert: string } {
  let start = 0;
  const maxStart = Math.min(before.length, after.length);
  while (start < maxStart && before[start] === after[start]) start++;
  let endBefore = before.length;
  let endAfter = after.length;
  while (endBefore > start && endAfter > start && before[endBefore - 1] === after[endAfter - 1]) {
    endBefore--;
    endAfter--;
  }
  return { from: start, to: endBefore, insert: after.slice(start, endAfter) };
}

/** Moves the block at `target` up above the preceding logical block, preserving separator blank lines. */
export function moveBlockUp(doc: BlockDocInput, target: number | BlockRange): BlockTransformResult | null {
  const parsed = parseDoc(doc);
  const cur = resolveEditableBlock(parsed, target);
  if (!cur) return null;

  const blocks = listBlocks(parsed.raw);
  const idx = blocks.findIndex((b) => b.fromLine === cur.fromLine && b.toLine === cur.toLine);
  if (idx <= 0) return null;

  const prev = blocks[idx - 1]!;
  const allLines = parsed.lines.map((l) => l.text);
  const prevLines = allLines.slice(prev.fromLine - 1, prev.toLine);
  const gapLines = allLines.slice(prev.toLine, cur.fromLine - 1);
  const curLines = allLines.slice(cur.fromLine - 1, cur.toLine);

  const nextLines = [
    ...allLines.slice(0, prev.fromLine - 1),
    ...curLines,
    ...gapLines,
    ...prevLines,
    ...allLines.slice(cur.toLine),
  ];
  const text = nextLines.join('\n');
  const fromLine = prev.fromLine;
  const toLine = fromLine + curLines.length - 1;
  return {
    text,
    changes: minimalChange(parsed.raw, text),
    fromLine,
    toLine,
    anchor: lineOffset(nextLines, fromLine),
  };
}

/** Moves the block at `target` down below the following logical block, preserving separator blank lines. */
export function moveBlockDown(doc: BlockDocInput, target: number | BlockRange): BlockTransformResult | null {
  const parsed = parseDoc(doc);
  const cur = resolveEditableBlock(parsed, target);
  if (!cur) return null;

  const blocks = listBlocks(parsed.raw);
  const idx = blocks.findIndex((b) => b.fromLine === cur.fromLine && b.toLine === cur.toLine);
  if (idx < 0 || idx >= blocks.length - 1) return null;

  const next = blocks[idx + 1]!;
  const allLines = parsed.lines.map((l) => l.text);
  const curLines = allLines.slice(cur.fromLine - 1, cur.toLine);
  const gapLines = allLines.slice(cur.toLine, next.fromLine - 1);
  const nextBlockLines = allLines.slice(next.fromLine - 1, next.toLine);

  const nextLines = [
    ...allLines.slice(0, cur.fromLine - 1),
    ...nextBlockLines,
    ...gapLines,
    ...curLines,
    ...allLines.slice(next.toLine),
  ];
  const text = nextLines.join('\n');
  const fromLine = cur.fromLine + nextBlockLines.length + gapLines.length;
  const toLine = fromLine + curLines.length - 1;
  return {
    text,
    changes: minimalChange(parsed.raw, text),
    fromLine,
    toLine,
    anchor: lineOffset(nextLines, fromLine),
  };
}

/** Reorders a block directly before or after another block (used by drag-to-reorder). */
export function moveBlockToLine(
  doc: BlockDocInput,
  from: number | BlockRange,
  targetLine: number,
  side: 'before' | 'after' = 'before',
): BlockTransformResult | null {
  const parsed = parseDoc(doc);
  const src = resolveEditableBlock(parsed, from);
  if (!src) return null;

  const blocks = listBlocks(parsed.raw);
  const srcIdx = blocks.findIndex((b) => b.fromLine === src.fromLine && b.toLine === src.toLine);
  if (srcIdx < 0) return null;

  // Find target block (falling back to nearest block if dropped on a blank line).
  let dstIdx = blocks.findIndex((b) => targetLine >= b.fromLine && targetLine <= b.toLine);
  if (dstIdx < 0) {
    dstIdx = blocks.findIndex((b) => b.fromLine > targetLine);
    if (dstIdx < 0) {
      dstIdx = blocks.length - 1;
      side = 'after';
    } else {
      side = 'before';
    }
  }
  if (dstIdx === srcIdx) return null;

  let insertIdx = side === 'before' ? dstIdx : dstIdx + 1;
  if (insertIdx === srcIdx || insertIdx === srcIdx + 1) return null;

  const allLines = parsed.lines.map((l) => l.text);
  const prefixLines = parsed.frontmatterEnd > 0 ? allLines.slice(0, parsed.frontmatterEnd) : [];
  const blockTexts = blocks.map((b) => allLines.slice(b.fromLine - 1, b.toLine));

  const [moved] = blockTexts.splice(srcIdx, 1);
  if (!moved) return null;
  if (insertIdx > srcIdx) insertIdx--;
  blockTexts.splice(insertIdx, 0, moved);

  const rebuilt: string[] = [...prefixLines];
  let landedFromLine = 1;
  blockTexts.forEach((linesOfBlock, i) => {
    if (rebuilt.length > 0) rebuilt.push('');
    if (i === insertIdx) landedFromLine = rebuilt.length + 1;
    rebuilt.push(...linesOfBlock);
  });

  const text = rebuilt.join('\n');
  if (text === parsed.raw) return null;
  const toLine = landedFromLine + moved.length - 1;
  return {
    text,
    changes: minimalChange(parsed.raw, text),
    fromLine: landedFromLine,
    toLine,
    anchor: lineOffset(rebuilt, landedFromLine),
  };
}

/** Duplicates a block directly below itself, separated by a blank line. */
export function duplicateBlock(doc: BlockDocInput, target: number | BlockRange): BlockTransformResult | null {
  const parsed = parseDoc(doc);
  const cur = resolveEditableBlock(parsed, target);
  if (!cur) return null;

  const blockText = parsed.raw.slice(cur.from, cur.to);
  const insert = `\n\n${blockText}`;
  const text = `${parsed.raw.slice(0, cur.to)}${insert}${parsed.raw.slice(cur.to)}`;
  const count = cur.toLine - cur.fromLine + 1;
  const fromLine = cur.toLine + 2;
  const toLine = fromLine + count - 1;
  return {
    text,
    changes: { from: cur.to, to: cur.to, insert },
    fromLine,
    toLine,
    anchor: cur.to + 2,
  };
}

/** Deletes a block cleanly, collapsing adjacent duplicate blank lines. */
export function deleteBlock(doc: BlockDocInput, target: number | BlockRange): BlockTransformResult | null {
  const parsed = parseDoc(doc);
  const cur = resolveEditableBlock(parsed, target);
  if (!cur) return null;

  const allLines = parsed.lines.map((l) => l.text);
  let startIdx = cur.fromLine - 1;
  let endIdx = cur.toLine; // exclusive

  // Collapse surrounding separator blank lines cleanly without touching frontmatter.
  const hasBlankAfter = endIdx < allLines.length && isBlank(allLines[endIdx]!);
  const hasBlankBefore = startIdx > parsed.frontmatterEnd && isBlank(allLines[startIdx - 1]!);

  if (hasBlankAfter) {
    endIdx++;
  } else if (hasBlankBefore) {
    startIdx--;
  }

  const nextLines = [...allLines.slice(0, startIdx), ...allLines.slice(endIdx)];
  const text = nextLines.join('\n');
  const landingLine = Math.max(1, Math.min(nextLines.length || 1, startIdx + 1));
  return {
    text,
    changes: minimalChange(parsed.raw, text),
    fromLine: landingLine,
    toLine: landingLine,
    anchor: nextLines.length ? lineOffset(nextLines, landingLine) : 0,
  };
}

/** Strips existing block-level Markdown prefixes so a block can be converted cleanly into another kind. */
function stripBlockMarkers(lines: string[], kind: BlockKind): string[] {
  if (kind === 'code') {
    const inner = lines.slice();
    if (inner.length && FENCE_RE.test(inner[0]!)) inner.shift();
    if (inner.length && FENCE_RE.test(inner[inner.length - 1]!)) inner.pop();
    return inner.length ? inner : [''];
  }
  if (kind === 'callout') {
    const out: string[] = [];
    lines.forEach((raw, i) => {
      const noQuote = raw.replace(/^[ \t]{0,3}>[ \t]?/, '');
      if (i === 0) {
        const afterTag = noQuote.replace(/^\[![\w-]+\][+-]?[ \t]*/, '').trim();
        if (afterTag) out.push(afterTag);
      } else {
        out.push(noQuote);
      }
    });
    return out.length ? out : [''];
  }
  if (kind === 'quote') {
    return lines.map((l) => l.replace(/^[ \t]{0,3}>[ \t]?/, ''));
  }
  if (kind === 'heading') {
    return lines.map((l) => l.replace(/^[ \t]{0,3}#{1,6}[ \t]+/, '').replace(/[ \t]+#+[ \t]*$/, ''));
  }
  if (kind === 'list') {
    return lines.map((l) => l.replace(/^[ \t]*(?:[-*+]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?/, ''));
  }
  return lines.slice();
}

/**
 * Converts a logical Markdown block into one of the 7 target block types:
 * `heading1`, `heading2`, `bullet`, `task`, `quote`, `callout`, or `paragraph`.
 */
export function turnBlockInto(
  doc: BlockDocInput,
  range: number | BlockRange,
  target: BlockTurnTarget,
): BlockTransformResult | null {
  const parsed = parseDoc(doc);
  const cur = resolveEditableBlock(parsed, range);
  if (!cur) return null;

  const rawLines = parsed.lines.slice(cur.fromLine - 1, cur.toLine).map((l) => l.text);
  const contentLines = stripBlockMarkers(rawLines, cur.kind);
  const nonEmpty = contentLines.map((l) => l.trim()).filter(Boolean);
  const joined = nonEmpty.join(' ');

  let replacementLines: string[];
  switch (target) {
    case 'heading1':
      replacementLines = [`# ${joined}`.trimEnd()];
      break;
    case 'heading2':
      replacementLines = [`## ${joined}`.trimEnd()];
      break;
    case 'bullet':
      replacementLines = (nonEmpty.length ? nonEmpty : ['']).map((l) => `- ${l}`.trimEnd());
      break;
    case 'task':
      replacementLines = (nonEmpty.length ? nonEmpty : ['']).map((l) => `- [ ] ${l}`.trimEnd());
      break;
    case 'quote':
      replacementLines = contentLines.map((l) => (l.trim() ? `> ${l}` : '>'));
      break;
    case 'callout':
      replacementLines = ['> [!note]', ...contentLines.map((l) => (l.trim() ? `> ${l}` : '>'))];
      break;
    case 'paragraph':
      replacementLines = contentLines.length ? contentLines : [''];
      break;
  }

  const insert = replacementLines.join('\n');
  const text = `${parsed.raw.slice(0, cur.from)}${insert}${parsed.raw.slice(cur.to)}`;
  const fromLine = cur.fromLine;
  const toLine = cur.fromLine + replacementLines.length - 1;
  return {
    text,
    changes: { from: cur.from, to: cur.to, insert },
    fromLine,
    toLine,
    anchor: cur.from + insert.length,
  };
}

// ── CodeMirror 6 Gutter & Drag-to-Reorder Extension ─────────────────────────────────────────────────────────────────

const BLOCK_DRAG_MIME = 'application/x-nv-block';
let activeDrag: { view: EditorView; fromLine: number } | null = null;

interface DropHint {
  line: number;
  side: 'before' | 'after';
}

const setDropHint = StateEffect.define<DropHint | null>();

const dropHintField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    for (const eff of tr.effects) {
      if (eff.is(setDropHint)) {
        const hint = eff.value;
        if (!hint || hint.line < 1 || hint.line > tr.state.doc.lines) return Decoration.none;
        const line = tr.state.doc.line(hint.line);
        const cls = hint.side === 'before' ? 'cm-nv-block-drop-before' : 'cm-nv-block-drop-after';
        return Decoration.set([Decoration.line({ class: cls }).range(line.from)]);
      }
    }
    return tr.docChanged ? Decoration.none : value;
  },
  provide: (f) => EditorView.decorations.from(f),
});

function applyResult(view: EditorView, result: BlockTransformResult | null, userEvent: string): void {
  if (!result) return;
  const nextLen = view.state.doc.length - (result.changes.to - result.changes.from) + result.changes.insert.length;
  view.dispatch({
    changes: result.changes,
    selection: EditorSelection.cursor(Math.max(0, Math.min(nextLen, result.anchor))),
    userEvent,
    scrollIntoView: true,
  });
  view.focus();
}

function openBlockActionMenu(view: EditorView, anchorEl: HTMLElement, fromLine: number): void {
  if (view.state.facet(EditorState.readOnly)) return;
  const block = blockRangeAtLine(view.state.doc, fromLine);
  if (block.kind === 'blank' || block.kind === 'frontmatter') return;

  const blocks = listBlocks(view.state.doc);
  const idx = blocks.findIndex((b) => b.fromLine === block.fromLine && b.toLine === block.toLine);
  const firstLineText = view.state.doc.line(block.fromLine).text;
  const isH1 = block.kind === 'heading' && /^[ \t]{0,3}#[ \t]+/.test(firstLineText);
  const isH2 = block.kind === 'heading' && /^[ \t]{0,3}##[ \t]+/.test(firstLineText);
  const isTaskList = block.kind === 'list' && /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+\[[ xX]\]/.test(firstLineText);
  const isBulletList = block.kind === 'list' && !isTaskList;

  const turnItem = (label: string, target: BlockTurnTarget, icon: MenuItem extends infer T ? T extends { icon?: infer I } ? I : never : never, checked: boolean): MenuItem => ({
    label,
    icon,
    checked,
    run: () => applyResult(view, turnBlockInto(view.state.doc, block, target), 'input.block-turn'),
  });

  const items: MenuItem[] = [
    {
      label: 'Move up',
      icon: 'chevronUp',
      disabled: idx <= 0,
      run: () => applyResult(view, moveBlockUp(view.state.doc, block), 'input.block-move'),
    },
    {
      label: 'Move down',
      icon: 'chevronDown',
      disabled: idx < 0 || idx >= blocks.length - 1,
      run: () => applyResult(view, moveBlockDown(view.state.doc, block), 'input.block-move'),
    },
    {
      label: 'Duplicate',
      icon: 'copy',
      run: () => applyResult(view, duplicateBlock(view.state.doc, block), 'input.block-duplicate'),
    },
    { separator: true },
    {
      label: 'Turn into…',
      icon: 'edit',
      submenu: [
        turnItem('Heading 1', 'heading1', 'heading', isH1),
        turnItem('Heading 2', 'heading2', 'heading', isH2),
        turnItem('Bulleted list', 'bullet', 'list', isBulletList),
        turnItem('Task list', 'task', 'task', isTaskList),
        turnItem('Quote', 'quote', 'quote', block.kind === 'quote'),
        turnItem('Callout', 'callout', 'callout', block.kind === 'callout'),
        turnItem('Paragraph', 'paragraph', 'text', block.kind === 'paragraph'),
      ],
    },
    { separator: true },
    {
      label: 'Delete',
      icon: 'trash',
      danger: true,
      run: () => applyResult(view, deleteBlock(view.state.doc, block), 'delete.block'),
    },
  ];

  openMenu(anchorEl, items);
}

class BlockHandleMarker extends GutterMarker {
  constructor(
    readonly fromLine: number,
    readonly active: boolean,
  ) {
    super();
  }

  eq(other: BlockHandleMarker): boolean {
    return this.fromLine === other.fromLine && this.active === other.active;
  }

  toDOM(view: EditorView): HTMLElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `cm-nv-block-handle${this.active ? ' is-active' : ''}`;
    btn.draggable = true;
    btn.tabIndex = -1;
    btn.title = 'Drag to reorder or click for block actions';
    btn.setAttribute('aria-label', 'Block actions');
    btn.textContent = '⋮⋮';

    let dragged = false;
    btn.addEventListener('dragstart', (ev) => {
      if (view.state.facet(EditorState.readOnly)) {
        ev.preventDefault();
        return;
      }
      dragged = true;
      activeDrag = { view, fromLine: this.fromLine };
      ev.dataTransfer?.setData(BLOCK_DRAG_MIME, String(this.fromLine));
      if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
      btn.classList.add('is-dragging');
    });

    btn.addEventListener('dragend', () => {
      btn.classList.remove('is-dragging');
      activeDrag = null;
      view.dispatch({ effects: setDropHint.of(null) });
      setTimeout(() => {
        dragged = false;
      }, 0);
    });

    btn.addEventListener('mousedown', (ev) => {
      // Keep editor selection intact while opening menu, without blocking drag start.
      if (ev.button !== 0) ev.preventDefault();
    });

    btn.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (dragged) return;
      openBlockActionMenu(view, btn, this.fromLine);
    });

    return btn;
  }
}

function buildHandleMarkers(state: EditorState): RangeSet<GutterMarker> {
  if (state.facet(EditorState.readOnly)) return RangeSet.empty;
  const builder = new RangeSetBuilder<GutterMarker>();
  const activeLine = state.doc.lineAt(state.selection.main.head).number;
  const blocks = listBlocks(state.doc);
  for (const b of blocks) {
    const line = state.doc.line(b.fromLine);
    const isActive = activeLine >= b.fromLine && activeLine <= b.toLine;
    builder.add(line.from, line.from, new BlockHandleMarker(b.fromLine, isActive));
  }
  return builder.finish();
}

const blockMarkersField = StateField.define<RangeSet<GutterMarker>>({
  create: (state) => buildHandleMarkers(state),
  update(value, tr) {
    if (tr.docChanged || tr.selection || tr.reconfigured) return buildHandleMarkers(tr.state);
    return value;
  },
});

function dropTargetAtCoords(view: EditorView, x: number, y: number): DropHint | null {
  const pos = view.posAtCoords({ x, y });
  if (pos === null) return null;
  const line = view.state.doc.lineAt(pos);
  const block = blockRangeAtLine(view.state.doc, line.number);
  if (block.kind === 'frontmatter') return null;
  const topCoords = view.coordsAtPos(view.state.doc.line(block.fromLine).from);
  const botCoords = view.coordsAtPos(view.state.doc.line(block.toLine).to);
  const midY = topCoords && botCoords ? (topCoords.top + botCoords.bottom) / 2 : y;
  const side: 'before' | 'after' = y <= midY ? 'before' : 'after';
  return { line: side === 'before' ? block.fromLine : block.toLine, side };
}

const blockDragHandlers = EditorView.domEventHandlers({
  dragover(ev, view) {
    if (!activeDrag || activeDrag.view !== view) return false;
    if (view.state.facet(EditorState.readOnly)) return false;
    ev.preventDefault();
    if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'move';
    const hint = dropTargetAtCoords(view, ev.clientX, ev.clientY);
    view.dispatch({ effects: setDropHint.of(hint) });
    return true;
  },
  dragleave(ev, view) {
    if (!activeDrag || activeDrag.view !== view) return false;
    const related = ev.relatedTarget as Node | null;
    if (!related || !view.dom.contains(related)) {
      view.dispatch({ effects: setDropHint.of(null) });
    }
    return false;
  },
  drop(ev, view) {
    const dt = ev.dataTransfer;
    const isBlockDrag = (activeDrag && activeDrag.view === view) || dt?.types.includes(BLOCK_DRAG_MIME);
    if (!isBlockDrag) return false;
    if (view.state.facet(EditorState.readOnly)) return false;
    ev.preventDefault();
    ev.stopPropagation();

    const fromLine = activeDrag?.fromLine ?? Number(dt?.getData(BLOCK_DRAG_MIME) ?? '0');
    activeDrag = null;
    const hint = dropTargetAtCoords(view, ev.clientX, ev.clientY);
    view.dispatch({ effects: setDropHint.of(null) });
    if (!fromLine || !hint) return true;

    const moved = moveBlockToLine(view.state.doc, fromLine, hint.line, hint.side);
    applyResult(view, moved, 'input.block-reorder');
    return true;
  },
});

/** CodeMirror 6 extension adding hover/active block drag & action handles in the left gutter. */
export function blockHandlesExtension(): Extension {
  return [
    blockMarkersField,
    dropHintField,
    gutter({
      class: 'cm-nv-block-gutter',
      markers: (view) => view.state.field(blockMarkersField),
      initialSpacer: () => new BlockHandleMarker(1, false),
    }),
    blockDragHandlers,
  ];
}
