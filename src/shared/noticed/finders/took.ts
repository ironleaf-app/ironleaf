// What finished ones cost: while a project is an idea or being planned, what the last ones like it really took, before a
// day or a price is promised.

import { howLong } from '../../day-hours';
import { inWords, joinNames, money, plural, quote, upper } from '../say';
import { isBegun, tookLike, type Took } from '../money/took';
import type { Finder } from '../types';

/** Days as somebody promises them: "9 days", "7 weeks", "9 months". */
export const longWords = (days: number): string => (days < 14 ? plural(days, 'day') : days < 183 ? plural(Math.round(days / 7), 'week') : plural(Math.round(days / 30.4), 'month'));
/** "7 weeks", "6 to 11 weeks". */
function spans(of: readonly Took[]): string {
  const days = of.flatMap((t) => (t.days ? [t.days] : [])).sort((a, b) => a - b);
  if (!days.length) return '';
  const [lo, hi] = [longWords(days[0]), longWords(days.at(-1)!)];
  if (lo === hi) return lo;
  const [a, b] = [lo, hi].map((w) => w.split(' '));
  return a[1].replace(/s$/, '') === b[1].replace(/s$/, '') ? `${a[0]} to ${hi}` : `${lo} to ${hi}`;
}
const together = (sums: readonly number[]): string => (sums.length < 3 ? joinNames(sums.map(money)) : `${money(Math.min(...sums))} to ${money(Math.max(...sums))}`);

/** What to go by, in a sentence or two. */
export function saysTook(of: readonly Took[]): { words: string; say: string } {
  const one = of.length === 1;
  const all = inWords(of.length);
  const long = spans(of);
  const sums = of.flatMap((t) => (t.money ? [t.money.v] : []));
  const past = of.filter((t) => (t.late ?? 0) > 0);
  const over = of.filter((t) => t.money && t.budget && t.money.v > t.budget.v * 1.02);
  const who = one ? quote(of[0].name) : `The last ${all} like it`;
  const some = (n: number, does: string) => (n === of.length ? `${n === 2 ? 'Both' : `All ${all}`} ${does}` : `${upper(inWords(n))} of them ${does}`);
  const words = long ? `${who} took ${long}` : sums.length ? `${who} cost ${together(sums)}` : `${who} took ${howLong(of[0].spent ?? 0)}`;
  const say = [
    long && sums.length && (one ? `It cost ${together(sums)}.` : `${some(sums.length, 'cost')} ${together(sums)}.`),
    past.length && (one ? `It ended ${longWords(past[0].late!)} past its day.` : `${some(past.length, 'ended')} past ${past.length === 1 ? 'its' : 'their'} day.`),
    over.length && `${joinNames(over.map((t) => quote(t.name, 40)))} went over ${over.length === 1 ? 'its' : 'their'} budget.`,
  ].filter(Boolean).join(' ');
  return { words, say };
}

export const took: Finder = {
  id: 'took',
  name: 'What finished projects like this one took',
  find(all) {
    if (!all.projects.some((p) => p.over)) return [];
    return all.projects.flatMap((p) => {
      if (p.over || isBegun(p)) return [];
      const of = tookLike(all, p);
      if (!of.length) return [];
      const { words, say } = saysTook(of);
      return [{
        key: `${p.path}\n${of.map((t) => t.path).sort().join('\n')}`,
        words, say: say || undefined, rank: 0.45, on: ['project'] as const, about: [p.path],
        from: of.map((t) => ({ path: t.path, title: t.name })),
        acts: [{ is: 'slip' as const, label: 'See what they took', slip: 'took', with: { name: p.name, of } }],
      }];
    });
  },
};
