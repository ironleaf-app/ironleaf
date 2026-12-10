// The project Overview's blocks as balanced columns (3.1.1, 10 Dec 2026). A screenshot at 1375 px: "Your next"
// ended in a tall empty gap because the card beside it ran long, the grid's rows taking the tallest card's height.
// Now each block keeps its own height and drops into the shortest column (placed on a 4 px row grid, in reading
// order), and the last block of a column that still ends short takes a few more of its own rows to meet the longest
// one (or a block standing alone longest gives a few back, down to three), so the columns end together instead of
// leaving holes. People, last, fills the shortest column. The columns are chosen
// once per width or per change of the project's rows, then kept: rows added at a column's foot never move a block.

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

/** Rows each block may add past its base rows to fill its column (by the block's data-ov name). */
export type OvFill = Record<string, number>;

const UNIT = 4;

function blocksOf(el: HTMLElement): HTMLElement[] {
  return [...el.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c.classList.contains('pj-ov-block'));
}

function columnsOf(el: HTMLElement): number {
  const t = getComputedStyle(el).gridTemplateColumns;
  return t && t !== 'none' ? t.trim().split(/\s+/).length : 1;
}

const keyOf = (b: HTMLElement, i: number) => b.dataset.ov ?? `#${i}`;

/** Places every block: its column (chosen once, shortest first, kept after) and its rows (stacked in its column at
 *  its own height, the gap under it included). Returns each column's blocks. */
function place(el: HTMLElement, cols: number, assign: Map<string, number>): HTMLElement[][] {
  const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
  const ends = new Array<number>(cols).fill(0);
  const stacks: HTMLElement[][] = Array.from({ length: cols }, () => []);
  const rows = (b: HTMLElement) => Math.max(1, Math.ceil((b.offsetHeight + gap) / UNIT));
  blocksOf(el).forEach((b, i) => {
    const k = keyOf(b, i);
    let c = assign.get(k);
    if (c === undefined || c >= cols) {
      c = ends.indexOf(Math.min(...ends));
      assign.set(k, c);
    }
    const n = rows(b);
    b.style.gridColumn = String(c + 1);
    b.style.gridRow = `${ends[c] + 1} / span ${n}`;
    ends[c] += n;
    stacks[c].push(b);
  });
  return stacks;
}

function unplace(el: HTMLElement): void {
  delete el.dataset.masonry;
  for (const b of blocksOf(el)) {
    b.style.gridColumn = '';
    b.style.gridRow = '';
  }
}

/** The rows a column's last block with rows to spare shows past (or short of) its base rows, so the columns end
 *  together. Measured on the rows as drawn (rows not drawn count at the block's average row): each column can end
 *  anywhere from its grower's fewest rows (three, data-less) to its most (data-more); the target is the highest of
 *  those lowest ends, and every column takes the end nearest the target from below it. People, holding names
 *  rather than rows, never grows but may sit under a block that does. */
function balance(stacks: HTMLElement[][], have: OvFill): OvFill {
  const bottom = (b: HTMLElement) => b.offsetTop + b.offsetHeight;
  type Col = { k: string; end: number; base: number[]; extra: number[]; avg: number; more: number; less: number };
  const cols: Col[] = [];
  for (const s of stacks) {
    if (!s.length) continue;
    const end = bottom(s[s.length - 1]);
    const grower = s.findLast((b) => b.dataset.ov && (Number(b.dataset.more ?? 0) > 0 || Number(b.dataset.less ?? 0) > 0));
    const k = grower?.dataset.ov ?? '';
    const drawn = grower ? [...grower.querySelectorAll<HTMLElement>('.trow')].map((r) => r.offsetHeight).filter((h) => h > 0) : [];
    const avg = drawn.length ? drawn.reduce((a, b) => a + b, 0) / drawn.length : 0;
    if (!k || !avg) {
      cols.push({ k: '', end, base: [], extra: [], avg: 0, more: 0, less: 0 });
      continue;
    }
    const n = have[k] ?? 0;
    // Back to the base rows: drawn extras come off, given-back rows return at the average.
    const added = n > 0 ? drawn.slice(drawn.length - n) : [];
    const base = n > 0 ? drawn.slice(0, drawn.length - n) : drawn.concat(new Array<number>(-n).fill(avg));
    const natural = end - added.reduce((a, b) => a + b, 0) + (n < 0 ? -n * avg : 0);
    cols.push({ k, end: natural, base, extra: added, avg, more: Number(grower!.dataset.more ?? 0), less: Number(grower!.dataset.less ?? 0) });
  }
  // The lowest each column can end; the target is the highest of those.
  const lowest = (c: Col) => c.end - c.base.slice(c.base.length - c.less).reduce((a, b) => a + b, 0);
  const target = Math.max(0, ...cols.map(lowest));
  let next: OvFill | null = null;
  for (const c of cols) {
    if (!c.k) continue;
    let n = 0;
    let at = c.end;
    while (at > target + 0.5 && -n < c.less) {
      at -= c.base[c.base.length - 1 + n] ?? c.avg;
      n--;
    }
    while (n >= 0 && n < c.more) {
      const h = c.extra[n] ?? c.avg;
      if (at + h > target + 0.5) break;
      at += h;
      n++;
    }
    if (n !== (have[c.k] ?? 0)) next = { ...(next ?? have), [c.k]: n };
  }
  return next ?? have;
}

/** Balanced columns for the Overview at `ref`: returns the extra rows each block shows. `dataKey` changes with the
 *  project's rows; `active` is false while the Overview's panel hides under another tab. */
export function useOvMasonry(ref: RefObject<HTMLDivElement | null>, active: boolean, dataKey: string): OvFill {
  const [fill, setFill] = useState<OvFill>({});
  const [pass, setPass] = useState(0);
  // The columns chosen for this width and these rows, and how many more times the fill may change for them (rows
  // that settle late, as words and fonts load, are measured again; a bound so two near answers never flap).
  const assign = useRef(new Map<string, number>());
  const budget = useRef(8);
  const fillRef = useRef(fill);
  fillRef.current = fill;
  const restart = () => {
    assign.current = new Map();
    budget.current = 8;
    setFill((f) => (Object.keys(f).length ? {} : f));
    setPass((n) => n + 1);
  };
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    restart();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataKey, active]);
  const layout = (): HTMLElement[][] | null => {
    const el = ref.current;
    if (!el || !active || el.offsetWidth === 0) return null;
    // The pairing gate's stack (lib/pairing.ts) answers holes this flow never leaves: measure the grid itself.
    el.removeAttribute('data-pair');
    // Count the columns the page defines, not the ones the last placement made: a block still standing in a third
    // column after the window narrowed to two (a side panel opening) adds an implicit column that the count would
    // keep, and that column took the whole width while the two real ones fell to 0 px, a letter a line.
    for (const b of blocksOf(el)) {
      b.style.gridColumn = '';
      b.style.gridRow = '';
    }
    const cols = columnsOf(el);
    if (cols < 2 || blocksOf(el).length < 2) {
      unplace(el);
      return null;
    }
    el.dataset.masonry = '1';
    return place(el, cols, assign.current);
  };
  const settle = () => {
    const stacks = layout();
    if (!stacks || budget.current <= 0) return;
    const next = balance(stacks, fillRef.current);
    if (next === fillRef.current) return;
    budget.current -= 1;
    fillRef.current = next;
    setFill(next);
  };
  // 3.2: only a new width or rows (pass) settles here; every render re-placed the blocks while dragging.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(settle, [pass]);
  // Rows follow every block's height (a row ticked, fonts settling); a new width chooses the columns again.
  useEffect(() => {
    const el = ref.current;
    if (!el || !active) return;
    let width = el.offsetWidth;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const ro = new ResizeObserver(() => {
      if (el.offsetWidth !== width) {
        width = el.offsetWidth;
        // 3.2: a drag sends a resize per pixel; the columns are chosen again once it settles.
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          timer = null;
          restart();
        }, 150);
        return;
      }
      settle();
    });
    ro.observe(el);
    for (const b of blocksOf(el)) ro.observe(b);
    return () => {
      if (timer) clearTimeout(timer);
      ro.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, active, pass]);
  return fill;
}
