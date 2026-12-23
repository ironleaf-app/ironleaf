// SPDX-License-Identifier: AGPL-3.0-or-later
// What the phone's screens show, read from the synced notes with the PC's own rules (src/shared): tasks as the Tasks
// view finds them, meetings by their type and day, titles as the notes list shows them.

import { readProps } from '../../src/shared/frontmatter';
import { isMeetingNote, meetingDate } from '../../src/shared/meetings';
import { readPhoneMeeting, type WaitingRecording } from '../../src/shared/phone-meeting';
import { gatherTasks, isPersonNote, type VaultTask } from '../../src/shared/tasks';
import { isNote, type PhoneSync } from './sync/engine';

export interface NoteRec {
  path: string;
  title: string;
  text: string;
  props: Record<string, unknown>;
  mtime: number;
  pending: boolean;
}

export const isoToday = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function titleOf(path: string, props: Record<string, unknown> = {}): string {
  if (typeof props.title === 'string' && props.title.trim()) return props.title.trim();
  return (path.split('/').pop() ?? path).replace(/\.md$/i, '');
}

const hidden = (path: string) => path.split('/').some((s) => s.startsWith('.')) || /(^|\/)(\d+\s+)?templates\//i.test(path);

export async function readNotes(sync: PhoneSync): Promise<NoteRec[]> {
  const out: NoteRec[] = [];
  for (const f of sync.files()) {
    if (!isNote(f.path) || hidden(f.path)) continue;
    const text = await sync.text(f.path, false).catch(() => null);
    if (text === null) continue;
    let props: Record<string, unknown> = {};
    try {
      props = readProps(text) as Record<string, unknown>;
    } catch {}
    out.push({ path: f.path, title: titleOf(f.path, props), text, props, mtime: f.mtime, pending: f.pending });
  }
  return out;
}

export function tasksOf(notes: NoteRec[], ref = new Date()): VaultTask[] {
  const byTitle = new Map(notes.map((n) => [n.title.toLowerCase(), n.path]));
  const byPath = new Map(notes.map((n) => [n.path, n]));
  return gatherTasks(
    notes.map((n) => ({ path: n.path, title: n.title, content: n.text, mtime: n.mtime, tags: [], props: n.props })),
    {
      resolve: (target) => byTitle.get(target.split('/').pop()!.replace(/\.md$/i, '').toLowerCase()) ?? null,
      projectOf: () => null,
      projectName: () => null,
      isPerson: (p) => isPersonNote(p, byPath.get(p)?.props),
      ref,
    },
  );
}

/** Open tasks due today or before, the most overdue first. */
export function dueNow(tasks: VaultTask[], today: string): VaultTask[] {
  return tasks.filter((t) => !t.done && !!t.due && t.due <= today).sort((a, b) => (a.due ?? '').localeCompare(b.due ?? '') || a.title.localeCompare(b.title));
}

export interface MeetingRec {
  path: string;
  title: string;
  time: string;
  recordedOnPhone: boolean;
}

export function meetingsOn(notes: NoteRec[], day: string): MeetingRec[] {
  return notes
    .filter((n) => isMeetingNote(n.path, n.props) && String(n.props.type ?? '').toLowerCase() !== 'meeting-series')
    .filter((n) => isoToday(meetingDate(n.path, n.props, new Date(0))) === day)
    .map((n) => ({ path: n.path, title: n.title.replace(/^\d{4}-\d{2}-\d{2}\s+/, ''), time: typeof n.props.time === 'string' ? n.props.time : '', recordedOnPhone: n.props['recorded-on'] === 'phone' }))
    .sort((a, b) => (a.time || '99').localeCompare(b.time || '99') || a.title.localeCompare(b.title));
}

/** Notes matching every word typed, in their title first, then their words; newest first among equals. */
export function search(notes: NoteRec[], query: string): NoteRec[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [...notes].sort((a, b) => b.mtime - a.mtime);
  const scored: { n: NoteRec; s: number }[] = [];
  for (const n of notes) {
    const t = n.title.toLowerCase();
    const body = n.text.toLowerCase();
    if (!words.every((w) => t.includes(w) || body.includes(w))) continue;
    scored.push({ n, s: words.filter((w) => t.includes(w)).length * 10 + (t.startsWith(words[0]!) ? 5 : 0) });
  }
  return scored.sort((a, b) => b.s - a.s || b.n.mtime - a.n.mtime).map((x) => x.n);
}

export interface PhoneRecordingItem extends WaitingRecording {
  pending: boolean;
}

/** Meetings recorded on the phone, newest first, with their write-up state and upload status. */
export function phoneRecordingsOf(notes: NoteRec[]): PhoneRecordingItem[] {
  const out: PhoneRecordingItem[] = [];
  for (const n of notes) {
    const r = readPhoneMeeting(n.path, n.text);
    if (r) out.push({ ...r, pending: n.pending });
  }
  return out.sort((a, b) => b.began.localeCompare(a.began) || b.note.localeCompare(a.note));
}

/** Today's daily note from the synced vault, if present. */
export function dailyNoteFor(notes: NoteRec[], day: string): NoteRec | null {
  const targets = [`daily/${day}.md`, `${day}.md`];
  for (const t of targets) {
    const hit = notes.find((n) => n.path.toLowerCase() === t);
    if (hit) return hit;
  }
  return notes.find((n) => n.path.toLowerCase().endsWith(`/${day}.md`)) ?? null;
}
