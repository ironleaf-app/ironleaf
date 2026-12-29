// Something worked out about a plan, laid on it in pencil: a new try with those changes in it, opened in front. The plan
// itself isn't touched until somebody keeps the try.

import { bareWords } from '../../../../shared/plain-text';
import { readDay, todayDay } from '../../../../shared/timeline';
import { change, readTrialPlan, type Thing, type TrialChange, type TrialPlan } from '../../../../shared/trial';
import { MOST_TRIES } from '../../../../shared/trial-file';
import { showError, toast } from '../../state/store';
import { openTrial } from '../trial/open';
import { askTry, newTry, readTries, saveTries } from '../trial/tries';

export interface Pencilled {
  /** The step or the date in its own words; 'due' is the last day. */
  what: string;
  is?: 'date' | 'due';
  drop?: true;
  /** Put in, where the plan hasn't got it. */
  add?: true;
  minutes?: number | null;
  day?: string;
}
const flat = (s: string): string => bareWords(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const find = (plan: TrialPlan, p: Pencilled): Thing | undefined =>
  p.is === 'due' ? plan.things.find((t) => t.kind === 'due') : plan.things.find((t) => !t.done && !t.from && t.kind === (p.is ?? 'task') && flat(t.what) === flat(p.what)) ?? plan.things.find((t) => !t.done && !t.from && t.kind !== 'due' && flat(t.what) === flat(p.what));

/** The changes a list of wishes comes to on the plan as it is; what isn't in the project's own plan is left out. */
export function changesFor(plan: TrialPlan, of: readonly Pencilled[]): TrialChange[] {
  let out: TrialChange[] = [];
  for (const p of of) {
    const t = find(plan, p);
    if (!t && p.add) out.push({ kind: 'add', key: `new:${Date.now().toString(36)}${out.length}`, what: p.what, is: 'task', who: '', start: null, day: p.day ?? null, minutes: p.minutes ?? null });
    if (!t || p.add) continue;
    if (p.drop) out = change(plan, out, t.key, { drop: true });
    else {
      if (p.minutes !== undefined) out = change(plan, out, t.key, { minutes: p.minutes });
      if (p.day) {
        const day = readDay(p.day)!;
        out = change(plan, out, t.key, { days: { start: t.start === null || t.day === null ? null : t.start + day - t.day, day } });
      }
    }
  }
  return out;
}
export async function planNow(path: string): Promise<TrialPlan> {
  const [view, near] = await Promise.all([window.nv.projects.view(path), window.nv.records.attention(path).catch(() => null)]);
  return readTrialPlan(view.project, todayDay(), near?.me ?? '', near?.elsewhere ?? [], view.props);
}
/** Whether there is a try to look at. */
export async function pencilIn(path: string, name: string, make: (plan: TrialPlan) => TrialChange[]): Promise<boolean> {
  try {
    const [plan, had] = await Promise.all([planNow(path), readTries(path)]);
    if (had.length >= MOST_TRIES) return toast(`${MOST_TRIES} tries is the most a project can have. Rub one out first.`), openTrial(path), false;
    const changes = make(plan);
    if (!changes.length) return toast('Nothing in the project’s own plan changes by it.'), false;
    const one = { ...newTry(changes), name: name.slice(0, 80) };
    askTry(one.id);
    saveTries(path, [...had, one]);
    openTrial(path);
    return true;
  } catch (e) {
    showError(e);
    return false;
  }
}
