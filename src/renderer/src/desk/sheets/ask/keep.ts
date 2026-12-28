// An answer kept: as a note of its own, or added to one already there. The number after each fact goes with it, as a
// footnote that links to where the fact came from.

import { lastFootnote, withFootnotes } from '../../../../../shared/ask-marks';
import { formatDate } from '../../../../../shared/dates';
import * as A from '../../../state/actions';
import { markAnswer, type ChatMessage } from '../../../state/chat';
import { docs } from '../../../state/docs';
import { editorFor, getWorkspace } from '../../../state/layout';
import { getState, loadNotes, showError, toast } from '../../../state/store';
import * as W from '../../../state/workspace';

const openLater = (path: string) => ({ label: 'Open', run: () => A.openPath(path, { where: 'tab' }) });

/** A note's name from the question it answers, cut at a word. */
export function noteNameFor(question: string): string {
  let name = '';
  for (const word of question.replace(/[\\/:*?"<>|#^[\]]/g, ' ').trim().split(/\s+/)) {
    if (name && `${name} ${word}`.length > 60) break;
    name = name ? `${name} ${word}` : word.slice(0, 60);
  }
  return name || 'An answer';
}

/** The note an answer was already kept as, if it is still there. */
export const keptAs = (m: ChatMessage): string | undefined => (m.savedAs && getState().byPath.has(m.savedAs) ? m.savedAs : undefined);

export async function keepAsNote(m: ChatMessage, question: string): Promise<void> {
  const kept = keptAs(m);
  if (kept) return A.openPath(kept, { where: 'tab' });
  try {
    const words = withFootnotes(m.content, m.sources ?? []);
    const folder = A.newNoteFolder();
    const taken = new Set(getState().notes.filter((n) => A.folderOf(n.path) === folder).map((n) => n.title.toLowerCase()));
    const name = noteNameFor(question);
    let title = name;
    for (let n = 2; taken.has(title.toLowerCase()); n++) title = `${name} ${n}`;
    const path = await window.nv.files.create(folder, title, '.md', `${words}\n\n---\n*Asked on ${formatDate('D MMMM YYYY')}: ${question.trim()}*\n`);
    await loadNotes();
    markAnswer(m.id, { savedAs: path });
    toast(`Kept as “${A.titleOf(path)}”.`, openLater(path));
  } catch (err) {
    showError(err);
  }
}

/** Adds an answer to the end of a note. */
export async function addToNote(m: ChatMessage, choose: () => Promise<string | null>): Promise<void> {
  try {
    const path = await choose();
    if (!path) return;
    const was = await docs.readThrough(path);
    const r = await docs.writeThrough(path, `${was.trimEnd()}\n\n${withFootnotes(m.content, m.sources ?? [], lastFootnote(was))}\n`, 'assistant');
    if (r && !r.ok) return toast(`“${A.titleOf(path)}” changed while this was being added, so it was left alone. Try again.`);
    toast(`Added to the end of “${A.titleOf(path)}”.`, openLater(path));
  } catch (err) {
    showError(err);
  }
}

/** Puts an answer into the note lying beside the conversation, where its cursor is. */
export function putInNote(m: ChatMessage, note: string): void {
  const tab = W.activeGroup(getWorkspace()).tabs.find((t) => t.path === note);
  const editor = tab && editorFor(tab.id);
  if (!editor) return void addToNote(m, async () => note);
  editor.insertAtCursor(`\n${withFootnotes(m.content, m.sources ?? [], lastFootnote(docs.text(note) ?? ''))}\n`);
  toast(`Put into “${A.titleOf(note)}” where you were writing.`);
}
