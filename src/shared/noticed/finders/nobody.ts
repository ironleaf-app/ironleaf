// Nobody owns this: a step, a risk or a question of a live project with no name against it, and who is likeliest to be the
// right one, by who has done such things there.

import { addDays } from '../../hub';
import { remember } from '../../remember';
import { rootsOf } from '../../usual';
import { goneFrom } from '../gone';
import { plural, quote } from '../say';
import type { All, Finder, Noticed, SeenJob } from '../types';

/** The same steps are read again for every step nobody has. */
const roots = remember(rootsOf);
/** Everything somebody has, by the words it is about, and who is in each project: read once for all the steps nobody has. */
interface Had { by: Map<string, SeenJob[]>; of: Map<string, SeenJob[]>; in: Map<string, Set<string>>; gone: ReadonlySet<string> }
const hads = new WeakMap<All['notes'], Had>();
function hadOf(all: All): Had {
  let had = hads.get(all.notes);
  if (had) return had;
  hads.set(all.notes, (had = { by: new Map(), of: new Map(), in: new Map(), gone: new Set(goneFrom(all).keys()) }));
  const add = <K, V>(m: Map<K, V[]>, k: K, v: V): void => void (m.get(k)?.push(v) ?? m.set(k, [v]));
  for (const j of all.jobs) {
    if (j.project) add(had.of, j.project, j);
    if (!j.who || had.gone.has(j.who)) continue;
    if (j.project) had.in.set(j.project, (had.in.get(j.project) ?? new Set()).add(j.who));
    for (const w of new Set(roots(j.words))) add(had.by, w, j);
  }
  return had;
}
/** Whoever does most of what is like it, of those already in the project, when one person clearly does. */
export function likeliest(job: Pick<SeenJob, 'words' | 'project' | 'key'>, all: All): string {
  const had = hadOf(all);
  const here = job.project ? had.in.get(job.project) : undefined;
  if (!here) return '';
  const score = new Map<string, number>();
  for (const w of new Set(roots(job.words))) for (const j of had.by.get(w) ?? []) if (j.key !== job.key && here.has(j.who)) score.set(j.who, (score.get(j.who) ?? 0) + (j.project === job.project ? 2 : 1));
  const by = [...score].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return by[0] && by[0][1] >= 2 && by[0][1] > (by[1]?.[1] ?? 0) ? by[0][0] : '';
}

export const nobody: Finder = {
  id: 'nobody',
  name: 'Steps nobody owns',
  find(all) {
    const out: Noticed[] = [];
    const soon = addDays(all.today, 14);
    const names = [...new Set([...all.known, ...all.jobs.map((j) => j.who)])].filter((k) => k.includes(' '));
    for (const p of all.projects) {
      if (p.over || p.resting) continue;
      const every = (hadOf(all).of.get(p.path) ?? []).filter((j) => !j.someday && !j.reminder);
      // Where nobody is ever named, the project is one person's and there is nothing to ask.
      if (every.filter((j) => j.named).length < 2) continue;
      // "Mia Tran (Bell and Co) sends the drawings" has a name on it already, with a day before it or not.
      const bare = every.filter((j) => !j.done && !j.named && !j.waitsFor && !names.some((k) => quote(j.words).startsWith(`“${k}`))).sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9'));
      if (!bare.length) continue;
      const first = bare[0];
      const who = likeliest(first, all);
      const one = bare.length === 1;
      out.push({
        key: `${p.path}\n${bare.map((j) => j.words).sort().join('\n')}`,
        words: one ? `Nobody has ${quote(first.words)}` : `${plural(bare.length, 'step')} of ${p.name} have nobody’s name`,
        say: who ? `${who} has done the most like ${one ? 'it' : quote(first.words)} there.` : one ? p.name : `The first is ${quote(first.words)}.`,
        // On its own page the project isn't named again.
        ...(one ? !who && { here: { words: `Nobody has ${quote(first.words)}`, say: '' } } : { here: { words: `${plural(bare.length, 'step')} have nobody’s name` } }),
        rank: first.due && first.due <= all.today ? 0.6 : 0.4,
        // On Today only what has a day close by: the rest can wait for the project's own page.
        on: first.due && first.due <= soon ? ['today', 'project'] : ['project'],
        about: [p.path],
        from: bare.map((j) => ({ path: j.path, line: j.line, title: p.name, words: j.words })),
        acts: [{ is: 'slip', label: 'Say who', slip: 'nobody', with: bare.slice(0, 20).map((j) => ({ path: j.path, line: j.line, raw: j.raw, words: j.words, who: likeliest(j, all) })) }],
      });
    }
    // Today says it of the one that is nearest; the others say it on their own page.
    const day = (n: Noticed) => (hadOf(all).of.get(n.about[0]) ?? []).filter((j) => !j.done && !j.named && j.due).map((j) => j.due!).sort()[0] ?? '9';
    const [, ...rest] = out.filter((n) => n.on.includes('today')).sort((a, b) => day(a).localeCompare(day(b)) || a.key.localeCompare(b.key));
    for (const n of rest) n.on = ['project'];
    return out;
  },
};
