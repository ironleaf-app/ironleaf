// SPDX-License-Identifier: AGPL-3.0-or-later
// Meetings recorded on the phone app, written up on the PC (Ironleaf 4.0). The phone saves the recording and a meeting
// note marked `recorded-on: phone`, `write-up: waiting` (src/shared/phone-meeting.ts) and sync brings both here. This
// watcher notices them (when sync says it wrote files, and on each look over the open notes), and once the recording
// is on this PC and speech can be written down here, hands each to the window, whose meeting recorder writes it up with
// its own pipeline: the speech written down in pieces, the voices settled, the notes and actions made, all into the
// note (src/renderer/src/state/phone-recordings.ts → recorder.ts finishJob).
//
// Who writes the speech down follows the plan, as every recording on this PC: Ironleaf AI's hosted voice only when the
// account's plan has it, otherwise the person's own transcription connection (which may run on this PC). With neither
// set up, nothing is sent anywhere and the note keeps waiting, saying so.
//
// A PC takes a recording by marking the note `write-up: writing <time>` (synced, so another PC leaves it), and marks it
// `done` once written up, taking the phone's waiting line out. A take older than two hours (a PC closed mid-way) is
// offered again. No Electron here: app.ts hands in the vault, the index and the window.

import { readPhoneMeeting, STATE_PROP, WAITING_LINE, type WaitingRecording } from '../shared/phone-meeting';
import { setNoteProp } from '../shared/views';
import { isPrivatePath } from '../shared/private';

export interface TranscribePlan {
  ready: boolean;
  /** 'ironleaf' (the plan's hosted voice), or the person's own connection's route. */
  route: string;
  error?: string;
}

export interface PhoneRecordingDeps {
  /** The open notes that may be phone recordings (path and text), from the index. */
  notes(): Promise<{ path: string; text: string }[]>;
  read(rel: string): Promise<string | null>;
  exists(rel: string): Promise<boolean>;
  /** One change of a note, written as the app writes notes (checked against what's on disk). */
  change(rel: string, fn: (text: string) => string): Promise<void>;
  /** Where speech would be written down now (the models' transcribeStatus): plan rules applied there. */
  plan(): Promise<TranscribePlan>;
  /** Tells the window there are recordings to write up. */
  notify(): void;
  /** Called after a phone meeting recording finishes writing up cleanly into its note. */
  onMeetingEnded?(rel: string, summary?: string): Promise<void> | void;
  now?(): number;
  /** How long a take may stand before another look offers it again (default two hours). */
  stallMs?: number;
}

export interface PhoneRecordingsView {
  waiting: number;
  /** Why they wait, in plain words (nothing set up to write speech down; the recording not here yet). */
  words: string;
}

const STALL_MS = 2 * 60 * 60_000;

export function createPhoneRecordings(d: PhoneRecordingDeps) {
  const now = () => d.now?.() ?? Date.now();
  let view: PhoneRecordingsView = { waiting: 0, words: '' };
  const handed = new Set<string>();

  const stalled = (r: WaitingRecording) => r.state === 'writing' && (!r.since || !(now() - Date.parse(r.since) < (d.stallMs ?? STALL_MS)));

  async function found(): Promise<WaitingRecording[]> {
    const out: WaitingRecording[] = [];
    for (const n of await d.notes()) {
      if (!/\.md$/i.test(n.path) || isPrivatePath(n.path) || !n.text.includes('recorded-on')) continue;
      const r = readPhoneMeeting(n.path, n.text);
      if (r && (r.state === 'waiting' || stalled(r))) out.push(r);
    }
    return out;
  }

  /** The recordings ready to write up now, each taken by this PC (marked writing). Empty when speech can't be written
   *  down here: then nothing leaves this PC. */
  async function take(): Promise<WaitingRecording[]> {
    const list = await found();
    if (!list.length) {
      view = { waiting: 0, words: '' };
      return [];
    }
    const plan = await d.plan().catch((): TranscribePlan => ({ ready: false, route: '' }));
    if (!plan.ready) {
      view = { waiting: list.length, words: `${list.length === 1 ? 'A meeting' : `${list.length} meetings`} recorded on your phone ${list.length === 1 ? 'waits' : 'wait'} to be written up. Set up speech in Settings › Capture › Voice and meetings${plan.error ? ` (${plan.error.replace(/\.$/, '')})` : ''}.` };
      return [];
    }
    const ready: WaitingRecording[] = [];
    let notHere = 0;
    for (const r of list) {
      if (handed.has(r.note)) continue;
      if (!(await d.exists(r.audio))) {
        notHere++;
        continue;
      }
      const since = new Date(now()).toISOString();
      let took = false;
      await d.change(r.note, (text) => {
        const fresh = readPhoneMeeting(r.note, text);
        if (!fresh || !(fresh.state === 'waiting' || stalled(fresh))) return text;
        took = true;
        return setNoteProp(text, STATE_PROP, `writing ${since}`);
      });
      if (!took) continue;
      handed.add(r.note);
      ready.push({ ...r, state: 'writing', since });
    }
    view = { waiting: ready.length + notHere, words: notHere ? `${notHere === 1 ? 'A recording' : `${notHere} recordings`} from your phone ${notHere === 1 ? 'is' : 'are'} still on the way.` : '' };
    return ready;
  }

  /** Sync wrote these files: a phone recording among them (its note or its sound) means a look now. */
  function seen(rels: readonly string[]): void {
    if (rels.some((r) => /\.(md|m4a|webm|ogg|mp4)$/i.test(r))) d.notify();
  }

  /** The window finished one: written up (the note marked done, the waiting line out) or not (back to waiting, for
   *  the next look). `note` is where the note is now (the write-up may have given it a better name). */
  async function finished(note: string, ok: boolean, original = note): Promise<void> {
    handed.delete(original);
    handed.delete(note);
    if (!(await d.read(note))) return;
    await d.change(note, (text) => {
      if (!ok) return setNoteProp(text, STATE_PROP, 'waiting');
      const r = readPhoneMeeting(note, text);
      let out = setNoteProp(text, STATE_PROP, 'done');
      for (const key of ['recording', 'recording-type', 'recording-ms', 'recording-began']) out = setNoteProp(out, key, null);
      const eol = out.includes('\r\n') ? '\r\n' : '\n';
      const embed = r ? new RegExp(`^!\\[\\[${r.audio.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\]\\]$`) : null;
      return out
        .split(/\r?\n/)
        .filter((l) => l.trim() !== `> ${WAITING_LINE}` && !/^Length: about \d+ minutes?\.$/.test(l.trim()) && !(embed && embed.test(l.trim())))
        .join(eol)
        .replace(/(\r?\n){3,}/g, `${eol}${eol}`);
    });
    if (ok) await d.onMeetingEnded?.(note);
  }

  return { take, seen, finished, view: () => view };
}

export type PhoneRecordings = ReturnType<typeof createPhoneRecordings>;
