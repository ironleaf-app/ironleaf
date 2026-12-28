// What a week's lines say: the sort of thing that happened stands apart from its words, and days read as days.

import { isoOf, longDay } from '../../../../../shared/hub';
import { doneWords } from '../../../../../shared/tasks';
import type { ProjectReview, ReviewItem } from '../../../../../shared/weekly-review';
import type { Stands } from '../../kit/figures';
import { plain } from '../projects/edit';

export const cap = (s = ''): string => s.charAt(0).toLocaleUpperCase('en-AU') + s.slice(1);
const low = (s: string): string => s.charAt(0).toLocaleLowerCase('en-AU') + s.slice(1);
/** Days written as numbers read as days, and links as names. */
export const said = (s: string): string => plain(s).replace(/\b\d{4}-\d{2}-\d{2}\b/g, (iso) => longDay(iso, isoOf(Date.now())));
/** "was due 10 Dec (14 days ago)" as a line of its own. */
export const detail = (s: string): string => cap(said(s).replace(/ \(([^)]+)\)$/, ', $1'));
/** A finished task's words, without the day it was due. */
export const taskSaid = (words: string): string => doneWords(words).replace(/\s+[—–-]\s+(?:due|by)\s+\S.*$/i, '').replace(/\s+[—–-]$/, '');
/** A note that only changed: said in one line with the others, never a row each. */
export const justNote = (i: ReviewItem): boolean => !!i.open && 'note' in i.open && !i.detail && !/^(?:Task|Done): /.test(i.words);

/** What of each sort a project's week holds, counted as it is listed: the notes that only changed are one line. */
export function counted(r: Pick<ProjectReview, 'changed' | 'slipped' | 'chase'>): { changed: number; slipped: number; chase: number } {
  const notes = r.changed.filter(justNote).length;
  return { changed: r.changed.length - Math.max(0, notes - 1), slipped: r.slipped.length, chase: r.chase.length };
}

const SORTS: [RegExp, string, Stands?][] = [
  [/^Done: /, 'Done', 'done'],
  [/^New next step: /, 'New step'],
  [/^Decided: /, 'Decided'],
  [/^Task: /, 'Task'],
  [/^Risk closed: /, 'Risk closed', 'done'],
  [/^New risk: /, 'New risk', 'warn'],
  [/^Key date passed: /, 'Key date', 'bad'],
  [/^Health: /, 'How it is going'],
  [/^Status: /, 'Where it is up to'],
  [/^Progress: /, 'How far along'],
];
/** A line's words, and apart from them the sort of thing it is. */
export function itemSays(i: ReviewItem): { words: string; sort?: string; is?: Stands } {
  const [at, sort, is] = SORTS.find(([re]) => re.test(i.words)) ?? [];
  let words = at ? i.words.replace(at, '') : i.words;
  if (i.who && words.startsWith(`${i.who}: `)) words = words.slice(i.who.length + 2);
  const [, was, now] = /^(.*) → (.*)$/.exec(words) ?? [];
  if (now) words = was === 'not set' ? now : `${now}, it was ${low(was)}`;
  return { words: said(words), sort, is };
}

/** A change that was made, as a sentence of its own. */
export function madeSays(made: string): string {
  const [, was, now] = /^(?:Health|Status): (.*) → (.*)$/.exec(made) ?? [];
  const words = now
    ? `Set to ${low(now)}${was === 'not set' ? '' : `, it was ${low(was)}`}`
    : said(made).replace(/^Added an update: “([\s\S]*)”$/, 'Added an update. $1').replace(/^Move /, 'Moved ').replace(/^New next step: /, 'Added a next step: ');
  return words.replace(/([^.!?…])$/, '$1.');
}
