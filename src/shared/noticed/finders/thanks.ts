// Thank them: somebody finished what you, or a project of yours, was waiting for. A line of thanks, offered once, and never
// twice in a week for the same person.

import { addDays, weekOf } from '../../hub';
import { firstName } from '../../letters';
import { isTicked, whenOf } from '../alike';
import { inWords, plainDay, midDay, quote } from '../say';
import type { Finder, Noticed, SeenJob } from '../types';

const LATELY = 3;

export const thanks: Finder = {
  id: 'thanks',
  name: 'Somebody to thank',
  find(all) {
    const { today } = all;
    const when = whenOf(all);
    const since = addDays(today, -LATELY);
    const mine = all.me?.toLowerCase();
    const yours = new Set(all.projects.filter((p) => !p.resting && (!p.owner || p.owner.toLowerCase() === mine)).map((p) => p.path));
    const by = new Map<string, { j: SeenJob; day: string; next: SeenJob | undefined }[]>();
    for (const j of [...all.jobs, ...all.pastJobs()]) {
      if (!isTicked(j) || !j.who || j.repeats || !j.project) continue;
      const day = when.done(j);
      if (!day || day < since || day > today) continue;
      // What it held up, where the plan says so.
      const next = all.jobs.find((x) => !x.done && !x.who && x.waits.some((id) => j.ids.includes(id)));
      if (!next && !yours.has(j.project)) continue;
      by.set(j.who, [...(by.get(j.who) ?? []), { j, day, next }]);
    }
    const page = new Map(all.notes.filter((n) => n.is === 'person').map((n) => [n.title, n.path]));
    return [...by].filter(([who]) => page.has(who)).map(([who, of]): Noticed => {
      const [a, ...more] = of.sort((x, y) => Number(!!y.next) - Number(!!x.next) || y.day.localeCompare(x.day) || x.j.key.localeCompare(y.j.key));
      const first = firstName(who);
      const p = all.project(a.j.project)!;
      const left = all.jobs.filter((x) => x.project === p.path && !x.done && !x.someday).length;
      const next = a.next ? quote(a.next.words) : '';
      return {
        key: `${who}\n${weekOf(today)[0]}`,
        words: `${who} finished ${quote(a.j.words)}${more.length ? ` and ${inWords(more.length)} more ${more.length === 1 ? 'thing' : 'things'}` : ''} ${more.length ? 'in the last few days' : midDay(plainDay(a.day, today)).replace(/^(?=\p{Lu})/u, 'on ')}`,
        say: next ? `${next} was waiting on it, for ${p.name}.` : `It was for ${p.name}.`,
        rank: 0.25,
        on: ['today', 'person'],
        about: [page.get(who)!, p.path],
        from: of.map((x) => ({ path: x.j.path, line: x.j.line, title: all.project(x.j.project)?.name ?? '', words: x.j.words })),
        acts: [{ is: 'letter', once: true, label: `Thank ${first}`, of: { who, subject: 'Thank you', words: `Hi ${first},\n\nThank you for getting ${quote(a.j.words, 160)} done${more.length ? `, and ${more.length === 1 ? quote(more[0].j.words, 120) : `the other ${inWords(more.length)} things`} as well` : ''}. ${next ? `It means ${next} can go ahead now.` : left ? `That leaves ${left === 1 ? 'one step' : `${inWords(left)} steps`} on ${p.name}.` : `That was the last of ${p.name}.`}\n` } }],
      };
    });
  },
};
