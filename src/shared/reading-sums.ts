// What the reading list comes to: how long each page is, how much of it is left, and how many were read each month. Only
// what is known is said: a page nobody has opened yet has no length, and one marked read with all the others has no day.

import type { ReadingItem } from './feeds';
import { isoOf } from './hub';

/** Words read in a minute, at an easy pace. */
export const PACE = 230;
/** This far down is the end of it: the last lines are in sight. */
const END = 0.98;

/** How many words a page has to read: not its properties, its pictures, its links' addresses or the signs round them. */
export function wordsIn(markdown: string): number {
  const text = markdown
    .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '')
    .replace(/!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\]\([^)]*\)/g, ' ')
    .replace(/<[^>]*>/g, ' ');
  return (text.match(/[\p{L}\p{N}]+(?:[’'.,-][\p{L}\p{N}]+)*/gu) ?? []).length;
}

/** Minutes of reading in some words, one at the least. */
export const minutesFor = (words: number): number => Math.max(1, Math.round(words / PACE));

export type Standing = 'part' | 'new' | 'read';
export const standingOf = (i: ReadingItem): Standing => (i.read ? 'read' : i.far ? 'part' : 'new');

/** Minutes still to read, or its whole length once it is read; nothing while no one knows how long it is. */
export const minutesOf = (i: ReadingItem): number | undefined => (i.words ? minutesFor(i.words * (i.read ? 1 : 1 - (i.far ?? 0))) : undefined);

export type Length = 'short' | 'mid' | 'long' | 'unknown';
export function lengthOf(i: ReadingItem): Length {
  const m = minutesOf(i);
  return m === undefined ? 'unknown' : m <= 5 ? 'short' : m <= 15 ? 'mid' : 'long';
}

/** The minutes of them all, and whether some of them have no length to add. */
export function timeFor(items: readonly ReadingItem[]): { minutes: number; more: boolean } {
  const known = items.map(minutesOf).filter((m) => m !== undefined);
  return { minutes: known.reduce((n, m) => n + m, 0), more: known.length < items.length };
}

/** Its reading has got this far down: kept as the furthest yet, and read once the end was in sight. */
export function reach(i: ReadingItem, far: number, now: number): void {
  if (i.read) return;
  i.far = Math.max(i.far ?? 0, Math.min(1, far));
  if (i.far >= END) setRead(i, true, now);
}

/** Marked read, on a day of its own, or not read again: from where it was left, or from the top once it was finished. */
export function setRead(i: ReadingItem, read: boolean, now: number): void {
  if (read === i.read) return;
  i.read = read;
  if (read) i.done = now;
  else {
    delete i.done;
    if ((i.far ?? 0) >= END) delete i.far;
  }
}

export const monthRead = (i: ReadingItem): string | undefined => (i.read && i.done ? isoOf(i.done).slice(0, 7) : undefined);

/** How many were read in each of the last months, this one last. Nothing before the first that has a day. */
export function readByMonth(items: readonly ReadingItem[], now: Date, most = 6): { id: string; year: number; month: number; n: number }[] {
  const by = new Map<string, number>();
  for (const i of items) {
    const m = monthRead(i);
    if (m) by.set(m, (by.get(m) ?? 0) + 1);
  }
  const first = [...by.keys()].reduce((a, b) => (a < b ? a : b), '9999');
  return Array.from({ length: most }, (_, k) => new Date(now.getFullYear(), now.getMonth() - most + 1 + k, 1))
    .map((d) => ({ id: isoOf(d).slice(0, 7), year: d.getFullYear(), month: d.getMonth() }))
    .filter((m) => m.id >= first)
    .map((m) => ({ ...m, n: by.get(m.id) ?? 0 }));
}
