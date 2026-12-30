// How the sheets lie: which are open, which are folded to their edge, and how wide each one is. A pure sum over the
// room there is, so the desk never scrolls sideways, nothing is ever half covered, and the sheet in front always shows
// in full. The page leads: it has all the desk there is, whatever it is and whatever the window, so going from one page to
// the next moves nothing. One other sheet lies open beside it when somebody asks for the two of them, or one column of
// what lies near it, which never has more than its share (tests/desk-lay.test.mjs holds them to that). How wide its
// words run is the page's own affair.

import type { TabState } from '../state/workspace';

/** What a kind of sheet needs, in CSS pixels: under `min` it folds, and at `ideal` it is at its ease. */
export interface Room {
  min: number;
  ideal: number;
  /** It wants the whole desk (a map, a board): nothing is open beside it. */
  whole?: true;
}

export const SPINE = 46;
/** Between two open sheets, and between a sheet and a spine. */
export const GAP = 14;
export const TUCK = 2;
/** Folded edges shown on each side of what is open. The rest lie in one pile at the far end: the desk is for reading. */
export const edgesIn = (width: number): number => Math.max(2, Math.min(6, Math.floor(width / 380)));
/** What lies beside the page is one column, from this wide to this wide. */
export const BESIDE = 300;
export const BESIDE_MOST = 380;
/** A look at a note is read there, so it may be wider. */
export const LOOK_MOST = 600;
/** And never more of the desk than this: the page is what the desk is for. */
export const SHARE = 0.27;

// A sheet is opened beside another only with room to be read in: rather one page at its ease than three squeezed.
const NOTE: Room = { min: 620, ideal: 860 };
// A list is read at 500, its facts under each name; given the room, they stand in columns.
const LIST: Room = { min: 500, ideal: 1120 };
const SHORT: Room = { min: 500, ideal: 900 };
const TALK: Room = { min: 480, ideal: 640 };
const PAGE: Room = { min: 780, ideal: 1080 };
/** Two things side by side: a list and what is read or added up beside it. */
const PAIR: Room = { min: 780, ideal: 1200 };
/** A page of a notebook, with the other pages down its side. */
export const IN_BOOK: Room = { min: 780, ideal: 1240 };
export const WHOLE: Room = { min: 780, ideal: 1200, whole: true };

const WHOLE_DESK = new Set<TabState['type']>(['graph', 'canvas', 'drawing', 'view', 'records', 'dashboards', 'timeline', 'assets', 'stickies', 'project-file', 'team', 'shared-space', 'shared-spaces']);

const PAIRS = new Set<TabState['type']>(['area', 'bin', 'reading', 'review', 'rules', 'templates']);

/** What a sheet shows: itself, or for an empty one the page it stands for, a dashboard chosen to open on or Today. */
export const standsFor = (tab: TabState, start: string | null, today: boolean): TabState => (tab.type !== 'empty' ? tab : start ? { ...tab, type: 'canvas', path: start } : today ? { ...tab, type: 'today' } : tab);

export function roomFor(tab: Pick<TabState, 'type' | 'path' | 'mode'>): Room {
  if (tab.type === 'note' || tab.type === 'loose') return tab.mode === 'page' ? { min: 780, ideal: 1120 } : NOTE;
  if (tab.type === 'today' || tab.type === 'home') return { min: 780, ideal: 1220 };
  if (tab.type === 'tasks') return { min: 560, ideal: 1160 };
  if (tab.type === 'meetings') return { min: 780, ideal: 1160 };
  if (tab.type === 'type' && !/^type:(?:note)?(?:[?#]|$)/.test(tab.path ?? 'type:')) return PAGE;
  if (tab.type === 'type' || tab.type === 'tidy') return LIST;
  if (tab.type === 'inbox' || tab.type === 'bookmarks' || tab.type === 'tag') return SHORT;
  if (tab.type === 'index') return { min: 500, ideal: 900 };
  if (tab.type === 'people') return tab.path?.startsWith('person:') ? { min: 640, ideal: 1040 } : LIST;
  // A pack's parts stand two abreast where there is room for it.
  if (tab.type === 'module') return { min: 780, ideal: 1200 };
  // The plan, and what a try does beside it.
  if (tab.type === 'trial') return { min: 1080, ideal: 1400, whole: true };
  if (tab.type === 'ask') return TALK;
  if (PAIRS.has(tab.type)) return PAIR;
  // The small windows and the pages stand in rows of three or more, and still leave the page they change in sight.
  // The parts of a page on a board, and what can be done with them.
  if (tab.type === 'beside') return { min: 780, ideal: 1320 };
  if (tab.type === 'arrange') return { min: 780, ideal: 1400, whole: true };
  if (tab.type === 'look' || tab.type === 'design') return { min: 620, ideal: 1000 };
  if (tab.type === 'empty') return { min: 420, ideal: 640 };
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
  /** The one column beside the page, when there is room for it. */
  spare: { x: number; width: number } | null;
}

/** How wide the column beside a page is on a desk of `width`; 0 when it would crowd the page. */
export function besideIn(width: number, room: Room, look: boolean): number {
  const wide = Math.round(Math.min(width * SHARE, look ? LOOK_MOST : BESIDE_MOST));
  return wide >= BESIDE && width - wide - GAP >= room.ideal ? wide : 0;
}

/** Lays the sheets out left to right in `width` pixels. `beside`: what the column beside the page would show, if any.
 *  `pair`: the sheet next to it that was asked for beside it; nobody having asked, every other one is folded. */
export function layDesk(sheets: readonly { id: string; room: Room }[], front: string, width: number, beside: 'near' | 'look' | null = 'near', pair: string | null = null): Lay {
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
  // The one asked for beside it lies open with it wherever there is room to use both.
  const own = sheets[at].room;
  const fits = (i: number, lo: number, hi: number) => !!pair && sheets[i]?.id === pair && !own.whole && !sheets[i].room.whole && taken(lo, hi) <= width;
  if (fits(at - 1, at - 1, at)) from--;
  else if (fits(at + 1, at, at + 1)) to++;

  const widths = sheets.map((s, i) => (i >= from && i <= to ? s.room.min : SPINE));
  let left = width - taken(from, to);
  if (left < 0) {
    // A window too small even for the sheet in front: it takes what there is.
    widths[at] = Math.max(200, widths[at] + left);
    left = 0;
  }
  const give = (i: number, most: number) => {
    const more = Math.min(left, Math.max(0, most - widths[i]));
    widths[i] += more;
    left -= more;
  };
  const other = from < at ? from : to > at ? to : -1;
  if (other < 0) give(at, own.ideal);
  else {
    // Half each, or as near to it as what each needs allows: pressing in either moves neither.
    const both = left + widths[at] + widths[other];
    widths[from] = Math.round(Math.min(both - widths[to], Math.max(widths[from], both / 2)));
    widths[to] = both - widths[from];
    left = 0;
  }
  // Beside a page on its own, one column; the page has the rest.
  let nearby = 0;
  if (other < 0 && beside && !own.whole) {
    nearby = besideIn(width - (taken(at, at) - own.min), own, beside === 'look');
    if (nearby) left -= nearby + GAP;
  }
  widths[at] += left;

  const out: Lying[] = [];
  const piles: Pile[] = [];
  const first = ownFrom(from);
  const last = ownTo(to);
  const pile = (side: Pile['side'], some: readonly { id: string }[], where: number) => {
    piles.push({ side, x: where, ids: some.map((s) => s.id) });
    for (const s of some) out.push({ id: s.id, x: where, width: SPINE, folded: true, piled: true });
  };
  let x = 0;
  if (first) {
    pile('left', sheets.slice(0, first), 0);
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
