// A day moved, and other places still say the old one: said in the same message as the change, with what to do about it.
// What finds them is src/shared/carry, and every write is watched on the other side (src/main/parts/carry.ts).

import { useSyncExternalStore } from 'react';
import { changesOf, isSure, type Carry, type CarryPlace } from '../../../../shared/carry';
import { soonDay } from '../../../../shared/ahead';
import { plural } from '../../../../shared/words';
import { getState, showError, toast } from '../../state/store';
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
  else toast('No day that moved is still said the old way anywhere.');
}

const says = (all: readonly Carry[]): string => {
  const sure = all.flatMap((c) => c.places.filter(isSure));
  const same = sure.filter((p) => p.why === 'same').length;
  const after = sure.length - same;
  const day = all.length === 1 ? soonDay(all[0].moved.from, today()) : 'the old day';
  const old = same ? `${plural(same, 'other place')} still ${same === 1 ? 'says' : 'say'} ${/^\d|^the/.test(day) ? day : day.replace(/^(Today|Tomorrow|Yesterday)$/, (w) => w.toLowerCase())}` : '';
  const then = after ? `${plural(after, 'task')} waiting on it ${after === 1 ? 'is' : 'are'} now too early` : '';
  return `${[old, then].filter(Boolean).join(', and ')}.`;
};

const refresh = () => void window.nv.carry.waiting().then((all) => ((waiting = all), tell()), () => undefined);

export function bootCarry(): () => void {
  const first = setTimeout(refresh, 6000);
  const found = window.nv.carry.onFound(() => {
    void window.nv.carry.latest().then((all) => {
      // Somebody else's notes, or notes that can't be changed: nothing to offer.
      if (!all.length || !getState().canEdit) return;
      const now = getState().toast;
      // The change itself was only just said, with its Undo: this goes on after it, and the Undo stays.
      const said = now?.action?.label === 'Undo' && !now.leaving ? now : null;
      const { moved } = all[0];
      const first = said ? said.words : all.length > 1 ? `${plural(all.length, 'day')} moved.` : `${moved.words.length > 60 ? 'It' : `‘${moved.words}’`} is now ${soonDay(moved.to, today())}.`;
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
