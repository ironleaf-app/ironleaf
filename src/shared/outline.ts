// Outlines in plain Markdown (3.1 wave A, #2 Outliner): a list item and the lines under it are one block. These
// work on the note's lines only, so the file stays an ordinary Markdown list that any app reads. The editor
// (src/renderer/src/editor/outliner.ts) and the mind map (src/shared/mind-map.ts) both read a note through them.

/** A list item's line: its indent, its marker (- * + or 1. 1)), and a tick-box when it has one. */
export const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])(\s+)(\[.\]\s+)?/;

/** How wide a line's leading white space is, tabs counted to the next stop. */
export function indentWidth(line: string, tabSize = 4): number {
  let cols = 0;
  for (const ch of line) {
    if (ch === ' ') cols++;
    else if (ch === '\t') cols += tabSize - (cols % tabSize);
    else break;
  }
  return cols;
}

export function isListItem(line: string): boolean {
  return LIST_ITEM.test(line);
}

/**
 * The last line of the block that starts at list item `i`: the item, every deeper line under it (its children and
 * their words), and blank lines between them. A blank line followed by anything not deeper ends it.
 */
export function blockEnd(lines: readonly string[], i: number, tabSize = 4): number {
  if (!isListItem(lines[i] ?? '')) return i;
  const own = indentWidth(lines[i], tabSize);
  let end = i;
  for (let j = i + 1; j < lines.length; j++) {
    const text = lines[j];
    if (!text.trim()) continue;
    if (indentWidth(text, tabSize) > own) end = j;
    else break;
  }
  return end;
}

/** Whether list item `i` has lines under it (so it can fold, and shows a chevron). */
export function hasChildren(lines: readonly string[], i: number, tabSize = 4): boolean {
  return blockEnd(lines, i, tabSize) > i;
}

/** The list item a line belongs to: the line itself when it is one, else the nearest item above it holding it. */
export function itemOf(lines: readonly string[], i: number, tabSize = 4): number {
  for (let j = i; j >= 0; j--) {
    if (isListItem(lines[j]) && blockEnd(lines, j, tabSize) >= i) return j;
    if (j < i && lines[j].trim() && indentWidth(lines[j], tabSize) === 0 && !isListItem(lines[j])) return -1;
  }
  return -1;
}

/** The item a list item sits under (-1 at the top of its list). */
export function parentOf(lines: readonly string[], i: number, tabSize = 4): number {
  const own = indentWidth(lines[i] ?? '', tabSize);
  for (let j = i - 1; j >= 0; j--) {
    const text = lines[j];
    if (!text.trim()) continue;
    if (!isListItem(text)) {
      if (indentWidth(text, tabSize) === 0) return -1;
      continue;
    }
    if (indentWidth(text, tabSize) < own) return j;
  }
  return -1;
}

/** The item before `i` at the same depth under the same parent (-1 when it is the first). */
export function previousSibling(lines: readonly string[], i: number, tabSize = 4): number {
  const own = indentWidth(lines[i], tabSize);
  for (let j = i - 1; j >= 0; j--) {
    const text = lines[j];
    if (!text.trim()) continue;
    const w = indentWidth(text, tabSize);
    if (!isListItem(text)) {
      if (w <= own) return -1;
      continue;
    }
    if (w === own) return j;
    if (w < own) return -1;
  }
  return -1;
}

/** The item after `i`'s block at the same depth (-1 when it is the last). */
export function nextSibling(lines: readonly string[], i: number, tabSize = 4): number {
  const own = indentWidth(lines[i], tabSize);
  const after = blockEnd(lines, i, tabSize) + 1;
  for (let j = after; j < lines.length; j++) {
    const text = lines[j];
    if (!text.trim()) continue;
    if (isListItem(text) && indentWidth(text, tabSize) === own) return j;
    return -1;
  }
  return -1;
}

export interface LinesEdit {
  lines: string[];
  /** Where the moved item's first line is now. */
  at: number;
}

/**
 * Moves the block at item `i` above its previous sibling (dir -1) or below its next one (dir 1), children and all.
 * Null when there is no sibling that way.
 */
export function moveBlock(lines: readonly string[], i: number, dir: -1 | 1, tabSize = 4): LinesEdit | null {
  if (!isListItem(lines[i] ?? '')) return null;
  const end = blockEnd(lines, i, tabSize);
  const block = lines.slice(i, end + 1);
  if (dir < 0) {
    const prev = previousSibling(lines, i, tabSize);
    if (prev < 0) return null;
    const between = lines.slice(prev, i);
    return { lines: [...lines.slice(0, prev), ...block, ...between, ...lines.slice(end + 1)], at: prev };
  }
  const next = nextSibling(lines, i, tabSize);
  if (next < 0) return null;
  const nextEnd = blockEnd(lines, next, tabSize);
  const other = lines.slice(end + 1, nextEnd + 1);
  return { lines: [...lines.slice(0, i), ...other, ...block, ...lines.slice(nextEnd + 1)], at: i + other.length };
}

/**
 * Indents (or outdents) the block at item `i` one step, children and all. Indenting needs an item above it at the
 * same depth to sit under; outdenting needs it to be under something. Null when the move can't be made.
 */
export function shiftBlock(lines: readonly string[], i: number, back: boolean, unit: string, tabSize = 4): LinesEdit | null {
  if (!isListItem(lines[i] ?? '')) return null;
  const end = blockEnd(lines, i, tabSize);
  if (!back && previousSibling(lines, i, tabSize) < 0) return null;
  if (back && indentWidth(lines[i], tabSize) === 0) return null;
  const out = lines.slice();
  for (let j = i; j <= end; j++) {
    const text = out[j];
    if (!text.trim()) continue;
    if (!back) out[j] = unit + text;
    else if (text.startsWith(unit)) out[j] = text.slice(unit.length);
    else if (text.startsWith('\t')) out[j] = text.slice(1);
    else out[j] = text.replace(new RegExp(`^ {1,${Math.max(1, unit.length)}}`), '');
  }
  return { lines: out, at: i };
}

/** A list item's words without its marker or tick-box (for breadcrumbs and the mind map). */
export function itemWords(line: string): string {
  const m = LIST_ITEM.exec(line);
  return (m ? line.slice(m[0].length) : line).trim();
}

/** The items from the top of the list down to `i` (its breadcrumb), as line numbers. */
export function ancestry(lines: readonly string[], i: number, tabSize = 4): number[] {
  const chain: number[] = [];
  for (let j = parentOf(lines, i, tabSize); j >= 0; j = parentOf(lines, j, tabSize)) chain.unshift(j);
  return chain;
}

/** A list item made a task, its task ticked, or a ticked one unticked (Ctrl+Enter in an outline). */
export function toggleTaskLine(line: string): string {
  const m = LIST_ITEM.exec(line);
  if (!m) {
    const lead = /^\s*/.exec(line)![0];
    return `${lead}- [ ] ${line.slice(lead.length)}`;
  }
  if (m[4]) {
    const done = !/\[ \]/.test(m[4]);
    return m[1] + m[2] + m[3] + (done ? '[ ] ' : '[x] ') + line.slice(m[0].length);
  }
  return m[1] + m[2] + m[3] + '[ ] ' + line.slice(m[0].length);
}

/** One step of indent as the note's lists already write it (two spaces, four, a tab), else `fallback`. */
export function listIndentUnit(lines: readonly string[], tabSize = 4, fallback = '  '): string {
  for (let i = 1; i < lines.length; i++) {
    if (!isListItem(lines[i])) continue;
    const lead = /^\s*/.exec(lines[i])![0];
    if (!lead) continue;
    const parent = parentOf(lines, i, tabSize);
    if (parent < 0) continue;
    const parentLead = /^\s*/.exec(lines[parent])![0];
    if (lead.startsWith(parentLead) && lead.length > parentLead.length) return lead.slice(parentLead.length);
  }
  return fallback;
}
