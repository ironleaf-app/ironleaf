// SPDX-License-Identifier: AGPL-3.0-or-later
// The page read by an AI the way its reader will, once it is asked to: which numbered line they need first, and the three
// things they would write back to ask. What it says is held to the page: a line that isn't there, a name the page doesn't
// have or a question it has answered already is dropped. Pure; tests/before-it-goes.test.mjs.

import { likelyFor, type AskedLine, type Likely } from '../answers';
import { strangers } from '../facts-said';
import { rootsOf, sameJob } from '../usual';
import type { Changing } from './change';
import { alone, BURIED } from './hard';
import type { Page, Said } from './read';

export const closerSystem = `You read a page the way the person it is for will read it, just before it is sent. Every sentence has a number.
Answer in this form and nothing else:
They need: in one line, who reads this and what they have to do or decide once they have read it.
Told: go through what they need for that (what exactly, what there is to choose from, which day, what time, where, what to bring, how much, whom to tell) and say in a few words which of these the page gives, and which it does not.
First: the number of the one sentence that reader most needs to see before anything else. It is something asked of them, a price they pay, a day that has moved, or a no. 0 when there is none, or when it is among the first few sentences already.
After 7: a question this reader would write back to ask, because the page leaves it out. 7 stands for the number of the sentence that makes them ask it, as it is numbered on the page.
Give one to three After lines, the one that would stop them from doing their part first. Ask only what they cannot tell from the page: read all of it again before you ask. Ask it in their words, short and plain, as they would type it ("What time should I be there?"). Name no person, day or sum the page does not name. Ask nothing about spelling, tone or layout. When the page leaves out nothing that matters, write "After 0: none". Nothing after the last question.`;

/** The page with its sentences numbered, for an AI that is only ever told numbers back. */
export function numbered(page: Page): { words: string; of: Said[] } {
  const of: Said[] = [];
  const lines: string[] = [];
  let block = -1;
  for (const s of page.says) {
    if (s.block !== block && lines.length && s.is !== 'row' && s.is !== 'item') lines.push('');
    block = s.block;
    if (s.is === 'heading') lines.push(`# ${s.words}`);
    else lines.push(`${of.push(s)}| ${s.is === 'task' ? '(a job) ' : s.quoted ? '(quoted) ' : ''}${s.words}`);
  }
  return { words: lines.join('\n').trim(), of };
}
export function closerAsk(page: Page, { title, reader, is, letter }: { title: string; reader: string | null; is?: string; letter: boolean }): string {
  return [`${letter ? 'A letter' : 'A page'}${title ? ` called “${title}”` : ''}. ${reader ? `It is for ${reader}${is ? `, ${is}` : ''}.` : 'It doesn’t say who it is for: judge from what it says.'}`, numbered(page).words].join('\n\n');
}

export interface Closer {
  /** The line to put first, and each question with the line it comes out of, by their keys: the page may change meanwhile. */
  first: string | null;
  asks: { q: string; at: string }[];
}
const key = (s: string): string => rootsOf(s).toSorted().join(' ');
export function readCloser(said: string, page: Page): Closer {
  const { of } = numbered(page);
  const n = Number(/^\W*First\W*\s*\[?(\d{1,3})/im.exec(said)?.[1] ?? 0);
  const s = of[n - 1];
  const first = s && s.after >= BURIED && !s.quoted && s.is !== 'task' && s.is !== 'row' ? s.key : null;
  const asks: Closer['asks'] = [];
  for (const m of said.matchAll(/^\W*(?:After|Q)\W*(\d{1,3})\W*:\W*\s*(.+?\?)(?=["”*\s]|$).*$/gim)) {
    const q = m[2].replace(/^["“*]+/, '').trim();
    const at = of[Number(m[1]) - 1] ?? of.at(-1);
    if (!at || q.split(/\s+/).length < 3 || q.split(/\s+/).length > 26 || strangers(q, page.text).length || (q.match(/\d+/g) ?? []).some((d) => !page.text.includes(d))) continue;
    if (asks.some((a) => a.q.toLowerCase() === q.toLowerCase() || sameJob(key(a.q), key(q)))) continue;
    asks.push({ q, at: at.key });
  }
  return { first, asks: asks.slice(0, 3) };
}

/** The page itself, as somewhere an answer may be: one it gives already is no question. */
export const HERE = '\u0000here';
export interface Reads { path: string; title: string; day: string; text: string; near?: boolean }
/** The likeliest lines for each question, from the notes and from the page itself. */
export function likelyIn(asks: readonly { q: string }[], page: Page, notes: readonly Reads[], people: readonly string[], today: string): { asked: AskedLine[]; likely: Map<string, Likely[]> } {
  const asked = asks.map((a, i): AskedLine => ({ key: String(i), what: a.q, day: '0000-01-01', path: '' }));
  const here = likelyFor(asked, [{ path: HERE, title: 'The page itself', day: today, text: page.text }], people, 3);
  const there = likelyFor(asked, notes, people, 8);
  return { asked, likely: new Map(asked.map((a) => [a.key, [...(here.get(a.key) ?? []), ...(there.get(a.key) ?? [])]])) };
}

/** A line of the notes as it goes into the page: its own words, begun and ended as a sentence. */
export const asLine = (words: string): string => {
  const said = alone(words.replace(/\[\[(?:[^\]|]+\|)?([^\]]+)\]\]/g, '$1').replace(/\s*(?:📅|⏳|🛫|✅|🔁|➕)\s*\S+/gu, ''));
  return /[.!?…"”)]$/.test(said) ? said : `${said}.`;
};
/** Words put in after a sentence: on in its paragraph, or as a line of its own under a list, a table or a job. */
export function putAfter(page: Page, s: Said, words: string): Changing {
  const { text } = page;
  const end = text.includes('\r\n') ? '\r\n' : '\n';
  if (s.is === 'words') return { from: s.to, to: s.to, words: ` ${words}` };
  let line = text.indexOf('\n', s.to);
  // Past the rest of its list or table.
  while (line >= 0 && /^[ \t]*(?:[-*+]|\d+[.)]|\|)|^[ \t]{2,}\S/.test(text.slice(line + 1).split('\n', 1)[0])) line = text.indexOf('\n', line + 1);
  const at = line < 0 ? text.length : text[line - 1] === '\r' ? line - 1 : line;
  return { from: at, to: at, words: `${end}${end}${words}${/^(?:\r?\n[ \t]*(?:\r?\n|$)|$)/.test(text.slice(at)) ? '' : end}` };
}
