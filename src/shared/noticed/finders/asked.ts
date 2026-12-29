// The email that is really a task: what a letter asks of you, still to be written down as a thing to do. Only what is asked of
// you, not of the others it went to, and not what an older message under it asked.

import { asksIn, type AskOfYou } from '../../heap/asks';
import { letterOf, mailEnds } from '../../heap/mail';
import type { HeadItem } from '../../head/sort';
import { addDays, dateOf } from '../../hub';
import { firstName } from '../../letters';
import { rootsOf, sameJob } from '../../usual';
import { bareWords } from '../../plain-text';
import { byDay, inWords, joinNames, upper } from '../say';
import type { All, Finder, Noticed, SeenNote } from '../types';

/** Older than this and it was dealt with some other way. */
const LATELY = 45;
const lower = (s: string): string => (/^\p{Lu}\p{Ll}/u.test(s) ? s.charAt(0).toLocaleLowerCase('en-AU') + s.slice(1) : s);

/** What a letter asks of you, and what of it is written down nowhere yet. */
export function asksOf(n: SeenNote, all: All): { who: string; asks: AskOfYou[] } | null {
  if (n.is !== 'letter' || n.sent) return null;
  const read = all.kept(n, () => {
    const now = dateOf(n.day);
    const { from, day } = mailEnds(n.props);
    if (all.me && from.toLowerCase().includes(all.me.toLowerCase())) return null;
    const heap = letterOf(n.text, n.props, now);
    if (heap.is !== 'email') return null;
    const asks = asksIn(heap.said.map((s) => ({ ...s, day: s.day ?? (day || n.day) })), { me: all.me, known: all.known, today: day || n.day });
    return { who: heap.from, day: day || heap.day || n.day, asks };
  });
  if (!read?.asks.length || read.day < addDays(all.today, -LATELY)) return null;
  const base = n.path.split('/').pop()!.replace(/\.md$/i, '');
  // Written down already: under this letter's name, or in much the same words.
  const told = all.notes.filter((x) => x.path !== n.path && x.text.includes(`[[${base}`)).map((x) => bareWords(x.text).toLowerCase());
  const wrote = all.notes.some((x) => x.sent && x.day >= read.day && x.people.some((p) => firstName(p) === firstName(read.who)));
  const jobs = all.jobs.map((j) => rootsOf(j.words).join(' '));
  const asks = read.asks.filter((a) => {
    if (a.answer && wrote) return false;
    const said = bareWords(a.said).toLowerCase();
    const roots = rootsOf(a.words).join(' ');
    return !told.some((t) => t.includes(said)) && !jobs.some((j) => j === roots || (roots.split(' ').length > 2 && sameJob(roots, j) && sameJob(j, roots)));
  });
  return asks.length ? { who: read.who, asks } : null;
}

export const asked: Finder = {
  id: 'asked',
  name: 'What an email asks of you',
  find(all) {
    const out: Noticed[] = [];
    for (const n of all.notes) {
      const got = asksOf(n, all);
      if (!got) continue;
      const { who, asks } = got;
      const base = n.path.split('/').pop()!.replace(/\.md$/i, '');
      const link = all.notes.some((x) => x.path !== n.path && x.path.split('/').pop()!.replace(/\.md$/i, '').toLowerCase() === base.toLowerCase()) ? n.path.replace(/\.md$/i, '') : base;
      const project = all.project(n.project);
      const items = asks.map((a): HeadItem => ({
        line: a.line, text: a.said, kind: 'task', words: a.words, sure: true,
        ...(a.due && { due: a.due < all.today ? all.today : a.due }), ...(a.time && { time: a.time }),
        ...(project && !project.over && { project: { path: project.path, name: project.name } }),
        from: { title: link, quote: bareWords(a.said) },
      }));
      const first = asks.flatMap((a) => (a.due ? [a.due] : [])).sort()[0];
      const soon = !!first && first <= addDays(all.today, 2);
      const one = asks.length === 1;
      const job = (a: AskOfYou) => `${a.words.replace(/[.\s]+$/, '')}${a.due ? ` by ${byDay(a.due, all.today)}` : ''}`;
      const by = who ? firstName(who) : '';
      out.push({
        key: `${n.path}\n${asks.map((a) => a.words).join('\n')}`,
        words: `${by || 'This email'} asks ${inWords(asks.length)} ${one ? 'thing' : 'things'} of you`,
        say: asks.length > 3 ? `${upper(job(asks[0]))}, ${lower(job(asks[1]))} and ${inWords(asks.length - 2)} more.` : `${upper(joinNames(asks.map((a, i) => (i ? lower(job(a)) : job(a)))))}.`,
        rank: soon ? 0.55 : 0.35,
        on: soon ? ['today', 'note'] : ['note'],
        about: [n.path],
        from: asks.map((a) => ({ path: n.path, line: a.line, title: n.title, words: a.said })),
        acts: [
          { is: 'catch', label: one ? 'Make it a task' : 'Make them tasks', items },
          { is: 'slip', label: one ? 'See it first' : 'See each first', slip: 'apart', with: { text: n.text, path: n.path } },
        ],
      });
    }
    return out;
  },
};
