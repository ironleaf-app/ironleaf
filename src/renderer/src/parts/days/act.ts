// What is done with a word that leaned on its day: the day written in after it, everywhere in the note, or a task or a
// reminder made of its line. Each goes through the page, so Undo takes it back.

import { formatMark } from '../../../../shared/reminders';
import type { LeaningWord } from '../../../../shared/written-on';
import { plural } from '../../../../shared/words';
import { docs } from '../../state/docs';
import { editorFor } from '../../state/layout';
import { toast } from '../../state/store';
import { today, wordsIn } from './known';

/** The note's words as they stand this moment, and a way to change them that Undo takes back. */
interface Page {
  path: string;
  text: string;
  put(next: string): void;
}
export function pageOf(path: string, tab: string, change?: (next: string) => void): Page | null {
  const view = editorFor(tab)?.view();
  const text = view ? view.state.doc.toString() : docs.text(path);
  if (text === undefined) return null;
  if (change) return { path, text, put: change };
  const put = (next: string) => {
    if (!view) return docs.update(path, next, 'days');
    const { doc } = view.state;
    let start = 0;
    while (start < doc.length && text[start] === next[start]) start++;
    let end = 0;
    while (end < Math.min(text.length, next.length) - start && text[text.length - 1 - end] === next[next.length - 1 - end]) end++;
    view.dispatch({ changes: { from: start, to: text.length - end, insert: next.slice(start, next.length - end) }, userEvent: 'input.days' });
  };
  return { path, text, put };
}

const undoing = (page: Page, next: string) => ({
  label: 'Undo',
  run: () => {
    const now = docs.text(page.path);
    if (now === next) page.put(page.text);
    else toast('The note has changed since. Ctrl+Z in the note goes back a step at a time.');
  },
});

/** Finds the word again in the words as they stand: the note may have moved on since the tip was drawn. */
async function again(page: Page, w: LeaningWord): Promise<LeaningWord | undefined> {
  const all = await wordsIn(page.path, page.text);
  return all.find((x) => x.line === w.line && x.from === w.from && x.words === w.words) ?? all.find((x) => x.words === w.words && x.written.from === w.written.from);
}

/** "tomorrow (Fri 20 Nov)". `other`: of two days it could be, the less likely one. */
export async function writeDay(page: Page, w: LeaningWord, other = false): Promise<void> {
  const word = await again(page, w);
  if (!word) return;
  const { inBrackets, pastMarks } = await import('../../../../shared/written-on');
  const lines = page.text.split('\n');
  const l = lines[word.line];
  const at = pastMarks(l, word.to);
  lines[word.line] = l.slice(0, at) + inBrackets(word, today(), other) + l.slice(at);
  page.put(lines.join('\n'));
}

export async function writeEveryDay(page: Page): Promise<void> {
  const words = await wordsIn(page.path, page.text);
  if (!words.length) return toast('No words here lean on a day gone by, as far as Ironleaf can tell.');
  const { writeDaysIn } = await import('../../../../shared/written-on');
  const r = writeDaysIn(page.text, words, today());
  const left = r.left ? ` ${r.left === 1 ? 'One could be' : `${r.left} could be`} either of two days, so ${r.left === 1 ? 'it was' : 'they were'} left for you.` : '';
  if (!r.written) return toast(left.trim());
  page.put(r.text);
  toast(`${plural(r.written, 'day')} written in.${left}`, undoing(page, r.text), 8000);
}

export async function makeOf(page: Page, w: LeaningWord, what: 'task' | 'reminder'): Promise<void> {
  const word = await again(page, w);
  if (!word) return;
  const [{ asTask }, { sayDay, dateOfIso }] = await Promise.all([import('../../../../shared/day-acts'), import('../../../../shared/day-count')]);
  const iso = word.means.to;
  const at = dateOfIso(iso);
  const mark = what === 'task' ? `📅 ${iso}` : formatMark(new Date(at.getFullYear(), at.getMonth(), at.getDate(), 9, 0));
  const next = asTask(page.text, word, mark);
  page.put(next);
  toast(what === 'task' ? `A task for ${sayDay(iso, today())}.` : `Ironleaf reminds you on ${sayDay(iso, today())} at 9 am.`, undoing(page, next));
}
