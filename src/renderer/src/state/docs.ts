// Open documents (notes and canvases): one copy of each file's text however many tabs show it, saved shortly after each
// change, kept in step between tabs, and reloaded when the file changes outside Ironleaf (the former host app saving
// into it, a sync, another editor) unless there are changes here not saved yet. A save can say who made the change (a
// suggested change the person kept is the assistant's; src/main/recovery.ts credits each earlier version).
//
// Guarded saves (Nov 2026, nv-save: Ironleaf never loses an edit): every save carries the fingerprint of what was
// read, and a save that would clobber another change comes back unlanded — the disk keeps the other change, these words
// go into a conflict copy beside it, and the editor says so with both on hand. A file gone since it was read is never
// recreated behind the person's back. A save that fails (disk full, a lock) keeps the words here and tries again.

import { liveDocs, liveOrigin } from './biz-live';
import { useSyncExternalStore } from 'react';
import { readProps } from '../../../shared/frontmatter';
import { isPrivatePath } from '../../../shared/private';
import { asTail, backOf, bothSides, halves } from '../../../shared/page-back';
import { textVersion } from '../../../shared/project-file';
import { diffRelationProps } from '../../../shared/relation-links';
import type { CheckedWrite, SyncedBacklink } from '../../../shared/types';
import { setNoteProp } from '../../../shared/views';
import { mergeEdits } from '../../../shared/merge-text';
import { errorMessage } from '../lib/errors';
import { getState, showError, toast } from './store';

type Listener = (text: string, origin: unknown) => void;
/** Who the next save is credited to, when not the person typing. */
type SaveBy = 'assistant' | 'restored';
/** Any open document's text changed: typed here ('edit', from `prev`), read again from disk, or loaded. */
type TextListener = (path: string, text: string, how: 'edit' | 'disk' | 'load', prev: string) => void;

interface Doc {
  path: string;
  /** The page's front. Everything here reads and changes a page through this, so nothing that sends, prints or draws it
   *  is ever given its back (shared/page-back.ts). */
  text: string;
  /** The text as last written to (or read from) the disk. */
  disk: string;
  /** Its back as the file writes it, heading and all, now and on the disk; '' for a page with none. */
  tail: string;
  diskTail: string;
  /** Others have the file too, so nothing in it is only this person's: it has no back, and a heading by that name is a heading. */
  shared?: boolean;
  /** The fingerprint of `disk` (the main side's `version`): what the next save is based on. Null inside private notes. */
  base: string | null;
  refs: number;
  listeners: Set<Listener>;
  timer?: ReturnType<typeof setTimeout>;
  saving?: Promise<void>;
  error?: string;
  /** Who the next save is credited to (src/main/recovery.ts), when not the person. */
  by?: SaveBy;
  /** The next save's back-links are toasted by the writer itself (savedViews.setProp): this save stays quiet. */
  quietSyncOnce?: boolean;
  /** The next save is an import's (20 Nov 2026): it lands as it is, with no back-links written into other notes. */
  importedOnce?: boolean;
  /** The file changed elsewhere: these words are in the named copy beside it; saves wait for the person's choice. */
  conflict?: string;
  /** The file is gone since it was read: nothing recreated; the words stay here until brought back or discarded. */
  missing?: boolean;
  /** A failed save's next try. */
  retry?: ReturnType<typeof setTimeout>;
  attempts: number;
}

/** What the editor banners about a file: its conflict copy, or that it went missing. */
export type DocNotice = { kind: 'conflict'; copy: string } | { kind: 'missing' };

export type SaveState = 'saved' | 'saving' | 'error' | 'conflict';

const renameListeners = new Set<(from: string, to: string) => void>();
const open = new Map<string, Doc>();
const loading = new Map<string, Promise<Doc>>();
// Docs just closed, kept warm (t146, 9 Nov 2026): returning to a note re-read it over the bridge before the
// editor could mount. Clean only (its words on disk, no conflict, nothing missing); read again on anything
// changed — a disk change evicts, a new revision re-reads, another vault clears. Twelve at most, oldest goes.
const recent = new Map<string, { doc: Doc; revision: number }>();
const RECENT_CAP = 12;
// Where a moved document went (3.1 saves, 9 Dec 2026): an editor still on the old name until it remounts (a rename
// from the title, a folder moved) types, saves and lets go through here, so no keystroke lands on a name no longer
// open. Only asked when nothing is open at the old name; a new file opened there takes the name back.
const movedTo = new Map<string, string>();
/** The open document for a path, following a move made while something still showed it under the old name. */
const docOf = (path: string): Doc | undefined => {
  const doc = open.get(path);
  if (doc) return doc;
  let to = movedTo.get(path);
  for (let hops = 0; to !== undefined && hops < 8; hops++) {
    const there = open.get(to);
    if (there) return there;
    to = movedTo.get(to);
  }
  return undefined;
};
/** Whether a note open at one path is the one now at another: it was renamed or moved, and nothing else was opened there. */
export const isMovedTo = (from: string, to: string): boolean => from !== to && !open.has(from) && docOf(from)?.path === to;
/** Moves this window is making now, by the name being left. Until one ends, what is typed waits to be saved under the
 *  new name, and the old name's file is not taken for gone. */
const moves = new Map<string, Promise<void>>();
const moveOf = (path: string): Promise<void> | undefined => {
  for (const [from, ends] of moves) if (path === from || path.startsWith(`${from}/`)) return ends;
  return undefined;
};
const saveListeners = new Set<() => void>();
const backListeners = new Set<() => void>();
const emitBack = (): void => backListeners.forEach((fn) => fn());
const textListeners = new Set<TextListener>();
// The notice last handed out for each document (docs.notice): one object while it stands.
const notices = new WeakMap<Doc, DocNotice>();
const keepNotice = (doc: Doc, n: DocNotice): DocNotice => (notices.set(doc, n), n);
const textChanged = (path: string, text: string, how: 'edit' | 'disk' | 'load', prev: string) => {
  for (const fn of textListeners) fn(path, text, how, prev);
};

const isNote = (path: string) => /\.md$/i.test(path);
// A private note is read and written through the encrypted store, never as a file (src/main/private-notes.ts).
interface Read { text: string; tail: string; version: string | null; shared?: boolean }
const readDoc = async (path: string): Promise<Read> => {
  if (!isPrivatePath(path) && !isNote(path)) return { ...(await window.nv.files.openText(path)), tail: '' };
  const r: { text: string; version: string | null; shared?: boolean } = isPrivatePath(path) ? { text: await window.nv.private.read(path), version: null } : await window.nv.notes.open(path);
  if (r.shared) return { ...r, tail: '' };
  const { front, tail } = halves(r.text);
  return { ...r, text: front, tail };
};
const writeDoc = (path: string, text: string, base: string | null, by?: SaveBy, imported?: boolean, merge?: boolean): Promise<CheckedWrite> => {
  if (isPrivatePath(path)) return window.nv.private.write(path, text).then(() => ({ ok: true }));
  if (isNote(path)) return window.nv.notes.write(path, text, by, base, { whole: true, ...(imported ? { imported: true } : {}), ...(merge && base !== null ? { onConflict: 'reject' as const } : {}) });
  return window.nv.files.writeText(path, text, base);
};

/** A failed save tries again while the words are still waiting: soon, then rarely (F4). */
const RETRY_WAIT = (attempts: number): number => [2000, 5000, 15000][Math.min(attempts, 2)] ?? 30000;

/** Words here that the disk hasn't got, on either side of the page. */
const unsaved = (doc: Doc): boolean => doc.text !== doc.disk || doc.tail !== doc.diskTail;
/** The page as the file holds it. */
const wholeOf = (doc: Doc, text = doc.text): string => bothSides(text, doc.tail);

function emitSave(): void {
  for (const fn of saveListeners) fn();
}

async function load(path: string): Promise<Doc> {
  const { text, tail, version, shared } = await readDoc(path);
  const doc: Doc = { path, text, disk: text, tail, diskTail: tail, ...(shared ? { shared } : {}), base: version, refs: 0, listeners: new Set(), attempts: 0 };
  open.set(path, doc);
  movedTo.delete(path);
  textChanged(path, text, 'load', text);
  return doc;
}

const shortName = (path: string): string => (path.split('/').pop() ?? path).replace(/\.(md|canvas|nvdraw|view\.json|base)$/i, '');

/** Back-links the relations seam wrote for a save, in plain words (none when it wrote nothing). */
export function syncWords(synced: readonly SyncedBacklink[], missed: number, direction: 'linked' | 'unlinked' | 'updated'): string | null {
  if (!synced.length && !missed) return null;
  const byPath = getState().byPath;
  const label = (p: string): string => byPath.get(p)?.label ?? shortName(p);
  const verb = direction === 'linked' ? 'linked back from' : direction === 'unlinked' ? 'unlinked from' : 'updated the links back from';
  let words: string | null = null;
  if (synced.length === 1) words = `Also ${verb} “${label(synced[0].path)}”${direction === 'updated' ? '' : ` (in its ${synced[0].key})`}.`;
  else if (synced.length === 2) words = `Also ${verb} “${label(synced[0].path)}” and “${label(synced[1].path)}”.`;
  else if (synced.length) words = `Also ${verb} “${label(synced[0].path)}”, “${label(synced[1].path)}” and ${synced.length - 2} other${synced.length - 2 === 1 ? '' : 's'}.`;
  if (missed) words = `${words ? `${words} ` : 'Linked, but '}the other note${missed === 1 ? '' : 's'} could not be updated${missed === 1 ? '' : ` (${missed} of them)`}.`;
  return words;
}

/**
 * A save turned back because the note changed elsewhere: the words on disk now, with this window's change put into
 * them when the two touch different places (lib merge-text). The editor shows the merged words, and they are saved on
 * what is there now. Null when the changes clash (or the disk can't be read): the caller saves a conflict copy.
 */
async function mergeOnDisk(doc: Doc, at: string, text: string, prev: string, by?: SaveBy, imported?: boolean): Promise<{ r: CheckedWrite; landed: string } | null> {
  let fresh: Read;
  try {
    fresh = await readDoc(at);
  } catch {
    return null;
  }
  const merged = await liveDocs.recognises(at, text, fresh.text) ? text : mergeEdits(prev, text, fresh.text);
  if (merged === null) return null;
  // Its back the same way, on its own: only the side that changed here is this window's to say.
  const [tail, had] = [doc.tail, doc.diskTail];
  const back = tail === had ? fresh.tail : fresh.tail === had ? tail : mergeEdits(had, tail, fresh.tail);
  if (back === null) return null;
  // The retry is the same save: the same credit, and an import still syncs nothing back (3.1 round 5).
  const r = await writeDoc(at, bothSides(merged, back), fresh.version, by, imported, true);
  if (!r.ok) return r.conflict || r.missing ? { r, landed: merged } : null;
  doc.diskTail = back;
  if (doc.tail === tail) doc.tail = back;
  // Typing that came in meanwhile (while reading, and while writing) is put into the merged words the same way. It is
  // worked out only now the write has landed, with nothing awaited before the editor is told: typed during the write,
  // it was dropped (3.1 round 5, 10 Dec 2026).
  const now = doc.text === text ? merged : mergeEdits(text, doc.text, merged);
  if (now === null) {
    // That typing clashes with the other window's change: the editor keeps it, and this window counts its own words
    // as the last it saved, so the next save finds the note changed, cannot merge, and keeps both (a conflict copy).
    return { r, landed: text };
  }
  if (doc.text !== now) {
    const was = doc.text;
    doc.text = now;
    for (const fn of doc.listeners) fn(now, 'merge');
    textChanged(doc.path, now, 'edit', was);
  }
  return { r, landed: merged };
}

export const docs = {
  /** The document's text, loaded once and shared; release() it when the tab no longer shows it. */
  async acquire(path: string): Promise<string> {
    let doc = open.get(path);
    if (!doc) {
      // Warm from a recent close (t146): the same vault still, so the same words — no read over the bridge.
      const warm = recent.get(path);
      if (warm && warm.revision === getState().revision) {
        recent.delete(path);
        doc = warm.doc;
        open.set(path, doc);
      } else {
        if (warm) recent.delete(path);
        let pending = loading.get(path);
        if (!pending) {
          pending = load(path).finally(() => loading.delete(path));
          loading.set(path, pending);
        }
        doc = await pending;
      }
    }
    if (!doc.refs) holdLive(doc);
    doc.refs++;
    return doc.text;
  },

  release(path: string): void {
    const doc = docOf(path);
    if (!doc) return;
    doc.refs = Math.max(0, doc.refs - 1);
    if (doc.refs === 0) {
      void this.flush(doc.path).then(() => {
        const at = doc.path;
        if (!doc.refs) liveDocs.close(at);
        if (doc.refs === 0 && open.get(at) === doc && (!unsaved(doc) || liveDocs.readonly(at)) && !doc.saving && doc.conflict === undefined && !doc.missing) {
          clearTimeout(doc.retry);
          clearTimeout(doc.timer);
          doc.listeners.clear();
          doc.by = undefined;
          doc.quietSyncOnce = undefined;
          open.delete(at);
          // Kept warm for a return (t146): clean, so nothing unsaved waits anywhere on it.
          recent.delete(at);
          recent.set(at, { doc, revision: getState().revision });
          while (recent.size > RECENT_CAP) recent.delete(recent.keys().next().value!);
          // An empty write-first note closed leaves nothing behind (5 Nov 2026, one rule; through the leaf
          // writeFirst module, never noteTypes — noteTypes statically imports the window's actions, which no
          // standalone bundle of docs.ts can carry).
          void import('./writeFirst').then((m) => m.dropEmptyWriteFirst(at, doc.text).catch(() => false));
        }
      });
    }
  },

  text(path: string): string | undefined {
    return docOf(path)?.text;
  },

  /** Whether a document is open here (held by something showing or using it). */
  isOpen(path: string): boolean {
    return open.has(path);
  },

  /** What is on the back of an open page; '' when nothing is, and undefined when the page isn't open or can have none. */
  back(path: string): string | undefined {
    const doc = docOf(path);
    return doc && !doc.shared && isNote(doc.path) ? (doc.tail ? (backOf(doc.tail) ?? '').replace(/\r\n?/g, '\n') : '') : undefined;
  },
  /** Others have this page too: it has no side that is only this person's. */
  isShared(path: string): boolean {
    return docOf(path)?.shared === true;
  },
  /** The back of an open page, changed: saved soon, as its front is. */
  setBack(path: string, words: string): void {
    const doc = docOf(path);
    if (!doc || doc.shared || !isNote(doc.path) || words.trim() === this.back(path)) return;
    doc.tail = asTail(words, doc.text.includes('\r\n') ? '\r\n' : '\n');
    emitBack();
    clearTimeout(doc.timer);
    clearTimeout(doc.retry);
    doc.retry = undefined;
    doc.attempts = 0;
    doc.timer = setTimeout(() => void this.flush(doc.path, true), 500);
    emitSave();
  },
  onBack(fn: () => void): () => void {
    backListeners.add(fn);
    return () => void backListeners.delete(fn);
  },

  /** A change made in one tab: saved soon, and shown in the other tabs with the same file. */
  update(path: string, text: string, origin: unknown): void {
    const doc = docOf(path);
    if (!doc) {
      // Never silent (3.1 saves): words typed into something no longer open here cannot be saved from here.
      console.warn(`Ironleaf: a change to “${shortName(path)}” arrived after it was closed here.`);
      return;
    }
    if (doc.text === text || (origin !== liveOrigin && liveDocs.readonly(doc.path))) return;
    const prev = doc.text;
    doc.text = text;
    const liveViewOnly = origin === liveOrigin && liveDocs.readonly(doc.path);
    if (origin !== liveOrigin) liveDocs.edit(doc.path, prev, text);
    for (const fn of doc.listeners) fn(text, origin);
    textChanged(doc.path, text, 'edit', prev);
    clearTimeout(doc.timer);
    if (liveViewOnly) return;
    // New typing supersedes a failing save's scheduled retry; the attempts start over with this save.
    clearTimeout(doc.retry);
    doc.retry = undefined;
    doc.attempts = 0;
    doc.timer = setTimeout(() => void this.flush(doc.path, true), 500);
    emitSave();
  },

  /** Every open document's text as it changes (the suggested changes in a note follow it; state/suggestions.ts). */
  onRename(fn: (from: string, to: string) => void): () => void {
    renameListeners.add(fn);
    return () => { renameListeners.delete(fn); };
  },

  onText(fn: TextListener): () => void {
    textListeners.add(fn);
    return () => textListeners.delete(fn);
  },

  /** The next save of this document is credited to someone other than the person typing (a suggested change kept). */
  credit(path: string, by: SaveBy): void {
    const doc = docOf(path);
    if (doc) doc.by = by;
  },

  subscribe(path: string, fn: Listener): () => void {
    const doc = docOf(path);
    if (!doc) return () => {};
    doc.listeners.add(fn);
    return () => doc.listeners.delete(fn);
  },

  /** Saves now; waited on, it ends once every word typed is on disk (or a save failed). `soon`: the typing's own timer. */
  async flush(path?: string, soon = false): Promise<CheckedWrite | null> {
    if (path === undefined) {
      await Promise.all([...open.keys()].map((p) => this.flush(p)));
      return null;
    }
    const doc = docOf(path);
    if (!doc) return null;
    clearTimeout(doc.timer);
    await liveDocs.settle(doc.path);
    // One save at a time per document (3.1 saves, 9 Dec 2026): wait for the one under way, and look again after it,
    // since another waiter may have started the next one meanwhile. Before, two waiters both went on after one wait
    // and wrote the same words twice on the same base: the second came back a conflict (an identical copy beside the
    // note) and every later save stopped behind the banner. Nothing below awaits before `doc.saving` is set again.
    // The same for a move under way: the save waits for the name it will have.
    for (let busy = doc.saving ?? moveOf(doc.path); busy; busy = doc.saving ?? moveOf(doc.path)) await busy;
    // Let go meanwhile (another vault, a delete): nothing to save here any more.
    if (open.get(doc.path) !== doc) return null;
    // A conflict or a missing file waits for the person's choice (their words are already kept); never auto-saved over.
    if (doc.conflict !== undefined || doc.missing || liveDocs.readonly(doc.path)) return null;
    turnedByHand(doc);
    if (!unsaved(doc)) {
      doc.by = undefined;
      return null;
    }
    // A retry waiting is this save now.
    clearTimeout(doc.retry);
    doc.retry = undefined;
    const at = doc.path;
    const text = doc.text;
    const tail = doc.tail;
    const whole = wholeOf(doc);
    const prev = doc.disk;
    const base = doc.base;
    const by = doc.by;
    doc.by = undefined;
    const quiet = doc.quietSyncOnce;
    doc.quietSyncOnce = undefined;
    const imported = doc.importedOnce;
    doc.importedOnce = undefined;
    // The write runs in a job that always yields first, so `doc.saving` holds it before it can finish: a write that
    // failed at once could otherwise clear `doc.saving` and then have it set to the finished job for good.
    const job = (async (): Promise<CheckedWrite | null> => {
      await Promise.resolve();
      try {
        let landed = text;
        let kept = tail;
        let r = await writeDoc(at, whole, base, by, imported, true);
        // Changed elsewhere since this window read it (another window on the same note, typed into straight after):
        // both changes put together when they touch different places, and saved on what is there now. A real clash
        // saves as before, as a conflict copy beside the note (3.1 QA, 10 Dec 2026).
        if (!r.ok && !r.conflict && !r.missing) {
          const merged = await mergeOnDisk(doc, at, text, prev, by, imported);
          if (merged) {
            ({ r, landed } = merged);
            kept = doc.diskTail;
          } else r = await writeDoc(at, whole, base, by, imported);
        }
        if (!r.ok) {
          if (r.conflict) {
            doc.conflict = r.conflict;
            toast(`“${shortName(at)}” changed elsewhere. Both copies are kept.`, { label: 'Show both', run: () => void import('./actions').then((m) => m.openPath(r.conflict!, { where: 'right' })) }, 9000);
          } else {
            doc.missing = true;
            toast(`“${shortName(at)}” was moved or deleted elsewhere. Your words are still here.`, undefined, 9000);
          }
        } else {
          // Landed: based on what is there now (a save racing in after us conflicts next time, never silently).
          doc.disk = landed;
          doc.diskTail = kept;
          doc.base = isPrivatePath(at) ? null : textVersion(bothSides(landed, kept));
          doc.error = undefined;
          doc.attempts = 0;
        }
        return r;
      } catch (err) {
        doc.error = errorMessage(err);
        showError(err);
        // Still waiting: try again in the background until it lands or the tab goes (F4).
        clearTimeout(doc.retry);
        doc.retry = setTimeout(() => void this.flush(doc.path, true), RETRY_WAIT(doc.attempts++));
        return null;
      } finally {
        doc.saving = undefined;
        emitSave();
      }
    })();
    doc.saving = job.then(() => undefined);
    emitSave();
    const outcome = await job;
    if (outcome?.ok && !quiet) this.toastSync(at, outcome, prev, text);
    // More typing came in while it saved. A save someone waits on (closing, another vault, a delete, a tab let go)
    // writes it now and ends only once every word is on disk or a save failed (3.1, 10 Dec 2026: the wait ended with
    // the words still only here, and what came next dropped them). The typing's own timer saves soon instead, so a
    // burst of keys is one save, never two at once.
    if (unsaved(doc) && !doc.error && doc.conflict === undefined && !doc.missing && open.get(doc.path) === doc) {
      clearTimeout(doc.timer);
      if (!soon) return (await this.flush(doc.path)) ?? outcome;
      doc.timer = setTimeout(() => void this.flush(doc.path, true), 300);
    }
    return outcome;
  },

  /** Back-links the seam wrote for an open note's save, said once with Undo (reverting only the relation keys). */
  toastSync(path: string, r: CheckedWrite, prev: string, saved: string): void {
    const prevProps = readProps(prev);
    const savedProps = readProps(saved);
    const changed = diffRelationProps(prevProps, savedProps);
    if (!changed.length) return;
    const counts = (v: unknown): number => (Array.isArray(v) ? v.flat(Infinity) : [v]).filter((x) => typeof x === 'string' && !!x.trim()).length;
    const deltas = changed.map((c) => counts(c.after) - counts(c.before));
    const direction = deltas.every((d) => d > 0) ? 'linked' : deltas.every((d) => d < 0) ? 'unlinked' : 'updated';
    const words = syncWords(r.synced ?? [], r.missed ?? 0, direction);
    if (!words) return;
    toast(words, {
      label: 'Undo',
      run: () => {
        if (this.text(path) !== saved) {
          toast('The note changed since, so nothing was undone.');
          return;
        }
        let next = saved;
        for (const c of changed) {
          const own = Object.keys(prevProps).find((k) => k.toLowerCase() === c.key.toLowerCase());
          next = setNoteProp(next, c.key, own ? prevProps[own] : null);
        }
        void this.writeThrough(path, next, 'undo-sync', { quietSync: true }).then(() => toast('Undone.'));
      },
    });
  },

  /** What the editor banners about a file, if anything (a conflict copy, or that it went missing). */
  notice(path: string): DocNotice | null {
    const doc = open.get(path);
    if (!doc) return null;
    // The same object while nothing changed (3.1 wave C, 9 Dec 2026): useDocNotice reads it through
    // useSyncExternalStore, and a fresh object on every read looped the note to "This page couldn't show".
    const was = notices.get(doc);
    if (doc.conflict !== undefined) return was?.kind === 'conflict' && was.copy === doc.conflict ? was : keepNotice(doc, { kind: 'conflict', copy: doc.conflict });
    if (doc.missing) return was?.kind === 'missing' ? was : keepNotice(doc, { kind: 'missing' });
    return null;
  },

  /** Whether a file has words only the window holds (unsaved, failing, conflicted, or missing): kept, never dropped. */
  hasUnsaved(path: string): boolean {
    const doc = open.get(path);
    return !!doc && (unsaved(doc) || doc.error !== undefined || doc.conflict !== undefined || doc.missing === true);
  },

  /** Whether a page stays though its file is not in the list just read: it has words only the window holds, or it is
   *  being given another name. */
  holds(path: string): boolean {
    return !!moveOf(path) || this.hasUnsaved(path);
  },

  /** Moves a file (or a folder) with nothing saved to the old name meanwhile. The work ends by calling `renamed`. */
  async moving<T>(from: string, work: () => Promise<T>): Promise<T> {
    const job = work();
    const ends = job.then(
      () => undefined,
      () => undefined,
    );
    moves.set(from, ends);
    try {
      return await job;
    } finally {
      if (moves.get(from) === ends) moves.delete(from);
    }
  },

  /** Open files with words only the window holds whose file is gone from the list the window just read. */
  stranded(known: Set<string>): string[] {
    const out: string[] = [];
    for (const [path, doc] of open) {
      if (!known.has(path) && !moveOf(path) && (unsaved(doc) || doc.error !== undefined) && doc.conflict === undefined && !doc.missing) out.push(path);
    }
    return out;
  },

  /** A stranded file's words are kept here with a banner (said once), not silently recreated on disk (F3). */
  markMissing(path: string): void {
    const doc = open.get(path);
    if (!doc || doc.conflict !== undefined || doc.missing) return;
    doc.missing = true;
    clearTimeout(doc.timer);
    toast(`“${shortName(path)}” was moved or deleted elsewhere. Your words are still here.`, undefined, 9000);
    emitSave();
  },

  /**
   * A conflict settled (the banner's choice). `mine`: the other change is taken as the base and these words saved over
   * it, the conflict copy to Recently deleted. `theirs`: the other change is taken into the editor; the copy stays
   * beside the note with these words, and the Backup and sync page can still merge it.
   */
  async resolveConflict(path: string, which: 'mine' | 'theirs'): Promise<void> {
    const doc = open.get(path);
    if (!doc || doc.conflict === undefined) return;
    const copy = doc.conflict;
    let fresh: Read;
    try {
      fresh = await readDoc(path);
    } catch (err) {
      showError(err);
      return;
    }
    if (which === 'theirs') {
      const prev = doc.text;
      doc.text = fresh.text;
      doc.disk = fresh.text;
      doc.tail = doc.diskTail = fresh.tail;
      doc.base = fresh.version;
      doc.conflict = undefined;
      doc.error = undefined;
      emitBack();
      for (const fn of doc.listeners) fn(fresh.text, 'disk');
      textChanged(path, fresh.text, 'disk', prev);
      toast(`Kept the other change. Your words are still in “${shortName(copy)}”.`, { label: 'Open it', run: () => void import('./actions').then((m) => m.openPath(copy, { where: 'right' })) }, 9000);
      emitSave();
      return;
    }
    doc.base = fresh.version;
    doc.disk = fresh.text;
    doc.diskTail = fresh.tail;
    doc.conflict = undefined;
    emitSave();
    await this.flush(path);
    if (this.saveState(path) === 'saved') {
      await window.nv.files.trash(copy).catch(() => {});
      toast('Kept your words.', undefined, 5000);
    }
  },

  /** A missing file brought back where it was (an explicit recreate, never an automatic one). When something is
   *  there again already, it is a conflict like any other (both kept), not an overwrite. */
  async bringBack(path: string): Promise<void> {
    const doc = open.get(path);
    if (!doc || !doc.missing) return;
    const fresh = await readDoc(path).catch(() => null);
    doc.missing = undefined;
    // Something there again: the old fingerprint no longer matches, so this save conflicts (both kept) unless it is
    // the same words; still gone: an explicit blind recreate.
    if (!fresh) doc.base = null;
    emitSave();
    await this.flush(path);
  },

  saveState(path: string): SaveState {
    const doc = open.get(path);
    if (!doc) return 'saved';
    if (doc.conflict !== undefined) return 'conflict';
    if (doc.error || doc.missing) return 'error';
    if (liveDocs.readonly(path)) return 'saved';
    return doc.saving || unsaved(doc) ? 'saving' : 'saved';
  },

  onSaveState(fn: () => void): () => void {
    saveListeners.add(fn);
    return () => saveListeners.delete(fn);
  },

  /** Files changed on disk: open ones without unsaved changes take the new text. */
  async changedOnDisk(paths: string[]): Promise<void> {
    for (const path of paths) {
      recent.delete(path);
      const doc = open.get(path);
      if (!doc || doc.saving || unsaved(doc) || doc.conflict !== undefined || doc.missing) continue;
      const was = doc.disk;
      let next: Read;
      try {
        next = await readDoc(path);
      } catch {
        continue;
      }
      // A save that started or landed while this read was under way (3.1 saves): the read may be older than the
      // save, and taking it would put older words in the editor with an older base. The save's own news comes next.
      if (doc.saving || doc.disk !== was || open.get(path) !== doc) continue;
      if (unsaved(doc)) continue;
      if (next.tail !== doc.tail || next.shared !== doc.shared) {
        doc.tail = doc.diskTail = next.tail;
        doc.shared = next.shared;
        doc.base = next.version;
        emitBack();
      }
      if (next.text === doc.disk) continue;
      const prev = doc.text;
      doc.text = next.text;
      doc.disk = next.text;
      doc.base = next.version;
      liveDocs.edit(path, prev, next.text);
      for (const fn of doc.listeners) fn(next.text, 'disk');
      textChanged(path, next.text, 'disk', prev);
    }
  },

  /** A file moved: its open document (and anything inside a moved folder) follows. */
  async renamed(from: string, to: string): Promise<void> {
    for (const notify of renameListeners) notify(from, to);
    const moveFile = (p: string): string => (p === from ? to : p.startsWith(`${from}/`) ? to + p.slice(from.length) : p);
    for (const p of [...recent.keys()]) if (p === from || p.startsWith(`${from}/`)) recent.delete(p);
    for (const [path, doc] of [...open]) {
      const next = path === from || path.startsWith(`${from}/`) ? moveFile(path) : null;
      if (!next) continue;
      open.delete(path);
      liveDocs.close(path);
      doc.path = next;
      movedTo.set(path, next);
      movedTo.delete(next);
      // A conflict copy sitting beside it moved along (a folder moved with both in it).
      if (doc.conflict !== undefined) {
        const copy = moveFile(doc.conflict);
        if (copy !== doc.conflict) doc.conflict = copy;
      }
      open.set(next, doc);
      if (doc.refs) holdLive(doc);
      // Typing that arrived while the move was under way (20 Nov 2026 audit): its save was due at the old path, where
      // the file no longer is (a "moved elsewhere" that was this very move). It goes to the new path now; the words
      // were never lost, only not saved until the next keystroke.
      if (doc.missing) doc.missing = undefined;
      if (unsaved(doc) && doc.conflict === undefined) {
        clearTimeout(doc.timer);
        doc.timer = setTimeout(() => void this.flush(doc.path, true), 300);
      }
    }
  },

  /**
   * A note's words for a background change (a tick, a log entry, an import): from its open tab when open, so nothing
   * unsaved is missed or overwritten, else from disk. The one read every background write starts from (Nov 2026,
   * nv-save F12: the saved-views and doc-kind pairs did this each on their own; the stragglers read disk and lost).
   */
  async readThrough(path: string): Promise<string> {
    const open = this.text(path);
    if (open !== undefined) return open;
    return isPrivatePath(path) ? window.nv.private.read(path) : isNote(path) ? window.nv.notes.read(path) : window.nv.files.readText(path);
  },

  /**
   * Words written from elsewhere than the editor: through the open tab when open (it shows them straight away, and
   * the guarded save keeps them), else to disk. The one write every background change ends with. Answers the guarded
   * write (with what the relations seam synced), or null for a private note or an open tab that had nothing to save.
   * `quietSync`: the writer toasts the back-links itself. Bulk origins (imports, logs) never toast per note.
   */
  async writeThrough(path: string, text: string, origin: unknown, opts: { quietSync?: boolean } = {}): Promise<CheckedWrite | null> {
    if (this.text(path) !== undefined) {
      const doc = docOf(path);
      if (opts.quietSync && doc) doc.quietSyncOnce = true;
      if (origin === 'import' && doc) doc.importedOnce = true;
      this.update(path, text, origin);
      return this.flush(path);
    }
    // Past the open tabs, onto the disk: nothing warm survives it (t146).
    recent.delete(path);
    if (isPrivatePath(path)) {
      await window.nv.private.write(path, text);
      return null;
    }
    // An import's words land as they are: no back-links into other notes for them (20 Nov 2026).
    const r = isNote(path) ? (origin === 'import' ? await window.nv.notes.write(path, text, undefined, undefined, { imported: true }) : await window.nv.notes.write(path, text)) : await window.nv.files.writeText(path, text);
    if (r.ok && !opts.quietSync && origin !== 'import' && origin !== 'log' && (r.synced?.length || r.missed)) {
      const words = syncWords(r.synced ?? [], r.missed ?? 0, 'updated');
      if (words) toast(words);
    }
    return r;
  },

  /** Saves everything before a move or rename, so nothing is written to the old place afterwards. */
  async settle(): Promise<void> {
    await this.flush();
  },

  /**
   * The same folder of notes announced again (vault:opened once indexing finished, the window shown again): everything
   * saved, and every document stays open (3.1 saves, 9 Dec 2026). A reset here dropped the documents under the
   * editors still showing them, so their typing went nowhere while the status said Saved (3.0.x too).
   */
  async reopened(): Promise<void> {
    await this.flush();
    recent.clear();
  },

  /** Another folder of notes opened: everything saved, then nothing kept from the last one. */
  async reset(): Promise<void> {
    await this.flush();
    for (const doc of open.values()) {
      liveDocs.close(doc.path);
      clearTimeout(doc.timer);
      clearTimeout(doc.retry);
    }
    open.clear();
    recent.clear();
    movedTo.clear();
    // Write-first marks are this vault's (Nov 2026 break: the same Untitled path in the next vault
    // must never drop for the last one's empty close).
    await import('./writeFirst').then((m) => m.clearAllWriteFirst());
  },

  forget(path: string): void {
    liveDocs.close(path);
    const doc = open.get(path);
    if (doc) {
      clearTimeout(doc.timer);
      clearTimeout(doc.retry);
    }
    open.delete(path);
    for (const [from, to] of movedTo) if (to === path || from === path) movedTo.delete(from);
    recent.delete(path);
  },

  /** A file, or everything open inside a folder, saved now (before a delete: the Bin keeps the last words typed). */
  async flushUnder(path: string): Promise<void> {
    await Promise.all([...open.keys()].filter((p) => p === path || p.startsWith(`${path}/`)).map((p) => this.flush(p)));
  },

  /** A file, or everything inside a folder, let go once it is gone (a delete that landed). */
  forgetUnder(path: string): void {
    for (const p of [...open.keys(), ...recent.keys()]) if (p === path || p.startsWith(`${path}/`)) this.forget(p);
  },
};

/** What is on the back of an open page, as it changes. */
export const useBack = (path: string): string | undefined => useSyncExternalStore(docs.onBack, () => docs.back(path));

/** The back's heading, written on the front by hand or put there with words from elsewhere: what follows it is on the
 *  back from the moment it is saved, and the page says so. */
function turnedByHand(doc: Doc): void {
  if (doc.shared || !isNote(doc.path)) return;
  const { front, tail } = halves(doc.text);
  if (!tail) return;
  const more = backOf(tail) ?? '';
  const had = backOf(doc.tail) ?? '';
  const prev = doc.text;
  doc.text = front;
  doc.tail = asTail([had, more].filter(Boolean).join('\n\n'), prev.includes('\r\n') ? '\r\n' : '\n');
  for (const fn of doc.listeners) fn(front, 'back');
  textChanged(doc.path, front, 'edit', prev);
  emitBack();
  if (more) toast('What comes after “Back of the page” is on the back of this page now. Only you see it.');
}

/** The saving state of a file, for the status bar. */
export function useSaveState(path: string | undefined): SaveState {
  return useSyncExternalStore(
    (fn) => docs.onSaveState(fn),
    () => (path ? docs.saveState(path) : 'saved'),
  );
}

/** What the editor banners about a file, for the note's banner. */
export function useDocNotice(path: string | undefined): DocNotice | null {
  return useSyncExternalStore(
    (fn) => docs.onSaveState(fn),
    () => (path ? docs.notice(path) : null),
  );
}

function holdLive(doc: Doc): void {
  const path = doc.path;
  liveDocs.hold(path, () => doc.text, (text) => {
    if (open.get(path) === doc && !doc.missing && doc.conflict === undefined) docs.update(path, text, liveOrigin);
  });
}
