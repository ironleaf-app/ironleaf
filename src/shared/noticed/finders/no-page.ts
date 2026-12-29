// The gap in the map: something the notes speak of again and again, for weeks, with no page of its own. One a week at most,
// low on the page, with the page already begun out of their own lines.

import { gapsIn, readSubjects, weeksGap } from '../find/gaps';
import { fullDay, plural } from '../say';
import type { Finder } from '../types';

export const noPage: Finder = {
  id: 'no-page',
  name: 'Subjects you write about that have no page',
  first: readSubjects,
  find(all) {
    const g = weeksGap(all, gapsIn(all), (key) => !!all.left?.(`no-page\n${key}`));
    if (!g) return [];
    return [{
      key: g.key,
      words: `${g.name} is in ${plural(g.notes, 'note')} and has no page`,
      say: `Since ${fullDay(g.since, all.today)}. Its first page can be made from your own lines.`,
      rank: 0.2,
      on: ['today'],
      about: [],
      from: g.lines.slice(0, 3),
      acts: [{ is: 'slip', label: 'See the page', slip: 'no-page', with: [g] }],
    }];
  },
};
