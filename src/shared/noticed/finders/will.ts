// A sealed copy that has gone old: what somebody would open is no longer what your notes say.

import { daysApart, plainDay } from '../../hub';
import { plural } from '../say';
import type { Finder } from '../types';

export const will: Finder = {
  id: 'will',
  name: 'Sealed copies that have gone old',
  find(all) {
    return (all.wills ?? []).flatMap((w) => {
      const days = daysApart(w.day, all.today);
      // Two months and a good deal changed, or half a year and anything at all.
      if (!w.changed || days < 60 || (days < 182 && w.changed < 10)) return [];
      return [{
        key: `${w.id} ${w.day} ${Math.floor(days / 60)}`,
        words: `What ${w.name} would open is from ${plainDay(w.day, all.today)}`,
        say: `${plural(w.changed, 'note')} of theirs ${w.changed === 1 ? 'has' : 'have'} changed since you sealed it.`,
        rank: 0.3,
        on: ['today'] as const,
        about: [],
        from: [],
        acts: [{ is: 'command' as const, label: 'Seal it again', command: 'will' }],
      }];
    });
  },
};
