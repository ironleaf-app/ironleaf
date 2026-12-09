// The row menus every view shares (3.1 links, 9 Dec 2026; audit #20): a task, a meeting and a room's card each offer
// the same ways in, wherever the row is drawn: open it here or in a new tab, its day, its project, its people, its room.
// Spread on a row with `onContextMenu={(e) => showRowMenu(e, taskMenu(t))}`.

import { openMenu, type MenuItem } from './Menu';
import * as A from '../state/actions';
import { openInRoom, openModule, roomOfPath } from '../state/modules';
import { openPersonByName } from '../state/peek';
import { writeLink } from '../lib/links';
import { toast } from '../state/store';

/** Opens a row's menu where it was right-clicked (or under the row, from the keyboard's menu key). */
export function showRowMenu(e: React.MouseEvent | React.KeyboardEvent, items: MenuItem[]): void {
  e.preventDefault();
  e.stopPropagation();
  const m = e as React.MouseEvent;
  if (typeof m.clientX === 'number' && (m.clientX || m.clientY)) openMenu({ clientX: m.clientX, clientY: m.clientY }, items);
  else openMenu(e.currentTarget as HTMLElement, items);
}

const copyLink = (path: string) => void navigator.clipboard.writeText(writeLink(path, undefined)).then(() => toast('A link to it is on the clipboard.'));

/** A task: at its line here or in a new tab, its day in Today, its project, the people it names. */
export function taskMenu(t: { path: string; line: number; due?: string | null; project?: string | null; projectName?: string | null; people?: readonly string[] }): MenuItem[] {
  const items: MenuItem[] = [
    { label: 'Open it at its line', icon: 'task', run: () => A.openAtLine(t.path, t.line) },
    { label: 'Open in a new tab', icon: 'newTab', run: () => A.openAtLine(t.path, t.line, 'tab') },
  ];
  const day = t.due && /^\d{4}-\d{2}-\d{2}/.test(t.due) ? t.due.slice(0, 10) : null;
  if (day) items.push({ label: 'Open its day in Today', icon: 'sun', run: () => A.openDay(day) });
  if (t.project) items.push({ label: `Open ${t.projectName || A.displayName(t.project)}`, icon: 'layers', run: () => A.openPath(t.project!, { mode: 'page' }) });
  const people = [...new Set((t.people ?? []).map((p) => A.titleOf(p)).filter(Boolean))].slice(0, 3);
  if (people.length) items.push({ separator: true }, ...people.map((n): MenuItem => ({ label: `Everything about ${n}`, icon: 'person', run: () => void openPersonByName(n) })));
  return items;
}

/** A meeting: by the one meeting rule, in a new tab, in the Meetings room, or its note itself. */
export function meetingMenu(path: string): MenuItem[] {
  return [
    { label: 'Open the meeting', icon: 'calendar', run: () => A.openMeeting(path) },
    { label: 'Open in a new tab', icon: 'newTab', run: () => A.openMeeting(path, 'tab') },
    { separator: true },
    // A meeting known by its folder, name or tag has no type for openInRoom to read: still its page in Meetings.
    { label: 'Open in Meetings', icon: 'calendar', run: () => void (openInRoom(path) || openModule('meetings', `meeting:${encodeURIComponent(path)}`)) },
    { label: 'Open its note', icon: 'notes', run: () => A.openPath(path) },
    { label: 'Copy link', icon: 'link', run: () => copyLink(path) },
  ];
}

/** A room's card (a trip, a goal, an application): its page, in a new tab, its note, a link to it. */
export function cardMenu(path: string, open: () => void): MenuItem[] {
  const room = roomOfPath(path);
  return [
    { label: 'Open', icon: 'forward', run: open },
    { label: 'Open in a new tab', icon: 'newTab', run: () => (room ? void openInRoom(path, 'tab') : A.openPath(path, { where: 'tab' })) },
    { separator: true },
    { label: 'Open its note', icon: 'notes', run: () => A.openPath(path) },
    { label: 'Show in files', icon: 'reveal', run: () => A.revealInExplorer(path) },
    { label: 'Copy link', icon: 'link', run: () => copyLink(path) },
  ];
}
