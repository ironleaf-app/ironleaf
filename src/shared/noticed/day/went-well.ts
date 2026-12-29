// What went well: of everything finished between two days, what somebody would tell another person about. A project or a part
// of one closed, a wait that ended, something long, something late that is done at last, and thanks that came in a letter.
// Each is one plain sentence that stands on its line. Nothing is counted. Pure.

import { dateOf, daysApart } from '../../hub';

import { plainText } from '../../plain-text';
import { toldAfter } from '../../again/draft';
import { sectionsOf } from '../../work-meetings';
import { aboutTime, fullDay, quote } from '../say';
import type { All, From, SeenJob } from '../types';

export interface Well {
  key: string;
  words: string;
  why: 'project' | 'part' | 'wait' | 'late' | 'long' | 'thanks';
  day: string;
  from: From;
}
const WORTH: Record<Well['why'], number> = { project: 6, part: 5, thanks: 4.5, wait: 4, late: 3.5, long: 3 };
/** As many as anybody reads. */
const MOST = 7;
/** Late by this much is done at last; this long is long. */
const LATE = 3;
const LONG = 90;

const TICKED = /✅️?\s*(\d{4}-\d{2}-\d{2})/u;
const clean = (words: string): string => plainText(words).replace(/[.\s]+$/, '').trim();
/** The day each task was ticked, from its own line or from what was seen. */
export function doneDays(all: All): (j: SeenJob) => string | null {
  const seen = new Map<string, string>();
  for (const f of all.finished) seen.set(`${f.path}\n${clean(f.words).toLowerCase()}`, f.iso);
  return (j) => (j.done ? (TICKED.exec(j.raw)?.[1] ?? seen.get(`${j.path}\n${clean(j.words).toLowerCase()}`) ?? null) : null);
}
/** "You ordered the plants", or “The bench” is done when it can't be told that way. */
export function toldOf(words: string, most = 90): { you: boolean; words: string } {
  const plain = clean(quote(words, most).slice(1, -1));
  const told = toldAfter(plain);
  if (told === plain) return { you: false, words: `“${plain}” is done` };
  return { you: true, words: `You ${told.charAt(0).toLocaleLowerCase('en-AU')}${told.slice(1)}`.replace(/\bmy\b/g, 'your').replace(/\b(?:me|myself)\b/g, 'you') };
}

export function grouped<T>(of: readonly T[], by: (x: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const x of of) { const k = by(x); const had = out.get(k); if (had) had.push(x); else out.set(k, [x]); }
  return out;
}

/** Parts of a project that are only where work is kept, not a piece of it. */
const PLACE = /^(?:next|steps?|to ?do|tasks?|actions?|done|finished|later|now|doing|waiting|this week|today|notes?|updates?|log|inbox|ideas|plan|checklist|open|closed|backlog|risks?|decisions?|people|dates?|milestones?|links?|files?|budget|costs?)\b/i;
const FOR = /\b(?:thanks|thank you)(?: (?:so|very) much| again| all)* for (.{6,160})/i;
/** What anybody is thanked for, in any letter. */
const ANY = /^(?:your |the |any |all )*(?:prompt |quick |kind )?(?:e-?mails?|mail|messages?|enquiry|inquiry|orders?|payment|patience|understanding|interest|reply|response|time|help in advance|update|reminder|heads|contacting|getting in touch|reaching|letting|choosing|shopping|subscribing|joining|attending|considering)\b/i;
const PRAISE = /\b(?:great|lovely|beautiful|excellent|wonderful|brilliant) (?:job|work)\b|\b(?:we|I|everyone|everybody|they)(?: (?:all|really|both|just))* (?:loved?|(?:are|am) (?:so |very |really )?(?:happy|pleased|delighted) with)\b/i;
/** The sentence of a line that thanks somebody for something of their own, or says it was good. */
const thanksIn = (line: string): string | null => plainText(line).split(/(?<=[.!?])\s+/).find((s) => { const m = FOR.exec(s); return !/\?\s*$/.test(s) && ((m && !ANY.test(m[1])) || PRAISE.test(s)); })?.trim() ?? null;

export function wentWell(all: All, from: string, to = all.today): Well[] {
  const day = doneDays(all);
  const out: (Well & { worth: number })[] = [];
  const told = new Set<string>();
  const put = (w: Well, more = 0) => out.push({ ...w, worth: WORTH[w.why] + more });
  const at = (j: SeenJob): From => ({ path: j.path, line: j.line, title: all.project(j.project)?.name ?? all.note(j.path)?.title ?? '', words: j.words });
  const inside = (iso: string | null): iso is string => !!iso && iso >= from && iso <= to;
  const done = all.jobs.filter((j) => j.done && !j.reminder && inside(day(j)));
  const byProject = grouped(all.jobs.filter((j) => j.project && !j.someday && !j.reminder), (j) => j.project!);

  for (const p of all.projects) {
    const jobs = byProject.get(p.path) ?? [];
    const closed = done.filter((j) => j.project === p.path);
    if (!closed.length) continue;
    const last = closed.map((j) => day(j)!).sort().at(-1)!;
    if (p.over && /done|complete|finish|closed|shipped|deliver/i.test(p.status) && inside(all.note(p.path)?.changed ?? null)) {
      const early = p.due ? daysApart(last, p.due) : -1;
      put({ key: `project ${p.path}`, why: 'project', day: last, words: `${p.name} is finished${early > 0 ? `, ${early < 7 ? 'before its day' : 'well before its day'}` : early === 0 ? ', on the day it was due' : ''}.`, from: { path: p.path, title: p.name } });
      jobs.forEach((j) => told.add(j.key));
      continue;
    }
    const lines = p.text.split(/\r?\n/);
    for (const s of sectionsOf(lines, 0)) {
      if (s.level < 2 || PLACE.test(s.words)) continue;
      const own = jobs.filter((j) => j.path === p.path && j.line > s.start && j.line < s.end);
      const days = own.map(day);
      if (own.length < 2 || own.some((j) => !j.done) || !days.some(inside) || days.some((d) => d !== null && d > to)) continue;
      put({ key: `part ${p.path} ${s.words}`, why: 'part', day: days.filter((d) => d !== null).sort().at(-1)!, words: `“${plainText(s.words)}” is finished, a whole part of ${p.name}.`, from: { path: p.path, line: s.start, title: p.name } });
      own.forEach((j) => told.add(j.key));
    }
  }

  const open = all.jobs.filter((j) => !j.done && j.waits.length);
  const undone = new Set(all.jobs.filter((j) => !j.done).flatMap((j) => j.ids));
  for (const j of done.toSorted((a, b) => a.path.localeCompare(b.path) || a.line - b.line)) {
    if (told.has(j.key) || j.repeats) continue;
    const on = day(j)!;
    const say = toldOf(j.words);
    const freed = open.find((k) => k.waits.some((w) => j.ids.includes(w)) && !k.waits.some((w) => undone.has(w)));
    if (freed && !j.who) put({ key: `wait ${j.key}`, why: 'wait', day: on, words: `${say.words}, so ${quote(freed.words, 70)} can begin.`, from: at(j) });
    else if (freed || j.waitsFor) {
      const who = j.who || j.waitsFor;
      put({ key: `wait ${j.key}`, why: 'wait', day: on, words: `The wait for ${who} is over: ${quote(j.words, 80)} is done${freed ? `, and ${quote(freed.words, 60)} can begin` : ''}.`, from: at(j) });
    } else if (j.who) continue;
    else if (j.due && daysApart(j.due, on) >= LATE) put({ key: `late ${j.key}`, why: 'late', day: on, words: `${say.words}${say.you ? ', which' : ' at last. It'} was due on ${fullDay(j.due, all.today)}.`, from: at(j) }, Math.min(1, daysApart(j.due, on) / 60));
    else if ((j.spent ?? j.length ?? 0) >= LONG) put({ key: `long ${j.key}`, why: 'long', day: on, words: `${say.words}${say.you ? ', about ' : ', about '}${aboutTime((j.spent ?? j.length)!)} of work.`, from: at(j) }, Math.min(1, (j.spent ?? j.length)! / 600));
    else continue;
    told.add(j.key);
  }

  const thanked = new Set<string>();
  for (const n of all.notes) {
    if (n.is !== 'letter' || n.sent || n.day < from || n.day > to || !n.people.length || thanked.has(n.people[0])) continue;
    const got = all.kept(n, (x) => {
      const lines = x.text.split(/\r?\n/);
      // Its own words: not what is quoted under it, and not its front matter.
      const start = lines[0]?.trim() === '---' ? lines.indexOf('---', 1) + 1 : 0;
      const stop = lines.findIndex((l, i) => i > start && (/^>/.test(l) || /^On .+ wrote:$/.test(l) || /^-{2,}\s*(?:original|forwarded)/i.test(l)));
      const own = lines.slice(start, stop < 0 ? undefined : stop);
      if (!/\b(?:thank|love|happy|pleased|delighted|work|job)/i.test(x.text) || /unsubscribe/i.test(x.text)) return null;
      for (let i = 0; i < own.length; i++) { const words = thanksIn(own[i]); if (words) return { line: start + i, words }; }
      return null;
    });
    if (!got) continue;
    thanked.add(n.people[0]);
    put({ key: `thanks ${n.path}`, why: 'thanks', day: n.day, words: `${n.people[0]} wrote ${wroteOn(n.day)}: ${quote(got.words, 130)}.`, from: { path: n.path, line: got.line, title: n.title, words: got.words } });
  }
  return out.sort((a, b) => b.worth - a.worth || b.day.localeCompare(a.day) || a.key.localeCompare(b.key)).slice(0, MOST).map(({ worth: _, ...w }) => w);
}
// By its weekday, today and yesterday too: it is kept and sent, and read on another day.
const wroteOn = (iso: string): string => `on ${dateOf(iso).toLocaleDateString('en-AU', { weekday: 'long' })}`;

/** The week it tells: the seven days to today. */
export const WEEK_BACK = -6;
/** As the person says it to somebody else: "You wrote your speech" is "I wrote my speech". What is quoted stays as it is. */
export function asMine(words: string): string {
  if (!words.startsWith('You ')) return words;
  const at = words.indexOf('“');
  const own = at < 0 ? words : words.slice(0, at);
  return `I ${own.slice(4).replace(/\byour\b/g, 'my').replace(/\byou\b/g, 'me')}${words.slice(own.length)}`;
}
/** What a message about it is called. */
export const wellNamed = (from: string, to: string): string => `What went well, ${weekWords(from, to)}`;
/** "23 to 29 December", "28 December to 3 January". */
export function weekWords(from: string, to: string): string {
  const month = (iso: string) => dateOf(iso).toLocaleDateString('en-AU', { month: 'long' });
  const [a, b] = [dateOf(from).getDate(), dateOf(to).getDate()];
  return from.slice(0, 7) === to.slice(0, 7) ? `${a} to ${b} ${month(to)}` : `${a} ${month(from)} to ${b} ${month(to)}`;
}
