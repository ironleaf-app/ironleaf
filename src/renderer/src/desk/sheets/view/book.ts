// What every layout of a view draws from: things with a name and values by column, and what can be done to them. A saved
// view gives one of these over notes (notes.tsx), a record view one over its records (views/workspace/recordBook.tsx).

import type { ReactNode } from 'react';
import type { ChoiceColour } from '../../../../../shared/prop-book';
import type { MenuItem } from '../../../components/Menu';

export type Kind = 'text' | 'long' | 'number' | 'money' | 'date' | 'bool' | 'status' | 'person' | 'tags' | 'links' | 'choices' | 'file' | 'url' | 'email' | 'phone';
export type Press = { ctrlKey?: boolean; metaKey?: boolean; button?: number };
/** What letting go here would do, said while it is held. */
export interface Drop {
  words: string;
  run(): void;
}

export interface Book<T> {
  /** The column that is its name. */
  nameKey: string;
  id(t: T): string;
  name(t: T): string;
  label(col: string): string;
  kind(col: string): Kind;
  /** A value drawn, null when there is none. `near`: on a card or a line, beside other values. */
  draw(t: T, col: string, near?: boolean): ReactNode;
  /** The words a cell is changed from. */
  words(t: T, col: string): string;
  /** The day in a column, for the calendar and the timeline. */
  day(t: T, col: string): string | null;
  /** It can be changed where it stands. */
  can(t: T, col: string): boolean;
  /** Words, a day (2026-12-24), a tick; null takes the value off. */
  set(t: T, col: string, next: string | boolean | null): void;
  /** The values a column has already, most used first. */
  used(col: string, t?: T): string[];
  /** The colour a value has, where the column holds choices. */
  tint?(col: string, words: string): ChoiceColour | undefined;
  /** A chooser of the column's own (linking a note), when it has one. */
  choose?(t: T, col: string): boolean;
  open(t: T, e?: Press): void;
  menu(t: T): MenuItem[];
  /** It is a note of its own, so it can go to Recently deleted. */
  owns(t: T): boolean;
  bin(these: T[]): void;
  done(t: T): boolean;
  late?(t: T, col: string): boolean;
  /** Before its name: an action's tick. */
  lead?(t: T): ReactNode;
  lift(e: React.DragEvent, t: T): void;
  /** What is being held, when it is one of these. */
  held(): T | null;
  onto?(held: T, t: T): Drop | null;
  /** An amount in the person's own money. */
  money?(n: number): string;
  /** Shown in Nearby. */
  near?(t: T): void;
}

/** As much of one as tickets on a board need. */
export type TicketBook<T> = Pick<Book<T>, 'id' | 'name' | 'open' | 'menu' | 'done' | 'lead' | 'lift' | 'held' | 'onto' | 'near'> & Partial<Pick<Book<T>, 'label' | 'kind' | 'draw' | 'words' | 'owns' | 'bin'>>;

export interface Group<T> {
  key: string;
  label: ReactNode;
  rows: T[];
  folded?: boolean;
  fold?(): void;
  /** What letting go of something on it would do. */
  take?(t: T): Drop | null;
  menu?(): MenuItem[];
  /** A new one, already in this group. */
  add?(): void;
}

export const ofAll = <T,>(groups: Group<T>[]): T[] => groups.flatMap((g) => g.rows);
export const NUMERIC: ReadonlySet<Kind> = new Set<Kind>(['number', 'money']);

/** Kept on this PC under a name: a convenience, so a full or closed store is no fault. */
export function kept<T>(key: string, or: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T) ?? or;
  } catch {
    return or;
  }
}
export function keep(key: string, v: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    // It is asked for again next time.
  }
}
