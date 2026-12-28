// A project opened at one of its things (from the timeline: a key date, a next step, a decision, an update, its start or
// due date): the page scrolls to it and marks it for a moment.

import type { Mark } from '../../../../shared/timeline';

const pending = new Map<string, string>();

/** Which line of the page a mark is ("dates:2", "next:0", "due"). */
export function itemOf(m: Pick<Mark, 'kind' | 'index'>): string {
  if (m.kind === 'start' || m.kind === 'due') return m.kind;
  const list = m.kind === 'date' ? 'dates' : m.kind === 'next' ? 'next' : m.kind === 'decision' ? 'decisions' : 'updates';
  return `${list}:${m.index ?? 0}`;
}

/** The project page, once it shows, goes to this line. */
export function revealItem(path: string, item: string): void {
  pending.set(path, item);
}

export function takeItem(path: string): string | undefined {
  const item = pending.get(path);
  pending.delete(path);
  return item;
}
