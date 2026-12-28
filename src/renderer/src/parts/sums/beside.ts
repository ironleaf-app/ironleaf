// Where the small "+$1,200" goes beside a number that has just moved: after it, over it or under it, whichever has nothing
// there already. With no free place there is only the tint. Looked for a few at a time, so many numbers don't hold a drag up.

const A_FRAME = 24;
const HIGH = 15;
const placed = new WeakMap<HTMLElement, { left: number; top: number; wide: number; box: DOMRect | null }>();

/** Gives each its place; true when some are still to be done. */
export function placeChanges(els: readonly HTMLElement[]): boolean {
  let left = A_FRAME;
  const out: [HTMLElement, string][] = [];
  const taken = els.flatMap((el) => (el.dataset.at && placed.get(el)?.box) || []);
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) continue;
    const wide = el.dataset.by!.length * 7 + 10;
    const had = placed.get(el);
    if (had && el.dataset.at && Math.abs(had.left - r.left) < 3 && Math.abs(had.top - r.top) < 3 && wide <= had.wide) continue;
    if (!left--) break;
    const own = had?.box ? taken.indexOf(had.box) : -1;
    if (own >= 0) taken.splice(own, 1);
    const [at, box] = spot(el, r, wide, taken);
    if (box) taken.push(box);
    placed.set(el, { left: r.left, top: r.top, wide, box });
    out.push([el, at]);
  }
  for (const [el, at] of out) el.dataset.at = at;
  return left < 0;
}

function spot(el: HTMLElement, r: DOMRect, wide: number, taken: readonly DOMRect[]): [string, DOMRect | null] {
  const page = (el.closest('.d-sheet, .x-sums-slip') ?? document.body).getBoundingClientRect();
  for (const [at, x, y] of [['after', r.right + 4, r.top + (r.height - HIGH) / 2], ['over', r.left, r.top - HIGH], ['under', r.left, r.bottom + 1]] as const) {
    const box = new DOMRect(x, y, wide, HIGH);
    if (box.right < page.right && y > page.top && !taken.some((t) => meet(t, box)) && !wordsIn(el, box)) return [at, box];
  }
  return ['none', null];
}

const meet = (a: DOMRect, b: DOMRect): boolean => a.left < b.right && a.right > b.left && a.top + 3 < b.bottom && a.bottom - 3 > b.top;

function wordsIn(el: HTMLElement, box: DOMRect): boolean {
  const y = box.top + HIGH / 2;
  for (const x of [box.left + 2, box.left + box.width / 2, box.right - 2]) {
    const on = document.elementFromPoint(x, y);
    if (on && on !== el && on.closest('.x-sums-n, button, img, svg, input')) return true;
    const caret = document.caretRangeFromPoint(x, y);
    const node = caret?.startContainer;
    if (!(node instanceof Text) || el.contains(node)) continue;
    const range = document.createRange();
    range.setStart(node, Math.max(0, caret!.startOffset - 1));
    range.setEnd(node, Math.min(node.length, caret!.startOffset + 1));
    if (range.toString().trim() && [...range.getClientRects()].some((r) => meet(r, box))) return true;
  }
  return false;
}
