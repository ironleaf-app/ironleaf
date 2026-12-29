// Notes in the margin, in the window: begun on the line the cursor is on, kept with the note's comments
// (state/comments.ts, which follows their words), and which one is open.

import { useSyncExternalStore } from 'react';
import type { EditorView } from '@codemirror/view';
import { anchorFor, placeAnchor, type CommentAnchor, type CommentThread } from '../../../../shared/comments';
import { isMargin, type MarginOf } from '../../../../shared/margins';
import { change, loadComments, me, newId, threadsOf } from '../../state/comments';
import { docs } from '../../state/docs';
import { openAtLine } from '../../state/actions';
import { showError, toast } from '../../state/store';
import type { Where } from '../../state/workspace';

interface Now { path: string | null; /** The one being written: `new`, or its id. */ writing: string | null; anchor: CommentAnchor | null; /** Opened from its mark, where the page has no margin for it. */ open: string | null }
const NONE: Now = { path: null, writing: null, anchor: null, open: null };
let now: Now = NONE;
const heard = new Set<() => void>();
const set = (next: Partial<Now>) => ((now = { ...now, ...next }), heard.forEach((h) => h()));
export const useMarginNow = (): Now => useSyncExternalStore((h) => (heard.add(h), () => void heard.delete(h)), () => now);

/** Begins one beside a stretch of words. */
export function besideWords(path: string, text: string, from: number, to: number): void {
  if (to <= from) return void toast('Put the cursor on a line with words in it first.');
  void loadComments(path);
  set({ path, writing: 'new', anchor: anchorFor(text, from, to), open: 'new' });
}
/** Beside the line the cursor is on, whatever is chosen in it. */
export function writeInMargin(view: EditorView, path: string): void {
  const line = view.state.doc.lineAt(view.state.selection.main.head);
  const lead = /^\s*(?:#{1,6}\s+|>\s*|(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?)?/.exec(line.text)![0].length;
  besideWords(path, view.state.doc.toString(), line.from + lead, line.from + line.text.trimEnd().length);
}

export const editMargin = (path: string, id: string): void => set({ path, writing: id, anchor: null, open: id });
export const openMargin = (path: string, id: string | null): void => set({ path, open: id, ...(now.writing && now.writing !== id ? { writing: null, anchor: null } : {}) });
export const leaveMargin = (): void => set(now.writing === 'new' ? NONE : { writing: null, anchor: null });

/** What was written, kept. With no words a new one is let go, and one that was there is taken off. */
export function keepMargin(path: string, words: string): void {
  const { writing, anchor } = now;
  const text = words.trim();
  if (writing === 'new' && anchor && text) {
    // The line may have moved while this was written.
    const doc = docs.text(path) ?? '';
    const at = placeAnchor(doc, anchor);
    const thread: CommentThread = { id: newId(), anchor: at ? anchorFor(doc, at.from, at.to) : anchor, resolved: false, messages: [{ id: newId(), author: me(), text, at: new Date().toISOString() }], margin: true };
    change(path, (list) => [...list, thread]);
    set({ writing: null, anchor: null, open: thread.id });
    return;
  }
  if (writing && writing !== 'new') {
    if (!text) return takeOff(path, writing);
    const id = writing;
    change(path, (list) => list.map((t) => (t.id === id && t.messages[0]?.text !== text ? { ...t, messages: [{ ...t.messages[0], text, at: new Date().toISOString() }] } : t)));
  }
  leaveMargin();
}

export function takeOff(path: string, id: string): void {
  const was = threadsOf(path).find((t) => t.id === id);
  change(path, (list) => list.filter((t) => t.id !== id));
  set(NONE);
  if (was) toast('Taken out of the margin.', { label: 'Undo', run: () => change(path, (list) => (list.some((t) => t.id === id) ? list : [...list, was])) });
}

/** Said to be answered: it goes with the note's comments from then on. */
export function makeComment(path: string, id: string): void {
  const turn = (margin: boolean) => change(path, (list) => list.map((t) => { if (t.id !== id) return t; const { margin: _, ...rest } = t; return margin ? { ...rest, margin: true } : rest; }));
  turn(false);
  set(NONE);
  toast('It is a comment now.', { label: 'Undo', run: () => turn(true) });
}

/** Its note, at the line it is beside. */
export function goToMargin(m: MarginOf, where: Where): void {
  openMargin(m.path, m.id);
  void docs.readThrough(m.path).then((text) => {
    const at = placeAnchor(text, { quote: m.about, prefix: '', suffix: '', start: m.start })?.from ?? Math.min(m.start, text.length);
    openAtLine(m.path, text.slice(0, at).split('\n').length - 1, where);
  }, showError);
}

export const marginThreads = (path: string): CommentThread[] => threadsOf(path).filter(isMargin);
