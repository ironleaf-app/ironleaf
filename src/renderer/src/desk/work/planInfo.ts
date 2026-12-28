// A task's day group once the plan on its line is read (shared/task-plan.ts). On its own so a test can read it.

import { whoAndWait } from '../../../../shared/task-days';
import { heldBack, plannedBy, readTaskPlan } from '../../../../shared/task-plan';
import type { TaskInfo } from '../../components/plan/plan';

/** Its day group with its plan read: one that starts later or is for some day is never late or for today yet; one
 *  planned for today with no day of its own is for today. One that waits for somebody is still whose it was. */
export function planInfo(t: { text: string; done: boolean; due: string | null }, said: TaskInfo, today: string): TaskInfo {
  const info = said.owner ? { ...said, owner: whoAndWait(said.owner).who } : said;
  if (t.done) return info;
  if (heldBack(t.text, today)) return info.group === 'late' || info.group === 'today' || info.group === 'week' || info.group === 'stale' ? { ...info, group: 'later', offset: null } : info;
  if (plannedBy(t.text, today)) {
    if (info.group === 'none') return { ...info, group: 'today', offset: 0 };
    // Planned for today though it is due later, or a late one that was given today: it is today's, and still says when it is due.
    if (info.group === 'week' || info.group === 'later' || ((info.group === 'late' || info.group === 'stale') && readTaskPlan(t.text).scheduled === today)) return { ...info, group: 'today' };
  }
  return info;
}
