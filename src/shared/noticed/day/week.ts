// The week as it would be read out: what waits on you and what is late, what is coming, what was decided, and what was
// finished, in plain spoken sentences. No more than four minutes of it. Each stands on a line of the notes. Pure.

import { aloud, dayAloud, fullDayAloud, numberAloud, timeAloud } from '../../aloud';
import { decisionsIn } from '../../decided';
import { mailOf } from '../../email-note';
import { addDays } from '../../hub';
import { briefly, joinNames } from '../../words';
import type { All, From, SeenJob } from '../types';
import { isMine } from './ahead';
import { doneDays, grouped, toldOf, WEEK_BACK, weekWords, wentWell } from './went-well';

export type WeekPart = 'open' | 'late' | 'waiting' | 'coming' | 'decided' | 'finished' | 'close';
export interface SaidLine { part: WeekPart; words: string; from?: From }
export interface WeekSaid { from: string; to: string; lines: SaidLine[] }

/** Four minutes at the pace a voice reads. */
export const MOST_WORDS = 550;
/** How many of each, before it is a list and not telling. */
const MOST: Partial<Record<WeekPart, number>> = { late: 4, waiting: 4, coming: 7, decided: 4, finished: 5 };
export const wordsIn = (s: string): number => s.split(/\s+/).filter(Boolean).length;
const up = (s: string): string => s.replace(/^["“]?\p{Ll}/u, (c) => c.toLocaleUpperCase('en-AU'));
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const QUESTION = /[^.!?\n]{8,}\?/;

export function sayWeek(all: All): WeekSaid {
  const { today, me } = all;
  const from = addDays(today, WEEK_BACK);
  const lines: SaidLine[] = [];
  const say = (words: string, most = 100) => aloud(briefly(words, most), today);
  // Said in the middle of a sentence, so its first letter is small, unless it begins with a name.
  const names = new Set([...all.notes.flatMap((n) => (n.is === 'person' ? [n.title] : n.people)), ...DAYS].flatMap((n) => n.split(/\s+/)));
  const within = (words: string, most = 100) => say(words, most).replace(/^(\p{Lu}\p{Ll}+)(?=\s(\S)|$)/u, (_, first: string, next?: string) => (names.has(first) || (next && /\p{Lu}/u.test(next)) ? first : first.toLocaleLowerCase('en-AU')));
  const put = (part: WeekPart, words: string, at?: From) => {
    if ((lines.filter((l) => l.part === part).length) < (MOST[part] ?? 1)) lines.push({ part, words: up(words.replace(/\s+/g, ' ').trim()), ...(at && { from: at }) });
  };
  const at = (j: SeenJob): From => ({ path: j.path, line: j.line, title: all.note(j.path)?.title ?? '', words: j.words });
  put('open', `This is your week, from ${dayAloud(from, today).replace(/^on /, '')} ${fullDayAloud(from, today)} to today.`);

  // ── Late: what went late this week first, for that is news ──
  const late = all.jobs.filter((j) => !j.done && !j.someday && !j.reminder && isMine(j) && !j.waitsFor && j.due && j.due < today).sort((a, b) => b.due!.localeCompare(a.due!) || (a.priority === 'high' || a.priority === 'highest' ? -1 : 0) || a.path.localeCompare(b.path) || a.line - b.line);
  const fresh = late.filter((j) => j.due! >= from);
  if (late.length) {
    const n = late.length;
    put('late', `${numberAloud(n)} ${n === 1 ? 'thing is' : 'things are'} late${fresh.length && fresh.length < n ? `, and ${numberAloud(fresh.length)} of ${fresh.length === 1 ? 'them' : 'those'} went late this week` : ''}.`);
    for (const j of (fresh.length ? fresh : late.slice(-2)).slice(0, 3)) put('late', `Due ${dayAloud(j.due!, today)} and not done: ${within(j.words)}.`, at(j));
  }

  // ── Who is waiting: letters with a question and no answer since, then who you wait for ──
  const answered = new Map<string, string>();
  for (const n of all.notes) if (n.is === 'letter' && n.sent) for (const p of n.people) answered.set(p.toLowerCase(), [answered.get(p.toLowerCase()) ?? '', n.day].sort().at(-1)!);
  const asked = new Map<string, { who: string; day: string; path: string; title: string }>();
  for (const n of all.notes) {
    const who = n.people[0];
    if (n.is !== 'letter' || n.sent || !who || n.day < addDays(today, -14) || n.day > today || (answered.get(who.toLowerCase()) ?? '') >= n.day || /no-?reply|unsubscribe/i.test(`${mailOf(n.props).from} ${n.text}`)) continue;
    // Read here and not kept: what is kept of a letter is what it thanks somebody for.
    if (!QUESTION.test(n.text.replace(/^---\n[\s\S]*?\n---/, '').split(/^(?:>|On .+ wrote:)/m)[0])) continue;
    const had = asked.get(who);
    if (!had || had.day < n.day) asked.set(who, { who, day: n.day, path: n.path, title: n.title });
  }
  for (const a of [...asked.values()].sort((x, y) => x.day.localeCompare(y.day) || x.who.localeCompare(y.who)).slice(0, 2)) put('waiting', `${a.who} asked you something ${dayAloud(a.day, today)}, and has had no answer yet.`, { path: a.path, title: a.title });
  const theirs = all.jobs.filter((j) => !j.done && !j.someday && !j.reminder && (j.waitsFor || j.who) && j.due && j.due < today).sort((a, b) => a.due!.localeCompare(b.due!) || a.key.localeCompare(b.key));
  const who = [...grouped(theirs, (j) => j.waitsFor || j.who)].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  if (who[0]) {
    const [first, ...rest] = who;
    put('waiting', `You are waiting for ${first[0]}: ${within(first[1][0].words, 80)}, which was due ${dayAloud(first[1][0].due!, today)}.`, at(first[1][0]));
    if (rest.length) put('waiting', `You are waiting for ${joinNames([...rest.slice(0, 2).map(([x]) => x), ...(rest.length > 2 ? [`${numberAloud(rest.length - 2)} ${rest.length === 3 ? 'other' : 'others'}`] : [])])} too.`);
  }

  // ── Coming, a day at a time ──
  for (let i = 1; i <= 7; i++) {
    const day = addDays(today, i);
    const meets = all.meets.filter((m) => m.day === day);
    const due = all.jobs.filter((j) => !j.done && !j.someday && !j.reminder && isMine(j) && j.due === day);
    if (!meets.length && !due.length) continue;
    const parts = meets.slice(0, 3).map((m) => `${say(m.name, 60)}${m.at ? ` at ${timeAloud(m.at.from)}` : ''}`);
    const what = due.length ? within(due[0].words, 70) : '';
    const have = parts.length ? `you have ${joinNames([...parts, ...(meets.length > 3 ? [`${numberAloud(meets.length - 3)} more`] : [])])}` : '';
    const said = !have ? `${due.length > 1 ? `${numberAloud(due.length)} things are` : 'one thing is'} due: ${what}${due.length > 1 ? `, and ${due.length === 2 ? 'one more' : `${numberAloud(due.length - 1)} more`}` : ''}`
      : !due.length ? have : `${have}, and ${due.length > 1 ? `${numberAloud(due.length)} things are due, one of them` : 'one thing is due'}: ${what}`;
    const one = meets.find((m) => m.path);
    put('coming', `${dayAloud(day, today)}, ${said}.`, one ? { path: one.path!, title: one.name } : due[0] && at(due[0]));
  }
  if (!lines.some((l) => l.part === 'coming')) put('coming', 'Nothing is down for the next seven days.');

  // ── Decided ──
  const met = new Map(all.meets.flatMap((m) => (m.path ? [[m.path, m.name] as const] : [])));
  for (const n of all.notes) {
    if (n.is !== 'meeting' || n.day < from || n.day > today) continue;
    const got = all.kept(n, (x) => decisionsIn({ path: x.path, title: x.title, text: x.text, day: x.day, with: x.people }));
    for (const d of got.slice(0, 2)) put('decided', `At ${say(met.get(n.path) ?? n.title, 60)} it was decided: ${within(d.words, 120)}.`, { path: d.path, line: d.line, title: n.title, words: d.words });
  }

  // ── Finished, and what of it mattered ──
  const well = wentWell(all, from).slice(0, 4);
  const day = doneDays(all);
  const other = all.jobs.filter((j) => { const d = day(j); return d && d >= from && d <= today && !j.reminder && !j.repeats && !j.who; }).sort((a, b) => day(b)!.localeCompare(day(a)!) || a.key.localeCompare(b.key));
  const told = well.length ? well.map((w) => ({ words: aloud(w.words, today), from: w.from })) : other.slice(0, 3).map((j) => ({ words: `${aloud(toldOf(j.words).words, today)}`, from: at(j) }));
  if (told.length) {
    put('finished', 'And this is what got done.');
    for (const t of told) put('finished', `${t.words.replace(/[.\s]+$/, '')}.`, t.from);
  }
  put('close', me ? `That is your week, ${me.split(' ')[0]}.` : 'That is your week.');

  // Too long is cut from the end of the longest part, never mid-sentence.
  const total = () => lines.reduce((t, l) => t + wordsIn(l.words), 0);
  while (total() > MOST_WORDS) {
    const by = [...grouped(lines.filter((l) => MOST[l.part]), (l) => l.part)].filter(([, of]) => of.length > 1).sort((a, b) => b[1].reduce((t, l) => t + wordsIn(l.words), 0) - a[1].reduce((t, l) => t + wordsIn(l.words), 0))[0];
    if (!by) break;
    lines.splice(lines.lastIndexOf(by[1].at(-1)!), 1);
  }
  return { from, to: today, lines };
}

const HEADS: Partial<Record<WeekPart, string>> = { late: 'Late', waiting: 'Waiting', coming: 'Coming', decided: 'Decided', finished: 'Done' };
/** The same as a note, each part under its own heading, each line with the note it stands on. */
export function weekPage(w: WeekSaid, linkTo: (path: string, title: string) => string): { title: string; text: string } {
  const title = `The week read out, ${weekWords(w.from, w.to)}`;
  const parts = (Object.keys(HEADS) as WeekPart[]).flatMap((p) => {
    const of = w.lines.filter((l) => l.part === p && l.words !== 'And this is what got done.');
    return of.length ? [`## ${HEADS[p]}\n\n${of.map((l) => `- ${l.words}${l.from ? ` ${linkTo(l.from.path, l.from.title)}` : ''}`).join('\n')}`] : [];
  });
  return { title, text: `# ${title}\n\n${parts.join('\n\n')}\n` };
}
