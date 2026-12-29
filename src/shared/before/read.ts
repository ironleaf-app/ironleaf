// SPDX-License-Identifier: AGPL-3.0-or-later
// A page or a letter as its reader has it: sentence by sentence, each with its place, and how much is read before it. Only
// the front of a page, and only words: no code, no pictures, nothing kept out of sight. Pure.

import { cutNote } from '../lean-cut';
import { frontOf } from '../page-back';
import { greeted } from '../promised';

export interface Said {
  /** The same however the page around it changes: its words, and which time they are said. */
  key: string;
  /** Where it stands in the page. */
  from: number;
  to: number;
  line: number;
  /** Its words, without marks. */
  words: string;
  /** Which paragraph it is in, counted as a reader counts them: from 1, headings aside. */
  para: number;
  /** Words read before it. */
  after: number;
  /** Which run of words it is in: a paragraph, a list's item, a table's row. */
  block: number;
  is: 'words' | 'item' | 'task' | 'row' | 'heading';
  /** Somebody else's words. */
  quoted: boolean;
  /** Something hangs under it (a list's item with items of its own). */
  holds: boolean;
}
export interface Page {
  text: string;
  says: Said[];
  words: number;
  /** Whom it greets, when it opens as a letter does. */
  greets: string | null;
  /** Where the first line after its name and its greeting begins. */
  top: number;
}

const GREETING = /^\s*(?:hi|hello|hey|dear|good (?:morning|afternoon|evening)|morning|kia ora|g['’]day)\b[^\n]{0,50}$/i;

export function readPage(whole: string): Page {
  const text = frontOf(whole);
  const { blocks, pieces } = cutNote(text);
  const says: Said[] = [];
  const holds = new Set(pieces.flatMap((p) => (p.up >= 0 && p.block !== pieces[p.up].block ? [pieces[p.up].block] : [])));
  let para = 0;
  let after = 0;
  let top = -1;
  let begun = false;
  const times = new Map<string, number>();
  for (const [n, b] of blocks.entries()) {
    if (b.kind === 'code' || b.kind === 'picture' || b.kind === 'embed' || b.kind === 'rule') continue;
    const own = pieces.slice(b.first, b.last);
    if (!own.some((p) => p.count)) continue;
    // Its name, and the greeting under it, stand above whatever comes first.
    const name = b.kind === 'heading' && b.level === 1 && !begun;
    const greeting = b.kind === 'words' && !b.item && !para && own.length === 1 && GREETING.test(own[0].words);
    if (!name && !greeting && top < 0) top = text.lastIndexOf('\n', b.spans[0][0] - 1) + 1;
    begun = true;
    if (b.kind !== 'heading' && !greeting) para++;
    for (const [i, p] of own.entries()) {
      if (!p.count) continue;
      const [from, to] = b.spans[i];
      const time = times.get(p.words) ?? 0;
      times.set(p.words, time + 1);
      const lead = /^\s*/.exec(text.slice(from, to))![0].length;
      says.push({
        key: time ? `${p.words}\n${time}` : p.words,
        from: from + lead, to: from + text.slice(from, to).trimEnd().length, line: text.slice(0, from + lead).split('\n').length - 1, words: p.words, para, after, block: n,
        is: b.kind === 'heading' ? 'heading' : b.kind === 'task' ? 'task' : b.kind === 'row' ? 'row' : b.item ? 'item' : 'words',
        quoted: b.quoted, holds: holds.has(n),
      });
      after += p.count;
    }
  }
  return { text, says, words: after, greets: greeted(text).who, top: top < 0 ? text.length : top };
}
/** Whether a sentence is the writer's own, said to the reader: not a job, a table, a heading or a quote. */
export const spoken = (s: Said): boolean => (s.is === 'words' || s.is === 'item') && !s.quoted;
