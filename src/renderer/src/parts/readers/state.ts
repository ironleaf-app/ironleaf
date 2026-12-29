// A page made for one reader, opened beside the one it came from, and what has changed on that one since taken or left.

import { inWords } from '../../../../shared/noticed/say';
import { taken, type PageChange } from '../../../../shared/readers/changed';
import type { ReaderMade } from '../../../../shared/readers/types';
import { isoOf } from '../../../../shared/hub';
import { plural } from '../../../../shared/words';
import { askedToStop } from '../../lib/errors';
import { docs } from '../../state/docs';
import * as A from '../../state/actions';
import { showError, toast } from '../../state/store';
import { changeNote } from '../before/on';

/** "five of its ten", "5 of its 32". */
const count = (n: number, of: number): string => (of > 10 ? `${n} of its ${of}` : `${inWords(n)} of its ${inWords(of)}`);
const made = (m: ReaderMade, who: string): string => {
  const ours = m.ours ? ` ${m.ours === 1 ? 'One line that looks' : `${plural(m.ours, 'line')} that look`} like your own side’s stayed behind.` : '';
  return m.whole
    ? `A page for ${who}, with every line as it stands. Take out what isn’t for them.${ours}`
    : `A page for ${who}: ${count(m.put, m.put + m.left)} lines. Read it through before it goes.${ours}${m.missed ? ` The AI didn’t get to ${plural(m.missed, 'line')}, so look for ${m.missed === 1 ? 'that one' : 'those'} yourself.` : ''}`;
};
/** True once it is made and open. */
export async function makeFor(path: string, who: string, ai: boolean): Promise<boolean> {
  try {
    // What was typed a moment ago is on the page too.
    await docs.flush(path);
    const got = await window.nv.readers.make(path, who, ai);
    A.openPath(got.path, { where: 'beside' });
    toast(made(got, who), { label: 'Undo', run: () => void window.nv.theirs.unkeep(got.path, got.text).then((did) => did || toast('It has changed since, so nothing was undone.'), showError) }, 12000);
    return true;
  } catch (e) {
    if (!askedToStop(e)) showError(e);
    return false;
  }
}

const today = () => isoOf(Date.now());
export async function takeChange(path: string, c: PageChange): Promise<void> {
  try {
    const words = await docs.acquire(path);
    docs.release(path);
    const kept = await window.nv.readers.settle(path, c, 'taken', words);
    const back = () => void (kept && window.nv.readers.putBack(kept).catch(showError));
    const said = c.is === 'gone' ? 'Taken out here too.' : c.is === 'new' ? 'Added here too.' : 'Put right here too.';
    const did = await changeNote(path, (was) => taken(was, c, today()), said, back);
    if (!did) (back(), toast('That line has changed since, so it was left as it is.'));
  } catch (e) {
    showError(e);
  }
}
export async function leaveChange(path: string, c: PageChange, words: string): Promise<void> {
  try {
    const kept = await window.nv.readers.settle(path, c, 'left', words);
    if (kept) toast('Left as it is here.', { label: 'Undo', run: () => void window.nv.readers.putBack(kept).then(() => again(), showError) }, 8000);
  } catch (e) {
    showError(e);
  }
}

/** Counts up when something was settled that no note shows, so the strip is read again. */
let n = 0;
const heard = new Set<() => void>();
export const again = (): void => (n++, heard.forEach((h) => h()));
export const hearAgain = (h: () => void) => (heard.add(h), () => void heard.delete(h));
export const turns = (): number => n;
