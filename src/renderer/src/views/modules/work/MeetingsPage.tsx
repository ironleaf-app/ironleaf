// What the old project page still asks of Meetings (desk/sheets/Meetings.tsx): its view's type, and a new meeting for a
// project. Goes when that page does.

import { openMeetings } from '../../../state/life';
import { askNewMeeting } from './meetingsAsk';
import type { MeetingsView } from '../../../desk/sheets/meetings/data';

export type { MeetingsView };

export function newMeeting(_view: MeetingsView | null, { project }: { project?: string } = {}): void {
  askNewMeeting(project);
  openMeetings();
}
