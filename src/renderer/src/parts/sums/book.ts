// The working numbers of the notes on the desk, held together: what each is now, what it would be while one is dragged, and
// how a change is written. Notes open here are changed where they stand (their editor when there is one, so Undo is one
// step); notes that aren't are written by the other side, once. No drawing here: paint.ts does that.

import { isolateHistory, undo } from '@codemirror/commands';
import { Annotation, StateEffect, Transaction, type Text } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { namesIn, Trouble } from '../../../../shared/expression';
import { isPrivatePath } from '../../../../shared/private';
import { changesFor } from '../../../../shared/sum-tables';
import { readNumber } from '../../../../shared/number-look';
import { Book, followUp, noteWords, readSheet, renameIn, sameRef, standsAs, withEdits, type Edit, type NumberText, type Ref, type Said, type Sheet } from '../../../../shared/sums';
import { joinNames } from '../../../../shared/words';
import { settled } from '../../editor/quiet';
import { resolveNote } from '../../lib/resolve';
import { liveDocs } from '../../state/biz-live';
import { docs } from '../../state/docs';
import { getState, showError, toast } from '../../state/store';

/** A number set by hand: `text` when it was typed, and is to stand as it was typed. */
export interface Setting {
  ref: Ref;
  value: number;
  text?: string;
}

const closed = new Map<string, Sheet>();
const open = new Map<string, { text: string; sheet: Sheet }>();
/** Notes whose numbers are on show. */
const shown = new Set<string>();
const views = new Map<string, Set<EditorView>>();
const listeners = new Set<() => void>();
let settings: readonly Setting[] = [];
let held: Book | null = null;

export const onNumbers = (fn: () => void): (() => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const tell = () => listeners.forEach((fn) => fn());
export const keyOf = (r: Ref): string => `${r.path}\n${r.i}`;

export function sheetOf(path: string): Sheet | undefined {
  const text = docs.text(path);
  if (text === undefined) return closed.get(path);
  const had = open.get(path);
  if (had?.text === text) return had.sheet;
  const sheet = readSheet(text, path);
  open.set(path, { text, sheet });
  return sheet;
}
export const find = (target: string, from: string): string | null => {
  const path = resolveNote(target, from);
  // What is in a private note stays in it: nothing worked out from it is written anywhere else.
  if (path && path !== from && isPrivatePath(path)) throw new Trouble(`“${target}” is private, so its numbers stay in it.`);
  return path;
};
export function book(): Book {
  if (held) return held;
  const sheets = new Map<string, Sheet>();
  for (const path of new Set([...closed.keys(), ...shown])) {
    const s = sheetOf(path);
    if (s) sheets.set(path, s);
  }
  held = new Book(sheets, find);
  if (settings.length) held.suppose(settings.map((s) => [s.ref, s.value]));
  return held;
}
export const titleOf = (path: string): string => getState().byPath.get(path)?.title ?? path.split('/').pop()!.replace(/\.md$/i, '');

// ── Kept up with the notes ──

let asked = 0;
let timer = 0;
const changed = () => {
  held = null;
  tell();
};
/** Asks again which notes these numbers reach, a moment after the last reason to. */
export function lookAgain(wait = 150): void {
  window.clearTimeout(timer);
  timer = window.setTimeout(async () => {
    const mine = ++asked;
    const near = await Promise.all([...shown].map((path) => window.nv.sums.near(path, others(path)).catch(() => [])));
    if (mine !== asked) return;
    closed.clear();
    for (const s of near.flat()) closed.set(s.path, s);
    changed();
  }, wait);
}
/** The notes a note's sums name, found from here: its words may not be saved yet. */
const others = (path: string): string[] =>
  (sheetOf(path)?.marks ?? []).flatMap((m) => (m.tree ? namesIn(m.tree).flatMap((n) => (n.note === undefined ? [] : (resolveNote(n.note, path) ?? []))) : []));

export function show(path: string): void {
  if (!path || shown.has(path)) return;
  shown.add(path);
  held = null;
  lookAgain(0);
}
docs.onText((path) => {
  if (!shown.has(path) && !closed.has(path)) return;
  if (settings.some((s) => s.ref.path === path)) settings = [];
  changed();
  lookAgain(700);
});
window.nv.on.vaultChanged(() => shown.size && lookAgain(300));

/** An editor holding a note: its numbers are changed there. */
export function join(path: string, view: EditorView): () => void {
  (views.get(path) ?? views.set(path, new Set()).get(path)!).add(view);
  show(path);
  return () => {
    views.get(path)?.delete(view);
    if (!views.get(path)?.size) views.delete(path);
  };
}
export const viewOf = (path: string): EditorView | undefined => {
  const all = [...(views.get(path) ?? [])].filter((v) => v.dom.isConnected);
  return all.find((v) => v.hasFocus) ?? all[0];
};
/** The editor something is drawn in: the note's own, a table's cell being in that one, or its box's on a free page. */
export const viewHolding = (el: Element): EditorView | undefined => {
  const box = el.closest<HTMLElement>('.fp-box');
  return (box && EditorView.findFromDOM(box)) || [...views.values()].flatMap((all) => [...all]).find((v) => v.dom.contains(el));
};

const inDoc = new WeakMap<Text, Sheet>();
const NONE: Sheet = { path: '', marks: [] };
/** The working numbers of an editor's words as they stand. */
export function sheetIn(doc: Text): Sheet {
  const had = inDoc.get(doc);
  if (had) return had;
  const text = doc.toString();
  const sheet = text.includes('<!--') ? readSheet(text) : NONE;
  inDoc.set(doc, sheet);
  return sheet;
}

// ── Trying ──

export const tried = (): readonly Setting[] => settings;
/** Numbers as they would be, shown everywhere and written nowhere. */
export function tryOut(next: readonly Setting[]): void {
  settings = next;
  book().suppose(next.map((s) => [s.ref, s.value]));
  tell();
}
/** One more number tried beside those already. */
export const withSetting = (s: Setting): Setting[] => [...settings.filter((x) => !sameRef(x.ref, s.ref)), s];

// ── Writing ──

/** A change with every answer in it already right. */
export const worked = Annotation.define<boolean>();
/** Goes with a change that reached other notes, so that Undo and Redo there reach them too. */
export const reached = StateEffect.define<{ id: number; on: boolean }>();
type Texts = Map<number, NumberText>;
interface Part {
  path: string;
  was: Texts;
  now: Texts;
}
const batches = new Map<number, { parts: Part[]; from: string }>();
let made = 0;

const canChange = (path: string): boolean => {
  const view = viewOf(path);
  return view ? !view.state.readOnly : getState().canEdit && !liveDocs.readonly(path);
};
const spec = (edits: readonly Edit[]) => edits.map((e) => ({ from: e.from, to: e.to, insert: e.insert }));

/** Puts these texts at a note's numbers, where the number there is still what it was. Whether it could. `own` is the note
 *  the change was made in: Undo there takes it back. */
function put(path: string, from: Texts, to: Texts, own: { id: number | null } | null): boolean {
  const view = viewOf(path);
  const text = view ? view.state.doc.toString() : docs.text(path);
  if (text === undefined || !canChange(path)) return false;
  const sheet = readSheet(text, path);
  for (const [i, was] of from) if (!standsAs(sheet.marks[i], was)) return false;
  const change = changesFor(text, sheet, to);
  if (!view) docs.update(path, change.text, 'sums');
  else
    view.dispatch(
      { changes: spec(change.numbers), annotations: [settled.of(true), worked.of(true), isolateHistory.of('full'), Transaction.addToHistory.of(!!own), Transaction.userEvent.of('input.number')], effects: own?.id ? [reached.of({ id: own.id, on: true })] : [] },
      { changes: spec(change.totals), sequential: true },
    );
  return true;
}
async function putAll(parts: readonly Part[], back: boolean, own: { path: string; id: number | null } | null): Promise<{ done: string[]; left: { path: string; why: string }[] }> {
  const done: string[] = [];
  const left: { path: string; why: string }[] = [];
  const away: Part[] = [];
  for (const p of parts) {
    if (docs.text(p.path) === undefined) away.push(p);
    else if (put(p.path, back ? p.now : p.was, back ? p.was : p.now, own?.path === p.path ? own : null)) done.push(p.path);
    else left.push({ path: p.path, why: 'It can’t be changed here.' });
  }
  if (away.length) {
    const r = await window.nv.sums.write(away.map((p) => ({ path: p.path, numbers: [...p.now].map(([i, now]) => (back ? { i, was: now, now: p.was.get(i)! } : { i, was: p.was.get(i)!, now })) })));
    done.push(...r.done);
    left.push(...r.left);
  }
  return { done, left };
}

/** What would be written, note by note, when these are set. */
function partsOf(set: readonly Setting[]): Part[] {
  const b = book();
  b.suppose(set.map((s) => [s.ref, s.value]));
  const by = new Map<string, Part>();
  const add = (r: Ref, now: string) => {
    const was = b.mark(r)!.written;
    if (now === was) return;
    const p = by.get(r.path) ?? { path: r.path, was: new Map(), now: new Map() };
    p.was.set(r.i, { text: was });
    p.now.set(r.i, { text: now });
    by.set(r.path, p);
  };
  for (const s of set) add(s.ref, s.text ?? b.answer(s.ref).text);
  for (const r of b.reached(set.map((s) => s.ref))) {
    const a = b.answer(r);
    if (!a.trouble) add(r, a.text);
  }
  return [...by.values()];
}

const lately = new Map<string, { by: number; until: number }>();
/** What has just changed, for the moment it is shown. */
export const justNow = (key: string): number | undefined => {
  const l = lately.get(key);
  return l && l.until > performance.now() ? l.by : undefined;
};

/** Writes numbers and every answer that stands on them, here and in other notes. One Undo takes all of it back. */
export async function write(set: readonly Setting[], from: string): Promise<void> {
  const parts = partsOf(set);
  const b = book();
  const until = performance.now() + 1500;
  for (const p of parts) for (const [i, now] of p.now) {
    const r = { path: p.path, i };
    if (!set.some((s) => sameRef(s.ref, r))) lately.set(keyOf(r), { by: (readNumber(now.text)?.a.v ?? 0) - b.mark(r)!.a.v, until });
  }
  window.setTimeout(() => {
    for (const [k, l] of lately) if (l.until <= performance.now()) lately.delete(k);
    tell();
  }, 1550);
  settings = [];
  held = null;
  if (!parts.length) return tell();
  const id = ++made;
  batches.set(id, { parts, from });
  if (batches.size > 60) batches.delete(batches.keys().next().value!);
  try {
    const { done, left } = await putAll(parts, false, { path: from, id });
    changed();
    lookAgain(200);
    const elsewhere = done.filter((p) => p !== from);
    const inEditor = !!viewOf(from) && done.includes(from);
    const undo = { label: 'Undo', run: () => void takeBack(id) };
    if (left.length) toast(`${elsewhere.length ? `Also changed in ${named(elsewhere)}. ` : ''}Not in ${named(left.map((l) => l.path))}: ${left[0].why}`, done.length ? undo : undefined, 9000);
    else if (elsewhere.length) toast(`Also changed in ${named(elsewhere)}`, undo, 8000);
    else if (!inEditor) toast('Written in the note', undo, 6000);
  } catch (e) {
    changed();
    showError(e);
  }
}
const named = (paths: readonly string[]) => {
  const names = paths.map(titleOf);
  return names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} other notes` : joinNames(names);
};

/** The last change made in an editor, while nothing has been written there since. */
export const lastIn = new WeakMap<EditorView, number>();
async function takeBack(id: number): Promise<void> {
  const batch = batches.get(id);
  if (!batch) return;
  const view = viewOf(batch.from);
  // Undo in the note itself takes the others with it (follow).
  if (view && lastIn.get(view) === id) return void undo(view);
  const { left } = await putAll(batch.parts, true, { path: batch.from, id: null });
  changed();
  lookAgain(200);
  if (left.length) toast(`${leftAlone(left)}, so ${left.length === 1 ? 'it was' : 'they were'} left as ${left.length === 1 ? 'it is' : 'they are'}`);
}
const leftAlone = (left: readonly { path: string }[]) => `${named(left.map((l) => l.path))} ${left.length === 1 ? 'has' : 'have'} been changed since`;
/** Undo or Redo in the note a change was made from: the other notes go with it. */
export async function follow(id: number, on: boolean, from: string): Promise<void> {
  const rest = batches.get(id)?.parts.filter((p) => p.path !== from) ?? [];
  if (!rest.length) return;
  const { done, left } = await putAll(rest, !on, null).catch((e: unknown) => (showError(e), { done: [], left: [] }));
  changed();
  lookAgain(200);
  const words = [...(done.length ? [`${on ? 'Changed' : 'Put back'} in ${named(done)} too`] : []), ...(left.length ? [leftAlone(left)] : [])];
  if (words.length) toast(words.join('. '));
}

/** A number given a name, a sum, a least and most, or made an ordinary one: the note's own words change, the answers in it
 *  follow, and so do the notes that use it. */
export async function reshape(path: string, edits: readonly Edit[], what?: { ref: Ref; rename?: string }): Promise<boolean> {
  const view = viewOf(path);
  const text = view ? view.state.doc.toString() : docs.text(path);
  if (text === undefined || !canChange(path)) return false;
  const before = readSheet(text, path);
  const mid = withEdits(text, edits);
  const others = new Map(book().sheets);
  const more = followUp(before, mid, find, others);
  const next = readSheet(withEdits(mid, more), path);
  const after = new Book(new Map([...others, [path, next]]), find);
  const parts = new Map<string, Part>();
  const add = (r: Ref, now: NumberText) => {
    const m = after.mark(r)!;
    const p = parts.get(r.path) ?? { path: r.path, was: new Map(), now: new Map() };
    p.was.set(r.i, { text: m.written, ...(now.note !== undefined ? { note: m.note } : {}) });
    p.now.set(r.i, now);
    parts.set(r.path, p);
  };
  const old = what && before.marks[what.ref.i];
  if (what?.rename && old?.name) {
    for (const [other, s] of others) if (other !== path)
      s.marks.forEach((m, i) => {
        if (m.sum === undefined) return;
        const sum = renameIn(m.sum, old.name!, what.rename!, (t) => resolveNote(t, other) === path);
        if (sum !== m.sum) add({ path: other, i }, { text: m.written, note: noteWords({ ...said(m), sum }) });
      });
  } else if (what) for (const r of after.reached([what.ref])) {
    const a = after.answer(r);
    if (r.path !== path && !a.trouble && a.text !== after.mark(r)!.written) add(r, { text: a.text });
  }
  const id = ++made;
  batches.set(id, { parts: [...parts.values()], from: path });
  if (view)
    view.dispatch(
      { changes: spec(edits), annotations: [settled.of(true), worked.of(true), isolateHistory.of('full'), Transaction.userEvent.of('input.number')], effects: parts.size ? [reached.of({ id, on: true })] : [] },
      { changes: spec(more), sequential: true },
    );
  else docs.update(path, withEdits(mid, more), 'sums');
  const { done, left } = await putAll([...parts.values()], false, null);
  changed();
  lookAgain(200);
  if (done.length) toast(`Also changed in ${named(done)}`, { label: 'Undo', run: () => void takeBack(id) }, 8000);
  else if (left.length) toast(`Not in ${named(left.map((l) => l.path))}: ${left[0].why}`);
  return true;
}
const said = (m: Said): Said => ({ name: m.name, min: m.min, max: m.max, sum: m.sum });

/** A number's comment written again; null makes it an ordinary number. */
export function renote(ref: Ref, to: Said | null): Promise<boolean> {
  const text = viewOf(ref.path)?.state.doc.toString() ?? docs.text(ref.path) ?? '';
  const m = readSheet(text, ref.path).marks[ref.i];
  if (!m) return Promise.resolve(false);
  const from = text.lastIndexOf('<!--', m.end - 3);
  const edit = { from, to: m.end, insert: to ? `<!-- ${noteWords(to)} -->` : '' };
  const rename = to?.name && m.name && to.name !== m.name ? to.name : undefined;
  // The sums in this note that use the name take the new one with it.
  const here = rename
    ? readSheet(text, ref.path).marks.flatMap((x) => {
        if (x.sum === undefined || x === m) return [];
        const sum = renameIn(x.sum, m.name!, rename);
        const at = text.lastIndexOf('<!--', x.end - 3);
        return sum === x.sum ? [] : [{ from: at, to: x.end, insert: `<!-- ${noteWords({ ...said(x), sum })} -->` }];
      })
    : [];
  return reshape(ref.path, [...here, edit].sort((a, b) => a.from - b.from), to ? { ref, rename } : undefined);
}
