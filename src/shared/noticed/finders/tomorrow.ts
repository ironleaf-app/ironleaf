// Tomorrow, tried tonight: after five, what stands in the way of the next day, walked through in its order.

import { hitchWords, ownHitches, walkTomorrow } from '../day/tomorrow';
import { upper } from '../say';
import type { Finder, Noticed } from '../types';

const EVENING = 17 * 60;

export const tomorrow: Finder = {
  id: 'tomorrow',
  name: 'What stands in tomorrow’s way',
  find(all): Noticed[] {
    if (all.minute < EVENING) return [];
    const w = walkTomorrow(all);
    const of = w ? ownHitches(w) : [];
    // A call with no time is seen on the walk; by itself it stands in nobody's way.
    if (!w || of.every((h) => h.key.startsWith('call '))) return [];
    const from = of.flatMap((h) => (h.from ? [h.from] : []));
    return [{
      key: `${w.day}\n${of.map((h) => h.key).sort().join('\n')}`,
      words: `${upper(w.words)} has ${of.length === 1 ? 'a loose end' : 'loose ends'}`,
      say: hitchWords(w),
      rank: Math.max(...of.map((h) => h.weight)) >= 4 ? 0.72 : 0.6,
      on: ['today'],
      about: [],
      from: from.filter((f, i) => from.findIndex((x) => x.path === f.path && x.line === f.line) === i),
      acts: [{ is: 'slip', label: 'Walk through it', slip: 'tomorrow', with: w }],
    }];
  },
};
