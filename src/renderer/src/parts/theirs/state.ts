// What the notes know of whoever is about to be written to, and what can be done with it: a message kept until a better
// moment, a page to send them put down as a task, and what they like put on their own page. Each has one Undo.

import { useEffect, useState } from 'react';
import { addDays, isoOf } from '../../../../shared/hub';
import type { Letter } from '../../../../shared/letters';
import { firstName } from '../../../../shared/letters';
import { reminderLine } from '../../../../shared/reminders';
import { keptAgain } from '../../../../shared/theirs/message';
import { whenSaid, type CalendarDay, type Theirs } from '../../../../shared/theirs/reader';
import { writeLink } from '../../lib/links';
import * as A from '../../state/actions';
import { showError, toast, useApp } from '../../state/store';
import { readJobs } from '../../desk/work/jobs';
import { changeNote } from '../before/on';

/** Longer than this for the calendar and it is left out: nobody waits for it to write a message. */
const CALENDAR = 250;
/** And longer than this for the rest. */
const MOST = 1500;
const within = <T,>(ms: number, p: Promise<T>, or: T): Promise<T> => Promise.race([p.catch(() => or), new Promise<T>((r) => setTimeout(() => r(or), ms))]);

async function daysAhead(): Promise<CalendarDay[]> {
  const today = isoOf(Date.now());
  const r = await window.nv.calendar.range(today, addDays(today, 21));
  if (!r.connected) return [];
  return r.events.filter((e) => e.allDay).map((e) => {
    const [from, end] = [e.start.slice(0, 10), e.end.slice(0, 10)];
    // A day in a calendar ends as the next one begins.
    return { title: e.title, from, to: end > from ? addDays(end, -1) : from };
  });
}
export const readTheirs = async (who: string): Promise<Theirs | null> => window.nv.theirs.of(who, await within(CALENDAR, daysAhead(), []));

/** Undefined until it is known, so whatever stands under it can wait rather than move. Read again when the notes change;
 *  what comes too late for the first drawing isn't shown at all. */
export function useTheirs(who: string | null | undefined): Theirs | null | undefined {
  const revision = useApp((s) => s.revision);
  const [got, setGot] = useState<{ who: string; is: Theirs | null } | null>(null);
  useEffect(() => {
    if (!who) return;
    let live = true;
    const wait = setTimeout(() => void within(MOST, readTheirs(who), null).then((is) => live && setGot({ who, is })), got?.who === who ? 900 : 0);
    return () => void ((live = false), clearTimeout(wait));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [who, revision]);
  return !who ? null : got?.who === who ? got.is : undefined;
}

export const myZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;
/** The minute it is, so a time said on the screen stays true. */
export function useMinute(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

const undone = (path: string, was: string) => () => void window.nv.theirs.unkeep(path, was).then((did) => (did ? readJobs(true) : toast('It has changed since, so nothing was undone.')), showError);
const until = (at: number) => whenSaid(at, Date.now(), myZone());

/** The message as it stands, kept for then. `from` is the note it was kept in before. */
export async function keepMessage(l: Letter, at: number, from?: string): Promise<boolean> {
  try {
    if (from) return await changeNote(from, (was) => keptAgain(was, l, at), `Kept. You will be reminded ${until(at)}.`);
    const { path, text } = await window.nv.theirs.keep(l, at, A.newNoteFolder());
    void readJobs(true);
    toast(`Kept as “${A.titleOf(path)}”. You will be reminded ${until(at)}.`, { label: 'Undo', run: undone(path, text) }, 12000);
    return true;
  } catch (e) {
    showError(e);
    return false;
  }
}
/** A task to send them a page then. */
export async function sendLater(path: string, who: string, at: number): Promise<void> {
  try {
    const line = reminderLine(`Send ${writeLink(path, undefined, { alias: A.titleOf(path) })} to ${who}`, at);
    const to = await window.nv.waveB.addTask(line, null);
    await readJobs(true);
    toast(`You will be reminded to send it to ${firstName(who)} ${until(at)}.`, { label: 'Undo', run: undone(to, line) }, 12000);
  } catch (e) {
    showError(e);
  }
}
/** What they like, put on their own page. */
export async function keepLike(who: string, words: string): Promise<void> {
  try {
    const did = await window.nv.theirs.like(who, words);
    if (did) toast(`Kept on ${firstName(who)}’s page.`, { label: 'Undo', run: undone(did.path, did.line) }, 8000);
    else toast(`It is on ${firstName(who)}’s page already.`);
  } catch (e) {
    showError(e);
  }
}
