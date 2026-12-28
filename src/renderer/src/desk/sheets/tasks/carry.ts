// Carrying tasks about: from a row, a brick, a ticket or the month to a day, whichever part of the page each is on. What is
// held is kept here, as a drag tells what it carries only once it is let go.

import type { DragEvent, FocusEvent } from 'react';
import { readTaskDrag, setTaskDrag, TASK_CARD_MIME } from '../../../lib/taskCards';
import type { Job } from '../../work/jobs';
import { nameOf } from './bits';

let held: Job[] = [];
export const carried = (): readonly Job[] => held;

/** Takes hold of some tasks: the first goes with the drag as any task does, and its words are what is seen moving. */
export function carry(e: DragEvent, these: Job[]): void {
  held = these;
  const [j] = these;
  setTaskDrag(e.dataTransfer, { path: j.t.path, line: j.t.line, text: j.t.text, words: nameOf(j), done: j.t.done });
  const slip = document.createElement('div');
  slip.className = 'tk-slip';
  slip.textContent = these.length > 1 ? `${these.length} tasks` : nameOf(j);
  document.body.append(slip);
  e.dataTransfer.setDragImage(slip, 14, 14);
  setTimeout(() => slip.remove());
  addEventListener('dragend', () => (held = []), { once: true, capture: true });
}
export const carriesTask = (e: DragEvent): boolean => held.length > 0 || e.dataTransfer.types.includes(TASK_CARD_MIME);
/** What was let go here: what was taken hold of on this page, else a task brought from another. */
export function letGo(e: DragEvent, all: readonly Job[]): Job[] {
  if (held.length) return held;
  const from = readTaskDrag(e.dataTransfer);
  const job = from && (all.find((j) => j.t.path === from.path && j.t.text === from.text) ?? all.find((j) => j.t.path === from.path && j.t.line === from.line));
  return job ? [job] : [];
}

/** Alt with an arrow moves a task along the days: whatever takes the keys here is marked, so Back and Forward leave them
 *  to it (desk/boot.ts). */
export const movable = (what: string) => ({
  onFocusCapture: (e: FocusEvent) => {
    const el = e.target as HTMLElement;
    if (el.matches(what)) el.dataset.movable = '';
  },
});
