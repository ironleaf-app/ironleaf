// The bill that crept up: the same one, dearer each time, with what it comes to in a year if nobody says anything.

import type { Letter } from '../../letters';
import { fullDay, inMonth, inWords, money, upper } from '../say';
import { isFresh, rises, type Rise } from '../money/rises';
import type { Finder } from '../types';

const times = (n: number): string => (n === 2 ? 'twice' : `${inWords(n)} times`);
/** What it comes to over a year against the first price, or what it will be next year. */
export function yearOf(r: Rise): string {
  const [a, z] = [r.points[0], r.points.at(-1)!];
  if (r.next && r.next > z.v) return `If it keeps on as it has, it is about ${money(r.next)}${r.each} this time next year.`;
  return r.times ? `Over a year that is ${money(Math.round((z.v - a.v) * r.times))} more than at ${money(a.v)}.` : '';
}
/** Asks for the price before the last rise. */
export function askBack(r: Rise, me: string | null, today: string): Letter {
  const [a, z] = [r.points[0], r.points.at(-1)!];
  const was = r.points.at(-2)!;
  const mid = r.points.slice(1, -1);
  const steps = mid.length > 3 ? '' : [`It was ${money(a.v)}${r.each} on ${fullDay(a.day, today)}`, ...mid.map((p) => `${money(p.v)} from ${fullDay(p.day, today)}`)].join(', then ') + `, and it is ${money(z.v)} now.`;
  return {
    who: r.who || 'whoever sends it',
    subject: `The price of ${r.name}`,
    words: `Hello,\n\nI’m writing about ${r.name}. It has gone up ${times(r.points.length - 1)} since ${fullDay(a.day, today)}. ${steps || `It was ${money(a.v)}${r.each} then, and it is ${money(z.v)} now.`}\n\nCould you put it back to ${money(was.v)}? If you can’t, please tell me what has changed, and the best price you can hold for the next year, so I can decide what to do.\n\nThank you${me ? `,\n${me}` : ''}`,
  };
}

export const crept: Finder = {
  id: 'crept',
  name: 'Bills that go up each time',
  find(all) {
    return rises(all).map((r) => {
      const [a, z] = [r.points[0], r.points.at(-1)!];
      const fresh = isFresh(r, all.today);
      return {
        key: `${r.key}\n${z.v}`,
        words: `${upper(r.name)} has gone up ${times(r.points.length - 1)} since ${inMonth(a.day, all.today)}`,
        say: [`${money(a.v)} to ${money(z.v)}${r.each}.`, yearOf(r)].filter(Boolean).join(' '),
        rank: 0.5, on: fresh ? ['today' as const, 'note' as const] : ['note' as const], about: [z.from.path],
        from: r.points.map((p) => p.from).slice(-6),
        acts: [
          { is: 'slip' as const, label: 'See how it went', slip: 'crept', with: { rise: r, letter: askBack(r, all.me, all.today), today: all.today } },
          { is: 'letter' as const, label: 'Ask for the old price', of: askBack(r, all.me, all.today) },
        ],
      };
    });
  },
};
