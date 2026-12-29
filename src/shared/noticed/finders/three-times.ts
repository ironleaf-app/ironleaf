// Said three times: a thing that comes up in three meetings of a run in a row, with nothing done, decided or answered since
// the first of them, is brought up once, with its days. What is on every agenda is a habit and not a worry.

import { runsOf } from '../../again/runs';
import { decisionsIn } from '../../decided';
import { addDays, daysApart } from '../../hub';
import { readMeeting } from '../../work-meetings';
import { isDoing, isTicked, noteName, rareIn, thingsIn, whenOf } from '../alike';
import { inWords, joinNames, plainDay, quote } from '../say';
import type { All, Finder, Noticed, SeenJob, SeenNote } from '../types';

interface Raised {
  line: number;
  words: string;
  is: 'question' | 'action' | 'agenda';
}
interface Met {
  open: Raised[];
  /** What was answered or decided there. */
  settled: string[];
}
const read = (known: readonly string[]) => (n: SeenNote): Met => {
  const m = readMeeting({ path: n.path, title: n.title, props: n.props, content: n.text }, [...known]);
  return {
    open: [
      ...m.questions.filter((q) => !q.answered).map((q) => ({ line: q.line, words: q.what, is: 'question' as const })),
      ...m.actions.filter((a) => !a.done).map((a) => ({ line: a.line, words: a.what, is: 'action' as const })),
      ...m.agenda.filter((a) => !a.done).map((a) => ({ line: a.line, words: a.text, is: 'agenda' as const })),
    ],
    settled: [...m.questions.filter((q) => q.answered).map((q) => q.what), ...m.decisions.map((d) => d.text), ...m.actions.filter((a) => a.done).map((a) => a.what)],
  };
};
interface Row { key: string; name: string; notes: SeenNote[]; next: SeenNote | null; nextDay: string | null }

interface Thing { all: readonly string[]; rare: readonly string[] }
const both = (a: readonly string[], b: readonly string[]): number => a.filter((x) => b.includes(x)).length;
/** One subject: two words in common, or the one uncommon thing that is all either is about. */
const same = (a: Thing, b: Thing): boolean => both(a.all, b.all) > 1 || (both(a.rare, b.rare) === 1 && a.all.length === 1 && b.all.length === 1);

/** Meetings that follow one another: under one name in step, or with the same people about the same project. */
function rows(all: All): Row[] {
  const held = all.notes.filter((n) => n.is === 'meeting');
  const out: Row[] = [];
  for (const r of runsOf(held.map((n) => ({ path: n.path, title: n.title, day: n.day })), all.today)) {
    const notes = r.notes.map((n) => all.note(n.path)!);
    const next = notes.find((n) => n.day >= all.today && n.day !== notes[0].day) ?? null;
    out.push({ key: r.key, name: r.name, notes: notes.filter((n) => n !== next && n.day <= all.today), next, nextDay: next?.day ?? r.next });
  }
  const by = new Map<string, SeenNote[]>();
  for (const n of held) {
    if (!n.people.length || !n.project) continue;
    const key = `${n.project}\n${[...n.people].sort().join('\n')}`;
    by.set(key, [...(by.get(key) ?? []), n]);
  }
  for (const [key, of] of by) {
    const notes = of.sort((a, b) => a.day.localeCompare(b.day) || a.path.localeCompare(b.path));
    const next = notes.find((n) => n.day > all.today) ?? null;
    const past = notes.filter((n) => n.day <= all.today);
    if (past.length < 3 || daysApart(past.at(-1)!.day, all.today) > 45 || out.some((r) => past.slice(-3).every((n) => r.notes.includes(n)))) continue;
    out.push({ key, name: all.project(past[0].project)?.name ?? '', notes: past, next, nextDay: next?.day ?? null });
  }
  return out;
}

export const threeTimes: Finder = {
  id: 'three-times',
  name: 'What comes up meeting after meeting',
  find(all) {
    const out: Noticed[] = [];
    const reads = read(all.known);
    const when = whenOf(all);
    const rare = rareIn(all);
    for (const r of rows(all)) {
      if (r.notes.length < 3) continue;
      const said: Thing[] = [];
      const last = r.notes.slice(-3);
      if (new Set(last.map((n) => n.day)).size < 3) continue;
      const own = all.jobs.filter((j) => r.notes.some((n) => n.path === j.path));
      // What the meetings themselves are about is in every line, and tells none from another.
      const theirs = new Set(thingsIn(`${r.name} ${all.project(last[2].project)?.name ?? ''}`));
      const things = (w: string): Thing => ({ all: rare.all(w).filter((x) => !theirs.has(x)), rare: rare.in(w, own).filter((x) => !theirs.has(x)) });
      const met = (n: SeenNote) => all.kept(n, reads);
      const project = last.at(-1)!.project;
      const p = all.project(project);
      if (p?.over || p?.resting) continue;
      for (const x of met(last[2]).open) {
        const is = things(x.words);
        if (!is.all.length) continue;
        const near = (n: SeenNote) => met(n).open.find((y) => same(is, things(y.words)));
        const [one, two] = [near(last[0]), near(last[1])];
        if (!one || !two) continue;
        // On the agenda and nothing else: a thing somebody raised was not there to begin with.
        const before = r.notes.slice(0, -3);
        if ([one, two, x].every((y) => y.is === 'agenda') && (is.all.length < 2 || !before.some((n) => !near(n)))) continue;
        const from = last[0].day;
        const about = (w: string) => same(is, things(w));
        if (r.notes.some((n) => n.day >= from && met(n).settled.some(about))) continue;
        if ([...all.jobs, ...all.pastJobs()].some((j) => about(j.words) && (j.done ? !isTicked(j) || (when.done(j) ?? all.today) >= from : ahead(j, all.today)))) continue;
        if (all.notes.some((n) => n.day >= from && n.is !== 'person' && /decid|decision|agreed|settled|chose|went with|going with/i.test(n.text) && decisionsIn({ path: n.path, title: n.title, text: n.text, day: n.day, with: [] }).some((d) => about(d.words)))) continue;
        let times = 3;
        while (times < r.notes.length && near(r.notes[r.notes.length - times - 1])) times++;
        if (said.some((t) => same(is, t))) continue;
        said.push(is);
        // Its shortest wording is the thing itself.
        const best = [x, two, one].toSorted((a, b) => a.words.length - b.words.length)[0];
        const soon = r.nextDay && r.nextDay >= all.today && daysApart(all.today, r.nextDay) <= 2;
        const words = best.words.replace(/[.\s]+$/, '');
        out.push({
          key: `${r.key}\n${is.all.toSorted().join(' ')}`,
          words: `${quote(words)} has come up in ${inWords(times)} meetings running, with nothing done about it in your notes`,
          say: `${r.name}: ${joinNames(last.map((n) => plainDay(n.day, all.today)))}.`,
          rank: soon ? 0.6 : 0.45,
          on: soon ? ['today', 'meeting', 'project'] : ['meeting', 'project'],
          about: [(r.next ?? last[2]).path, ...(project ? [project] : [])],
          from: [[last[2], x], [last[1], two], [last[0], one]].map(([n, y]) => ({ path: (n as SeenNote).path, line: (y as Raised).line, title: `${noteName((n as SeenNote).title)}, ${plainDay((n as SeenNote).day, all.today)}`, words: (y as Raised).words, day: (n as SeenNote).day })),
          acts: [{ is: 'task', label: 'Give it a day', words: best.is === 'action' || isDoing(words) ? words : best.is === 'question' || words.endsWith('?') ? `Settle this: ${words}` : `Settle ${words.charAt(0).toLocaleLowerCase('en-AU')}${words.slice(1)}`, project, due: r.nextDay && r.nextDay > all.today ? r.nextDay : addDays(all.today, 7) }],
        });
      }
    }
    return out;
  },
};
/** Somebody has it and a day for it, so it is in hand. */
const ahead = (j: SeenJob, today: string): boolean => !!j.due && j.due >= today;
