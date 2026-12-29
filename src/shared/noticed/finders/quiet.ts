// Quiet for too long: somebody you usually hear from who has gone past that, by the same reading their own page has, and the
// last thing said between you, there to pick up.

import { contactDays, longWords } from '../../contact-beat';
import { addDays, daysApart } from '../../hub';
import { firstName, toThem } from '../../letters';
import type { PersonCard } from '../../people';
import { bareWords } from '../../plain-text';
import { readMeeting } from '../../work-meetings';
import { noteName } from '../alike';
import { goneFrom } from '../gone';
import { stepKey } from '../plan-story';
import { midDay, plainDay, quote } from '../say';
import type { All, Finder, Noticed } from '../types';

interface Last { is: 'theirs' | 'yours' | 'open'; words: string; path: string; line?: number }
/** The last thing between you that is still open: what they were going to do, what you were, or a question. */
function lastThing(c: PersonCard, all: All): Last | null {
  const met = all.notes.find((n) => n.path === c.meetings.find((m) => m.date && m.date <= all.today)?.path);
  // The card may be some minutes old: only what is still open counts.
  const still = (of: PersonCard['owesYouItems']) => of.filter((x) => all.jobs.some((j) => !j.done && j.path === x.path && (j.line === x.line || stepKey(j.words) === stepKey(x.title))));
  const [owes, owe] = [still(c.owesYouItems), still(c.youOweItems)];
  const here = (of: PersonCard['owesYouItems']) => of.find((x) => x.path === met?.path);
  const [theirs, yours] = [here(owes), here(owe)];
  if (theirs) return { is: 'theirs', words: theirs.title, path: theirs.path, line: theirs.line };
  if (met) {
    const m = readMeeting({ path: met.path, title: met.title, props: met.props, content: met.text }, [...all.known]);
    const q = m.questions.find((x) => !x.answered);
    if (q) return { is: 'open', words: q.what, path: met.path, line: q.line };
  }
  if (yours) return { is: 'yours', words: yours.title, path: yours.path, line: yours.line };
  const [t, y] = [owes[0], owe[0]];
  return t ? { is: 'theirs', words: t.title, path: t.path, line: t.line } : y ? { is: 'yours', words: y.title, path: y.path, line: y.line } : null;
}

/** Three meetings in a fortnight are one piece of work, not how often you usually meet. */
const HABIT = 42;
/** Today has room for this many of them, the ones with something left open first. */
const MOST = 2;

export const quiet: Finder = {
  id: 'quiet',
  name: 'People you haven’t heard from',
  find(all) {
    const gone = goneFrom(all);
    const daysOf = new Map(all.cards.map((c) => [c, contactDays(c, all.today)]));
    const everyDay = [...new Set([...daysOf.values()].flat())];
    // When hardly anybody was met since, it is the notes that went quiet, or you were away: not news about one person.
    const allQuiet = (since: string): boolean => {
      const before = addDays(since, -daysApart(since, all.today));
      const [was, is] = [everyDay.filter((d) => d > before && d <= since).length, everyDay.filter((d) => d > since).length];
      return was >= 3 && is * 2 < was;
    };
    let today = 0;
    const out = all.cards.flatMap((c): Noticed[] => {
      const usual = c.quiet?.usualDays;
      // Met once is not somebody you usually speak to, and a year of nothing is not news.
      if (!c.quiet || !usual || !c.path || !c.lastContact || c.quiet.days > 365 || gone.has(c.name)) return [];
      const days = daysOf.get(c)!;
      if (daysApart(days[0], days.at(-1)!) < HABIT) return [];
      const since = c.lastContact.date;
      if (all.notes.some((n) => (n.is === 'meeting' || n.is === 'letter') && n.day > since && n.people.includes(c.name))) return [];
      const first = firstName(c.name);
      const last = lastThing(c, all);
      const what = last && bareWords(last.words).replace(/[.\s]+$/, '');
      const met = c.lastContact.what === 'In touch' ? '' : noteName(c.lastContact.what);
      const day = midDay(plainDay(c.lastContact.date, all.today));
      const long = longWords(c.quiet.days);
      const pick = !last || !what ? '' : last.is === 'theirs' ? `When we last spoke you were going to ${toThem(what, null)}. How did that go?` : last.is === 'yours' ? `I haven’t forgotten that I owe you this: ${quote(what, 200)}. I’ll tell you when it’s done.` : `We left this open last time: ${quote(what, 200)}${what.endsWith('?') ? '' : '.'} Did you get anywhere with it?`;
      const fresh = c.quiet.days <= Math.max(120, usual * 4) && !allQuiet(since);
      return [{
        key: `${c.path}\n${c.lastContact.date}`,
        words: `Nothing from ${c.name} for ${long}, where it is usually every ${longWords(usual).replace(/^1 /, '')}`,
        say: what ? `${last!.is === 'theirs' ? `${first} was going to do this` : last!.is === 'yours' ? 'You were going to do this' : 'This was left open'}: ${quote(what, 110)}.` : `The last was ${met ? `${quote(met)} ` : ''}on ${day}.`,
        rank: fresh ? 0.45 : 0.3,
        on: fresh ? ['today', 'person'] : ['person'],
        about: [c.path],
        from: [...(last ? [{ path: last.path, ...(last.line !== undefined && { line: last.line }), title: noteName(all.note(last.path)?.title ?? c.name), words: what! }] : []), { path: c.path, title: c.name }],
        acts: [{ is: 'letter', once: true, label: `Write to ${first}`, of: { who: c.name, subject: what && last!.is !== 'yours' ? what : 'Catching up', words: `Hi ${first},\n\nIt’s been ${long} since ${met ? quote(met, 80) : 'we were last in touch'}, longer than I meant to leave it.${pick ? `\n\n${pick}` : ' How are things going?'}\n` } }],
      }];
    });
    // Those with something left between you first, then whoever has been quiet the longest for them.
    for (const n of [...out].sort((a, b) => b.from.length - a.from.length || a.key.localeCompare(b.key))) if (n.on.includes('today') && ++today > MOST) Object.assign(n, { on: ['person'], rank: 0.3 });
    return out;
  },
};
