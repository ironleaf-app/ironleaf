// Comments on notes, in the window (3.1 wave A, #3): each note's threads read from beside it (src/main/waveA.ts), kept
// here while Ironleaf runs, drawn in the note (editor/commentMarks.ts) and in the Comments panel
// (components/CommentsPanel.tsx). Threads follow the words they are about as the note is edited: the editor maps them
// through each change, and a change from elsewhere places them again by their words.

import { liveDocs, onLiveComments } from './biz-live';
import { useSyncExternalStore } from 'react';
import type { EditorView } from '@codemirror/view';
import { inWhole } from '../editor/within';
import { anchorFor, placeThreads, type CommentThread, type NoteComments } from '../../../shared/comments';
import { isPrivatePath } from '../../../shared/private';
import { getPerson } from './person';
import { editorsOf } from './layout';
import { toast } from './store';

export interface Draft {
  path: string;
  from: number;
  to: number;
  quote: string;
}

interface PanelState {
  /** The note the panel shows (null: closed). */
  path: string | null;
  /** The thread to bring into view. */
  focus: string | null;
  draft: Draft | null;
  showResolved: boolean;
}

const notes = new Map<string, NoteComments>();
const saving = new Map<string, ReturnType<typeof setTimeout>>();
const loading = new Map<string, Promise<NoteComments>>();
const listeners = new Set<() => void>();
let panel: PanelState = { path: null, focus: null, draft: null, showResolved: false };
let version = 0;
/** Which vault's comments these are: a read that comes back after a switch of vault is let go. */
let generation = 0;

function emit(): void {
  version++;
  for (const fn of listeners) fn();
}

export function onComments(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const newId = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** A note's threads (read from disk the first time). */
export function loadComments(path: string): Promise<NoteComments> {
  const have = notes.get(path);
  if (have) return Promise.resolve(have);
  const busy = loading.get(path);
  if (busy) return busy;
  const gen = generation;
  const job = window.nv.comments.read(path).then(
    (data) => {
      if (gen !== generation) return data;
      loading.delete(path);
      // Changed here while it was read (a save landed first): what is here is newer.
      const now = notes.get(path);
      if (now) return now;
      notes.set(path, data);
      emit();
      return data;
    },
    () => {
      if (gen !== generation) return { version: 1, threads: [] } as NoteComments;
      loading.delete(path);
      const empty: NoteComments = { version: 1, threads: [] };
      if (!notes.has(path)) notes.set(path, empty);
      return notes.get(path) ?? empty;
    },
  );
  loading.set(path, job);
  return job;
}

/** Another vault opened (App's openLibrary, with docs.reset): the last vault's comments are forgotten and its waiting
 *  saves dropped, so they never land on a note of the same name in this one (3.1 review, 9 Dec 2026). A waiting save
 *  is only threads following an edit; every change made by hand was written at once. */
export function resetComments(): void {
  generation++;
  for (const t of saving.values()) clearTimeout(t);
  saving.clear();
  notes.clear();
  loading.clear();
  panel = { ...panel, path: null, focus: null, draft: null };
  emit();
}

/** A change to a note's threads made once they are read (3.1 review: a comment added before the note's comments came
 *  back from disk was saved alone, over every comment already there). */
export function change(path: string, fn: (threads: CommentThread[]) => CommentThread[]): void {
  if (liveDocs.readonly(path)) return;
  const gen = generation;
  void loadComments(path).then(() => {
    if (gen === generation) save(path, fn(threadsOf(path)));
  });
}

export function threadsOf(path: string | null | undefined): CommentThread[] {
  return (path && notes.get(path)?.threads) || [];
}


function save(path: string, threads: CommentThread[], soon = false): void {
  const before = notes.get(path);
  notes.set(path, { version: 1, threads });
  emit();
  clearTimeout(saving.get(path));
  const write = () => {
    saving.delete(path);
    void window.nv.comments.write(path, { version: 1, threads: notes.get(path)?.threads ?? [] }, { before }).catch(() => toast('The comments couldn’t be saved just now.'));
  };
  if (soon) saving.set(path, setTimeout(write, 800));
  else write();
}

/** A note or folder moved or renamed (polish 2, 9 Dec 2026): its comments go with it, on disk and here. */
export async function commentsMoved(from: string, to: string): Promise<void> {
  if (!from || !to || from === to) return;
  const re = (p: string) => (p === from ? to : p.startsWith(`${from}/`) ? to + p.slice(from.length) : p);
  // A save still waiting (threads following an edit) goes to the new name once the move landed, never the old one
  // (3.1, 10 Dec 2026: it wrote an empty list at the old name and the new one kept the old places).
  const waiting: string[] = [];
  for (const [p, t] of [...saving]) {
    if (re(p) === p) continue;
    clearTimeout(t);
    saving.delete(p);
    waiting.push(re(p));
  }
  await window.nv.comments.move(from, to).catch(() => undefined);
  let changed = false;
  for (const [p, data] of [...notes]) {
    const next = re(p);
    if (next === p) continue;
    notes.delete(p);
    // Into private notes the comments are let go (the main side deleted them): none shown, none saved there.
    if (!isPrivatePath(next)) notes.set(next, data);
    changed = true;
  }
  if (panel.path && re(panel.path) !== panel.path) {
    const at = re(panel.path);
    panel = isPrivatePath(at) ? { ...panel, path: null, focus: null, draft: null } : { ...panel, path: at, draft: panel.draft ? { ...panel.draft, path: re(panel.draft.path) } : null };
    changed = true;
  }
  if (changed) emit();
  for (const p of waiting) if (notes.has(p)) save(p, threadsOf(p));
}

/** The editor moved threads along with an edit: their words and places as they are now. */
export function threadsMoved(path: string, text: string, places: { id: string; from: number; to: number }[]): void {
  const list = threadsOf(path);
  let changed = false;
  const next = list.map((t) => {
    const p = places.find((x) => x.id === t.id);
    if (!p || p.to <= p.from) return t;
    const anchor = anchorFor(text, p.from, p.to);
    if (anchor.quote === t.anchor.quote && anchor.start === t.anchor.start && anchor.prefix === t.anchor.prefix && anchor.suffix === t.anchor.suffix) return t;
    changed = true;
    return { ...t, anchor };
  });
  if (changed) save(path, next, true);
}

/** Threads placed in a text (for the panel and for an editor that opens). */
export function placed(path: string, text: string) {
  return placeThreads(text, threadsOf(path));
}

export function usePanel(): PanelState & { version: number } {
  return useSyncExternalStore(onComments, () => snapshot());
}
let snap: (PanelState & { version: number }) | null = null;
function snapshot() {
  if (!snap || snap.version !== version) snap = { ...panel, version };
  return snap;
}

export function openCommentsPanel(path: string, focus: string | null = null): void {
  panel = { ...panel, path, focus };
  void loadComments(path);
  emit();
}

export function closeCommentsPanel(): void {
  panel = { ...panel, path: null, focus: null, draft: null };
  emit();
}

export function setShowResolved(on: boolean): void {
  panel = { ...panel, showResolved: on };
  emit();
}

/** Comment on the editor's selection: the panel opens with a new comment ready to write. */
export function commentOnSelection(view: EditorView, path: string): void {
  const sel = view.state.selection.main;
  let { from, to } = sel;
  if (from === to) {
    // No selection: the line the cursor is on.
    const line = view.state.doc.lineAt(from);
    from = line.from + (/^\s*(?:[-*+]|\d+[.)])?\s*(?:\[.\]\s*)?/.exec(line.text)?.[0].length ?? 0);
    to = line.to;
  }
  if (to <= from) {
    toast('Select the words to comment on.');
    return;
  }
  panel = { ...panel, path, focus: null, draft: { path, from: inWhole(view, from), to: inWhole(view, to), quote: view.state.sliceDoc(from, to) } };
  void loadComments(path);
  emit();
}

export function cancelDraft(): void {
  panel = { ...panel, draft: null };
  emit();
}

export const me = () => getPerson() ?? 'Me';

/** @param by who said it, when it came in a file that was sent out (parts/send). */
export function addThread(draft: Draft, text: string, fallbackDoc?: string, by?: string): void {
  const words = text.trim();
  if (!words) return;
  const view = editorsOf(draft.path)[0]?.view();
  const doc = view?.state.doc.toString() ?? fallbackDoc?.replace(/\r\n?/g, '\n') ?? '';
  // The words may have moved while the comment was written: placed again by their words.
  const start = doc.slice(draft.from, draft.to) === draft.quote ? draft.from : doc.indexOf(draft.quote);
  const anchor = start >= 0 ? anchorFor(doc, start, start + draft.quote.length) : { quote: draft.quote, prefix: '', suffix: '', start: draft.from };
  const thread: CommentThread = { id: newId(), anchor, resolved: false, messages: [{ id: newId(), author: by ?? me(), text: words, at: new Date().toISOString() }] };
  panel = { ...panel, draft: null, focus: thread.id };
  emit();
  change(draft.path, (list) => [...list, thread]);
}

export function reply(path: string, id: string, text: string): void {
  const words = text.trim();
  if (!words) return;
  const message = { id: newId(), author: me(), text: words, at: new Date().toISOString() };
  change(path, (list) => list.map((t) => (t.id === id ? { ...t, messages: [...t.messages, message] } : t)));
}

export function setResolved(path: string, id: string, resolved: boolean): void {
  change(path, (list) => list.map((t) => (t.id === id ? { ...t, resolved } : t)));
}

export function deleteThread(path: string, id: string): void {
  change(path, (list) => list.filter((t) => t.id !== id));
}

/** Brings a thread's words into view in the note, selected. */
export function showThreadInNote(path: string, id: string): void {
  const view = editorsOf(path)[0]?.view();
  const t = threadsOf(path).find((x) => x.id === id);
  if (!view || !t) return;
  const at = placeThreads(view.state.doc.toString(), [t])[0].at;
  if (!at) return;
  view.dispatch({ selection: { anchor: at.from, head: at.to }, scrollIntoView: true });
  view.focus();
}

/** The panel and note marks use the same threads that just arrived in the room. */
onLiveComments((path, data) => {
  clearTimeout(saving.get(path));
  saving.delete(path);
  const before = notes.get(path);
  notes.set(path, data);
  emit();
  if (liveDocs.readonly(path)) return;
  void window.nv.comments.write(path, data, { live: true, before }).catch(() => toast('The synced comments couldn’t be saved just now.'));
});
