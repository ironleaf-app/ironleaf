// One year ago, still true? Prices, numbers, hours and rules nobody has touched for a year: asked above their own note, and
// on a Friday the five likeliest to matter, once.

import { dateOf } from '../../hub';
import { nameInLine } from '../../notes-list';
import { stillOf, type Still } from '../money/still';
import { joinNames, plural, quote } from '../say';
import type { Finder, From, Noticed } from '../types';

const ID = 'still';
const MOST = 5;
const from = (s: Still): From[] => s.facts.map((f) => ({ path: s.path, line: f.line, title: s.title, words: f.words, day: s.day }));

export const still: Finder = {
  id: ID,
  name: 'What was so a year ago',
  find(all) {
    const of = stillOf(all).filter((s) => !all.left?.(`${ID}\n${s.key}`));
    const each = of.map((s): Noticed => ({
      key: s.key,
      words: `Nothing here has changed since ${s.since}`,
      say: `It says ${joinNames(s.facts.map((f) => quote(f.words, 90)))}. Still true?`,
      rank: 0.2, on: ['note'], about: [s.path], from: from(s),
      acts: [{ is: 'checked', label: 'Still true', path: s.path }, { is: 'slip', label: 'Change it', slip: ID, with: { of: [s], change: true } }],
    }));
    if (dateOf(all.today).getDay() !== 5 || !of.length) return each;
    const five = of.slice(0, MOST);
    const one = five.length === 1 ? five[0] : null;
    return [...each, {
      key: `week ${all.today}`,
      also: five.map((s) => s.key),
      words: one ? `${quote(one.facts[0].words, 90)}, written in ${one.since}. Still true?`
        : `${plural(five.length, 'note')} nobody has touched for a year. Still true?`,
      say: one ? `In ${quote(nameInLine(one.title))}.` : `They are ${joinNames(five.map((s) => quote(nameInLine(s.title), 48)))}.`,
      rank: 0.2, on: ['today'], about: five.map((s) => s.path), from: five.flatMap((s) => from(s).slice(0, 1)),
      acts: [{ is: 'slip', label: 'Go through them', slip: ID, with: { of: five } }],
    }];
  },
};
