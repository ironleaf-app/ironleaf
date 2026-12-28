// The parts on a note's sheet: a strip above the page, what lies over it, its head and its menu.

import { Suspense } from 'react';
import type { MenuItem } from '../components/Menu';
import { leanNote } from './lean/note';
import { sumsNote } from './sums/note';
import { penNote } from './pen/note';
import { storyNote } from './story/note';
import { sendNote } from './send/note';
import { daysNote } from './days/note';
import { trialNote } from './trial/note';
import { makeNote } from './make/note';
import { figureNote } from './figure/note';
import type { NotePart, NotePlace } from './types';

const NOTES: readonly NotePart[] = [leanNote, sumsNote, penNote, storyNote, sendNote, daysNote, trialNote, makeNote, figureNote];

/** One slot of every part, each drawn only if it has something there. */
export const NoteParts = ({ slot, at }: { slot: 'Above' | 'Over' | 'Head'; at: NotePlace }) => (
  <Suspense fallback={null}>
    {NOTES.map((p, i) => {
      const Part = p[slot];
      return Part ? <Part key={i} {...at} /> : null;
    })}
  </Suspense>
);

export function partMenus(at: { path: string; tabId: string; canEdit: boolean }): { view: MenuItem[]; page: MenuItem[] } {
  const all = NOTES.map((p) => p.menu?.(at) ?? {});
  return { view: all.flatMap((m) => m.view ?? []), page: all.flatMap((m) => m.page ?? []) };
}
