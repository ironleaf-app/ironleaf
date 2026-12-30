// A page laid out freely, to be read and to be printed. To read, its boxes stand where they were put. On paper it is one
// long strip, made small enough for its width, and each sheet is a window on the next part of it.

import { TOP } from '../../../shared/free-page';
import { cutsOf, paperBox, type Span } from '../../../shared/paper';

/** The paper reaches past its last box, as it does while it is written on. */
export function fitFree(page: HTMLElement): () => void {
  const paper = page.querySelector<HTMLElement>('.fp-paper');
  if (!paper) return () => {};
  const boxes = [...paper.querySelectorAll<HTMLElement>(':scope > .fp-box')];
  const seen = page.closest<HTMLElement>('.reading');
  const fit = () => {
    const fill = seen ? seen.clientHeight - (paper.getBoundingClientRect().top - seen.getBoundingClientRect().top + seen.scrollTop) : 0;
    paper.style.minHeight = `${Math.max(120, Math.floor(fill), ...boxes.map((b) => b.offsetTop + b.offsetHeight + 160))}px`;
    paper.style.minWidth = `${Math.max(0, ...boxes.map((b) => b.offsetLeft + b.offsetWidth + 30))}px`;
  };
  const sizes = new ResizeObserver(fit);
  if (seen) sizes.observe(seen);
  for (const b of boxes) sizes.observe(b);
  fit();
  return () => sizes.disconnect();
}

export interface Strip {
  /** How far down the strip each sheet begins, and all of it, in the lengths it is drawn at. */
  cuts: number[];
  tall: number;
  sheet(i: number): HTMLElement;
}
/** Lays the strip out in `flow`, as wide as the words of its paper. `lines` says where each line in a box is; `ink`, where
 *  anything is drawn on it. */
export function stripOf(flow: HTMLElement, box: ReturnType<typeof paperBox>, lines: (box: HTMLElement) => Span[], ink: readonly DOMRectReadOnly[]): Strip {
  const strip = document.createElement('div');
  strip.className = 'fp-strip';
  strip.append(...flow.childNodes);
  flow.append(strip);
  const paper = strip.querySelector<HTMLElement>('.fp-paper')!;
  const boxes = [...paper.querySelectorAll<HTMLElement>(':scope > .fp-box')];
  const at = strip.getBoundingClientRect();
  const all = [...boxes.map((b) => b.getBoundingClientRect()), ...ink];
  const left = Math.min(72, ...all.map((r) => r.left - at.left));
  const right = Math.max(left + 1, strip.querySelector('.paper-title') ? left + 300 : 0, ...all.map((r) => r.right - at.left));
  const small = Math.min(1, (box.w - 2 * box.x) / (right - left + 2));
  const foot = Math.max(TOP, ...all.map((r) => r.bottom - at.top)) * small;
  strip.style.zoom = String(small);
  strip.style.marginInlineStart = `${-left}px`;
  strip.style.width = `${right}px`;
  paper.style.minHeight = `${foot / small - TOP + 4}px`;
  const top = strip.getBoundingClientRect().top;
  const span = (r: { top: number; bottom: number }): Span => ({ top: r.top - top, bottom: r.bottom - top });
  const whole = [{ top: 0, bottom: TOP * small }, ...boxes.map((b) => span(b.getBoundingClientRect())), ...ink.map((r) => ({ top: (r.top - at.top) * small, bottom: (r.bottom - at.top) * small }))];
  const cuts = cutsOf(whole, boxes.flatMap((b) => lines(b).map(span)), foot, box.h - 2 * box.y);
  return {
    cuts,
    tall: foot,
    sheet: (i) => {
      const cut = document.createElement('div');
      cut.className = 'fp-cut';
      cut.style.height = `${Math.min(box.h - 2 * box.y, (cuts[i + 1] ?? Infinity) - cuts[i])}px`;
      const own = strip.cloneNode(true) as HTMLElement;
      own.style.marginBlockStart = `${-cuts[i] / small}px`;
      cut.append(own);
      return cut;
    },
  };
}
