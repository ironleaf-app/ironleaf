// SPDX-License-Identifier: AGPL-3.0-or-later
// The kinds of notices: what each is called, its drawing, and how pressing it is. The notices list counts them and shows
// one kind at a time (desk/Notices.tsx). A pack's notices go by the pack's own name and drawing.

import { moduleById } from './module-records';
import type { NotificationCategory, UnifiedNotification } from './notifications';

/** Late, or it didn't work. Soon: its day is near, or it waits for an answer. */
export type NoticeTone = 'late' | 'soon' | 'done';
export interface NoticeSort {
  id: string;
  name: string;
  icon: string;
}
export interface SortCount extends NoticeSort {
  n: number;
  /** Of those, how many are late or went wrong. */
  late: number;
  tone?: NoticeTone;
}

const SORTS: Record<string, readonly [name: string, icon: string]> = {
  late: ['Late', 'warning'],
  failed: ['Didn’t work', 'close'],
  answer: ['To answer', 'help'],
  today: ['For today', 'task'],
  reminder: ['Reminders', 'clock'],
  client: ['Client dates', 'flag'],
  recording: ['Recordings', 'mic'],
  mention: ['Mentions', 'chat'],
  team: ['Team', 'people'],
  tidy: ['Tidying up', 'sparkle'],
  done: ['Finished', 'check'],
  other: ['Other', 'bell'],
};
const BY_CATEGORY: Record<NotificationCategory, string> = {
  'overdue-task': 'late',
  'due-today-task': 'today',
  'client-deadline': 'client',
  'comment-mention': 'mention',
  'phone-writeup': 'recording',
  'team-channel': 'team',
  'team-cloud': 'team',
  reminder: 'reminder',
  host: 'other',
};
const BY_KIND: Record<string, string> = {
  failed: 'failed',
  approval: 'answer',
  'automation-approval': 'answer',
  question: 'answer',
  plan: 'answer',
  'team-task': 'team',
  'team-mention': 'mention',
  tidy: 'tidy',
  names: 'tidy',
  check: 'tidy',
  done: 'done',
  automation: 'done',
  'automation-result': 'done',
};
/** The packs stand after what presses and before what is only worth knowing. */
const ORDER = ['late', 'failed', 'answer', 'today', 'reminder', 'client', 'pack', 'recording', 'mention', 'team', 'tidy', 'done', 'other'];
const place = (id: string): number => ORDER.indexOf(id in SORTS ? id : 'pack');

type Said = Pick<UnifiedNotification, 'category' | 'kind' | 'urgency'>;

export function sortOf({ category, kind = '' }: Said): NoticeSort {
  const pack = category === 'host' ? moduleById(kind) : undefined;
  if (pack) return { id: pack.id, name: pack.name, icon: pack.icon };
  const id = (category === 'host' && BY_KIND[kind]) || BY_CATEGORY[category];
  const [name, icon] = SORTS[id];
  return { id, name, icon };
}

const SOON = new Set(['answer', 'reminder', 'client']);
export function toneOf(n: Said): NoticeTone | undefined {
  const { id } = sortOf(n);
  const pack = !(id in SORTS);
  if (id === 'late' || id === 'failed' || ((pack || id === 'client') && n.urgency === 'urgent')) return 'late';
  return SOON.has(id) || (pack && n.urgency === 'today') ? 'soon' : id === 'done' ? 'done' : undefined;
}

/** How many of each kind there are, those there are none of left out. */
export function countSorts(items: readonly Said[]): SortCount[] {
  const by = new Map<string, SortCount>();
  for (const x of items) {
    const sort = sortOf(x);
    const tone = toneOf(x);
    const had = by.get(sort.id) ?? { ...sort, n: 0, late: 0 };
    had.n += 1;
    if (tone === 'late') had.late += 1;
    if (tone && had.tone !== 'late') had.tone = tone;
    by.set(sort.id, had);
  }
  return [...by.values()].sort((a, b) => place(a.id) - place(b.id) || a.name.localeCompare(b.name));
}
