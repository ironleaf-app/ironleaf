// Which words the tools along the top of a note act on: the note's own editor, or the one in the table cell being typed in.
// Each says here when it takes the keys, and when its words or its selection change; the bar (desk/sheets/note/Toolbar.tsx)
// listens for its own tab.

import { syntaxTree } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { useSyncExternalStore } from 'react';
import { setPending } from './quiet';

interface Desk {
  view: EditorView;
  /** The note's own editor, under any cell's. */
  note: EditorView;
}
const desks = new Map<string, Desk>();
const listeners = new Set<() => void>();
let version = 0;
let waiting = false;

function tell(): void {
  if (waiting) return;
  waiting = true;
  requestAnimationFrame(() => {
    waiting = false;
    version++;
    for (const fn of listeners) fn();
  });
}

export const editingIn = (tab: string): Desk | undefined => desks.get(tab);
export const tellTools = tell;

/** The editor of a tab says when it has the keys; `note` is the editor a cell belongs to. */
export function tellsTools(tab: string, note?: () => EditorView) {
  const take = (view: EditorView) => {
    const own = note?.() ?? view;
    const now = desks.get(tab);
    if (now?.view === view && now.note === own) return;
    desks.set(tab, { view, note: own });
    tell();
  };
  return [
    EditorView.updateListener.of((u) => {
      if (u.view.hasFocus || !desks.has(tab)) take(u.view);
      // The marks are read a moment after the words are there, and a heading is drawn as one only then: the bar would go on
      // saying the letter and the size of a plain line.
      const read = syntaxTree(u.startState) !== syntaxTree(u.state);
      if (u.docChanged || u.selectionSet || u.focusChanged || read || u.transactions.some((tr) => tr.effects.some((e) => e.is(setPending)))) tell();
    }),
    EditorView.domEventHandlers({ focusin: (_e, view) => (take(view), false) }),
  ];
}

/** On a free page the tools work on its boxes, one at a time: on `view`, or on the note's own editor when there is none. */
export function toolsOn(tab: string, note: EditorView, view: EditorView | null): void {
  const now = desks.get(tab);
  const next = view ?? note;
  // A table's cell in that box keeps them.
  if (now?.note === next) return;
  desks.set(tab, { view: next, note: next });
  tell();
}
/** A cell's editor has gone: the note's own has the tools again. */
export function cellGone(tab: string, view: EditorView): void {
  const now = desks.get(tab);
  if (now?.view !== view) return;
  desks.set(tab, { view: now.note, note: now.note });
  tell();
}
export function noteGone(tab: string): void {
  if (desks.delete(tab)) tell();
}

const subscribe = (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn));
/** Draws again when the words, the selection or their looks change. */
export const useEditing = (tab: string): Desk | undefined => {
  useSyncExternalStore(subscribe, () => version);
  return desks.get(tab);
};

const bars = new Map<string, () => void>();
/** The keys to a tab's bar of tools; false when it has none on the page. */
export const focusToolbar = (tab: string): boolean => (bars.get(tab)?.(), bars.has(tab));
export const setToolbar = (tab: string, focus: () => void) => (bars.set(tab, focus), () => void (bars.get(tab) === focus && bars.delete(tab)));
