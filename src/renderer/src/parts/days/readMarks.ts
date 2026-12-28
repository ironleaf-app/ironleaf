// The same dotted line on a page that is read: each word that leans is found again in the drawn page and wrapped in place.
// Only words already drawn are touched, so nothing from a note is ever read as HTML.

import type { LeaningWord } from '../../../../shared/written-on';
import { idOf } from './known';

const plain = (s: string) => s.toLowerCase().replace(/\s+/g, ' ');
/** Drawn from elsewhere, or not words at all. */
const ELSEWHERE = '.nv-embed, .code-block, .katex, .math-block, .nv-query, .nv-tasks, pre, code, .x-days-word';

/** The drawn blocks that say which line they start at, in order. */
function blocks(root: HTMLElement): { line: number; el: HTMLElement }[] {
  return [...root.querySelectorAll<HTMLElement>('[data-line]')].flatMap((el) => {
    const line = Number(el.dataset.line);
    return Number.isInteger(line) && !el.matches('input') && !el.closest('.nv-embed') ? [{ line, el }] : [];
  });
}

/** How many times the words come up in a stretch of the note before this one does. */
function earlier(lines: readonly string[], from: number, w: LeaningWord, said: string): number {
  const before = plain([...lines.slice(from, w.line), lines[w.line].slice(0, w.day)].join(' '));
  let n = 0;
  for (let i = before.indexOf(said); i >= 0; i = before.indexOf(said, i + said.length)) n++;
  return n;
}

function wrap(el: HTMLElement, said: string, nth: number, id: string): void {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
    if (n.parentElement?.closest(ELSEWHERE)) continue;
    // Spaces are drawn as they are written, bar a line's end, which is one letter too.
    const words = n.data.toLowerCase().replace(/\s/g, ' ');
    for (let i = words.indexOf(said); i >= 0; i = words.indexOf(said, i + said.length)) {
      if (nth-- > 0) continue;
      const range = document.createRange();
      range.setStart(n, i);
      range.setEnd(n, i + said.length);
      const span = document.createElement('span');
      span.className = 'x-days-word';
      span.dataset.day = id;
      span.tabIndex = 0;
      span.role = 'button';
      span.ariaHasPopup = 'dialog';
      range.surroundContents(span);
      return;
    }
  }
}

export function markPage(root: HTMLElement, words: readonly LeaningWord[], text: string): void {
  const lines = text.split('\n');
  const drawn = blocks(root);
  for (const w of words) {
    const id = idOf(w);
    if (root.querySelector(`.x-days-word[data-day="${id}"]`)) continue;
    const at = drawn.findLast((b) => b.line <= w.line);
    const said = plain(lines[w.line].slice(w.day, w.to));
    if (at) wrap(at.el, said, earlier(lines, at.line, w, said), id);
  }
}

export function unmarkPage(root: HTMLElement): void {
  for (const span of root.querySelectorAll('.x-days-word')) {
    const parent = span.parentNode;
    span.replaceWith(...span.childNodes);
    parent?.normalize();
  }
}
