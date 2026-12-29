// Before you leave the house: half an hour to two hours before the first thing of the day that is somewhere else, what goes
// with you. Once, and only when the notes name something.

import { leaving, stopSays } from '../day/leave';
import { briefly, inWords, joinNames } from '../say';
import type { Finder, Noticed } from '../types';

const SOONEST = 30;
const FIRST = 120;
const low = (s: string): string => s.replace(/^\p{Lu}(?=\p{Ll}*(?:\s\p{Ll}|$))/u, (c) => c.toLocaleLowerCase('en-AU'));

export const leave: Finder = {
  id: 'leave',
  name: 'What to take with you today',
  find(all): Noticed[] {
    // Whether anything is on at all is known before a note is read.
    if (!all.meets.some((m) => m.day === all.today) && !all.jobs.some((j) => !j.done && j.due === all.today && j.time) && !all.notes.some((n) => String(n.props.type ?? '').toLowerCase() === 'trip')) return [];
    const of = leaving(all);
    const first = of?.stops[0];
    const left = first && first.at - all.minute;
    if (!of || !first || left! < SOONEST || left! > FIRST) return [];
    const take = of.take.filter((t) => !t.inHand);
    // What is only a task of today’s is on its list already.
    if (!take.some((t) => t.for !== null)) return [];
    // The ones that can be named whole are named; a long one is read in the list.
    const short = take.filter((t) => t.words.length <= 30);
    const said = (short.length ? short : take).slice(0, 3).map((t) => low(briefly(t.words, 40)));
    const more = take.length - said.length;
    return [{
      key: all.today,
      words: `With you today: ${joinNames([...said, ...(more ? [`${inWords(more)} more`] : [])])}`,
      say: stopSays(first),
      rank: 0.85,
      on: ['today'],
      about: [],
      from: take.map((t) => t.from).filter((f, i, l) => l.findIndex((x) => x.path === f.path && x.line === f.line) === i),
      acts: [{ is: 'command', label: 'Tick them off', command: 'before-leaving' }],
    }];
  },
};
