// Any note as a mind map (3.1 wave A, #18): its headings and list items as branches from its title, laid out to both
// sides like a hand-drawn map. The tree comes from the note's lines (src/shared/outline.ts reads the lists), so each
// node knows its line and a click goes there. Branches can be folded; the layout makes room for what is open.

import { indentWidth, itemWords, LIST_ITEM } from './outline';

export interface MapNode {
  /** The line it comes from (0-based), -1 for the note's title. */
  line: number;
  label: string;
  kind: 'root' | 'heading' | 'item' | 'task' | 'done';
  children: MapNode[];
}

/** Markdown marks taken off a label: links read as their words, emphasis and code marks go. */
export function plainLabel(text: string): string {
  return text
    .replace(/!?\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/!?\[\[([^\]]+)\]\]/g, (_m, t: string) => t.split('#')[0].split('/').pop() ?? t)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|~~|==|`)/g, '')
    .replace(/(^|\s)[*_]([^*_]+)[*_]/g, '$1$2')
    .replace(/\s+\^[\w-]+$/, '')
    .trim();
}

/** The note's tree: headings by level, list items by indent under the heading they sit in. */
export function mindTree(text: string, title: string, tabSize = 4): MapNode {
  const root: MapNode = { line: -1, label: title, kind: 'root', children: [] };
  const lines = text.split('\n');
  /** Open headings by level. */
  const heads: { level: number; node: MapNode }[] = [];
  /** Open list items by indent, under the current heading. */
  let items: { indent: number; node: MapNode }[] = [];
  let fence = false;
  let i = 0;
  if (lines[0]?.trim() === '---') {
    for (i = 1; i < lines.length && lines[i].trim() !== '---'; i++);
    i++;
  }
  for (; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(```|~~~)/.test(line)) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    const h = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (h) {
      const level = h[1].length;
      const label = plainLabel(h[2]);
      // A first heading that only repeats the title is the root itself.
      if (!root.children.length && !heads.length && label.toLowerCase() === title.toLowerCase()) continue;
      while (heads.length && heads[heads.length - 1].level >= level) heads.pop();
      const node: MapNode = { line: i, label, kind: 'heading', children: [] };
      (heads.length ? heads[heads.length - 1].node : root).children.push(node);
      heads.push({ level, node });
      items = [];
      continue;
    }
    const m = LIST_ITEM.exec(line);
    if (!m) {
      if (line.trim() && indentWidth(line, tabSize) === 0) items = [];
      continue;
    }
    const indent = indentWidth(line, tabSize);
    while (items.length && items[items.length - 1].indent >= indent) items.pop();
    const box = m[4] ?? '';
    const node: MapNode = { line: i, label: plainLabel(itemWords(line)) || '…', kind: box ? (/\[ \]/.test(box) ? 'task' : 'done') : 'item', children: [] };
    (items.length ? items[items.length - 1].node : heads.length ? heads[heads.length - 1].node : root).children.push(node);
    items.push({ indent, node });
  }
  return root;
}

export interface PlacedNode {
  node: MapNode;
  x: number;
  y: number;
  w: number;
  h: number;
  side: -1 | 0 | 1;
  depth: number;
  /** The branch colour's index (each of the root's branches has its own). */
  branch: number;
  parent: PlacedNode | null;
  folded: boolean;
  hidden: number;
}

const ROW = 34;
const GAP_X = 56;

/** A label's width on the map, near enough (characters times an average width, within bounds). */
export function labelWidth(label: string, depth: number): number {
  const per = depth === 0 ? 10.5 : depth === 1 ? 8.4 : 7.6;
  return Math.max(depth === 0 ? 120 : 48, Math.min(depth === 0 ? 360 : 280, Math.round(label.length * per + (depth === 0 ? 40 : 24))));
}

const countAll = (n: MapNode): number => n.children.reduce((s, c) => s + 1 + countAll(c), 0);

/**
 * Places every open node: the root in the middle, its branches split to the right and left by size, each subtree
 * stacked so siblings never overlap. Folded nodes' children are left out (with how many are hidden).
 */
/** `measure` gives a label's real drawn width when the window can tell; the estimate stands in otherwise. */
export function layoutMap(root: MapNode, folded: ReadonlySet<number>, measure: (label: string, depth: number) => number = labelWidth): PlacedNode[] {
  const out: PlacedNode[] = [];
  const span = (n: MapNode, depth: number): number => {
    if (folded.has(n.line) || !n.children.length) return depth === 1 ? ROW + 10 : ROW;
    return Math.max(depth === 1 ? ROW + 10 : ROW, n.children.reduce((s, c) => s + span(c, depth + 1), 0));
  };
  const rootW = measure(root.label, 0);
  const top: PlacedNode = { node: root, x: -rootW / 2, y: -24, w: rootW, h: 48, side: 0, depth: 0, branch: -1, parent: null, folded: false, hidden: 0 };
  out.push(top);
  // Branches split by their size so both sides weigh about the same; the first ones go right.
  const right: MapNode[] = [];
  const left: MapNode[] = [];
  let rs = 0;
  let ls = 0;
  for (const c of root.children) {
    const s = span(c, 1);
    if (rs <= ls) {
      right.push(c);
      rs += s;
    } else {
      left.push(c);
      ls += s;
    }
  }
  const place = (n: MapNode, depth: number, side: -1 | 1, xEdge: number, yTop: number, branch: number, parent: PlacedNode) => {
    const h = span(n, depth);
    // A branch with children also carries its fold dot (and the hidden count when folded) beside the label.
    const w = measure(n.label, depth) + (n.children.length ? (folded.has(n.line) ? 40 : 28) : 0) + (n.kind === 'task' || n.kind === 'done' ? 20 : 0);
    const isFolded = folded.has(n.line) && n.children.length > 0;
    const p: PlacedNode = { node: n, x: side > 0 ? xEdge : xEdge - w, y: yTop + h / 2 - (depth === 1 ? 17 : 13), w, h: depth === 1 ? 34 : 26, side, depth, branch, parent, folded: isFolded, hidden: isFolded ? countAll(n) : 0 };
    out.push(p);
    if (isFolded) return;
    let y = yTop;
    const next = side > 0 ? xEdge + w + GAP_X : xEdge - w - GAP_X;
    for (const c of n.children) {
      place(c, depth + 1, side, next, y, branch, p);
      y += span(c, depth + 1);
    }
  };
  const stack = (list: MapNode[], side: -1 | 1, total: number, offset: number) => {
    let y = -total / 2;
    list.forEach((c, i) => {
      place(c, 1, side, side > 0 ? rootW / 2 + GAP_X + 8 : -rootW / 2 - GAP_X - 8, y, i * 2 + offset, top);
      y += span(c, 1);
    });
  };
  stack(right, 1, rs, 0);
  stack(left, -1, ls, 1);
  return out;
}
