// A short form explains itself: rest the pointer on "SWMS" and what the notes say it stands for is shown, with where that is
// written. While Ctrl is held each one on the page is underlined with dots; nothing is marked otherwise, and the words of
// the page are never touched: the dots are drawn over them.

import type { Meaning, ShortForms } from '../../../../shared/noticed/find/short';
import { shortKey } from '../../../../shared/noticed/find/short';
import { getState, prefs } from '../../state/store';

const REST = 600;
const HELD = 350;
const DOTS = 'gf-short';
const PAGES = '.d-sheet .cm-content, .d-sheet .markdown';
/** Words that lead somewhere of their own already, or aren't words to read. */
const NOT_IN = 'a, button, code, pre, .d-link, .cm-nv-link, .cm-nv-hl-link, .cm-nv-wikilink, .cm-nv-wikilink-source, input, textarea, dialog';

let known: { at: number; of: Promise<Map<string, Meaning[]>> } | null = null;
function forms(): Promise<Map<string, Meaning[]>> {
  const at = getState().revision;
  if (known?.at !== at) known = { at, of: window.nv.noticed.ask<ShortForms>('short', '').then((f) => new Map(Object.entries(f ?? {})), () => new Map()) };
  return known.of;
}
const TERM = /[\p{L}\d][\p{L}\d&/’'-]*/gu;
interface Found { word: string; means: Meaning[]; range: Range }

/** The short forms in one run of text: a term of several words before the words in it. */
function inText(node: Text, of: ReadonlyMap<string, Meaning[]>): Found[] {
  const text = node.data;
  const words = [...text.matchAll(TERM)];
  const out: Found[] = [];
  for (let i = 0; i < words.length; i++) {
    for (let len = Math.min(4, words.length - i); len > 0; len--) {
      const [a, z] = [words[i].index, words[i + len - 1].index + words[i + len - 1][0].length];
      const word = text.slice(a, z);
      const means = of.get(shortKey(word));
      if (!means) continue;
      // The line that says what it means says so already.
      const line = node.parentElement?.closest('.cm-line, p, li, td, h1, h2, h3, h4')?.textContent?.toLowerCase() ?? '';
      if (!means.every((m) => line.includes(m.means.toLowerCase()))) {
        const range = document.createRange();
        range.setStart(node, a);
        range.setEnd(node, z);
        out.push({ word, means, range });
      }
      i += len - 1;
      break;
    }
  }
  return out;
}
const dots = (of: readonly Range[]): void => { if (of.length) CSS.highlights.set(DOTS, new Highlight(...of)); else CSS.highlights.delete(DOTS); };

function under(x: number, y: number): Text | null {
  const at = document.caretRangeFromPoint(x, y);
  const node = at?.startContainer;
  return node instanceof Text && node.parentElement?.closest(PAGES) && !node.parentElement.closest(NOT_IN) ? node : null;
}
const covers = (r: Range, x: number, y: number): boolean => [...r.getClientRects()].some((b) => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom);

/** Listens while the window is open. `show` puts up the sheet that links have; it goes as theirs does. */
export function watchShortForms(show: (word: string, means: readonly Meaning[], rect: DOMRect) => void, leave: () => void): () => void {
  let rest: ReturnType<typeof setTimeout> | undefined;
  let hold: ReturnType<typeof setTimeout> | undefined;
  let on: Found | null = null;
  let held = false;
  let turn = 0;
  const off = () => { if (!on) return; on = null; dots([]); leave(); };
  const move = (e: PointerEvent) => {
    clearTimeout(rest);
    const mine = ++turn;
    if (on && !covers(on.range, e.clientX, e.clientY)) off();
    if (on || e.buttons || e.pointerType === 'touch' || !(e.target instanceof Element) || !e.target.closest(PAGES)) return;
    const [x, y, ctrl] = [e.clientX, e.clientY, e.ctrlKey];
    if (!prefs().hoverPreview && !ctrl) return;
    rest = setTimeout(() => {
      const node = under(x, y);
      if (!node) return;
      void forms().then((of) => {
        const got = of.size ? inText(node, of).find((f) => covers(f.range, x, y)) : undefined;
        // The pointer went on while they were being read.
        if (!got || mine !== turn) return;
        on = got;
        dots([got.range]);
        show(got.word, got.means, got.range.getBoundingClientRect());
      });
    }, REST);
  };
  const all = () => void forms().then((of) => {
    if (!held || !of.size) return;
    const ranges: Range[] = [];
    for (const page of document.querySelectorAll(PAGES)) {
      const walk = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const node = walk.currentNode as Text;
        const b = node.data.trim() ? node.parentElement?.getBoundingClientRect() : undefined;
        if (b && b.bottom > 0 && b.top < innerHeight && !node.parentElement!.closest(NOT_IN)) ranges.push(...inText(node, of).map((f) => f.range));
      }
    }
    if (held) dots(ranges);
  });
  const key = (e: KeyboardEvent) => {
    clearTimeout(rest);
    clearTimeout(hold);
    if (e.key === 'Control' && !e.repeat && !e.shiftKey && !e.altKey) hold = setTimeout(() => ((held = true), all()), HELD);
    else if (e.key !== 'Control') (held && ((held = false), dots([])), off());
  };
  const up = () => { clearTimeout(hold); if (held) ((held = false), dots(on ? [on.range] : [])); };
  // What is pressed or turned over on the sheet itself leaves it there.
  const gone = (e?: Event) => { if (!(e?.target instanceof Element && e.target.closest('.rd-look'))) (clearTimeout(rest), up(), off()); };
  document.addEventListener('pointermove', move, { passive: true });
  document.addEventListener('pointerdown', gone, true);
  document.addEventListener('scroll', gone, { capture: true, passive: true });
  window.addEventListener('keydown', key, true);
  window.addEventListener('keyup', up, true);
  window.addEventListener('blur', gone);
  return () => {
    gone();
    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerdown', gone, true);
    document.removeEventListener('scroll', gone, true);
    window.removeEventListener('keydown', key, true);
    window.removeEventListener('keyup', up, true);
    window.removeEventListener('blur', gone);
  };
}
