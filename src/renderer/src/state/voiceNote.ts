// The voice-note recorder (3.1 wave C, 9 Dec 2026; the rules in src/shared/voice-note.ts). One at a time, kept here
// rather than in a page so it carries on while the person moves about. While it records, each new line typed in its
// note starts with the moment it was written ("[02:15] "); Mark puts one in at the cursor. Stop keeps the sound beside
// the note, names it in the note's properties and makes each mark a link that plays from there. The meeting recorder
// (state/recorder.ts) is separate: this one only keeps the sound, it writes nothing down from it.

import { useSyncExternalStore } from 'react';
import { pickRecordingType } from '../../../shared/recorder';
import { setNoteProp } from '../../../shared/views';
import { linkMarks, markWords, VOICE_PROP, voiceName, wantsMark } from '../../../shared/voice-note';
import { docs } from './docs';
import { editorsOf } from './layout';
import { showError, toast } from './store';

export interface VoiceLive {
  path: string;
  startedAt: number;
  /** Time spent paused before now. */
  pausedMs: number;
  pausedAt: number | null;
  /** Each new line gets its mark. */
  autoMark: boolean;
  saving: boolean;
}

let live: VoiceLive | null = null;
let rec: MediaRecorder | null = null;
let stream: MediaStream | null = null;
let chunks: Blob[] = [];
let kind = { mime: 'audio/webm', ext: 'weba' };
let offText: (() => void) | null = null;
const listeners = new Set<() => void>();

const emit = () => {
  live = live ? { ...live } : null;
  for (const fn of listeners) fn();
};

export function useVoice(): VoiceLive | null {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => live,
  );
}

/** Whether a voice note is recording now. */
export function voiceLive(): boolean {
  return live !== null;
}

/** Seconds into the recording now (paused time left out). */
export function voiceSeconds(l: VoiceLive | null = live, now = Date.now()): number {
  if (!l) return 0;
  return Math.max(0, ((l.pausedAt ?? now) - l.startedAt - l.pausedMs) / 1000);
}

/** Puts the mark for now at the cursor in the note (the first editor showing it). */
export function markNow(): void {
  if (!live) return;
  const ed = editorsOf(live.path)[0];
  if (!ed) return;
  const view = ed.view();
  const line = view ? view.state.doc.lineAt(view.state.selection.main.head) : null;
  const before = line && view ? line.text.slice(0, view.state.selection.main.head - line.from) : '';
  ed.insertAtCursor(`${before && !/\s$/.test(before) ? ' ' : ''}${markWords(voiceSeconds())} `);
}

// A new line typed in the note while recording: its mark, once the editor has finished the keystroke.
function onText(path: string, text: string, how: 'edit' | 'disk' | 'load', prev: string): void {
  if (!live || live.pausedAt !== null || !live.autoMark || path !== live.path || how !== 'edit') return;
  if (text.split('\n').length <= prev.split('\n').length) return;
  setTimeout(() => {
    if (!live || path !== live.path) return;
    const view = editorsOf(path)[0]?.view();
    if (!view) return;
    const head = view.state.selection.main.head;
    const line = view.state.doc.lineAt(head);
    if (head === line.to && wantsMark(line.text)) markNow();
  }, 0);
}

export async function startVoice(path: string): Promise<void> {
  if (live) {
    toast(live.path === path ? 'This note is already recording.' : 'A voice note is recording already. Stop it first.');
    return;
  }
  try {
    await window.nv.recorder.prepare().catch(() => undefined);
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch {
    showError(new Error('Ironleaf couldn’t use the microphone. Check it’s plugged in and allowed, then try again.'));
    return;
  }
  kind = pickRecordingType((m) => MediaRecorder.isTypeSupported(m));
  chunks = [];
  rec = new MediaRecorder(stream, { mimeType: kind.mime });
  rec.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };
  rec.start(1000);
  live = { path, startedAt: Date.now(), pausedMs: 0, pausedAt: null, autoMark: true, saving: false };
  offText = docs.onText(onText);
  emit();
  // The line the cursor is on gets the first mark when it is empty.
  // Back to the words (the command list had the keys), the line the cursor is on marked when it is empty.
  const ed = editorsOf(path)[0];
  ed?.focus();
  const view = ed?.view();
  if (view) {
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    if (wantsMark(line.text)) markNow();
  }
}

export function pauseVoice(): void {
  if (!live || !rec) return;
  if (live.pausedAt === null) {
    rec.pause();
    live.pausedAt = Date.now();
  } else {
    rec.resume();
    live.pausedMs += Date.now() - live.pausedAt;
    live.pausedAt = null;
  }
  emit();
}

export function setAutoMark(on: boolean): void {
  if (!live) return;
  live.autoMark = on;
  emit();
}

const release = () => {
  offText?.();
  offText = null;
  for (const t of stream?.getTracks() ?? []) t.stop();
  stream = null;
  rec = null;
};

/** Stops and keeps the sound beside the note, the marks made links to it. */
export async function stopVoice(): Promise<void> {
  if (!live || !rec || live.saving) return;
  const l = live;
  l.saving = true;
  emit();
  const r = rec;
  const done = new Promise<void>((resolve) => r.addEventListener('stop', () => resolve(), { once: true }));
  r.stop();
  await done;
  release();
  try {
    const blob = new Blob(chunks, { type: kind.mime });
    if (!blob.size) throw new Error('Nothing was recorded: the microphone sent no sound.');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const rel = await window.nv.files.saveAttachment(`${voiceName(new Date(l.startedAt))}.${kind.ext}`, bytes, l.path);
    // Through the editor showing the note when there is one (the words on screen are the newest, and Undo takes the
    // links back), else through the open document or the disk.
    const view = editorsOf(l.path)[0]?.view();
    if (view) {
      const text = view.state.doc.toString();
      const next = setNoteProp(linkMarks(text, rel), VOICE_PROP, `[[${rel}]]`);
      if (next !== text) view.dispatch({ changes: { from: 0, to: text.length, insert: next } });
    } else {
      const text = await docs.readThrough(l.path);
      const next = setNoteProp(linkMarks(text, rel), VOICE_PROP, `[[${rel}]]`);
      if (next !== text) await docs.writeThrough(l.path, next, 'voice-note');
    }
    toast('Voice note kept. Each mark plays from its moment.');
  } catch (err) {
    showError(err);
  } finally {
    chunks = [];
    live = null;
    emit();
  }
}

/** Stops without keeping anything. */
export function discardVoice(): void {
  if (!live || !rec) return;
  rec.ondataavailable = null;
  try {
    rec.stop();
  } catch {
    // Already stopped.
  }
  release();
  chunks = [];
  live = null;
  emit();
  toast('Voice note thrown away. The words you typed stay.');
}
