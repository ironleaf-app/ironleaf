// SPDX-License-Identifier: AGPL-3.0-or-later
// Pure domain logic for the Unified Notification Center: aggregates overdue & due-today tasks,
// upcoming Client Practice ATO/super deadlines (within 7 days), open @mentions in note comments,
// pending phone meeting write-ups, unread Team channel & cloud notifications, and existing notices
// into one urgency-grouped list with deterministic IDs and clickable EntityRefs.

import { clientDeadlines, deadlineWords, dayDue, type Client } from './client-practice';
import type { CommentMention } from './comments';
import type { EntityRef } from './entity-ref';
import type { TaskNotice } from './notices';
import { doneWords, type VaultTask } from './tasks';
import { passage } from './words';

export type NotificationCategory =
  | 'overdue-task'
  | 'due-today-task'
  | 'client-deadline'
  | 'comment-mention'
  | 'phone-writeup'
  | 'team-channel'
  | 'team-cloud'
  | 'reminder'
  | 'host';

export type NotificationUrgency = 'urgent' | 'today' | 'soon' | 'updates';

export interface UnifiedNotification {
  id: string;
  category: NotificationCategory;
  urgency: NotificationUrgency;
  title: string;
  body: string;
  at: number;
  /** Nobody knows when it came: `at` is only when the list was made. */
  undated?: boolean;
  read: boolean;
  ref?: EntityRef;
  badge?: string;
  /** Optional channel id when opening a Team Channel notification. */
  channelId?: string;
  /** Pass-through fields for existing host & reminder notices so bell actions remain compatible. */
  sessionId?: string;
  note?: string;
  line?: number;
  reminder?: string;
  due?: number;
  kind?: string;
  /** How far off the day it is about is, or how long gone, as of today: "In 66 days", "12 days late". */
  when?: string;
}

export interface NotificationGroup {
  urgency: NotificationUrgency;
  label: string;
  items: UnifiedNotification[];
}

export interface UnifiedNotificationsView {
  items: UnifiedNotification[];
  unread: number;
  groups: NotificationGroup[];
}

export interface PendingPhoneWriteUp {
  note: string;
  title: string;
  state: string;
  recordedAt?: number;
}

export interface UnreadChannelSummary {
  id: string;
  slug?: string;
  name: string;
  unread: number;
  lastMessageAt: number;
}

export interface CloudNotificationInput {
  id: string;
  title: string;
  body?: string;
  at: number;
  read?: boolean;
  kind?: string;
  path?: string;
  channelId?: string;
}

export interface NotificationInputs {
  todayIso: string;
  now: number;
  tasks?: readonly VaultTask[];
  clients?: readonly Client[];
  commentMentions?: readonly CommentMention[];
  phoneWaiting?: readonly PendingPhoneWriteUp[];
  teamChannels?: readonly UnreadChannelSummary[];
  cloudNotifications?: readonly CloudNotificationInput[];
  existingNotices?: readonly TaskNotice[];
  readIds?: ReadonlySet<string>;
  dismissedIds?: ReadonlySet<string>;
  deadlineWindowDays?: number;
}

export const URGENCY_LABELS: Record<NotificationUrgency, string> = {
  urgent: 'Needs attention',
  today: 'Today',
  soon: 'Coming up',
  updates: 'Worth knowing',
};

/** For this many days after it was due, a late task still has a notice of its own. */
const LATE_DAYS = 3;

const URGENCY_ORDER: readonly NotificationUrgency[] = ['urgent', 'today', 'soon', 'updates'];

/** A task's notice is found by the task and its day: given another day, it is news again. */
export const taskNoticeId = (t: Pick<VaultTask, 'key' | 'due'>): string => `task:${t.key}:${t.due}`;

function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function dayEpoch(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 9, 0, 0).getTime();
}

function cleanSnippet(raw: string, max = 160): string {
  return passage(String(raw ?? '').replace(/\s+/g, ' ').trim(), max);
}

const HOW_FAR = /,? (?:today|tomorrow|yesterday|in \d+ days|\d+ days ago)( at [^,(]+)?(?: \([^)]*\))?$/;
const IS_LATE = / is late$/;
/** A notice about a day, as it reads today: what it is about, without how far off the day was when it was said, and how far
 *  off it is now. Kept for a week, "in 7 days" is wrong by the next morning. */
export function asOfToday(title: string, day: string, todayIso: string): { title: string; when: string } {
  const far = Math.round((dayEpoch(day) - dayEpoch(todayIso)) / 86_400_000);
  if (IS_LATE.test(title) && far < 0) return { title: title.replace(IS_LATE, ''), when: far === -1 ? 'Yesterday' : `${-far} days late` };
  const when = far === 0 ? 'Today' : far === 1 ? 'Tomorrow' : far === -1 ? 'Yesterday' : far > 0 ? `In ${far} days` : `${-far} days ago`;
  const said = HOW_FAR.exec(title);
  return { title: said ? title.slice(0, said.index) : title, when: when + (said?.[1] ?? '') };
}

const WAITS = new Set(['approval', 'automation-approval', 'question']);

/** Aggregates all standalone & cloud notification sources into a deduplicated, urgency-grouped view. */
export function buildUnifiedNotifications(input: NotificationInputs): UnifiedNotificationsView {
  const {
    todayIso,
    now,
    tasks = [],
    clients = [],
    commentMentions = [],
    phoneWaiting = [],
    teamChannels = [],
    cloudNotifications = [],
    existingNotices = [],
    readIds = new Set<string>(),
    dismissedIds = new Set<string>(),
    deadlineWindowDays = 7,
  } = input;

  const collected: UnifiedNotification[] = [];
  const seen = new Set<string>();
  const days = new Map(existingNotices.flatMap((n) => (n.day ? [[n.id, dayEpoch(n.day)]] : [])));
  const about = (n: UnifiedNotification) => days.get(n.id) ?? n.at;
  const wrong = new Set(existingNotices.filter((n) => n.wrong || n.kind === 'failed').map((n) => n.id));
  // What waits for an answer, what went wrong, the day's own tasks and reminders, then the rest.
  const turn = (n: UnifiedNotification) => (WAITS.has(n.kind ?? '') ? 0 : wrong.has(n.id) ? 1 : n.ref?.kind === 'task' || n.reminder ? 2 : 3);
  const push = (item: Omit<UnifiedNotification, 'read'> & { read?: boolean }) => {
    if (!item.id || seen.has(item.id) || dismissedIds.has(item.id)) return;
    seen.add(item.id);
    collected.push({
      ...item,
      read: item.read === true || readIds.has(item.id),
    });
  };

  // 1. Tasks due today, or late by a few days, each by itself. Those late for longer are no news: one line counts them.
  const since = addDaysIso(todayIso, -LATE_DAYS);
  const longLate = tasks.filter((t) => !t.done && !!t.due && t.due < since);
  if (longLate.length) {
    const days = longLate.map((t) => t.due!).sort();
    const newest = days[days.length - 1];
    push({
      id: `tasks-late:${newest}:${longLate.length}`,
      category: 'overdue-task',
      urgency: 'urgent',
      title: longLate.length === 1 ? 'A task has been late for a while' : `${longLate.length} tasks have been late for a while`,
      body: `The oldest was ${dayDue(days[0], todayIso).words.replace(/^(\d+ days?) late$/, 'due $1 ago')}.`,
      at: dayEpoch(newest),
      read: true,
      kind: 'late-tasks',
    });
  }
  // A reminder says itself when its time comes, and once is enough on its day.
  const saidToday = new Set(existingNotices.filter((n) => n.reminder).map((n) => `${n.note}:${n.line}`));
  for (const task of tasks) {
    if (task.done || !task.due) continue;
    if (task.due > todayIso || task.due < since) continue;
    const overdue = task.due < todayIso;
    if (!overdue && task.reminder && saidToday.has(`${task.path}:${task.line}`)) continue;
    const label = cleanSnippet(doneWords(task.words) || task.words, 200);
    if (!label) continue;
    const dueInfo = dayDue(task.due, todayIso);
    push({
      id: taskNoticeId(task),
      category: overdue ? 'overdue-task' : 'due-today-task',
      urgency: overdue ? 'urgent' : 'today',
      title: label,
      body: `${task.title} · ${dueInfo.words}`,
      at: dayEpoch(task.due),
      badge: overdue ? 'Late' : 'Today',
      note: task.path,
      line: task.line,
      ref: {
        kind: 'task',
        path: task.path,
        line: task.line + 1,
        title: label,
      },
    });
  }

  // 2. Upcoming Client Practice ATO/super deadlines (due within 7 days, plus overdue)
  const cutoffIso = addDaysIso(todayIso, deadlineWindowDays);
  for (const client of clients) {
    const deadlines = clientDeadlines(client, todayIso);
    for (const dl of deadlines) {
      if (dl.done || dl.date > cutoffIso) continue;
      const overdue = dl.date < todayIso;
      const isToday = dl.date === todayIso;
      const dueInfo = dayDue(dl.date, todayIso);
      const what = deadlineWords(dl);
      push({
        id: `client-deadline:${client.path}:${dl.id}`,
        category: 'client-deadline',
        urgency: overdue ? 'urgent' : isToday ? 'today' : 'soon',
        title: `${client.name}: ${what}`,
        body: dueInfo.words,
        at: dayEpoch(dl.date),
        badge: overdue ? 'Late' : isToday ? 'Today' : dueInfo.words,
        note: client.path,
        line: 0,
        ref: {
          kind: 'client',
          path: client.path,
          title: client.name,
        },
      });
    }
  }

  // 3. Open @mentions in note comments
  for (const mention of commentMentions) {
    if (mention.resolved) continue;
    const at = Date.parse(mention.at);
    const title = `${mention.author || 'Someone'} mentioned you`;
    const body = cleanSnippet(mention.text || mention.quote, 160);
    push({
      id: `mention:${mention.note}:${mention.thread}:${mention.at}`,
      category: 'comment-mention',
      urgency: 'updates',
      title,
      body,
      at: Number.isFinite(at) ? at : now,
      ...(!Number.isFinite(at) && { undated: true }),
      badge: 'Mention',
      note: mention.note,
      line: 0,
      ref: {
        kind: 'comment',
        path: mention.note,
        threadId: mention.thread,
        title: mention.note.split('/').pop()?.replace(/\.md$/i, '') ?? mention.note,
        quote: mention.quote,
      },
    });
  }

  // 4. Pending phone meeting write-ups
  for (const phone of phoneWaiting) {
    const title = cleanSnippet(phone.title || phone.note.split('/').pop()?.replace(/\.md$/i, '') || 'Phone meeting', 120);
    push({
      id: `phone-writeup:${phone.note}`,
      category: 'phone-writeup',
      urgency: 'soon',
      title: `Phone meeting waiting: ${title}`,
      body: phone.state === 'writing' ? 'Write-up is in progress on this PC.' : 'Ready to transcribe and write up.',
      at: phone.recordedAt && Number.isFinite(phone.recordedAt) ? phone.recordedAt : now,
      ...(!(phone.recordedAt && Number.isFinite(phone.recordedAt)) && { undated: true }),
      badge: 'Phone recording',
      note: phone.note,
      line: 0,
      ref: {
        kind: 'meeting',
        path: phone.note,
        title,
      },
    });
  }

  // 5. Team unread channels
  for (const ch of teamChannels) {
    if (!ch.unread || ch.unread <= 0) continue;
    const chLabel = `#${ch.slug || ch.name.replace(/^#/, '')}`;
    push({
      id: `team-channel:${ch.id}:${ch.lastMessageAt}`,
      category: 'team-channel',
      urgency: 'updates',
      title: `${chLabel} has ${ch.unread === 1 ? '1 unread message' : `${ch.unread} unread messages`}`,
      body: 'Open Team channels to catch up.',
      at: ch.lastMessageAt || now,
      ...(!ch.lastMessageAt && { undated: true }),
      badge: chLabel,
      channelId: ch.id,
    });
  }

  // 6. Ironleaf Cloud notifications (/api/v1/notifications)
  for (const cloud of cloudNotifications) {
    const title = cleanSnippet(cloud.title, 120);
    if (!title) continue;
    push({
      id: `cloud:${cloud.id}`,
      category: 'team-cloud',
      urgency: cloud.kind === 'urgent' || cloud.kind === 'approval' ? 'urgent' : 'updates',
      title,
      body: cleanSnippet(cloud.body ?? '', 180),
      at: Number.isFinite(cloud.at) ? cloud.at : now,
      read: cloud.read === true,
      badge: 'Team',
      ...(cloud.channelId ? { channelId: cloud.channelId } : {}),
      ...(cloud.path ? { note: cloud.path, line: 0, ref: { kind: 'note', path: cloud.path, title } } : {}),
    });
  }

  // 7. Existing reminders & host notices
  for (const n of existingNotices) {
    const urgency: NotificationUrgency =
      wrong.has(n.id) || WAITS.has(n.kind) || (!!n.day && n.day < todayIso) ? 'urgent' : n.kind === 'reminder' || n.day === todayIso ? 'today' : n.day ? 'soon' : 'updates';
    push({
      id: n.id,
      category: n.kind === 'reminder' ? 'reminder' : 'host',
      urgency,
      ...(n.day ? asOfToday(n.title, n.day, todayIso) : { title: n.title }),
      body: n.body,
      at: n.at,
      read: n.read,
      sessionId: n.sessionId,
      note: n.note,
      line: n.line,
      reminder: n.reminder,
      due: n.due,
      kind: n.kind,
      ...(n.note && !n.sessionId
        ? {
            ref: {
              kind: 'note',
              path: n.note,
              ...(typeof n.line === 'number' && n.line > 0 ? { line: n.line + 1 } : {}),
              title: n.title,
            },
          }
        : {}),
    });
  }

  // Within a group the unread come first, then what presses most. What is still to come stands nearest day first, and
  // everything else newest first.
  const rank = (u: NotificationUrgency) => URGENCY_ORDER.indexOf(u);
  const items = collected
    .sort((a, b) => rank(a.urgency) - rank(b.urgency) || Number(a.read) - Number(b.read) || turn(a) - turn(b) || (a.urgency === 'soon' ? about(a) - about(b) : about(b) - about(a)) || a.id.localeCompare(b.id))
    .slice(0, 80);

  const groups: NotificationGroup[] = URGENCY_ORDER.map((urgency) => ({
    urgency,
    label: URGENCY_LABELS[urgency],
    items: items.filter((item) => item.urgency === urgency),
  })).filter((g) => g.items.length > 0);

  return {
    items,
    unread: items.filter((i) => !i.read).length,
    groups,
  };
}
