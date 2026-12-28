// Keeping the short version, and writing where a line was pressed.

import { redo, undo } from '@codemirror/commands';
import { EditorView } from '@codemirror/view';
import { isoDay, MONTHS, WEEKDAYS } from '../../../../shared/days';
import { keepOf, leanOf, type Lean } from '../../../../shared/lean';
import { countWords } from '../../../../shared/lean-cut';
import { leftOf, linesOf, putAtTop } from '../../../../shared/lean-short';
import { isMeetingNote } from '../../../../shared/meetings';
import { stripTitleHeading } from '../../../../shared/note-page';
import { tickRepeatingIn, untickRepeatingIn } from '../../../../shared/task-plan';
import { setTaskBox } from '../../../../shared/tasks';
import { asRead } from '../../desk/sheets/meeting/say';
import { threadsOf } from '../../state/comments';
import { docs } from '../../state/docs';
import { editorFor, setWorkspace } from '../../state/layout';
import { getState, toast } from '../../state/store';
import * as W from '../../state/workspace';
import type { NotePlace } from '../types';
import { leaningOf } from './state';

/** The note's words as its page shows them, line for line: without the first heading when that only says its name again. */
export function shownText({ text, path, mode, within, title }: NotePlace): string {
  const hidden = within.current?.hasAttribute('data-hide-first');
  const bare = hidden ? text.replace(/^((?:---\r?\n[\s\S]*?\r?\n---[ \t]*\r?\n)?\s*)#[ \t]+[^\r\n]*/, '$1') : stripTitleHeading(text, title, true);
  return mode === 'reading' && isMeetingNote(path, getState().byPath.get(path)?.props ?? {}) ? asRead(bare) : bare;
}

/** Weighed, with what was said about it in the margin counting for it. */
export const weigh = (text: string, { path, title, isPrivate }: NotePlace): Lean =>
  leanOf(text, { title, remarked: isPrivate ? [] : threadsOf(path).map((t) => t.anchor.quote) });

/** What is left on the page, written the way that is asked for; the Short stop of a note that isn't leant back. */
function leftOn(at: NotePlace, how: typeof leftOf): string {
  const note = weigh(shownText(at), at);
  return how(note, keepOf(note, leaningOf(at.tabId) ?? { level: 2 }));
}

export async function copyLeft(at: NotePlace): Promise<void> {
  const left = leftOn(at, leftOf);
  await navigator.clipboard.writeText(left);
  toast(`Copied what’s left, ${countWords(left).toLocaleString('en-AU')} words.`);
}

/** Written under the note's name, with a way back. */
export function putLeft(at: NotePlace): void {
  const { path, tabId, change } = at;
  // The keys go back to the words, so Ctrl+Z is for them.
  if (!leaningOf(tabId)) editorFor(tabId)?.focus();
  const left = leftOn(at, linesOf);
  const before = docs.text(path);
  if (before === undefined || !left.trim()) return;
  // With its year: the note may be read long after.
  const now = new Date();
  const made = putAtTop(before, left, `${WEEKDAYS[now.getDay()].slice(0, 3)} ${now.getDate()} ${MONTHS[now.getMonth()]} ${now.getFullYear()}`);
  if (made === before) return toast('The short version at the top already says this.');
  change(made);
  toast('The short version is at the top of the note.', {
    label: 'Undo',
    run: () => (docs.text(path) === made ? change(before) : toast('The note changed since, so nothing was undone.')),
  });
}

/** A tick on the drawn page, as Reading does it (desk/sheets/Note.tsx). */
export function tickLine({ path, change }: NotePlace, line: number): void {
  const now = docs.text(path);
  const lines = now?.split('\n') ?? [];
  const l = lines[line];
  if (l === undefined) return;
  const open = /^[\s>]*(?:[-*+]|\d+[.)])\s+\[ \]/.test(l);
  const rolled = l.includes('🔁') ? (open ? tickRepeatingIn(lines, line, isoDay(new Date())) : untickRepeatingIn(lines, line)) : null;
  if (!rolled) lines[line] = setTaskBox(l, open);
  const next = (rolled?.lines ?? lines).join('\n');
  if (next !== now) change(next);
}

/** Undo and Redo reach the note while it is leant back from. */
export function undoIn(tab: string, again: boolean): void {
  const view = editorFor(tab)?.view();
  if (view) (again ? redo : undo)(view);
}

/** The caret at a place in the note, that line at `y` in the window, and what was typed to get there. */
export function writeAt(tab: string, place: { line: number; col: number }, y: number, typed = ''): void {
  const view = editorFor(tab)?.view();
  const go = (tries: number) => {
    const at = editorFor(tab)?.view();
    if (!at) return void (tries < 90 && requestAnimationFrame(() => go(tries + 1)));
    const l = at.state.doc.line(Math.min(at.state.doc.lines, place.line + 1));
    const pos = Math.min(l.to, l.from + place.col);
    const yMargin = Math.max(24, y - at.scrollDOM.getBoundingClientRect().top);
    const effects = EditorView.scrollIntoView(pos, { y: 'start', yMargin });
    at.focus();
    at.dispatch({ selection: { anchor: pos }, effects });
    if (typed) at.dispatch({ ...at.state.replaceSelection(typed), userEvent: 'input.type' });
    // Lines not drawn yet are guessed at: once more when they are.
    requestAnimationFrame(() => requestAnimationFrame(() => at.dispatch({ effects: EditorView.scrollIntoView(at.state.selection.main.head, { y: 'start', yMargin }) })));
  };
  if (!view) setWorkspace((ws) => W.updateTab(ws, tab, { mode: 'live' }));
  // Once the page is in reach again.
  requestAnimationFrame(() => go(0));
}
