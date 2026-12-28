// A pack's records in lanes: one is dragged to another lane, or moved there with Alt and an arrow. The lanes folded away
// are remembered.

import { useState, type ReactNode } from 'react';
import type { MenuItem } from '../../../components/Menu';
import { useNear } from '../../kit/pack';
import { keep, kept, type Press, type TicketBook } from '../view/book';
import { Lanes, type Lane } from '../view/Lanes';

const FOLDED = 'nv-packs-folded';
let carried: { board: string; of: unknown } | null = null;

export interface PackLane<T> {
  id: string;
  label: string;
  rows: T[];
  mark?: string;
  add?(): void;
}

/** `put`: what moving one to a lane does, left out where nothing can be changed. `more`: what a ticket says under its
 *  name. */
export function Board<T>({ name, lanes, id, title, note, open, menu, put, more }: { name: string; lanes: PackLane<T>[]; id(x: T): string; title(x: T): string; note(x: T): string; open(x: T, e?: Press): void; menu(x: T): MenuItem[]; put?(x: T, lane: string): void; more(x: T): ReactNode }) {
  const [folded, setFolded] = useState<string[]>(() => kept<string[]>(FOLDED, []));
  const near = useNear();
  const fold = (key: string) => {
    const next = folded.includes(key) ? folded.filter((x) => x !== key) : [...folded, key];
    setFolded(next);
    keep(FOLDED, next);
  };
  const laneOf = (x: T) => lanes.find((l) => l.rows.some((r) => id(r) === id(x)))?.id;
  const book: TicketBook<T> = {
    id,
    name: title,
    open,
    menu,
    done: () => false,
    lift: (e, x) => {
      carried = { board: name, of: x };
      e.dataTransfer.setData('text/plain', note(x));
      e.dataTransfer.effectAllowed = 'move';
      addEventListener('dragend', () => (carried = null), { once: true, capture: true });
    },
    held: () => (carried?.board === name ? (carried.of as T) : null),
    near: (x) => near(note(x)),
  };
  return (
    <Lanes
      name={name}
      book={book}
      more={more}
      lanes={lanes.map((l): Lane<T> => ({
        key: l.id,
        label: l.label,
        rows: l.rows,
        mark: l.mark ?? 'stone',
        folded: folded.includes(`${name}:${l.id}`),
        fold: () => fold(`${name}:${l.id}`),
        take: (x) => (put && laneOf(x) !== l.id ? { words: `Move ${title(x)} to ${l.label}`, run: () => put(x, l.id) } : null),
        put: put && ((x) => put(x, l.id)),
        add: l.add,
        foot: l.rows.length || l.add ? undefined : <p className="d-said">Nothing here.</p>,
      }))}
    />
  );
}
