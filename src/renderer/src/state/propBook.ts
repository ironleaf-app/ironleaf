// What the notes' properties hold, in the window (src/shared/prop-book.ts): the choices with their colours, and which are
// people, files or addresses. One small file beside the notes, read when they open; the same answer in every table, on
// every board and on the note itself.

import { useSyncExternalStore } from 'react';
import { propSaid, readPropBook, sayOf, writePropBook, type Choice, type PropBook, type PropSort } from '../../../shared/prop-book';
import { typeOfNote } from '../../../shared/note-types';
import { docs } from './docs';
import { getNoteTypes, loadNoteTypes } from './noteTypes';
import { prefs, showError, toast } from './store';

let book: PropBook = {};
const listeners = new Set<() => void>();
const show = (next: PropBook) => {
  book = next;
  listeners.forEach((fn) => fn());
};
const subscribe = (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn));

export const getPropBook = (): PropBook => book;
export const usePropBook = (): PropBook => useSyncExternalStore(subscribe, getPropBook);

export async function loadPropBook(): Promise<void> {
  show(readPropBook(await window.nv.props.load().catch(() => '')));
}

/** Shown at once and written; a write that fails puts it back. */
export async function changePropBook(change: (now: PropBook) => PropBook): Promise<void> {
  const was = book;
  const next = change(book);
  if (next === was) return;
  show(next);
  try {
    await window.nv.props.save(writePropBook(next));
  } catch (err) {
    show(was);
    throw err;
  }
}

/** The choices a kind of note sets down for a field ("Book: to read, reading, finished"). */
export function choicesOfKind(rows: readonly { path: string; props?: Record<string, unknown> }[], key: string): string[] {
  const types = getNoteTypes();
  const { templatesFolder } = prefs();
  const kinds = new Set(rows.slice(0, 30).map((r) => typeOfNote(r, types, templatesFolder)));
  if (kinds.size !== 1) return [];
  const type = types.find((t) => kinds.has(t.id));
  return type?.fields.find((f) => f.key.toLowerCase() === key.toLowerCase() && f.kind === 'choice')?.options ?? [];
}

export type ChoiceNow = Choice & { /** The words it has in the notes, when it is one that was there. */ was?: string };
export interface PropAnswer {
  kind: PropSort;
  choices: ChoiceNow[];
}
const many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString('en-AU')} ${n === 1 ? one : more}`;
/** "34 notes, 3 views and 1 rule". */
export function usesWords(u: { notes: number; views: number; rules: number }): string {
  const said = [u.notes && many(u.notes, 'note'), u.views && many(u.views, 'view'), u.rules && many(u.rules, 'rule')].filter((w): w is string => !!w);
  return said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said.at(-1)}` : (said[0] ?? '');
}

const again = () => Promise.all([loadPropBook(), loadNoteTypes()]);
async function takeBack(id: string, words: string): Promise<void> {
  try {
    await docs.flush();
    const r = await window.nv.props.undo(id);
    await again();
    toast(r.ok ? `${words}${r.left ? ` ${many(r.left, 'thing')} had changed since, and stayed.` : ''}` : 'That can’t be undone any more.');
  } catch (err) {
    showError(err);
  }
}

/** A property's name changed in every note, view, kind and rule. */
export async function renameProperty(from: string, to: string): Promise<boolean> {
  try {
    await docs.flush();
    const r = await window.nv.props.rename(from, to);
    await again();
    const left = [r.both && `${many(r.both, 'note')} ${r.both === 1 ? 'has' : 'have'} both and kept them.`, r.missed && `${many(r.missed, 'note')} changed just then and stayed.`].filter(Boolean).join(' ');
    toast(`${from} is ${to}${usesWords(r) ? ` in ${usesWords(r)}` : ''}.${left ? ` ${left}` : ''}`, { label: 'Undo', run: () => void takeBack(r.undo, `${from} has its name back.`) }, 12000);
    return true;
  } catch (err) {
    showError(err);
    return false;
  }
}

/** What a property holds, kept for every note. A choice with new words has them everywhere it is written. */
export async function keepProperty(key: string, { kind, choices }: PropAnswer): Promise<void> {
  const changed = choices.filter((c) => c.was && c.name.trim() && c.was !== c.name.trim());
  let last: { undo: string; words: string } | null = null;
  if (changed.length) await docs.flush();
  for (const c of changed) {
    const r = await window.nv.props.renameChoice(key, c.was!, c.name.trim());
    if (r.notes) last = { undo: r.undo, words: `${c.was} is ${c.name.trim()} in ${usesWords(r)}.` };
  }
  if (changed.length) await again();
  await changePropBook((b) => sayOf(b, key, { kind, choices: kind === 'choice' || kind === 'choices' ? choices.flatMap(({ name, colour }) => (name.trim() ? [{ name: name.trim(), colour }] : [])) : propSaid(b, key)?.choices }));
  if (last && changed.length === 1) {
    const { undo, words } = last;
    toast(words, { label: 'Undo', run: () => void takeBack(undo, `${changed[0].was} has its words back.`) }, 12000);
  }
}
/** Back to working it out from what the notes say. */
export const forgetProperty = (key: string): Promise<void> => changePropBook((b) => sayOf(b, key, { kind: undefined, choices: undefined }));

