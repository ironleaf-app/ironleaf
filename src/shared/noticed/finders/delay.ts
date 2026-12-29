// What a delay costs: a project that is late, or that its own pace says will be, and what its notes say it pays while it
// runs. On its own page only: it is for deciding what to hurry, not for a morning.

import { longWords } from './took';
import { aWeek, delayOf, type Delay } from '../money/delay';
import { joinNames, money, quote, upper } from '../say';
import type { Finder } from '../types';

/** What it has come to, or will. */
export function comesTo(d: Delay): string {
  const sum = money(Math.round((aWeek(d) * d.days) / 7));
  return d.now ? `It is ${longWords(d.days)} past its day, so that is about ${sum} so far.` : `As it is going it ends ${longWords(d.days)} after its day, so that is about ${sum}.`;
}

export const delay: Finder = {
  id: 'delay',
  name: 'What a late project costs each week',
  find(all) {
    return all.projects.flatMap((p) => {
      const d = delayOf(all, p);
      const week = d ? aWeek(d) : 0;
      if (!d || !week) return [];
      const of = d.of.filter((r) => !r.out);
      return [{
        key: `${p.path}\n${of.map((r) => `${r.key} ${Math.round(r.week)}`).join('\n')}`,
        words: `Each week late costs about ${money(week)}`,
        say: `${comesTo(d)} ${of.length > 3 ? 'The most of it is' : 'That is'} ${joinNames(of.slice(0, 3).map((r) => quote(upper(r.name))))}.`,
        rank: d.now ? 0.6 : 0.5, on: ['project' as const], about: [p.path], from: of.map((r) => r.from),
        acts: [{ is: 'slip' as const, label: 'See what it is', slip: 'delay', with: { path: p.path, name: p.name, delay: d } }],
      }];
    });
  },
};
