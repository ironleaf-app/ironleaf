// What a project is missing, on the window's side: what the finished ones like it had, looking harder with the AI, and
// saying a step isn't wanted here.

import { useEffect, useState } from 'react';
import type { Usual } from '../../../../preload/parts/usual';
import { plural } from '../../../../shared/words';
import { askedToStop } from '../../lib/errors';
import { showError, toast, useApp } from '../../state/store';

const heard = new Set<() => void>();
const again = () => heard.forEach((h) => h());
let looking: string | null = null;

/** Read again a moment after the notes change. Null until it is known. */
export function useMissing(path: string, on: boolean): { found: readonly Usual[]; past: number; looking: boolean } | null {
  const revision = useApp((s) => s.revision);
  const [is, setIs] = useState<{ path: string; found: readonly Usual[]; past: number } | null>(null);
  const [asked, ask] = useState(0);
  useEffect(() => {
    const h = () => ask((n) => n + 1);
    heard.add(h);
    return () => void heard.delete(h);
  }, []);
  useEffect(() => {
    if (!on) return;
    let live = true;
    const t = setTimeout(() => void window.nv.usual.missing(path).then((m) => live && setIs({ path, ...m }), () => undefined), 350);
    return () => { live = false; clearTimeout(t); };
  }, [path, on, revision, asked]);
  return on && is?.path === path ? { ...is, looking: looking === path } : null;
}
export async function lookForMissing(path: string): Promise<void> {
  if (looking) return void window.nv.usual.stop();
  looking = path;
  again();
  try {
    await window.nv.usual.look(path);
    // With the ones the words alone had told: as many as the page now shows.
    const n = (await window.nv.usual.missing(path)).found.length;
    toast(n ? `Your finished projects had ${plural(n, 'step')} this one doesn’t.` : 'It has every step your finished ones had.');
  } catch (e) {
    if (!askedToStop(e)) showError(e);
  } finally {
    looking = null;
    again();
  }
}
export async function notHere(path: string, key: string): Promise<void> {
  await window.nv.usual.leave(path, key).catch(showError);
  again();
}
