// Enough for today: when what is left is more than the day has, which of it can wait without harm; and once nothing that
// had to be done today is left, that that is enough.

import { letGo, leftToday, moveWords } from '../day/enough';
import { aboutTime, inWords, quote, soonIn, upper } from '../say';
import type { Finder, Noticed } from '../types';

const AFTERNOON = 15 * 60;
const EVENING = 17 * 60;
/** Before the afternoon a day is only over-full when it is so by this much: mornings always look full. */
const PLAINLY = 45;

export const enough: Finder = {
  id: 'enough',
  name: 'A day with more in it than it holds',
  find(all): Noticed[] {
    const { today, minute } = all;
    // Before the day has begun nothing is too much yet.
    if (minute < 8 * 60) return [];
    const l = leftToday(all);
    if (!l.waits.length) return [];
    const late = minute >= AFTERNOON;
    const done = !l.stays.length && late && all.finished.some((f) => f.iso === today) && !all.jobs.some((j) => !j.done && !j.who && !j.waitsFor && !j.someday && !j.reminder && j.due && j.due < today);
    if (!done && l.need <= l.room + (late ? 0 : PLAINLY)) return [];
    // From then on “Finish the day” asks where each goes, and has the same days with room.
    if (!done && minute >= EVENING) return [];
    const n = done ? l.waits.length : letGo(l, minute);
    if (!n) return [];
    const go = l.waits.slice(0, n);
    const days = [...new Set(go.map((w) => w.to))].sort();
    const names = n === 1 ? quote(go[0].words) : n === 2 ? `${quote(go[0].words, 40)} and ${quote(go[1].words, 40)}` : `${quote(go[0].words)} and ${inWords(n - 1)} others`;
    const until = days.length === 1 ? ` until ${soonIn(days[0], today)}` : '';
    const total = l.stays.length + l.waits.length;
    return [{
      key: `${today} ${done ? 'done' : 'full'}`,
      words: done ? 'That is enough for today' : l.room < 15 ? 'There is no time left today for what is still on it' : 'Today has more on it than there is time for',
      say: done ? `Nothing that had to be done today is left. ${upper(names)} can wait${until}.` : `${l.room < 15 ? `${upper(inWords(total))} ${total === 1 ? 'thing is' : 'things are'} left, about ${aboutTime(l.need)} of work.` : `There is about ${aboutTime(l.room)} left for work, and ${aboutTime(l.need)} of it.`} ${upper(names)} can wait${until}, and nobody is kept waiting.`,
      rank: late ? 0.68 : 0.5,
      on: ['today'],
      about: [],
      from: [...go, ...l.stays].map((w) => ({ path: w.path, line: w.line, title: all.note(w.path)?.title ?? '', words: w.words })),
      acts: [
        { is: 'slip', label: 'See what can wait', slip: 'enough', with: { today, room: l.room, stays: l.stays, waits: l.waits, go: n, done } },
        { is: 'put', label: n === 1 ? 'Let it wait' : n === 2 ? 'Let both wait' : `Let all ${inWords(n)} wait`, changes: go.map((w) => ({ path: w.path, line: w.line, text: w.raw, next: w.next })), did: moveWords(n, go.map((w) => w.to), today) },
      ],
    }];
  },
};
