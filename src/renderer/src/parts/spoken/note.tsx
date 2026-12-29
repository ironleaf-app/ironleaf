// Under a note somebody talked into: what is in it, and one press to have it in order. Once it has its page, or is told not
// to, it says no more.

import { useEffect, useMemo, useState } from 'react';
import { isPrivatePath } from '../../../../shared/private';
import { holdsSaid } from '../../../../shared/spoken/page';
import { isSpoken } from '../../../../shared/spoken/said';
import { Btn, Tool } from '../../desk/kit/parts';
import { useStill } from '../../desk/kit/still';
import { docs } from '../../state/docs';
import { showError, useApp } from '../../state/store';
import { usePasted } from '../heap/open';
import type { NotePart, NotePlace } from '../types';
import { audioOf, keyOf, openSaid, readSaid } from './read';

const plainType = (t: unknown): boolean => !t || /^(?:note|capture|voice|idea)$/i.test(String(t));

/** The note's words once nobody has changed them for a moment, so writing costs nothing. */
function useSettled(path: string): string {
  const [text, setText] = useState('');
  useEffect(() => {
    setText('');
    let t = setTimeout(() => setText(docs.text(path) ?? ''), 300);
    const off = docs.onText((p) => { if (p !== path) return; clearTimeout(t); t = setTimeout(() => setText(docs.text(path) ?? ''), 1200); });
    return () => { clearTimeout(t); off(); };
  }, [path]);
  return text;
}

function Below({ path, canEdit, isPrivate }: NotePlace) {
  const text = useSettled(path);
  const type = useApp((s) => s.byPath.get(path)?.props?.type);
  const revision = useApp((s) => s.revision);
  const pasted = usePasted(path);
  const [off, setOff] = useState(true);
  const says = useMemo(() => {
    if (!text || isPrivate || !plainType(type) || !isSpoken(text, audioOf(path))) return '';
    const { of, words } = readSaid(path, text);
    return holdsSaid(of, words);
  }, [text, path, type, isPrivate]);
  const some = !!says;
  useEffect(() => setOff(true), [path]);
  // Asked again whenever notes change: its page may have been made, or taken back.
  useEffect(() => { let live = true; if (some) void window.nv.noticed.ask<boolean>('left', keyOf(path)).then((l) => live && setOff(!!l), () => undefined); return () => void (live = false); }, [path, some, revision]);
  const now = useStill(off || pasted || !canEdit ? '' : says);
  if (!now || off) return null;
  return (
    <div className="n-bar x-below" role="status">
      <p>{now}</p>
      <Btn onClick={() => void openSaid(path).catch(showError)}>Put it in order</Btn>
      <Tool icon="close" name="Leave it as it is" onClick={() => (setOff(true), void window.nv.noticed.not(keyOf(path)).catch(showError))} />
    </div>
  );
}
export const spokenNote: NotePart = {
  Below,
  // Offered where there is enough said to put in order.
  menu: ({ path }) => { const text = docs.text(path); return isPrivatePath(path) || !text || !isSpoken(text, audioOf(path)) ? {} : { page: [{ label: 'Put it in order…', icon: 'list', run: () => void openSaid(path).catch(showError) }] }; },
};
