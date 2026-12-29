// A day moved or a figure changed, and other places still say the old one: said in the same message as the change, with what to do about it.
// What finds them is src/shared/carry, and every write is watched on the other side (src/main/parts/carry.ts).

import { useSyncExternalStore } from 'react';
import { changesOf, isSure, type Carry, type CarryPlace, type Moved } from '../../../../shared/carry';
import { soonDay } from '../../../../shared/ahead';
import { plural } from '../../../../shared/words';
import { getState, showError, toast, toastSaidAt } from '../../state/store';
import { offer } from '../../desk/work/jobs';
import { today } from '../days/known';

let open: readonly Carry[] = [];
let waiting: readonly Carry[] = [];
const heard = new Set<() => void>();
const tell = () => heard.forEach((h) => h());
const hear = (h: () => void) => (heard.add(h), () => void heard.delete(h));

/** What the box shows: nothing when it is shut. */
export const useCarrying = (): readonly Carry[] => useSyncExternalStore(hear, () => open);
/** Days that moved and are still said the old way somewhere. */
export const useCarryWaiting = (): readonly Carry[] => useSyncExternalStore(hear, () => waiting);
export const openCarry = (all: readonly Carry[]): void => ((open = all), tell());
export const closeCarry = (): void => openCarry([]);

/** Opens whatever has not been carried through. */
export async function openCarryWaiting(): Promise<void> {
  const all = await window.nv.carry.waiting().catch((e) => (showError(e), null));
  if (!all) return;
  waiting = all;
  if (all.length) openCarry(all);
  else toast('No day or figure that changed is still said the old way anywhere.');
}

/** What it was, or is now, as it is said: a day in words, a figure as it is written. */
export const saidAs = (m: Moved, which: 'from' | 'to'): string => (m.kind === 'figure' ? m[which] : soonDay(m[which], today()));
const says = (all: readonly Carry[]): string => {
  const sure = all.flatMap((c) => c.places.filter(isSure));
  const same = sure.filter((p) => p.why === 'same').length;
  const sums = sure.filter((p) => p.why === 'sum').length;
  const after = sure.length - same - sums;
  const day = all.length === 1 ? saidAs(all[0].moved, 'from') : all.every((c) => c.moved.kind === 'figure') ? 'the old figure' : all.some((c) => c.moved.kind === 'figure') ? 'the old one' : 'the old day';
  const old = same ? `${plural(same, 'other place')} still ${same === 1 ? 'says' : 'say'} ${/^\W?\d|^the|\$/.test(day) ? day : day.replace(/^(Today|Tomorrow|Yesterday)$/, (w) => w.toLowerCase())}` : '';
  const then = after ? `${plural(after, 'task')} waiting on it ${after === 1 ? 'is' : 'are'} now too early` : '';
  const sum = sums ? `${plural(sums, 'sum')} ${sums === 1 ? 'was' : 'were'} worked out from it` : '';
  return `${[old, then, sum].filter(Boolean).join(', and ')}.`;
};

const refresh = () => void window.nv.carry.waiting().then((all) => ((waiting = all), tell()), () => undefined);

export function bootCarry(): () => void {
  const first = setTimeout(refresh, 6000);
  const found = window.nv.carry.onFound((at) => {
    void window.nv.carry.latest().then((all) => {
      // Somebody else's notes, or notes that can't be changed: nothing to offer.
      if (!all.length || !getState().canEdit) return;
      const now = getState().toast;
      // The change itself was only just said, with its Undo: this goes on after it, and the Undo stays. What was said before
      // the change was written is about something else.
      const said = now?.action?.label === 'Undo' && !now.leaving && toastSaidAt() > at - 1000 ? now : null;
      const { moved } = all[0];
      const first = said ? said.words : all.length > 1 ? (all.some((c) => c.moved.kind === 'figure') ? `${plural(all.length, 'thing')} changed.` : `${plural(all.length, 'day')} moved.`) : `${moved.words.length > 60 ? 'It' : `‘${moved.words}’`} is now ${saidAs(moved, 'to')}.`;
      toast(`${first} ${says(all)}`, said?.action, 14000, { label: 'See them', run: () => openCarry(all) });
    }, () => undefined);
  });
  const changed = window.nv.carry.onChanged(refresh);
  return () => (clearTimeout(first), found(), changed());
}

/** Changes the places chosen, said once and undone once. */
export async function carryThrough(places: readonly CarryPlace[]): Promise<void> {
  const { did, left } = await window.nv.carry.put(changesOf(places));
  closeCarry();
  if (!did.length) return toast('Those lines have changed since, so they were left as they are.');
  offer(`Changed in ${plural(did.length, 'place')}.${left ? ` ${plural(left, 'line')} had changed since and ${left === 1 ? 'was' : 'were'} left.` : ''}`, async () => {
    const back = await window.nv.carry.put(did.map((c) => ({ ...c, text: c.next, next: c.text })));
    if (back.left) throw new Error(`${plural(back.left, 'line')} had changed since, so ${back.left === 1 ? 'it was' : 'they were'} left.`);
  });
}
