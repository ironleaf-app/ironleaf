// Something brought in from outside, and the door to taking it apart: from a paste, an email's note, a picture's words, or by hand.

import { useSyncExternalStore } from 'react';
import { frontOf } from '../../../../shared/page-back';
import { docs } from '../../state/docs';
import { openSlip } from '../noticed/open';

export interface HeapWords {
  text: string;
  /** The note it stands in, when it is in one. */
  path?: string;
  /** What to call it. */
  name?: string;
  /** The picture they were read in, kept with them. */
  picture?: string;
}
export function takeItApart(o: HeapWords): void {
  const words = 'Take it apart';
  openSlip({ key: `apart\n${o.path ?? ''}\n${o.text.length}`, by: 'apart', words, rank: 0, on: [], about: [], from: [], acts: [] }, { is: 'slip', label: words, slip: 'apart', with: o }, document.activeElement instanceof HTMLElement ? document.activeElement : null);
}

/** A note's own words, taken apart: the front of it, as it stands this moment. */
export async function takeNoteApart(path: string): Promise<void> {
  const text = frontOf(await docs.acquire(path));
  docs.release(path);
  takeItApart({ text, path });
}

/** The last thing pasted that holds something, and what it holds in words. It is offered once, where it was pasted. */
export interface Pasted { at: string; text: string; says: string }
let now: Pasted | null = null;
let gone: ReturnType<typeof setTimeout> | undefined;
const heard = new Set<() => void>();
/** How long it is offered for. After that it is a paste like any other. */
const STAYS = 45_000;
export function setPasted(next: Pasted | null): void {
  clearTimeout(gone);
  now = next;
  if (next) gone = setTimeout(() => setPasted(null), STAYS);
  heard.forEach((h) => h());
}
/** Whoever is reading it keeps it there. */
export const holdPasted = (): void => { clearTimeout(gone); };
export const usePasted = (at: string): Pasted | null => {
  const p = useSyncExternalStore((h) => (heard.add(h), () => void heard.delete(h)), () => now);
  return p?.at === at ? p : null;
};
