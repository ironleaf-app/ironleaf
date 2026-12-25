// The key to the map: the ink each sort of note is drawn in, and how many there are of each sort and each tag with some of
// them pressed. Pure.

import type { TypeColor } from './note-types';

/** For a sort with no colour of its own: the ones furthest apart first. Stone is kept for plain notes. */
const SPARE: readonly TypeColor[] = ['sky', 'clay', 'sage', 'plum', 'ochre', 'teal', 'slate', 'rose'];

/** An ink for each of the nine biggest sorts: its own, or where a bigger one has that, the next that is free. With more
 *  sorts than inks the small ones go without. */
export function inksOf(sorts: readonly { id: string; own?: TypeColor }[]): Map<string, TypeColor> {
  const inks = new Map<string, TypeColor>();
  const taken = new Set<TypeColor>();
  const give = (id: string, ink: TypeColor) => (inks.set(id, ink), taken.add(ink));
  const biggest = sorts.slice(0, SPARE.length + 1);
  for (const s of biggest) if (s.own && !taken.has(s.own)) give(s.id, s.own);
  for (const s of biggest) {
    const next = SPARE.find((ink) => !taken.has(ink));
    if (next && !inks.has(s.id)) give(s.id, next);
  }
  return inks;
}

export interface Keyed {
  id: string;
  sort: string;
  tags: readonly string[];
}
export type KeyShelf = 'sort' | 'tag';
export type KeyPicks = Readonly<Record<KeyShelf, readonly string[]>>;
export const NO_KEYS: KeyPicks = { sort: [], tag: [] };

const placesOf = (n: Keyed, shelf: KeyShelf): string[] => (shelf === 'sort' ? [n.sort] : Array.from(new Set(n.tags.map((t) => t.toLowerCase()))));
/** Whether a note is one of what is pressed: any of the sorts, and any of the tags. */
export const fitsKey = (n: Keyed, picks: KeyPicks, but?: KeyShelf): boolean => (['sort', 'tag'] as const).every((s) => s === but || !picks[s].length || placesOf(n, s).some((p) => picks[s].includes(p)));

export interface KeySum {
  id: string;
  n: number;
  /** How many there are with nothing pressed. */
  all: number;
}
/** How many there are of each, the biggest first. A line keeps its place while others are pressed, and its number is always
 *  what pressing it shows; `also` is whatever else narrows the map. */
export function keySums(notes: readonly Keyed[], shelf: KeyShelf, picks: KeyPicks, also: (n: Keyed) => boolean = () => true): KeySum[] {
  const sums = new Map<string, KeySum>();
  for (const n of notes) {
    const now = fitsKey(n, picks, shelf) && also(n) ? 1 : 0;
    for (const id of placesOf(n, shelf)) {
      const s = sums.get(id) ?? { id, n: 0, all: 0 };
      s.all += 1;
      s.n += now;
      sums.set(id, s);
    }
  }
  return Array.from(sums.values()).sort((a, b) => b.all - a.all || a.id.localeCompare(b.id));
}
