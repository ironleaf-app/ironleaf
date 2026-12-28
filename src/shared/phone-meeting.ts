// SPDX-License-Identifier: AGPL-3.0-or-later
// A meeting recorded on the phone app (Ironleaf 4.0): the note the phone writes beside the recording, and how a PC
// knows it is waiting to be written up. Both sides read this file: the phone (phone/src/) writes the note, the PC
// (src/main/phone-recordings.ts) finds it once sync has brought the note and its recording, writes it up with the
// meeting recorder's own pipeline, and marks it done. The note says the recording is there and that the PC writes it
// up; the PC takes that line out when it does.

import { filesFolderFor } from './file-records';
import { readProps } from './frontmatter';
import { isoDay } from './days';
import { recordingName } from './recorder';

/** The properties that mark a phone recording (the PC's watcher reads them). */
export const PHONE_PROP = 'recorded-on';
export const STATE_PROP = 'write-up';
/** waiting: the PC writes it up when it next can; writing: a PC took it (with when, so a stalled one is taken again);
 *  done: written up. */
export type WriteUpState = 'waiting' | 'writing' | 'done';
export const WAITING_LINE = 'Recorded on the phone. Ironleaf on your PC writes it up (summary, decisions and actions) when it next syncs.';

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The recording's file type from what the phone's browser recorded in (iOS Safari: audio/mp4; others: webm/opus). */
export function recordingExt(mime: string): 'm4a' | 'webm' | 'ogg' {
  const m = mime.toLowerCase();
  if (m.includes('mp4') || m.includes('aac') || m.includes('m4a')) return 'm4a';
  if (m.includes('ogg')) return 'ogg';
  return 'webm';
}

export function recordingMime(ext: string): string {
  return ext === 'm4a' ? 'audio/mp4' : ext === 'ogg' ? 'audio/ogg' : 'audio/webm';
}

const yamlQuote = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

export interface PhoneMeeting {
  /** The note's path ("Meetings/2026-12-14 Meeting 09.30.md"). */
  note: string;
  /** The recording's path, in the note's Files folder. */
  audio: string;
  text: string;
}

/** The note and recording paths and the note's text for a meeting recorded on the phone. */
export function phoneMeeting(o: { title?: string; began: Date; ms: number; mime: string; folder?: string }): PhoneMeeting {
  const title = (o.title ?? '').replace(/[\\/:*?"<>|#^[\]]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || `Meeting ${o.began.getDate()} ${MONTHS[o.began.getMonth()]} ${o.began.getFullYear()}`;
  const day = iso(o.began);
  const folder = (o.folder ?? 'Meetings').replace(/^\/+|\/+$/g, '');
  const base = `${day} ${title}`.replace(/[. ]+$/, '');
  const note = `${folder ? `${folder}/` : ''}${base}.md`;
  const ext = recordingExt(o.mime);
  const audio = `${filesFolderFor(note)}/${recordingName(title, o.began, ext)}`;
  const minutes = Math.max(1, Math.round(o.ms / 60_000));
  const text = [
    '---',
    'type: meeting',
    `date: ${day}`,
    `time: ${yamlQuote(hhmm(o.began))}`,
    `${PHONE_PROP}: phone`,
    `${STATE_PROP}: waiting`,
    `recording: ${yamlQuote(`[[${audio}]]`)}`,
    `recording-type: ${recordingMime(ext)}`,
    `recording-ms: ${Math.round(o.ms)}`,
    `recording-began: ${o.began.toISOString()}`,
    '---',
    `> ${WAITING_LINE}`,
    '',
    `![[${audio}]]`,
    '',
    `Length: about ${minutes} minute${minutes === 1 ? '' : 's'}.`,
    '',
    '## Notes',
    '',
    '',
  ].join('\n');
  return { note, audio, text };
}

export interface WaitingRecording {
  note: string;
  audio: string;
  mime: string;
  ms: number;
  began: string;
  title: string;
  date: string;
  state: WriteUpState;
  /** When a PC took it (ISO), for writing. */
  since?: string;
}

const linkTarget = (v: unknown): string => {
  const s = typeof v === 'string' ? v : '';
  const m = /^!?\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]$/.exec(s.trim());
  return (m ? m[1]! : s).trim();
};

/** A phone recording's note read back, or null when the note isn't one. */
export function readPhoneMeeting(note: string, text: string): WaitingRecording | null {
  let props: Record<string, unknown>;
  try {
    props = readProps(text) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (props[PHONE_PROP] !== 'phone') return null;
  const raw = String(props[STATE_PROP] ?? '');
  const [state, since] = raw.split(/\s+/, 2) as [string, string | undefined];
  if (state !== 'waiting' && state !== 'writing' && state !== 'done') return null;
  const audio = linkTarget(props.recording);
  if (!audio || audio.includes('..') || audio.startsWith('/')) return null;
  const date = typeof props.date === 'string' ? props.date : props.date instanceof Date ? isoDay(props.date) : '';
  const name = (note.split('/').pop() ?? note).replace(/\.md$/i, '');
  return {
    note,
    audio,
    mime: typeof props['recording-type'] === 'string' && /^audio\/[a-z0-9.+-]+$/i.test(props['recording-type']) ? props['recording-type'] : recordingMime(recordingExt(audio)),
    ms: Number(props['recording-ms']) > 0 ? Number(props['recording-ms']) : 0,
    began: typeof props['recording-began'] === 'string' ? props['recording-began'] : `${date || '1970-01-01'}T00:00:00.000Z`,
    title: typeof props.title === 'string' && props.title ? props.title : name.replace(/^\d{4}-\d{2}-\d{2}\s+/, ''),
    date,
    state: state as WriteUpState,
    ...(since ? { since } : {}),
  };
}
