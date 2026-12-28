// What came of a meeting, for the window: asked for once its notes are written, waiting in pencil until one Keep. The
// working out goes on when its page is left, and what it found is remembered on this PC (src/main/meeting-job.ts).

import { useEffect, useState, useSyncExternalStore } from 'react';
import type { JobPatch } from '../../../main/meeting-job';
import type { MeetingJobNow } from '../../../main/meeting-job-ipc';
import { isPrivatePath } from '../../../shared/private';
import { errorMessage } from '../lib/errors';
import { docs } from './docs';
import { moduleChanged } from './modules';
import { onNoteMoved } from './noteEvents';
import { getPerson } from './person';
import { getState, showError } from './store';

export interface JobNow {
  job: MeetingJobNow | null;
  making: boolean;
  error: string;
  /** Kept a moment ago: what it did is said until it is put away. */
  fresh: boolean;
}
const NOTHING: JobNow = { job: null, making: false, error: '', fresh: false };

const all = new Map<string, JobNow>();
const listeners = new Set<() => void>();
const keyOf = (path: string) => `${getState().vault?.path ?? ''}\n${path}`;
const now = (path: string): JobNow => all.get(keyOf(path)) ?? NOTHING;
function set(path: string, next: Partial<JobNow>): void {
  all.set(keyOf(path), { ...now(path), ...next });
  listeners.forEach((fn) => fn());
}
const listen = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

onNoteMoved((from, to) => {
  for (const [key, value] of [...all]) {
    const [vault, path] = key.split('\n');
    if (path !== from && !path.startsWith(`${from}/`)) continue;
    all.delete(key);
    all.set(`${vault}\n${to}${path.slice(from.length)}`, value);
  }
  listeners.forEach((fn) => fn());
});

/** What came of this meeting, read once from what Ironleaf remembers. */
export function useMeetingJob(path: string): JobNow {
  const got = useSyncExternalStore(listen, () => now(path));
  useEffect(() => {
    if (all.has(keyOf(path)) || isPrivatePath(path)) return;
    window.nv.meetings.job(path).then((job) => !all.has(keyOf(path)) && set(path, { job }), () => undefined);
  }, [path]);
  return got;
}

/** The meetings written up and waiting for a Keep, the newest first. */
export function useWaitingMeetings(): string[] {
  const [waiting, setWaiting] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    let soon = 0;
    const read = () => void window.nv.meetings.waitingJobs().then((list) => live && setWaiting(list.map((j) => j.path)), () => undefined);
    // A Keep or a write-up in another sheet: read again once it has settled.
    const stop = listen(() => (clearTimeout(soon), (soon = window.setTimeout(read, 200))));
    read();
    return () => ((live = false), clearTimeout(soon), stop());
  }, []);
  return waiting;
}

/** Works out what the meeting changed. `project`: which it is for, when the person says so (null: none). */
export async function workOut(path: string, o: { project?: string | null } = {}): Promise<void> {
  if (isPrivatePath(path) || !getState().canEdit || getState().settings?.ai.ready === false) return;
  let at = path;
  const follow = onNoteMoved((from, to) => void (from === at && (at = to)));
  set(at, { making: true, error: '', fresh: false });
  try {
    await docs.flush(at);
    const job = await window.nv.meetings.makeJob(at, { ...o, ...(getPerson() ? { me: getPerson()! } : {}) });
    if (now(at).making) set(at, { job, making: false });
  } catch (err) {
    if (now(at).making) set(at, { making: false, error: errorMessage(err) });
  } finally {
    follow();
  }
}

export function stopWorkingOut(path: string): void {
  set(path, { making: false, error: '' });
  void window.nv.meetings.stopJob(path);
}

/** A line left out, its words, the email: shown at once, then remembered. */
export function changeJob(path: string, patch: JobPatch): void {
  const { job } = now(path);
  if (!job) return;
  const { letter, id, opening, ...to } = patch;
  const { letter: had, ...rest } = job;
  set(path, {
    job: {
      ...rest,
      ...(opening === undefined ? {} : { opening }),
      ...(letter === null ? {} : letter ? { letter } : had ? { letter: had } : {}),
      changes: job.changes.map((c) => (c.id === id ? { ...c, ...to } : c)),
    },
  });
  window.nv.meetings.setJob(path, patch).catch(showError);
}

/** All of it at once. Answers whether it was kept. */
export async function keepJob(path: string, letter: { subject: string; text: string }): Promise<boolean> {
  try {
    // What is typed in any page is on disk before the same page is changed from here.
    await docs.flush();
    const { job } = await window.nv.meetings.keepJob(path, letter);
    set(path, { job, fresh: true });
    moduleChanged();
    return true;
  } catch (err) {
    showError(err);
    return false;
  }
}

/** The last Keep taken back, or what was rubbed out put back. Answers what it did, in words. */
export async function undoJob(path: string): Promise<string | null> {
  try {
    await docs.flush();
    const { words, job } = await window.nv.meetings.undoJob(path);
    set(path, { job, fresh: false });
    moduleChanged();
    return words;
  } catch (err) {
    showError(err);
    return null;
  }
}

export async function dropJob(path: string): Promise<void> {
  set(path, { job: null, making: false, error: '', fresh: false });
  await window.nv.meetings.dropJob(path).catch(showError);
}

export const putAway = (path: string): void => set(path, { fresh: false, error: '' });
