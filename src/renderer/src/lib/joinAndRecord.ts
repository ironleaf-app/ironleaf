// SPDX-License-Identifier: AGPL-3.0-or-later
// One-click "Join and record" helper: opens a validated HTTPS video call link in the system browser
// (via Electron's safe window-open handler -> shell.openExternal) and opens/creates the meeting note
// ready to record.

import type { CalendarEvent } from '../../../shared/calendar';
import { parseMeetingJoinUrl, type MeetingJoinInfo } from '../../../shared/meeting-join';
import { isBusy } from '../../../shared/recorder';
import * as A from '../state/actions';
import { openMeetingNoteFor } from '../state/noteTypes';
import { recorderView, startRecording } from '../state/recorder';
import { showError, toast } from '../state/store';

/** Opens a validated HTTPS meeting URL via Electron's safe external link handler. */
export function openSafeMeetingUrl(join: MeetingJoinInfo | null): boolean {
  if (!join || !join.url.startsWith('https://')) return false;
  window.open(join.url, '_blank', 'noopener,noreferrer');
  return true;
}

/** Joins an upcoming calendar event's safe HTTPS video call and opens/creates its meeting note ready to record. */
export async function joinAndRecordEvent(event: CalendarEvent, day: string): Promise<void> {
  const join = parseMeetingJoinUrl({
    meetingLink: event.meetingLink,
    location: event.location,
  });
  if (join) openSafeMeetingUrl(join);

  const notePath = await openMeetingNoteFor(event, day);
  if (!notePath) return;

  const live = recorderView();
  if (isBusy(live)) {
    if (live.note !== notePath) {
      toast('Opened the meeting note. Stop your current recording to record this call.');
    }
    return;
  }
  try {
    await startRecording(notePath);
  } catch (err) {
    // Keep the meeting note open ready to record even if microphone permission or setup needs attention.
    showError(err);
  }
}

/** Joins a meeting note's safe HTTPS video call link and begins recording into that note. */
export async function joinAndRecordMeetingNote(meeting: { path: string; where?: string; meetingLink?: string }): Promise<void> {
  const join = parseMeetingJoinUrl({
    meetingLink: meeting.meetingLink,
    where: meeting.where,
  });
  if (join) openSafeMeetingUrl(join);

  A.openPath(meeting.path, { where: 'current' });
  const live = recorderView();
  if (isBusy(live)) {
    if (live.note !== meeting.path) {
      toast('Opened the meeting note. Stop your current recording to record this call.');
    }
    return;
  }
  try {
    await startRecording(meeting.path);
  } catch (err) {
    showError(err);
  }
}
