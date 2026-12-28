// A task's day group once the plan on its line is read (shared/task-plan.ts). On its own so a test can read it.

import { whoAndWait } from '../../../../shared/task-days';
import { heldBack, plannedBy } from '../../../../shared/task-plan';
import type { TaskInfo } from '../../components/plan/plan';

/** Its day group with its plan read: one that starts later or is for some day is never late or for today yet; one
 *  planned for today with no day of its own is for today. One that waits for somebody is still whose it was. */
export function planInfo(t: { text: string; done: boolean; due: string | null }, said: TaskInfo, today: string): TaskInfo {
  const info = said.owner ? { ...said, owner: whoAndWait(said.owner).who } : said;
  if (t.done) return info;
  if (heldBack(t.text, today)) return info.group === 'late' || info.group === 'today' || info.group === 'week' || info.group === 'stale' ? { ...info, group: 'later', offset: null } : info;
  if (!t.due && plannedBy(t.text, today) && info.group === 'none') return { ...info, group: 'today', offset: 0 };
  return info;
}
