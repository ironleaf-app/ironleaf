// The last safe day to ask: a step somebody else has to do is late long before the day it is due, if they need nine days
// and are asked with four left. How long they take is read from what they have finished; too little of that, and nothing is said.

import { addDays, dateOf, daysApart } from '../../hub';
import { longWords } from '../../contact-beat';
import { firstName, toThem } from '../../letters';
import { isDoing, linesAbout, rareIn, whenOf } from '../alike';
import { byDay, inWords, onDay, quote, upper } from '../say';
import type { All, Finder, Noticed, SeenJob } from '../types';

export interface AskBy {
  job: SeenJob;
  /** The last day to ask that still leaves the time it usually takes. */
  by: string;
  need: string;
  /** Days it usually takes. */
  takes: number;
  /** How many it was read from, and whether those were theirs or only like it. */
  of: number;
  theirs: boolean;
}
const LEAST = 3;
const LATELY = 6;
/** Already asked, by the step's own words. */
const ASKED = /\b(?:asked|chas(?:ed|ing)|emailed|rang|texted|messaged|nudged|waiting (?:on|for|to hear)|booked|ordered already|promised|said (?:they|he|she|it))\b/i;

/** How long it usually takes: the middle of the last few, when they are near enough to each other to be a habit. */
function usually(days: readonly number[]): number | null {
  if (days.length < LEAST) return null;
  const last = days.slice(-LATELY);
  const mid = last.toSorted((a, b) => a - b)[Math.floor(last.length / 2)];
  const near = last.filter((d) => Math.abs(d - mid) <= Math.max(3, mid * 0.6)).length;
  return mid >= 2 && near * 3 >= last.length * 2 ? mid : null;
}
const weekend = (iso: string) => [0, 6].includes(dateOf(iso).getDay());

const kept = new WeakMap<object, AskBy[]>();
/** The last day to ask for every open step somebody else has and a day hangs on. */
export function askDays(all: All): AskBy[] {
  const had = kept.get(all.jobs);
  if (had) return had;
  const when = whenOf(all);
  const rare = rareIn(all);
  const did = [...all.jobs, ...all.pastJobs()].flatMap((j) => {
    if (!j.done || !j.who || j.repeats) return [];
    const [from, to] = [when.asked(j), when.done(j)];
    // Written down and ticked the same day was written down afterwards, and says nothing of how long it took.
    return from && to && to > from && daysApart(from, to) < 200 ? [{ who: j.who, days: daysApart(from, to), at: to, words: j.words, weekend: weekend(to) }] : [];
  }).sort((a, b) => a.at.localeCompare(b.at));
  const out: AskBy[] = [];
  if (did.length >= LEAST)
    for (const j of all.jobs) {
      if (j.done || !j.who || j.waitsFor || j.repeats || j.reminder || j.someday || /\[\/\]/.test(j.raw.slice(0, 12)) || ASKED.test(j.words) || /^waiting\b/i.test(j.who)) continue;
      const p = all.project(j.project);
      if (p && (p.over || p.resting)) continue;
      // What waits on it may be wanted before it is.
      const days = [j.due, ...all.jobs.filter((x) => !x.done && x.due && x.waits.some((id) => j.ids.includes(id))).map((x) => x.due)].filter((d): d is string => !!d).sort();
      const need = days[0];
      if (!need || need <= all.today) continue;
      let from = did.filter((d) => d.who === j.who);
      let takes = usually(from.map((d) => d.days));
      const theirs = takes !== null;
      if (!theirs && from.length < LEAST) {
        from = did.filter((d) => rare.both(d.words, j.words).length > 1);
        takes = usually(from.map((d) => d.days));
      }
      if (takes === null) continue;
      let by = addDays(need, -takes);
      if (weekend(by) && !from.some((d) => d.weekend)) by = addDays(by, dateOf(by).getDay() ? -1 : -2);
      if (alreadyAsked(j, all)) continue;
      out.push({ job: j, by, need, takes, of: Math.min(from.length, LATELY), theirs });
    }
  out.sort((a, b) => a.by.localeCompare(b.by) || a.job.key.localeCompare(b.job.key));
  kept.set(all.jobs, out);
  return out;
}

/** They were there when it was said, or it is in a letter to them. */
function alreadyAsked(j: SeenJob, all: All): boolean {
  const at = all.note(j.path);
  if (at && (at.is === 'meeting' || at.is === 'letter') && at.people.some((p) => p === j.who)) return true;
  const since = addDays(all.today, -90);
  return all.notes.some((n) => n.path !== j.path && (n.is === 'meeting' ? n.day <= all.today : !!n.sent) && n.day >= since && n.people.includes(j.who) && linesAbout(n, j.words, all).length > 0);
}

/** How the day reads on the step's own row: "Ask by Thursday", "Ask now". */
export const askWords = (by: string, today: string): string => (by < today ? 'Ask now' : by === today ? 'Ask today' : `Ask by ${byDay(by, today)}`);

const could = (j: SeenJob): string => (isDoing(j.words) ? toThem(j.words, j.who) : `look after ${quote(j.words, 200)}`);

export const lastDay: Finder = {
  id: 'last-day',
  name: 'The last safe day to ask somebody',
  find(all) {
    const { today } = all;
    const soon = addDays(today, 3);
    // One line for one person and project: five things to ask for are asked in one go.
    const by = new Map<string, AskBy[]>();
    for (const a of askDays(all)) if (a.by <= soon) by.set(`${a.job.who}\n${a.job.project}`, [...(by.get(`${a.job.who}\n${a.job.project}`) ?? []), a]);
    return [...by.values()].map((of): Noticed => {
      const [a] = of;
      const { job: j } = a;
      const more = of.length - 1;
      const first = firstName(j.who);
      const p = all.project(j.project);
      const long = longWords(a.takes);
      const page = all.notes.find((n) => n.is === 'person' && n.title === j.who);
      const late = a.by < today;
      const what = `${quote(j.words)}${more ? ` and ${inWords(more)} more ${more === 1 ? 'thing' : 'things'}` : ''}`;
      return {
        key: of.map((x) => `${x.job.path}\n${x.job.words}\n${x.need}`).sort().join('\n'),
        words: `Ask ${first} ${late ? 'now' : a.by === today ? 'today' : `by ${byDay(a.by, today)}`} for ${what}`,
        say: `${a.theirs ? `${first}’s last ${inWords(a.of)} took about ${long} each` : `The last ${inWords(a.of)} like it took about ${long} each`}, and ${more ? 'the first' : 'it'} is needed ${onDay(a.need, today)}.`,
        ...(late && { late: true as const }),
        rank: a.by <= today ? 0.8 : 0.7,
        on: ['today', 'project', 'person'],
        about: [...(j.project ? [j.project] : []), ...(page ? [page.path] : [])],
        from: of.map((x) => ({ path: x.job.path, line: x.job.line, title: p?.name ?? all.note(x.job.path)?.title ?? '', words: x.job.words })),
        acts: [
          {
            is: 'letter', once: true, label: `Write to ${first}`,
            of: {
              who: j.who,
              subject: more ? p?.name ?? 'A few things' : j.words.replace(/[.\s]+$/, ''),
              words: `Hi ${first},\n\n${more ? `Could you help with these${p ? ` for ${p.name}` : ''}?\n\n${of.map((x) => `- ${upper(x.job.words.replace(/[.\s]+$/, ''))}, by ${byDay(x.need, today)}`).join('\n')}` : `Could you ${could(j)}${p ? ` for ${p.name}` : ''}? I need it by ${byDay(a.need, today)}.`}\n\nIf that doesn’t leave you enough time, tell me now and I’ll work around it.\n`,
            },
          },
          { is: 'open', label: 'Open it', path: j.path, line: j.line },
        ],
      };
    });
  },
};
