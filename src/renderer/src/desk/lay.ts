// How the sheets lie: which are open, which are folded to their edge, and how wide each one is. A pure sum over the
// room there is, so the desk never scrolls sideways, nothing is ever half covered, and the sheet in front always shows
// in full. The sheets either side of it open while they fit; the rest fold to a spine you can still read.

import type { TabState } from '../state/workspace';

/** What a kind of sheet needs, in CSS pixels. `max: Infinity` is a sheet that wants the whole desk (a map, a table). */
export interface Room {
  min: number;
  ideal: number;
  max: number;
  /** On a big desk, how wide it is rather than leave what lies beside it wider than that is read at. */
  big?: number;
}

export const SPINE = 46;
/** Between two open sheets, and between a sheet and a spine. */
export const GAP = 14;
export const TUCK = 2;
/** Folded edges shown on each side of what is open. The rest lie in one pile at the far end: the desk is for reading. */
export const edgesIn = (width: number): number => Math.max(2, Math.min(6, Math.floor(width / 380)));
/** Spare desk at least this wide shows the neighbours of the sheet in front. */
export const NEARBY = 290;
const NEARBY_IDEAL = 350;
/** A look at a note reads well from this wide. With room past it, what lies near that note is shown there too. */
export const LOOK = 640;
/** Less desk than this left over is a page a little wider, not a page out of line with the last. */
const ALONE = 320;

// A sheet is opened beside another only with room to be read in: rather one page at its ease than three squeezed.
const NOTE: Room = { min: 620, ideal: 860, max: 980 };
// A list is read at 500, its facts under each name; given the room, they stand in columns.
const LIST: Room = { min: 500, ideal: 1120, max: 1360, big: 1700 };
const SHORT: Room = { min: 500, ideal: 900, max: 1160, big: 1500 };
const TALK: Room = { min: 480, ideal: 640, max: 800 };
const PAGE: Room = { min: 780, ideal: 1080, max: 1300, big: 1700 };
/** Two things side by side: a list and what is read or added up beside it. */
const PAIR: Room = { min: 780, ideal: 1200, max: 2000 };
export const WHOLE: Room = { min: 780, ideal: 1200, max: Infinity };

const WHOLE_DESK = new Set<TabState['type']>(['graph', 'canvas', 'drawing', 'view', 'records', 'dashboards', 'timeline', 'assets', 'stickies', 'binder', 'project-file', 'team', 'shared-space', 'shared-spaces']);

const PAIRS = new Set<TabState['type']>(['area', 'bin', 'reading', 'review', 'rules', 'templates']);

/** What a sheet shows: itself, or for an empty one the page it stands for, a dashboard chosen to open on or Today. */
export const standsFor = (tab: TabState, start: string | null, today: boolean): TabState => (tab.type !== 'empty' ? tab : start ? { ...tab, type: 'canvas', path: start } : today ? { ...tab, type: 'today' } : tab);

export function roomFor(tab: Pick<TabState, 'type' | 'path' | 'mode'>): Room {
  if (tab.type === 'note' || tab.type === 'loose') return tab.mode === 'page' ? { min: 780, ideal: 1120, max: 1360 } : NOTE;
  if (tab.type === 'today' || tab.type === 'home') return { min: 780, ideal: 1220, max: 1400 };
  if (tab.type === 'tasks') return { min: 560, ideal: 1160, max: 1400, big: 1700 };
  if (tab.type === 'meetings') return { min: 780, ideal: 1160, max: 1400, big: 1700 };
  if (tab.type === 'type' && !/^type:(?:note)?(?:[?#]|$)/.test(tab.path ?? 'type:')) return PAGE;
  if (tab.type === 'type' || tab.type === 'tidy') return LIST;
  if (tab.type === 'inbox' || tab.type === 'bookmarks' || tab.type === 'tag') return SHORT;
  if (tab.type === 'index') return { min: 500, ideal: 900, max: 1760 };
  if (tab.type === 'people') return tab.path?.startsWith('person:') ? { min: 640, ideal: 1040, max: 1300 } : LIST;
  // A pack's parts stand two abreast where there is room for it.
  if (tab.type === 'module') return { min: 780, ideal: 1200, max: 1760 };
  if (tab.type === 'ask') return TALK;
  if (PAIRS.has(tab.type)) return PAIR;
  // The small windows and the pages stand in rows of three or more, and still leave the page they change in sight.
  if (tab.type === 'look' || tab.type === 'design') return { min: 620, ideal: 1000, max: 1400 };
  if (tab.type === 'empty') return { min: 420, ideal: 640, max: 860 };
  if (WHOLE_DESK.has(tab.type)) return WHOLE;
  return PAGE;
}

export interface Lying {
  id: string;
  x: number;
  width: number;
  folded: boolean;
  piled?: boolean;
}
/** Sheets lying on top of each other at one end of the desk, in their own order. */
export interface Pile {
  side: 'left' | 'right';
  x: number;
  ids: string[];
}
export interface Lay {
  sheets: Lying[];
  piles: Pile[];
  /** Desk left over at the right, wide enough to say something useful in. */
  spare: { x: number; width: number } | null;
}

/** Lays the sheets out left to right in `width` pixels. `spare: false` gives leftover room to the sheets instead. */
export function layDesk(sheets: readonly { id: string; room: Room }[], front: string, width: number, spare = true): Lay {
  if (!sheets.length || width <= 0) return { sheets: [], piles: [], spare: null };
  const at = Math.max(0, sheets.findIndex((s) => s.id === front));
  const edges = edgesIn(width);
  let from = at;
  let to = at;

  const between = (a: boolean, b: boolean) => (a && b ? GAP : TUCK);
  // The first sheet with an edge of its own, and the last: everything past them is in a pile.
  const ownFrom = (lo: number) => (lo > edges ? lo - edges + 1 : 0);
  const ownTo = (hi: number) => (sheets.length - 1 - hi > edges ? hi + edges - 1 : sheets.length - 1);
  const taken = (lo: number, hi: number): number => {
    let sum = 0;
    const a = ownFrom(lo);
    const b = ownTo(hi);
    for (let i = a; i <= b; i++) {
      const open = i >= lo && i <= hi;
      sum += open ? sheets[i].room.min : SPINE;
      if (i > a) sum += between(i - 1 >= lo && i - 1 <= hi, open);
    }
    return sum + (a ? SPINE + TUCK : 0) + (b < sheets.length - 1 ? SPINE + TUCK : 0);
  };
  // Outwards from the sheet in front, one neighbour at a time, the one it came from (its left) first.
  for (;;) {
    if (from > 0 && taken(from - 1, to) <= width) from--;
    else if (to < sheets.length - 1 && taken(from, to + 1) <= width) to++;
    else break;
  }

  const widths = sheets.map((s, i) => (i >= from && i <= to ? s.room.min : SPINE));
  let left = width - taken(from, to);
  if (left < 0) {
    // A window too small even for the sheet in front: it takes what there is.
    widths[at] = Math.max(200, widths[at] + left);
    left = 0;
  }
  // Room to spare goes to the sheet in front first, then its neighbours by distance, up to what each would like.
  const open = sheets.map((_, i) => i).filter((i) => i >= from && i <= to).sort((a, b) => Math.abs(a - at) - Math.abs(b - at) || a - b);
  const grow = (limit: (r: Room) => number) => {
    for (const i of open) {
      const more = Math.min(left, Math.max(0, limit(sheets[i].room) - widths[i]));
      widths[i] += more;
      left -= more;
    }
  };
  grow((r) => r.ideal);
  // A sheet that wants the whole desk has it: nothing lies beside it.
  const whole = open.some((i) => sheets[i].room.max === Infinity);
  let nearby = 0;
  if (spare && !whole && left >= NEARBY + GAP) {
    nearby = Math.min(left - GAP, NEARBY_IDEAL);
    left -= nearby + GAP;
  }
  grow((r) => r.max);
  let aside = 0;
  if (left > 0) {
    if (nearby) {
      const look = Math.min(left, Math.max(0, LOOK - nearby));
      nearby += look;
      left -= look;
      // Too little past the look for anything more: the list has it.
      if (left < GAP + NEARBY) grow((r) => r.big ?? r.max);
      nearby += left;
    }
    // One page alone on a wide desk lies in the middle of it, as wide as it is read at, not stretched to the edges.
    else if (open.length === 1 && !whole && left > ALONE) aside = left / 2;
    else {
      const wide = (i: number) => (whole ? Number(sheets[i].room.max === Infinity) : sheets[i].room.max);
      const all = open.reduce((sum, i) => sum + wide(i), 0);
      for (const i of open) widths[i] += (left * wide(i)) / all;
    }
  }

  const out: Lying[] = [];
  const piles: Pile[] = [];
  const first = ownFrom(from);
  const last = ownTo(to);
  const pile = (side: Pile['side'], some: readonly { id: string }[], where: number) => {
    piles.push({ side, x: where, ids: some.map((s) => s.id) });
    for (const s of some) out.push({ id: s.id, x: where, width: SPINE, folded: true, piled: true });
  };
  let x = aside;
  if (first) {
    pile('left', sheets.slice(0, first), aside);
    x += SPINE;
  }
  for (let i = first; i <= last; i++) {
    const isOpen = i >= from && i <= to;
    if (i) x += between(i - 1 >= from && i - 1 <= to, isOpen);
    out.push({ id: sheets[i].id, x: Math.round(x), width: Math.round(widths[i]), folded: !isOpen });
    x += widths[i];
  }
  if (last < sheets.length - 1) {
    pile('right', sheets.slice(last + 1), Math.round(x + TUCK));
    x += TUCK + SPINE;
  }
  return { sheets: out, piles, spare: nearby ? { x: Math.round(x + GAP), width: Math.round(nearby) } : null };
}
