// The row menus every view shares (3.1 links, 9 Dec 2026; audit #20): a task, a meeting and a room's card each offer
// the same ways in, wherever the row is drawn: open it here or in a new tab, its day, its project, its people, its room.
// Spread on a row with `onContextMenu={(e) => showRowMenu(e, taskMenu(t))}`.

import { type MenuItem } from './Menu';
import * as A from '../state/actions';
import { openInRoom, openModule } from '../state/modules';
import { writeLink } from '../lib/links';
import { toast } from '../state/store';

const copyLink = (path: string) => void navigator.clipboard.writeText(writeLink(path, undefined)).then(() => toast('A link to it is on the clipboard.'));

/** A meeting: by the one meeting rule, in a new tab, in the Meetings room, or its note itself. */
export function meetingMenu(path: string): MenuItem[] {
  return [
    { label: 'Open the meeting', icon: 'calendar', run: () => A.openMeeting(path) },
    { label: 'Open beside', icon: 'splitRight', run: () => A.openMeeting(path, 'beside') },
    { separator: true },
    // A meeting known by its folder, name or tag has no type for openInRoom to read: still its page in Meetings.
    { label: 'Open in Meetings', icon: 'calendar', run: () => void (openInRoom(path) || openModule('meetings', `meeting:${encodeURIComponent(path)}`)) },
    { label: 'Open its note', icon: 'notes', run: () => A.openPath(path) },
    { label: 'Copy link', icon: 'link', run: () => copyLink(path) },
  ];
}

