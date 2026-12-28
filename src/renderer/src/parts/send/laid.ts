// The answers that came back, laid on a note as it is now, and what keeping or rubbing one out does. Loaded for a note
// that was sent and has an answer; the thinking is in shared/send-lay.ts.

import { isolateHistory } from '@codemirror/commands';
import { StateEffect } from '@codemirror/state';
import { keeping, kept, lay, type Laid, type Pencil, type Remark } from '../../../../shared/send-lay';
import { lf, readNote, type SentNote } from '../../../../shared/send-note';
import type { CameBack, SendRecord } from '../../../../shared/send-say';
import { addThread } from '../../state/comments';
import { docs } from '../../state/docs';
import { editorsOf } from '../../state/layout';
import { toast } from '../../state/store';
import { sendsOf, settle, shownOn } from './state';

/** Draws the pencil again as the note is now. */
export const redraw = StateEffect.define<null>();

const notes = new WeakMap<object, SentNote>();
/** The note as it was sent, read once. */
export function sentNote(r: SendRecord): SentNote {
  // Every change to a record makes a new one, but its people never change.
  let n = notes.get(r.people);
  if (!n) notes.set(r.people, (n = readNote(r.text, { gaps: r.gaps })));
  return n;
}

export interface Waiting {
  record: SendRecord;
  back: CameBack;
  /** To keep or rub out, in the note's order. */
  pencils: Pencil[];
  remarks: Remark[];
  strange: number;
}

const laidOn = (record: SendRecord, back: CameBack, text: string): Laid => lay(sentNote(record), back.answers, text, record.back.filter((b) => b.name !== back.name).map((b) => b.answers));

/** One person's answers with the ones dealt with left out. One kept is shown again if Undo took it back out. */
function waitingFrom(record: SendRecord, back: CameBack, text: string): Waiting {
  const laid = laidOn(record, back, text);
  const settled = new Set(back.settled);
  return {
    record,
    back,
    pencils: laid.pencils.filter((p) => p.state !== 'in' && !settled.has(p.key) && !(settled.has(`+${p.key}`) && p.state !== 'waiting')),
    remarks: laid.remarks.filter((r) => !settled.has(`say-${r.key}`) && !settled.has(`+say-${r.key}`)),
    strange: laid.strange,
  };
}

const left = (w: Waiting): number => w.pencils.length + w.remarks.length;

let last: { path: string; sends: readonly SendRecord[]; text: string; who: unknown; all: Waiting[]; now: Waiting | null } | null = null;
/** Everyone whose answers still wait on a note, and the one it is showing: who was chosen, else the first with something
 *  the note has room for. */
export function waitingOn(path: string, current: string): { all: Waiting[]; now: Waiting | null } {
  const text = lf(current);
  const sends = sendsOf(path);
  const who = shownOn(path);
  if (last?.path === path && last.sends === sends && last.text === text && last.who === who) return last;
  const all = sends.flatMap((r) => r.back.map((b) => waitingFrom(r, b, text))).filter(left).sort((a, b) => a.back.got.localeCompare(b.back.got));
  last = { path, sends, text, who, all, now: all.find((w) => w.record.id === who?.id && w.back.name === who.name) ?? all.find((w) => w.pencils.some((p) => p.state === 'waiting')) ?? all[0] ?? null };
  return last;
}

/** "Sam Whitlock (by file)" */
export const byFile = (b: Pick<CameBack, 'name'>): string => `${b.name} (by file)`;

/** Puts these in the note, one step for Undo. Each is found again first: the words may have moved since it was drawn. */
export function keep(path: string, w: Waiting, keys: readonly string[]): void {
  const whole = docs.text(path);
  if (whole === undefined) return;
  const text = lf(whole);
  const wanted = new Set(keys);
  const list = laidOn(w.record, w.back, text).pencils.filter((p) => wanted.has(p.key) && (p.state === 'waiting' || p.state === 'clash'));
  if (!list.length) return toast('That part of the note has changed since. Nothing was written.');
  const view = editorsOf(path)[0]?.view();
  if (view && view.state.doc.toString() === text) {
    // Not said to be typed: a line typed beside a table is moved off it, and nothing but the answers goes in here.
    view.dispatch({ changes: keeping(list), effects: redraw.of(null), annotations: isolateHistory.of('full') });
  } else {
    const next = kept(text, list);
    docs.update(path, whole.includes('\r\n') ? next.replace(/\n/g, '\r\n') : next, 'answer');
  }
  void docs.flush(path);
  settle(w.record, w.back, list.map((p) => `+${p.key}`));
}

export function rubOut(w: Waiting, keys: readonly string[]): void {
  settle(w.record, w.back, [...keys]);
  toast(keys.length === 1 ? 'Rubbed out.' : `${keys.length} rubbed out.`, { label: 'Undo', run: () => settle(w.record, w.back, [...keys], false) });
}

/** A remark kept is a comment at its line, with their name. */
export function keepRemarks(path: string, w: Waiting, list: readonly Remark[]): void {
  const text = lf(docs.text(path) ?? '');
  const wanted = new Set(list.map((r) => r.key));
  // Found again first, as in keep: an answer that has just gone in above moves every line below it.
  const placed = laidOn(w.record, w.back, text).remarks.filter((r) => r.at && wanted.has(r.key));
  for (const r of placed) addThread({ path, from: r.at!.from, to: r.at!.to, quote: text.slice(r.at!.from, r.at!.to) }, r.words, text, byFile(w.back));
  if (placed.length) settle(w.record, w.back, placed.map((r) => `+say-${r.key}`));
}

/** Everything that can be kept without choosing: where the note says something else by now, the person chooses. */
export function keepAll(path: string, w: Waiting): void {
  const keys = w.pencils.filter((p) => p.state === 'waiting').map((p) => p.key);
  if (keys.length) keep(path, w, keys);
  keepRemarks(path, w, w.remarks);
}

export const rubAll = (w: Waiting): void => rubOut(w, [...w.pencils.map((p) => p.key), ...w.remarks.map((r) => `say-${r.key}`)]);
