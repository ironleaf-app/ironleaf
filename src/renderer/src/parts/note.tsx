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
import { saidNote } from './said/note';
import { againNote } from './again/note';
import { noticedNote } from './noticed/note';
import { meetsNote } from './meets/note';
import { marginsNote } from './margins/note';
import { backNote } from './back/note';
import { theirsNote } from './theirs/note';
import { readersNote } from './readers/note';
import { heapNote } from './heap/note';
import { spokenNote } from './spoken/note';
import { OneAtATime } from './OneAtATime';
import type { NotePart, NotePlace } from './types';

const NOTES: readonly NotePart[] = [backNote, leanNote, sumsNote, penNote, storyNote, sendNote, daysNote, trialNote, makeNote, figureNote, againNote, saidNote, noticedNote, meetsNote, marginsNote, theirsNote, readersNote, heapNote, spokenNote];

/** What is said above a note: first what this note itself needs, last what was only noticed. */
const SAYS: readonly NotePart[] = [daysNote, theirsNote, readersNote, againNote, saidNote, meetsNote, noticedNote];
export const NoteSays = ({ at }: { at: NotePlace }) => (
  <OneAtATime of={at.path}>
    <Suspense fallback={null}>{SAYS.map(({ Says }, i) => Says && <Says key={i} {...at} />)}</Suspense>
  </OneAtATime>
);

/** What comes under the page while it is written, one at a time too: what was pasted this moment before all else. */
const UNDER: readonly NotePart[] = [heapNote, saidNote, meetsNote, spokenNote];
export const NoteUnder = ({ at }: { at: NotePlace }) => (
  <OneAtATime of={at.path} under>
    <Suspense fallback={null}>{UNDER.map(({ Below }, i) => Below && <Below key={i} {...at} />)}</Suspense>
  </OneAtATime>
);
/** One slot of every part, each drawn only if it has something there. */
export const NoteParts = ({ slot, at }: { slot: 'Above' | 'Over' | 'Head'; at: NotePlace }) => (
  <Suspense fallback={null}>
    {NOTES.map((p, i) => {
      const Part = p[slot];
      return Part ? <Part key={i} {...at} /> : null;
    })}
  </Suspense>
);

export function partMenus(at: { path: string; tabId: string; canEdit: boolean }): { view: MenuItem[]; put: MenuItem[]; page: MenuItem[] } {
  const all = NOTES.map((p) => p.menu?.(at) ?? {});
  return { view: all.flatMap((m) => m.view ?? []), put: all.flatMap((m) => m.put ?? []), page: all.flatMap((m) => m.page ?? []) };
}
