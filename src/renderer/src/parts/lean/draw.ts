// The note drawn once more, so it can fold: the same drawing as Reading (lib/markdownRender.ts), with every piece of
// shared/lean.ts found in it. A sentence is found by a space no note has, put where the sentence ends before it is drawn and
// taken out again after.

import { isColumnMarker } from '../../../../shared/page-columns';
import type { Block, Lean } from '../../../../shared/lean';
import { renderMarkdown, type RenderEnv } from '../../lib/markdownRender';

/** U+205F, a mathematician's space: Markdown takes it for a space, and so breaks nothing round it. */
const CUT = '\u205f';

/** One thing on the page that stays or rests, and moves as one. */
export interface Unit {
  el: HTMLElement;
  /** Its own pieces, from the first up to but not including the last; none for a list, a quote or a box that only holds others. */
  first: number;
  last: number;
  /** All the pieces in it, those of what is inside it as well. */
  from: number;
  to: number;
  up: Unit | null;
  /** For each of its own pieces, the parts of the line that are its. null when it can't be told apart: it goes as a whole. */
  bits: HTMLElement[][] | null;
  /** A `box` holds others; the `head` always stays; a `stray` is no piece of the note (a rule, a list of contents, the
   *  footnotes) and is there only with every word. */
  kind: Block['kind'] | 'box' | 'head' | 'stray';
}

/** Something on the page with no piece of its own, standing before piece `at`. */
export const beside = (el: HTMLElement, at: number, kind: 'head' | 'stray'): Unit => ({ el, first: at, last: at, from: at, to: at, up: null, bits: null, kind });

/** The note's words with its columns undone (they fold one after another) and a mark where each sentence ends. */
function marked(note: Lean): string {
  const at: number[] = [];
  for (const b of note.blocks) if (b.kind === 'words') for (const [, to] of b.spans.slice(0, -1)) at.push(to);
  let out = '';
  let last = 0;
  const text = note.text.replaceAll(CUT, ' ');
  for (const i of at) {
    out += text.slice(last, i) + CUT;
    last = i;
  }
  out += text.slice(last);
  return /<!--[ \t]*(?:end[ \t]+)?column/i.test(out) ? out.split('\n').map((l) => (isColumnMarker(l) ? '' : l)).join('\n') : out;
}

export const drawnHtml = (note: Lean, env: RenderEnv): string => renderMarkdown(marked(note), env);

const BLOCKS = 'ul, ol, p, pre, div, blockquote, table, h1, h2, h3, h4, h5, h6';
const HOLDS = 'ul, ol, blockquote, .callout, .nv-wordy, .nv-wide, table';

/** A line's words wrapped a sentence at a time. A bold run that goes over the end of one is in both. */
function bitsOf(own: ChildNode[], count: number): HTMLElement[][] | null {
  const bits: HTMLElement[][] = Array.from({ length: count }, () => []);
  let at = 0;
  /** Whether the sentence being read has anything in it yet: a line's end before that belongs to the one before. */
  let begun = false;
  const walk = (nodes: ChildNode[]) => {
    let wrap: HTMLElement | null = null;
    const put = (n: ChildNode) => {
      const br = n.nodeName === 'BR';
      const which = br && !begun && at ? at - 1 : at;
      if (!br && n.textContent?.trim()) begun = true;
      if (!wrap || wrap.dataset.bit !== String(which) || wrap.nextSibling !== n) {
        wrap = document.createElement('span');
        wrap.className = 'x-lean-bit';
        wrap.dataset.bit = String(which);
        n.before(wrap);
        bits[which]?.push(wrap);
      }
      wrap.append(n);
    };
    for (const n of nodes) {
      if (n instanceof Text) {
        let rest: Text = n;
        for (let i = rest.data.indexOf(CUT); i >= 0; i = rest.data.indexOf(CUT)) {
          const next = rest.splitText(i);
          next.deleteData(0, 1);
          if (rest.data) put(rest);
          at++;
          begun = false;
          rest = next;
        }
        if (rest.data) put(rest);
        else rest.remove();
      } else if (n.textContent?.includes(CUT)) walk([...n.childNodes]);
      else put(n);
    }
  };
  walk(own);
  return at === count - 1 ? bits : null;
}

/** Finds every piece on a page `drawnHtml` drew. */
export function findPieces(root: HTMLElement, note: Lean): Unit[] {
  const byLine = new Map<number, HTMLElement[]>();
  for (const el of root.querySelectorAll<HTMLElement>('[data-line]:not(input)')) {
    const line = Number(el.dataset.line);
    byLine.set(line, [...(byLine.get(line) ?? []), el]);
  }
  // A number that rests doesn't make the next one a smaller number.
  for (const ol of root.querySelectorAll('ol')) [...ol.children].forEach((li, i) => ((li as HTMLLIElement).value = ol.start + i));

  const known = new Map<HTMLElement, Unit>();
  const units: Unit[] = [];
  const add = (el: HTMLElement | null | undefined, first: number, last: number, bits: Unit['bits'], kind: Unit['kind']): Unit | null => {
    if (!el || known.has(el)) return null;
    const unit: Unit = { el, first, last, from: first, to: last, up: null, bits, kind };
    known.set(el, unit);
    units.push(unit);
    return unit;
  };
  const taken = new Set<HTMLElement>();
  const find = (line: number, tag: RegExp) => byLine.get(line)?.find((el) => tag.test(el.tagName) && !taken.has(el));
  for (const b of note.blocks) {
    if (b.kind === 'rule') continue;
    if (b.kind === 'row') {
      const table = find(b.line, /^TABLE$/) as HTMLTableElement | undefined;
      if (!table) continue;
      taken.add(table);
      [...table.rows].forEach((row, i) => b.first + i < b.last && add(row, b.first + i, b.first + i + 1, null, 'row'));
      continue;
    }
    if (b.kind === 'title') {
      add(byLine.get(b.line)?.find((el) => el.matches('.callout'))?.querySelector<HTMLElement>(':scope > .callout-title'), b.first, b.last, null, 'title');
      continue;
    }
    if (b.kind === 'code') {
      const el = byLine.get(b.line)?.find((e) => !taken.has(e) && !e.matches('ul, ol, li, p, blockquote'));
      add(el?.closest('pre') ?? el, b.first, b.last, null, 'code');
      continue;
    }
    if (b.item) {
      const li = find(b.line, /^LI$/);
      if (!li) continue;
      taken.add(li);
      const inner = li.querySelector<HTMLElement>(':scope > p');
      if (inner?.dataset.line === String(b.line)) taken.add(inner);
      const own = [...(inner ?? li).childNodes];
      const end = own.findIndex((n) => n instanceof HTMLElement && n.matches(BLOCKS));
      add(li, b.first, b.last, b.kind === 'task' ? null : bitsOf(end < 0 ? own : own.slice(0, end), b.last - b.first), b.kind);
      continue;
    }
    // The first words in a callout are drawn as if they began on the line of its title.
    const el = find(b.line, /^(?:H[1-6]|P)$/) ?? (b.callout >= 0 ? find(note.blocks[b.callout].line, /^P$/) : undefined);
    if (!el) continue;
    taken.add(el);
    add(el, b.first, b.last, b.last - b.first > 1 ? bitsOf([...el.childNodes], b.last - b.first) : null, b.kind);
  }
  // Marks left where the page was drawn in a way the cut didn't foresee.
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) if (n.data.includes(CUT)) n.data = n.data.replaceAll(CUT, '');

  // What holds them, from the inside out.
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    const held = u.el.parentElement?.closest<HTMLElement>(`${HOLDS}, li`);
    if (!held || !root.contains(held) || held === root) continue;
    let box = known.get(held);
    if (!box && held.matches(HOLDS)) box = add(held, u.first, u.first, null, 'box') ?? undefined;
    if (!box) continue;
    u.up = box;
  }
  // A list inside a list is as wide as what is in it.
  for (const u of units) for (let up = u.up; up; up = up.up) {
    up.from = Math.min(up.from, u.from);
    up.to = Math.max(up.to, u.to);
  }
  let next = note.pieces.length;
  for (const el of [...root.children].reverse()) {
    const inside = units.filter((u) => u.kind !== 'stray' && el.contains(u.el));
    if (inside.length) next = Math.min(...inside.map((u) => u.from));
    else if (el instanceof HTMLElement) units.push(beside(el, next, 'stray'));
  }
  for (const u of units) {
    u.el.classList.add('x-lean-unit');
    // What is pressed as one: a sentence, or a line that has none.
    if (u.first < u.last) u.el.classList.toggle('is-line', !u.bits);
  }
  return units;
}
