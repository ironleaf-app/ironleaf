// Two of the same: two people with the same job in two projects, both still open or one just done. A chore every project has
// is not one: it takes two uncommon things in common, the same doing, and next to nothing else in either.

import { stem } from '../../answers';
import { addDays } from '../../hub';
import { firstName } from '../../letters';
import { isTicked, rareIn, thingsIn, whenOf } from '../alike';
import { midDay, plainDay, quote } from '../say';
import type { Finder, Noticed, SeenJob } from '../types';

/** One of the two, as its slip shows it. */
export interface SameJob { path: string; line: number; words: string; project: string; who: string; due: string | null; done: string | null }

const ALIKE: readonly (readonly string[])[] = [['order', 'buy', 'purchase', 'source'], ['ring', 'call', 'phone'], ['write', 'draft'], ['choose', 'pick', 'decide', 'settle'], ['book', 'arrange', 'organise', 'organize', 'hire'], ['make', 'build'], ['fix', 'repair', 'mend'], ['price', 'quote'], ['find', 'look']];
const does = (words: string): string => { const w = (/^\p{L}+/u.exec(words.trim())?.[0] ?? '').toLowerCase(); const g = ALIKE.find((x) => x.includes(w)); return stem(g?.[0] ?? w); };

export const twoOfOne: Finder = {
  id: 'two-of-one',
  name: 'Two people on the same job',
  find(all) {
    const rare = rareIn(all);
    const when = whenOf(all);
    const lately = addDays(all.today, -14);
    const mine = all.me ?? '';
    const whose = (j: SeenJob) => j.who || (j.named ? mine : '');
    const by = new Map<string, { j: SeenJob; rare: string[] }[]>();
    for (const j of all.jobs) {
      const p = all.project(j.project);
      if (!p || p.over || p.resting || j.repeats || j.reminder || j.someday || !whose(j) || (j.done && (!isTicked(j) || (when.done(j) ?? '') < lately))) continue;
      const own = rare.in(j.words);
      if (own.length < 2) continue;
      for (const r of own) { const of = by.get(r); if (of) of.push({ j, rare: own }); else by.set(r, [{ j, rare: own }]); }
    }
    const seen = new Set<string>();
    const out: Noticed[] = [];
    for (const of of by.values()) for (const a of of) for (const b of of) {
      if (a.j.key >= b.j.key || a.j.project === b.j.project || whose(a.j) === whose(b.j) || (a.j.done && b.j.done)) continue;
      const pair = `${a.j.key}\n${b.j.key}`;
      if (seen.has(pair)) continue;
      seen.add(pair);
      if (a.rare.filter((r) => b.rare.includes(r)).length < 2 || does(a.j.words) !== does(b.j.words)) continue;
      // One word more on one side is the same job put longer; one on each side is two jobs.
      const [x, y] = [thingsIn(a.j.words), thingsIn(b.j.words)];
      const [over, under] = [x.filter((r) => !y.includes(r)).length, y.filter((r) => !x.includes(r)).length];
      if (Math.min(over, under) || Math.max(over, under) > 1) continue;
      // Made to wait for one another, they know.
      if (a.j.waits.some((id) => b.j.ids.includes(id)) || b.j.waits.some((id) => a.j.ids.includes(id))) continue;
      const two = [a.j, b.j].sort((m, n) => Number(m.done) - Number(n.done) || (m.due ?? '9').localeCompare(n.due ?? '9') || m.key.localeCompare(n.key));
      const given = two.map((j): SameJob => ({ path: j.path, line: j.line, words: j.words, project: all.project(j.project)!.name, who: whose(j), due: j.due, done: j.done ? when.done(j) : null }));
      const them = given.map((g) => g.who).filter((w) => w !== mine);
      const you = given.find((g) => g.who === mine);
      const [f, s] = given;
      const has = (g: SameJob) => `${g.who === mine ? 'You have' : `${firstName(g.who)} ${g.done ? 'did' : 'has'}`} it ${g.done ? midDay(plainDay(g.done, all.today)).replace(/^(?=\p{Lu})/u, 'on ') : 'to do'} for ${g.project}`;
      const soon = two.some((j) => !j.done && j.due && j.due <= addDays(all.today, 7));
      out.push({
        key: two.map((j) => `${j.path} ${j.words}`).sort().join('\n'),
        words: `${you ? `You and ${them[0]}` : `${f.who} and ${s.who}`} may both be doing one job: ${quote(f.words)}`,
        say: `${has(f)}, and ${has(s).replace(/^You/, 'you')}.`,
        rank: soon ? 0.55 : 0.45,
        on: soon ? ['today', 'project'] : ['project'],
        about: two.map((j) => j.project!),
        from: given.map((g) => ({ path: g.path, line: g.line, title: g.project, words: g.words })),
        acts: [
          { is: 'slip', label: 'See both', slip: 'two-of-one', with: given },
          {
            is: 'letter', once: true, label: them.length > 1 ? 'Tell them both' : `Tell ${firstName(them[0])}`,
            of: {
              who: them.join(' and '), subject: f.words.replace(/[.\s]+$/, ''),
              words: `Hi ${them.map(firstName).join(' and ')},\n\n${you ? `You and I may be about to do one job twice. I have ${quote(you.words, 120)} for ${you.project}, and you have ${quote(given.find((g) => g !== you)!.words, 120)} for ${given.find((g) => g !== you)!.project}.` : `You may be doing one job twice between you. ${firstName(f.who)} has ${quote(f.words, 120)} for ${f.project}, and ${firstName(s.who)} ${s.done ? 'has done' : 'has'} ${quote(s.words, 120)} for ${s.project}.`}\n\nIf it’s the same thing, could one of ${you ? 'us' : 'you'} take it for both? If it isn’t, leave it as it is.\n`,
            },
          },
        ],
      });
    }
    // The same thing in three places is how every project goes, not two people crossing over.
    const often = new Map<string, number>();
    for (const n of out) for (const f of n.from) often.set(`${f.path}\n${f.line}`, (often.get(`${f.path}\n${f.line}`) ?? 0) + 1);
    return out.filter((n) => n.from.every((f) => often.get(`${f.path}\n${f.line}`) === 1));
  },
};
