// How often you meet someone, how long it usually is between two times and how long it has been; what is open between
// you; and everything that happened with them on one line, newest first. Read from their card (people.ts).

import { addDays, daysApart, weekOf } from './hub';
import type { CardRef, PersonAction, PersonCard } from './people';

/** Half a year, in weeks. */
export const HALF_YEAR = 26;

type Met = Pick<PersonCard, 'meetings' | 'lastContact'>;

/** A card as the clock has it: a meeting later today hasn't been held yet, and one that is over isn't the next. One with
 *  no time on it is taken as still to come. `startOf` gives the minute of the day one starts. */
export function asOfNow<C extends Met & Pick<PersonCard, 'nextMeeting'>>(card: C, today: string, minute: number, startOf: (m: CardRef) => number | undefined): C {
  const day = (m: CardRef) => m.date?.slice(0, 10) ?? '';
  const ahead = (m: CardRef) => day(m) > today || (day(m) === today && (startOf(m) ?? 1440) > minute);
  const meetings = card.meetings.filter((m) => !ahead(m));
  const [nextMeeting] = card.meetings.filter(ahead).sort((a, b) => day(a).localeCompare(day(b)) || (startOf(a) ?? 1440) - (startOf(b) ?? 1440));
  const met = meetings.find((m) => m.date);
  const said = card.lastContact?.id ? undefined : card.lastContact;
  const lastContact = met && day(met) >= (said?.date ?? '') ? { date: day(met), what: met.title, id: met.id } : said;
  return { ...card, meetings, nextMeeting, lastContact };
}

/** Every day you met or were in touch, the first of them first, none of them still to come. */
export function contactDays(card: Met, today: string): string[] {
  const days = [...card.meetings.map((m) => m.date), card.lastContact?.date].filter((d): d is string => !!d && d.slice(0, 10) <= today).map((d) => d.slice(0, 10));
  return [...new Set(days)].sort();
}

/** How many times each week, this week last. */
export function weeklyBeat(days: readonly string[], today: string, weeks = HALF_YEAR): number[] {
  const monday = weekOf(today)[0];
  const beat = Array.from({ length: weeks }, () => 0);
  for (const d of days) {
    const ago = daysApart(weekOf(d)[0], monday) / 7;
    if (ago >= 0 && ago < weeks) beat[weeks - 1 - ago] += 1;
  }
  return beat;
}

/** How many weeks there is anything to tell of, among all of them: half a year at most, so new notes don't say that
 *  nobody was met for months. */
export function weeksKnown(all: Iterable<readonly string[]>, today: string): number {
  let first = today;
  for (const days of all) if (days[0] && days[0] < first) first = days[0];
  return Math.min(HALF_YEAR, daysApart(weekOf(first)[0], weekOf(today)[0]) / 7 + 1);
}

/** The usual number of days between two times: the middle one of the gaps. From three times on; two are no habit. */
export function usualGap(days: readonly string[]): number | null {
  if (days.length < 3) return null;
  const gaps = days.slice(1).map((d, i) => daysApart(days[i], d)).sort((a, b) => a - b);
  const mid = gaps.length >> 1;
  return gaps.length % 2 ? gaps[mid] : Math.round((gaps[mid - 1] + gaps[mid]) / 2);
}

export interface Rhythm {
  days: string[];
  usual: number | null;
  /** Days since the last time. */
  since: number | null;
  /** The day the next one would be, if it went as it usually does. */
  expected: string | null;
}
export function rhythmOf(card: Met, today: string): Rhythm {
  const days = contactDays(card, today);
  const last = days.at(-1);
  const usual = usualGap(days);
  return { days, usual, since: last ? daysApart(last, today) : null, expected: last && usual ? addDays(last, usual) : null };
}

/** "6 days", "11 weeks", "4 months". */
export function longWords(days: number): string {
  const [n, one] = days < 14 ? [days, 'day'] : days < 100 ? [Math.round(days / 7), 'week'] : days < 700 ? [Math.round(days / 30.4), 'month'] : [Math.round(days / 365), 'year'];
  return `${n} ${n === 1 ? one : `${one}s`}`;
}
/** "You usually meet every 9 days, and it has been 6." */
export function rhythmSays({ usual, since }: Rhythm): string {
  if (since === null) return '';
  if (!usual) return since === 0 ? 'You met today.' : since === 1 ? 'You met yesterday.' : `You last met ${longWords(since)} ago.`;
  const every = usual === 1 ? 'day' : usual === 7 ? 'week' : longWords(usual);
  const been = longWords(since);
  const [n, unit] = been.split(' ');
  return `You usually meet every ${every}, and ${since === 0 ? 'you met today' : since === 1 ? 'you met yesterday' : `it has been ${every.endsWith(` ${unit}`) ? n : been}`}.`;
}

export interface Owing {
  late: number;
  open: number;
}
export function owing(items: readonly Pick<PersonAction, 'date'>[], today: string): Owing {
  const late = items.filter((i) => !!i.date && i.date < today).length;
  return { late, open: items.length - late };
}

export type PeoplePart = 'people' | 'owe' | 'owed' | 'meet' | 'quiet' | 'orgs';
/** Whether a card is one of those a number at the top counts. */
export function isPart(card: PersonCard, part: PeoplePart, today: string, quiet: boolean): boolean {
  // Those with a note of their own, as the list down the side counts them. Names only written in a project stand in the list.
  if (part === 'people') return card.type === 'person' && !!card.path;
  if (part === 'orgs') return card.type === 'org';
  if (part === 'owe') return card.youOwe > 0;
  if (part === 'owed') return card.owesYou > 0;
  if (part === 'quiet') return quiet;
  const next = card.nextMeeting?.date;
  return card.type === 'person' && !!next && next >= today && next <= addDays(today, 6);
}

/** 'touch' is the last time you said you were in touch, without a meeting. */
export type HappenedKind = 'meeting' | 'promise' | 'decision' | 'note' | 'touch';
export interface Happened {
  id: string;
  iso: string;
  kind: HappenedKind;
  title: string;
  path?: string;
  line?: number;
  /** A promise kept: whose it was. */
  side?: 'you owe' | 'they owe';
  /** A decision's place on its project's page. */
  item?: string;
  project?: string;
}
/** Everything that happened with them, the newest first, what has no day last. `dayOf` tells the day of a note that has
 *  none of its own; `keptOn` the day a promise was kept. */
export function everything(card: Pick<PersonCard, 'path' | 'meetings' | 'lastContact' | 'doneItems' | 'decisions' | 'notes'>, dayOf: (path: string) => string | undefined, keptOn: (item: PersonAction) => string | undefined): Happened[] {
  const out: Happened[] = [];
  const ref = (kind: HappenedKind, r: CardRef & { line?: number; item?: string; project?: string }, iso = '') => out.push({ id: `${kind}:${r.id}`, iso: iso.slice(0, 10), kind, title: r.title, ...(r.path && { path: r.path }), ...(r.line !== undefined && { line: r.line }), ...(r.item && { item: r.item }), ...(r.project && { project: r.project }) });
  for (const m of card.meetings) ref('meeting', m, m.date);
  for (const d of card.decisions) ref('decision', d, d.date);
  for (const n of card.notes) ref('note', n, n.date ?? (n.path && dayOf(n.path)));
  if (card.lastContact && !card.lastContact.id) out.push({ id: 'touch', iso: card.lastContact.date, kind: 'touch', title: 'You were in touch', ...(card.path && { path: card.path }) });
  for (const p of card.doneItems) out.push({ id: `promise:${p.id}`, iso: keptOn(p) ?? '', kind: 'promise', title: p.title, path: p.path, ...(p.line !== undefined && { line: p.line }), side: p.side });
  return out.sort((a, b) => b.iso.localeCompare(a.iso) || a.title.localeCompare(b.title));
}

/** The words of a task you owe somebody, wherever it is written: their name in it is made a link to their note, or their
 *  whole name when they have none, so it is known to be for them. One that doesn't name them says so at its end. */
export function owedTo(words: string, { name, first, note }: { name: string; first: string; note: boolean }): string {
  if (words.toLowerCase().includes(name.toLowerCase())) return words;
  const at = new RegExp(`(?<!\\p{L})${first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\p{L})`, 'u').exec(words);
  if (!at) return `${words} (for ${note ? `[[${name}]]` : name})`;
  return words.slice(0, at.index) + (note ? `[[${name}|${first}]]` : name) + words.slice(at.index + first.length);
}
