// What someone was about to do, guessed from the sheets on the desk: the sentence the caret stands in when it isn't
// finished, else the next open task. Always words that are in the note, so nothing is put in anyone's mouth. Pure.

import { findTasks, stripDueMarks, stripQuietMarks } from './hub';
import { isPrivatePath } from './private';
import { itemParts } from './layouts';
import { plainText } from './plain-text';

export interface OpenSheet { title: string; path?: string; text?: string; caret?: number }
export interface Guess {
  words: string;
  from: string;
  is: 'writing' | 'task';
}

const MOST = 160;
const tidy = (s: string) => plainText(s).replace(/\s+/g, ' ').trim();
const cut = (s: string) => (s.length <= MOST ? s : s.slice(0, s.lastIndexOf(' ', MOST) > 40 ? s.lastIndexOf(' ', MOST) : MOST));
export const taskWords = (text: string): string => tidy(itemParts(stripDueMarks(stripQuietMarks(text))).what);

/** The sentence being written, when it stops without its end. */
function unfinished(text: string, caret: number): string {
  const from = text.lastIndexOf('\n', caret - 1) + 1;
  const end = text.indexOf('\n', caret);
  const line = text.slice(from, end < 0 ? text.length : end).replace(/\r$/, '');
  // Only when the words stop where the caret is: someone reading a line in the middle of a page is not writing it.
  if (line.length > 20_000 || line.slice(caret - from).trim() || !line.trim()) return '';
  if (/^\s*(?:#{1,6}\s|\||>?\s*```|[-*+]\s+\[[^\]]\]|---)/.test(line)) return '';
  const said = tidy(line.replace(/^\s*(?:[-*+]|\d{1,4}[.)])\s+/, ''));
  if (/[.!?:;…]["’”)]*$/.test(said) || said.split(' ').length < 3) return '';
  const cutAt = Math.max(said.lastIndexOf('. '), said.lastIndexOf('! '), said.lastIndexOf('? '));
  return cutAt >= 0 ? said.slice(cutAt + 2) : said;
}

/** The sheet in front first, then the others as they lie. */
export function guesses(sheets: readonly OpenSheet[], today: Date): Guess[] {
  const out: Guess[] = [];
  const add = (g: Guess) => void (g.words && !out.some((x) => x.words === g.words) && out.push({ ...g, words: cut(g.words) }));
  for (const s of sheets) {
    if (!s.text || isPrivatePath(s.path)) continue;
    if (s.caret !== undefined) add({ words: unfinished(s.text, s.caret), from: s.title, is: 'writing' });
    const tasks = findTasks(s.text, today);
    const at = s.caret === undefined ? 0 : s.text.slice(0, s.caret).split('\n').length - 1;
    // The one the caret is on or before, else the soonest, else the first.
    const near = s.caret ? tasks.find((t) => t.line >= at && t.line <= at + 12) : undefined;
    const soon = [...tasks].filter((t) => t.due).sort((a, b) => a.due!.localeCompare(b.due!))[0];
    const next = near ?? soon ?? tasks[0];
    if (next) add({ words: taskWords(next.text), from: s.title, is: 'task' });
  }
  return out.slice(0, 4);
}
