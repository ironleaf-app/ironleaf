// The window's side of what came of a meeting (src/main/meeting-job.ts). A handler here is never slower than the file it
// reads: only `meeting-job:make` asks a model.

import type { MeetingJob } from '../shared/meeting-job';
import type { JobPatch, MeetingJobs } from './meeting-job';

/** What came of a meeting, and whether its Keep can still be taken back. */
export type MeetingJobNow = MeetingJob & { canUndo?: boolean };

const words = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');
const letterOf = (v: unknown) => {
  const l = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return { subject: words(l.subject, 200), text: words(l.text, 60_000) };
};

export function registerMeetingJobs(handle: (name: string, fn: (...args: unknown[]) => unknown) => void, jobs: MeetingJobs, clean: (rel: unknown) => string, requireCreate: () => Promise<void>): void {
  const now = (rel: string, job: MeetingJob | null): MeetingJobNow | null => job && { ...job, ...(jobs.canUndo(rel) ? { canUndo: true } : {}) };
  handle('meeting-job:get', async (rel) => now(clean(rel), await jobs.get(clean(rel))));
  handle('meeting-job:waiting', () => jobs.waiting());
  handle('meeting-job:stop', (rel) => jobs.stop(clean(rel)));
  handle('meeting-job:make', async (rel, o) => {
    await requireCreate();
    const asked = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>;
    return jobs.make(clean(rel), { ...(asked.project === null ? { project: null } : typeof asked.project === 'string' ? { project: clean(asked.project) } : {}), ...(words(asked.me, 80).trim() ? { me: words(asked.me, 80).trim() } : {}) });
  });
  handle('meeting-job:set', async (rel, patch) => {
    await requireCreate();
    const p = (patch && typeof patch === 'object' ? patch : {}) as Record<string, unknown>;
    const to: JobPatch = {
      ...(typeof p.id === 'string' ? { id: p.id } : {}),
      ...(typeof p.on === 'boolean' ? { on: p.on } : {}),
      ...(typeof p.to === 'string' ? { to: p.to } : {}),
      ...(typeof p.what === 'string' ? { what: p.what } : {}),
      ...(typeof p.opening === 'string' ? { opening: p.opening } : {}),
      ...(p.letter === null ? { letter: null } : p.letter ? { letter: letterOf(p.letter) } : {}),
    };
    return now(clean(rel), await jobs.set(clean(rel), to));
  });
  handle('meeting-job:keep', async (rel, letter) => {
    await requireCreate();
    const at = clean(rel);
    const r = await jobs.keep(at, letterOf(letter));
    return { words: r.words, job: now(at, r.job)! };
  });
  handle('meeting-job:undo', async (rel) => {
    await requireCreate();
    const at = clean(rel);
    const r = await jobs.undo(at);
    return { words: r.words, job: now(at, r.job) };
  });
  handle('meeting-job:drop', async (rel) => {
    await requireCreate();
    await jobs.drop(clean(rel));
  });
}
