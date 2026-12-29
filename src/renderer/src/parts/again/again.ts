// The next one like it, on the window's side: what is due about now, and beginning it.

import { useEffect, useState } from 'react';
import type { NextNote } from '../../../../preload/parts/again';
import type { WeekFacts } from '../../../../shared/again';
import { isoOf } from '../../../../shared/hub';
import { plural } from '../../../../shared/words';
import * as A from '../../state/actions';
import { showError, toast, useApp } from '../../state/store';
import { drafted } from './week';
import { useReading } from '../../desk/kit/reading';

const heard = new Set<() => void>();
const again = () => heard.forEach((h) => h());

const NONE: readonly NextNote[] = [];
/** What comes in step and is due about now. Read again a moment after the notes change. */
export function useNextNotes(): readonly NextNote[] {
  const revision = useApp((s) => s.revision);
  const [asked, ask] = useState(0);
  useEffect(() => {
    const h = () => ask((n) => n + 1);
    heard.add(h);
    return () => void heard.delete(h);
  }, []);
  return useReading('due', [revision, asked], () => window.nv.again.due(), 400) ?? NONE;
}

async function start(of: { key: string; week?: WeekFacts } | { path: string }): Promise<void> {
  try {
    const got = await window.nv.again.start(of);
    const text = got.made ? await window.nv.notes.read(got.path) : '';
    if (got.put) drafted.put(got.path, isoOf(Date.now()), got.put);
    A.openPath(got.path);
    if (!got.made) return void toast('It was there already.');
    toast(got.put ? 'Written from your week. Read it through before it goes.' : got.from > 1 ? `Begun from the last ${['', '', 'two', 'three', 'four'][got.from]}${got.open ? `, with ${plural(got.open, 'thing')} still open from last time` : ''}.` : `Begun from the last one${got.open ? `, with ${plural(got.open, 'thing')} still open` : ''}.`, {
      label: 'Undo',
      run: () => void window.nv.again.undo(got.path, text).then(again, showError),
    }, 9000);
  } catch (e) {
    showError(e);
  }
}
export const startNext = (n: NextNote, week?: WeekFacts): Promise<void> => start({ key: n.key, ...(week && { week }) });
/** An update whose day has come: written from the week, and offered apart from the others. */
export const isDueUpdate = (n: NextNote, today: string): boolean => !!n.update && n.next <= today;
export const startLike = (path: string): Promise<void> => start({ path });

export function leaveNext(n: NextNote, ever: boolean): void {
  void window.nv.again.leave(n.key, ever ? null : n.next).then(() => (again(), toast(ever ? `The next ${n.name} won’t be offered again.` : 'Left for this time.')), showError);
}
