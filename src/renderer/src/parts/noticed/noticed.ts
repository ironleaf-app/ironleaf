// What was noticed in the notes, read once for every page that shows some of it and again a moment after they change. Each
// line can be put away, and so can its whole kind; either comes back with one press.

import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { isoOf } from '../../../../shared/hub';
import type { Act, NoticedBy, On } from '../../../../shared/noticed';
import { plural } from '../../../../shared/words';
import * as A from '../../state/actions';
import { runCommand } from '../../state/commands';
import { showError, toast, useApp } from '../../state/store';
import { useStill } from '../../desk/kit/still';
import { addTasks } from '../../desk/sheets/tasks/Add';
import { readSaid } from '../../desk/work/ahead';
import { offer, readJobs } from '../../desk/work/jobs';
import { readWeather } from '../money/weather';
import { openSlip } from './open';
import { keepLike } from '../theirs/state';
import { putAway } from '../heap/put';

let all: readonly NoticedBy[] = [];
let at = -1;
let wait: ReturnType<typeof setTimeout> | undefined;
let forecast: (() => void) | undefined;
const heard = new Set<() => void>();
const set = (next: readonly NoticedBy[]) => ((all = next), heard.forEach((h) => h()));
const quarter = () => Math.floor(Date.now() / 900_000);
let read = 0;
export const readNoticed = (): Promise<void> => (read = quarter(), window.nv.noticed.all(readSaid())).then((v) => set(v ?? []), () => undefined);
/** After the page itself: nothing here is worth holding up what somebody opened it for. */
const FIRST = 1200;

/** What is there now, in the order it was in when the hand was last still: a new line waits, one put away goes at once. */
export function useShown(now: readonly NoticedBy[]): readonly NoticedBy[] {
  const still = useStill(now);
  return useMemo(() => still.filter((n) => now.some((x) => x.key === n.key)), [still, now]);
}
export function useNoticed(on: On | readonly On[], about?: string | null): readonly NoticedBy[] {
  const revision = useApp((s) => s.revision);
  useEffect(() => {
    // A forecast that came changes what is noticed, though no note did.
    if (!forecast) {
      forecast = window.nv.weather.onChanged(() => { void readWeather(); void readNoticed(); });
      void readWeather();
      // Some lines are only for a part of the day, and no note changes when it comes.
      const look = () => void (at >= 0 && read !== quarter() && readNoticed());
      setInterval(look, 60_000);
      window.addEventListener('focus', look);
    }
    if (at === revision) return;
    const first = at < 0;
    at = revision;
    // Never put off by the next change: while notes come in from another PC there is always a next one.
    wait ??= setTimeout(() => { wait = undefined; void readNoticed(); }, first ? FIRST : 1500);
  }, [revision]);
  const now = useSyncExternalStore((h) => (heard.add(h), () => void heard.delete(h)), () => all);
  const where = typeof on === 'string' ? on : on.join();
  return useMemo(() => now.filter((n) => where.split(',').some((o) => n.on.includes(o as On)) && (about === undefined || (!!about && n.about.includes(about)))), [now, where, about]);
}

/** Put away for good, or until Undo. */
export function notThis(n: NoticedBy): void {
  set(all.filter((x) => x.key !== n.key));
  const put = async (back?: true) => { for (const key of [n.key, ...(n.also ?? [])]) await window.nv.noticed.not(key, back); };
  void put().then(() => toast('It won’t be brought up again.', { label: 'Undo', run: () => void put(true).then(readNoticed, showError) }), showError);
}
export function notThisKind(n: NoticedBy): void {
  set(all.filter((x) => x.by !== n.by));
  void window.nv.noticed.off(n.by).then(() => toast('None like it from now on. Settings, Today and calendars has it back.', { label: 'Undo', run: () => void window.nv.noticed.off(n.by, true).then(readNoticed, showError) }), showError);
}

/** What a press on it does. What it changes is said in the corner, with one Undo. */
export async function act(n: NoticedBy, a: Act, anchor: HTMLElement): Promise<void> {
  try {
    switch (a.is) {
      case 'open': return void (a.line === undefined ? A.openPath(a.path, { where: 'current' }) : A.openAtLine(a.path, a.line, 'current'));
      case 'not': return notThis(n);
      case 'command': return void runCommand(a.command);
      case 'checked': return void (await (await import('../days/checking')).check(a.path, { months: 12 }));
      case 'like': return void (await keepLike(a.who, a.words));
      case 'letter':
      case 'slip': return openSlip(n, a, anchor);
      case 'task':
        await addTasks([a.words], { exact: true, ...(a.project && { project: a.project }), ...(a.due && { facts: { due: a.due } }) }, isoOf(Date.now()));
        return void readJobs(true);
      case 'put': return void (await putLines(a.changes, a.did));
      case 'catch': return void (await putAway(a.items));
    }
  } catch (e) {
    showError(e);
  }
}
/** Lines changed where they stand, and one Undo for all of them. A line changed since is left, and said to be. `settled`:
 *  what they answer, which isn't asked again unless it is undone. */
export async function putLines(changes: Extract<Act, { is: 'put' }>['changes'], said: string, settled?: NoticedBy): Promise<boolean> {
  const { did, left } = await window.nv.carry.put([...changes]);
  if (!did.length) return toast('Those lines have changed since, so they were left as they are.'), false;
  if (settled) await answered(settled);
  offer(`${said}${left ? ` ${plural(left, 'line')} had changed since and ${left === 1 ? 'was' : 'were'} left.` : ''}`, async () => {
    const back = await window.nv.carry.put(did.map((c) => ({ ...c, text: c.next, next: c.text })));
    if (back.left) throw new Error(`${plural(back.left, 'line')} had changed since, so ${back.left === 1 ? 'it was' : 'they were'} left.`);
    if (settled) await window.nv.noticed.not(settled.key, true).then(readNoticed);
  });
  void readJobs(true);
  return true;
}
/** Dealt with, so it isn't brought up again: quietly, as whatever dealt with it has its own words. */
export async function answered(n: NoticedBy): Promise<void> {
  set(all.filter((x) => x.key !== n.key));
  await window.nv.noticed.not(n.key);
}
