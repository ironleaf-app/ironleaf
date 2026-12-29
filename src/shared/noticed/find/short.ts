// What the notes' own short forms, codes and terms stand for, and where that is written. Pure; tests/find-more.test.mjs.

import type { All, From } from '../types';
import { isShort, namesOf } from './names';

export interface Meaning { means: string; from: From }
/** By the word as it is written; one without capitals is held in small letters. */
export type ShortForms = Record<string, Meaning[]>;

/** Everybody knows these. */
const KNOWN = /^(?:OK|AM|PM|TV|PC|UK|US|USA|NSW|QLD|VIC|TAS|SA|WA|NT|ACT|AU|NZ|EU|UN|CEO|DIY|GPS|USB|PDF|CD|DVD|ID|FAQ)$/;
export const shortKey = (word: string): string => (/\p{Lu}.*\p{Lu}|\p{Lu}.*\d/u.test(word) ? word.replace(/(?<=\p{Lu}{2})s$/u, '') : word.toLocaleLowerCase('en-AU'));

export function shortForms(all: All): ShortForms {
  const out: ShortForms = {};
  for (const n of all.notes) for (const m of namesOf(all, n).named) {
    if (m.is !== 'short' || KNOWN.test(m.a) || m.a.length > 38) continue;
    // Two or three plain letters are a word in half the lines of any note.
    if (!isShort(m.a) && m.a.replace(/[^\p{L}]/gu, '').length < 4) continue;
    const of = (out[shortKey(m.a)] ??= []);
    const same = (x: Meaning) => x.means.toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim() === m.b.toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim();
    if (!of.some(same) && of.length < 4) of.push({ means: m.b, from: m.from });
  }
  return out;
}
