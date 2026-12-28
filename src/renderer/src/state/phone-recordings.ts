// SPDX-License-Identifier: AGPL-3.0-or-later
// Meetings recorded on the phone app, written up on this PC (Ironleaf 4.0; the main side is src/main/phone-recordings.ts).
// When the main side says one is ready (sync brought it, and speech can be written down here under the plan's rules),
// its recording is read from the notes, decoded by Chromium (the phone's webm/opus or iOS's mp4/AAC), turned into the
// recorder's 16 kHz speech and handed to the meeting recorder as a job of its own: the same pieces, voices, notes and
// actions as a meeting recorded at this desk. The main side then marks the note done.

import { downsample, PIECE_RATE, toPcm16 } from '../../../shared/recorder';
import { recordingExt, type WaitingRecording } from '../../../shared/phone-meeting';
import { adoptJob } from './recorder';
import { fileUrl } from '../lib/resolve';
import { getState, toast } from './store';
import { errorMessage } from '../lib/errors';

const APPEND_BYTES = 1024 * 1024;
let busy = false;
let again = false;
/** Ones that couldn't be read here this run: not tried again until Ironleaf starts again. */
const failed = new Set<string>();

export async function jobIdFor(r: Pick<WaitingRecording, 'note' | 'began'>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${r.note}\n${r.began}`)));
  return `phone-${Array.from(digest.subarray(0, 10), (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

/** The recording as the recorder's speech: one channel at 16 kHz, 16-bit. */
export async function speechOf(bytes: ArrayBuffer): Promise<{ pcm: Uint8Array; ms: number }> {
  const Ctx: typeof AudioContext | undefined = typeof AudioContext !== 'undefined' ? AudioContext : undefined;
  if (!Ctx) throw new Error('This PC can’t read recordings.');
  const ctx = new Ctx();
  try {
    const buf = await ctx.decodeAudioData(bytes);
    const mono = new Float32Array(buf.length);
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const data = buf.getChannelData(c);
      for (let i = 0; i < data.length; i++) mono[i]! += data[i]! / buf.numberOfChannels;
    }
    return { pcm: toPcm16(downsample(mono, buf.sampleRate, PIECE_RATE)), ms: Math.round(buf.duration * 1000) };
  } finally {
    void ctx.close().catch(() => undefined);
  }
}

async function writeUp(r: WaitingRecording): Promise<void> {
  const res = await fetch(fileUrl(r.audio));
  if (!res.ok) throw new Error('The recording isn’t in the notes yet.');
  const { pcm, ms } = await speechOf(await res.arrayBuffer());
  const id = await jobIdFor(r);
  await window.nv.recorder.discard(id).catch(() => undefined);
  const job = {
    id,
    vault: getState().vault?.path,
    note: r.note,
    title: r.title,
    date: r.date,
    began: r.began,
    mime: r.mime,
    ext: recordingExt(r.mime),
    sources: 'mic' as const,
    elapsedMs: r.ms || ms,
    phase: 'stopped' as const,
    pieces: [],
    attachment: r.audio,
  };
  await window.nv.recorder.begin(job);
  for (let at = 0; at < pcm.length; at += APPEND_BYTES) await window.nv.recorder.append(id, 'speech', pcm.subarray(at, at + APPEND_BYTES));
  const ready = await window.nv.recorder.update(id, { phase: 'stopped', attachment: r.audio });
  const done = await adoptJob(ready ?? job);
  await window.nv.phoneRecordings.finished(done.note, done.ok, r.note);
}

/** Writes up every phone recording the main side says is ready, one at a time. */
export async function writeUpPhoneRecordings(): Promise<void> {
  if (busy) {
    again = true;
    return;
  }
  busy = true;
  try {
    do {
      again = false;
      const ready = await window.nv.phoneRecordings.take().catch(() => [] as WaitingRecording[]);
      for (const r of ready) {
        if (failed.has(r.note)) {
          await window.nv.phoneRecordings.finished(r.note, false).catch(() => undefined);
          continue;
        }
        try {
          await writeUp(r);
        } catch (err) {
          failed.add(r.note);
          await window.nv.phoneRecordings.finished(r.note, false).catch(() => undefined);
          toast(`A meeting recorded on your phone couldn’t be written up on this PC: ${errorMessage(err)}`, undefined, 9000);
        }
      }
    } while (again);
  } finally {
    busy = false;
  }
}

let listening = false;
/** Starts listening for phone recordings (once), and looks now. */
export function watchPhoneRecordings(): void {
  if (!listening && window.nv?.phoneRecordings) {
    listening = true;
    window.nv.phoneRecordings.onReady(() => void writeUpPhoneRecordings());
  }
  void writeUpPhoneRecordings();
}
