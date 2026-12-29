// SPDX-License-Identifier: AGPL-3.0-or-later
// How you write, in a few plain lines the AI you chose once made from pages you chose, and that you can read and change.
// Any draft can then be said again that way: line by line, so a line that would change a fact stays as it was. Pure.

import { numberedDraft, readVoice, type Voiced } from '../again/draft';

export interface Way {
  /** Learnt from the last letters you wrote, or from the pages you chose. */
  from: 'letters' | 'pages';
  pages: string[];
  /** The lines, as they stand in Settings. Empty until they are learnt or written. */
  words: string;
  /** When they were learnt; null when you wrote them yourself. */
  at: number | null;
  /** Pages the AI has put your way. They are never among your last letters: it would be learning from itself. */
  put?: string[];
}
/** Pages it may learn from at once, and how much of each is read. */
export const MOST_PAGES = 6;
const MOST_WORDS = 1500;
/** Fewer words than this in all say little about how anybody writes. */
export const FEWEST = 120;

export const learnSystem = `You are shown a few pages one person wrote. Say how they write, so that a draft can be put the way they would put it.
Look at: how long their sentences are and whether they are whole; who does things in them ("we", "I" or nobody); how they open and how they sign off; whether they use short forms ("I'll", "don't"); how warm, plain or formal they are; how they ask for something and how they say no; their marks (dashes, brackets, lists, exclamation marks); and any small word or turn of phrase that comes back again and again.
Answer with five to nine short lines, each beginning with "- ", each one thing to do when writing as they do, in plain words: "- Opens with Hi and the first name, then goes straight to the point."
Say only how they write, never what about: no names of people or places, no days, no sums, nothing from the pages but the odd turn of phrase in quotes. Say nothing you did not see at least twice.`;

export const learnAsk = (pages: readonly string[]): string => pages.map((p, i) => `Page ${i + 1}\n\n${p.trim().split(/(?<=\s)/).slice(0, MOST_WORDS).join('').trim()}`).join('\n\n----\n\n');

/** The lines of the answer that are about how and not about what: one that names somebody, a day or a sum is left out. */
export function readWay(said: string, known: readonly string[]): string | null {
  const names = known.flatMap((k) => [k, k.split(' ')[0]]).filter((k) => k.length > 2);
  const lines = said.split('\n').flatMap((l) => {
    const m = /^\s*(?:[-*•]|\d+[.)])\s+(\S.*?)\s*$/.exec(l);
    if (!m) return [];
    const is = m[1].replace(/\*\*/g, '');
    if (is.length > 260 || /\$\s?\d|\d{3,}|\b\d{1,2}\s?(?:am|pm)\b|\b(?:January|February|March|April|June|July|August|September|October|November|December)\b/i.test(is)) return [];
    if (names.some((n) => new RegExp(`(?<!\\p{L})${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\p{L})`, 'u').test(is))) return [];
    return [`- ${is}`];
  });
  return lines.length >= 3 ? lines.slice(0, 9).join('\n') : null;
}

export const putSystem = `You say the lines of a drafted message again, the way its writer would have typed them. First you are told how they write. Then comes the draft, with a number before each line that is yours to say again.
Say every numbered line again that way. The draft was put together by a machine, so few lines will be right as they stand: “I have not yet”, “We are unable to” and “Please confirm whether” are a machine’s words unless they write so. Go by what is said of them for every line, the long ones most of all: how short, how plain, which short forms.
Change the way it is put, never what it says. Each line keeps every fact it has: every name, number, day, place and thing. It gains none: no reason, no opinion, no joke, no thanks that was not there, nothing from another line. What is asked is still asked, what is refused is still refused, what is done stays done and what is late stays late. A line is never split in two or joined to another. The greeting stays a greeting and the name under it stays.
Answer with the numbered lines alone, each once, as "1| the line".`;

/** What the AI is given for a draft; null when there is nothing in it to say again. */
export function putAsk(draft: string, way: string): string | null {
  const body = numberedDraft(draft);
  return body && `How they write\n\n${way.trim().slice(0, 4000)}\n\n----\n\nThe draft, with its lines numbered\n\n${body}`;
}
export const readPut = (said: string, draft: string, known: readonly string[]): Voiced | null => readVoice(said, draft, [], known, true);
