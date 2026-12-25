// The keys on a page's things: over cards laid out in lines, and on the rows of a list as they come and go.

import type { KeyboardEvent } from 'react';

const CARD = '.lb-open, .rc-open';
const itself = (x: HTMLElement): DOMRect => x.getBoundingClientRect();

/** The card an arrow goes to: Left and Right the ones beside it, Up and Down the nearest in the line above or below. */
export function besides(all: readonly HTMLElement[], from: HTMLElement, key: string, box = itself): HTMLElement | undefined {
  const step = { ArrowLeft: -1, ArrowRight: 1 }[key];
  if (step) return all[all.indexOf(from) + step];
  const me = box(from);
  const down = key === 'ArrowDown';
  const past = all.map((x) => ({ x, at: box(x) })).filter(({ at }) => (down ? at.top >= me.bottom : at.bottom <= me.top));
  const line = down ? Math.min(...past.map((p) => p.at.top)) : Math.max(...past.map((p) => p.at.top));
  const off = (at: DOMRect) => Math.abs(at.left + at.width / 2 - me.left - me.width / 2);
  return past.filter((p) => Math.abs(p.at.top - line) < 4).sort((a, b) => off(a.at) - off(b.at))[0]?.x;
}

export function walkCards(e: KeyboardEvent<HTMLElement>): void {
  if (!e.key.startsWith('Arrow') || !(e.target as HTMLElement).matches(CARD)) return;
  const next = besides([...e.currentTarget.querySelectorAll<HTMLElement>(CARD)], e.target as HTMLElement, e.key, (x) => itself(x.closest('li')!));
  if (!next) return;
  e.preventDefault();
  next.focus();
  next.scrollIntoView({ block: 'nearest' });
}

/** The rows of a list that show, in order. Each is known by its data-id. */
export const rowsOf = (page: HTMLElement | null): HTMLElement[] => [...(page?.querySelectorAll<HTMLElement>('.d-row') ?? [])].filter((x) => x.checkVisibility());

/** The keys on this row, or on the one that took its place once it has left the list. */
export function standOn(page: HTMLElement | null, id: string, at: number): void {
  const all = rowsOf(page);
  (all.find((x) => x.dataset.id === id) ?? all[Math.min(at, all.length - 1)])?.querySelector<HTMLElement>('.d-row-main')?.focus({ preventScroll: true });
}
