// The next one like it, on the window's side: what is due about now, and beginning it.

import { useEffect, useState } from 'react';
import type { NextNote } from '../../../../preload/parts/again';
import { plural } from '../../../../shared/words';
import * as A from '../../state/actions';
import { showError, toast, useApp } from '../../state/store';

const heard = new Set<() => void>();
const again = () => heard.forEach((h) => h());

/** What comes in step and is due about now. Read again a moment after the notes change. */
export function useNextNotes(): readonly NextNote[] {
  const revision = useApp((s) => s.revision);
  const [due, setDue] = useState<readonly NextNote[]>([]);
  const [asked, ask] = useState(0);
  useEffect(() => {
    const h = () => ask((n) => n + 1);
    heard.add(h);
    return () => void heard.delete(h);
  }, []);
  useEffect(() => {
    let on = true;
    const t = setTimeout(() => void window.nv.again.due().then((d) => on && setDue(d), () => undefined), 400);
    return () => { on = false; clearTimeout(t); };
  }, [revision, asked]);
  return due;
}

async function start(of: { key: string } | { path: string }): Promise<void> {
  try {
    const got = await window.nv.again.start(of);
    const text = got.made ? await window.nv.notes.read(got.path) : '';
    A.openPath(got.path);
    if (!got.made) return void toast('It was there already.');
    toast(got.from > 1 ? `Begun from the last ${['', '', 'two', 'three', 'four'][got.from]}${got.open ? `, with ${plural(got.open, 'thing')} still open from last time` : ''}.` : `Begun from the last one${got.open ? `, with ${plural(got.open, 'thing')} still open` : ''}.`, {
      label: 'Undo',
      run: () => void window.nv.again.undo(got.path, text).then(again, showError),
    }, 9000);
  } catch (e) {
    showError(e);
  }
}
export const startNext = (n: NextNote): Promise<void> => start({ key: n.key });
export const startLike = (path: string): Promise<void> => start({ path });

export function leaveNext(n: NextNote, ever: boolean): void {
  void window.nv.again.leave(n.key, ever ? null : n.next).then(() => (again(), toast(ever ? `The next ${n.name} won’t be offered again.` : 'Left for this time.')), showError);
}
