// Who has the car, who cooks, who does pick-up and who does the bins: read from plain lines in the family's own notes
// ("Thu: Ana has the car", "Cooking: Tom Mon and Wed, Ana Thu"), and written back as one. What clashes is said in words.
// Pure: no files, no window.

import { dayOf, findSection, readDate, readDays, readTime, withSection, type Calendar, type Happening, type Member } from './family';
import { addDays, dateOf, isoOf } from './hub';
import { plainText } from './plain-text';
import { briefly, joinNames } from './words';

export type DutyId = 'car' | 'cooking' | 'pickup' | 'bins';
interface Duty { id: DutyId; name: string; /** Said after one name, and after two. */ does: [string, string]; /** "nobody is down for …". */ of: string }
export const DUTIES: readonly Duty[] = [
  { id: 'car', name: 'The car', does: ['has the car', 'have the car'], of: 'the car' },
  { id: 'cooking', name: 'Cooking', does: ['is cooking', 'are cooking'], of: 'cooking' },
  { id: 'pickup', name: 'Pick-up', does: ['does pick-up', 'do pick-up'], of: 'pick-up' },
  { id: 'bins', name: 'Bins', does: ['does the bins', 'do the bins'], of: 'the bins' },
];
const DUTY = new Map(DUTIES.map((d) => [d.id, d]));
export const DUTY_SECTION = 'Who does what';

export interface DutyLine {
  duty: DutyId;
  /** By the names on their cards. None: the line says nobody. */
  who: string[];
  /** The one day it is about, or the days of the week it is so on; every day when it names none. */
  day?: string;
  days?: number[];
  time?: string;
  /** A week's own plan: it holds for these days only. */
  from?: string;
  to?: string;
  path: string;
  line: number;
  /** It stands in the family calendar, which has the last word. */
  own?: true;
}

const DAY = String.raw`(?:mon|tue|tues|wed|weds|thu|thur|thurs|fri|sat|sun)(?:s?day|nesday|rsday|urday)?s?`;
const DAYS = String.raw`(?:${DAY}(?:\s*(?:,|&|and|to|-|–)\s*${DAY})*|weekdays?|weekends?|every ?day|daily)`;
const DATE = String.raw`(?:(?:${DAY},?\s+)?(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+\d{4})?|\d{4}-\d{2}-\d{2}))`;
const WHEN = new RegExp(String.raw`(?:^|\s)(?:on\s+|every\s+|each\s+)?(${DATE}|${DAYS})(?=[\s:,;.)]|$)`, 'i');
const ACTS: [DutyId, RegExp, RegExp][] = [
  // What stands after a name, and what stands before a colon.
  ['car', /^(?:(?:has|have|gets?|takes?|needs?|uses?|is using|are using|will have)\s+)?(?:the|our)?\s*car$/i, /^(?:the |our )?car$/i],
  ['cooking', /^(?:cooks?|cooking|(?:is|are) cooking|(?:to|will) cook|(?:makes?|does|do|is making|are making) (?:the )?(?:dinner|tea|cooking))$/i, /^(?:cook|cooks|cooking)$/i],
  ['pickup', /^(?:(?:does|do|is on|are on|has|have)\s+)?(?:the\s+)?(?:school\s+)?(?:pick[- ]?ups?|school run)$|^picks? up (?:the )?(?:kids|children)(?: from school)?$/i, /^(?:the )?(?:school )?(?:pick[- ]?ups?|school run)$/i],
  ['bins', /^(?:(?:does|do|takes? out|puts? out|is on|are on|has|have)\s+)?(?:the\s+)?(?:bins?|rubbish|recycling)(?: out)?$/i, /^(?:the )?(?:bins?|rubbish|recycling)$/i],
];
const norm = (s: string) => s.toLowerCase().replace(/[’']/g, '').trim();
const NOBODY = /^(?:nobody|no one|no-one)$/i;

/** The people some words name and nothing else, by their cards: "Ana", "Tom and Ana", "Mum". Null when it is anything else. */
function people(words: string, members: readonly Member[]): string[] | null {
  const said = words.split(/\s*(?:,|&|\band\b|\+)\s*/i).map((x) => x.trim()).filter(Boolean);
  if (!said.length) return null;
  if (said.length === 1 && NOBODY.test(said[0])) return [];
  const out: string[] = [];
  for (const s of said) {
    const m = members.find((x) => norm(x.name) === norm(s)) ?? one(members.filter((x) => norm(x.name.split(/\s+/)[0]) === norm(s))) ?? one(members.filter((x) => x.relation && norm(x.relation) === norm(s)));
    if (!m) return null;
    if (!out.includes(m.name)) out.push(m.name);
  }
  return out;
}
const one = <T>(of: readonly T[]): T | undefined => (of.length === 1 ? of[0] : undefined);

interface Said { duty: DutyId; who: string[]; day?: string; days?: number[]; time?: string }
/** What one line says: who does which, and when. Nothing when it is about anything more than that. */
export function dutiesOf(words: string, members: readonly Member[], today: string, under: { duty?: DutyId; days?: string } = {}): Said[] {
  const text = plainText(words).replace(/\s+/g, ' ').replace(/[.!]\s*$/, '').trim();
  if (!text || text.length > 160 || /\?/.test(text)) return [];
  const when = (s: string): { rest: string; day?: string; days?: number[] } => {
    const m = WHEN.exec(` ${s}`);
    if (!m) return { rest: s };
    const rest = ` ${s}`.replace(m[0], ' ').replace(/\(\s*\)/g, ' ').replace(/^\s*[:,–—-]\s*/, '').replace(/\s*[:,–—-]\s*$/, '').replace(/\s+/g, ' ').trim();
    if (/\d/.test(m[1])) { const day = readDate(m[1], today); return day ? { rest, day } : { rest: s }; }
    const days = readDays(m[1].replace(/\bweds?\b/gi, 'wed').replace(/(day)s\b/gi, '$1'));
    return days.length ? { rest, days } : { rest: s };
  };
  const clock = (s: string): { rest: string; time?: string } => {
    const m = /(?:^|\s)(?:at\s+)?(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)|\d{1,2}:\d{2})(?=[\s,;.)]|$)/i.exec(s);
    const time = m && readTime(m[1]);
    return time ? { rest: s.replace(m[0], ' ').replace(/\s+/g, ' ').trim(), time } : { rest: s };
  };
  const mk = (duty: DutyId, who: string[], w: { day?: string; days?: number[] }, time?: string): Said => {
    const days = w.days ?? (under.days ? readDays(under.days) : undefined);
    return { duty, who, ...(w.day ? { day: w.day } : days?.length ? { days } : {}), ...(time && { time }) };
  };
  // "Cooking: Tom Mon and Wed, Ana Thu", and lines under a heading that names the duty: "Mon: Tom".
  const head = /^([^:]{3,24}):\s*(.+)$/.exec(text);
  const named = head && ACTS.find(([, , h]) => h.test(head[1].trim()))?.[0];
  const list = named ? { duty: named, of: head[2] } : under.duty ? { duty: under.duty, of: text } : null;
  if (list) {
    const whole = clock(list.of);
    const first = when(whole.rest);
    const all = people(first.rest, members);
    if (all) return [mk(list.duty, all, first, whole.time)];
    const each = list.of.split(/\s*[,;]\s*/).map((s) => { const t = clock(s); const w = when(t.rest); const who = people(w.rest, members); return who && (w.day || w.days) ? mk(list.duty, who, w, t.time) : null; });
    return each.every((x): x is Said => !!x) ? each : [];
  }
  // "Thu: Ana has the car, Tom cooks", "Ana has the car on Thursday", "Ana: car".
  const lead = new RegExp(String.raw`^(?:on\s+|every\s+)?(${DATE}|${DAYS})\s*[:–—-]\s*(.+)$`, 'i').exec(text);
  const base = lead ? when(lead[1]) : {};
  const out: Said[] = [];
  for (const part of (lead ? lead[2] : text).split(/\s*[;,]\s*(?=\p{Lu}|nobody|no one)/u)) {
    const t = clock(part);
    const w = when(t.rest);
    const rest = w.rest.replace(/^(\p{L}+(?:\s\p{L}+)?):\s*/u, '$1 ');
    let got: Said | null = null;
    // The longest run of words at its start that is only people.
    const tokens = rest.split(' ');
    for (let n = Math.min(6, tokens.length - 1); n > 0 && !got; n--) {
      const who = people(tokens.slice(0, n).join(' '), members);
      const does = tokens.slice(n).join(' ');
      const act = who && ACTS.find(([, a]) => a.test(does));
      if (act) got = mk(act[0], who, w.day || w.days ? w : base, t.time);
    }
    if (got) out.push(got);
  }
  return out;
}

const MONDAY = (iso: string): string => addDays(iso, -((dateOf(iso).getDay() + 6) % 7));
/** Every such line of a note. The calendar's hold until they are changed; another note's are for the week it was written
 *  in, unless it says every week. */
export function readDuties(text: string, { path, members, own, written, title = '' }: { path: string; members: readonly Member[]; own?: boolean; /** The day it was last changed. */ written: string; title?: string }): DutyLine[] {
  if (!/\bcar\b|cook|pick[- ]?up|school run|\bbins?\b|rubbish|recycling|dinner/i.test(text)) return [];
  const out: DutyLine[] = [];
  const always = own || /\b(?:rota|roster|every week|each week|usual|always)\b/i.test(title);
  const lines = text.split(/\r?\n/);
  let front = lines[0]?.trim() === '---';
  let code = false;
  let under: { duty?: DutyId; days?: string; always?: boolean } = {};
  lines.forEach((raw, line) => {
    if (front) { if (line && raw.trim() === '---') front = false; return; }
    if (/^\s*(?:```|~~~)/.test(raw)) { code = !code; return; }
    if (code || !raw.trim() || /^\s*\|/.test(raw)) return;
    const head = /^#{1,6}\s+(.+?)\s*#*$/.exec(raw);
    if (head) {
      const said = plainText(head[1]).trim();
      under = { duty: ACTS.find(([, , h]) => h.test(said))?.[0], days: new RegExp(`^${DAYS}$`, 'i').test(said) ? said : undefined, always: /\b(?:rota|roster|every week|each week|usual|always)\b/i.test(said) };
      return;
    }
    const words = raw.replace(/^\s*(?:[-*+]|\d{1,3}[.)])\s+(?:\[[^\]]\]\s+)?/, '');
    const every = always || under.always || /\b(?:every|each) (?:week|mon|tue|wed|thu|fri|sat|sun)|days\b/i.test(words);
    for (const s of dutiesOf(words, members, written, under)) {
      const week = every || s.day ? {} : { from: MONDAY(written), to: addDays(MONDAY(written), 6) };
      out.push({ ...s, ...week, path, line, ...(own && { own: true as const }) });
    }
  });
  return out;
}

export interface Doing { who: string[]; from: DutyLine[] }
/** Who has a duty on a day: what is said of that very day before what is so every week, one day of it before a run of
 *  them, and the calendar before any other note. */
export function whoDoes(lines: readonly DutyLine[], duty: DutyId, day: string): Doing {
  const weekday = dateOf(day).getDay();
  const of = lines.filter((l) => l.duty === duty && (l.day ? l.day === day : (!l.days || l.days.includes(weekday)) && (!l.from || (day >= l.from && day <= l.to!))));
  const rank = (l: DutyLine): number => (l.day ? (l.own ? 0 : 1) : l.from ? 2 : l.days ? (l.own ? 3 : 5) + (l.days.length > 1 ? 1 : 0) : 7);
  const best = Math.min(...of.map(rank));
  const from = of.filter((l) => rank(l) === best);
  return { who: [...new Set(from.flatMap((l) => l.who))], from };
}
/** "Ana has the car, Tom is cooking": a day's duties in a line. */
export const doesSay = (lines: readonly DutyLine[], day: string, only?: string): string =>
  DUTIES.flatMap((d) => { const { who } = whoDoes(lines, d.id, day); return who.length && (!only || who.includes(only)) ? [`${joinNames(who.map((w) => w.split(/\s+/)[0]))} ${d.does[who.length > 1 ? 1 : 0]}`] : []; }).join(', ');

/** The same for a narrow column: "Pick-up", "Jo". */
export const doesList = (lines: readonly DutyLine[], day: string, only?: string): [string, string][] =>
  DUTIES.flatMap((d): [string, string][] => { const { who } = whoDoes(lines, d.id, day); return who.length && (!only || who.includes(only)) ? [[d.name, joinNames(who.map(first))]] : []; });

export interface Clash { day: string; words: string; from: { path: string; line: number } | null }
const EVERYONE = /^(?:everyone|everybody|family|all|us)$/i;
const first = (name: string): string => name.split(/\s+/)[0];
const long = (day: string): string => dateOf(day).toLocaleDateString('en-AU', { weekday: 'long' });
const NEAR = 30;
const min = (hm: string): number => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
const said = (hm: string): string => { const m = min(hm); return `${Math.floor(m / 60) % 12 || 12}${m % 60 ? `:${String(m % 60).padStart(2, '0')}` : ''} ${m < 720 ? 'am' : 'pm'}`; };

/** What can't both be so in some days: the car with two people, somebody in two places, and a weekday nobody is down for
 *  what every other one has somebody for. */
export function clashes(cal: Calendar, members: readonly Member[], lines: readonly DutyLine[], days: readonly string[]): Clash[] {
  const out: Clash[] = [];
  const at = (l?: DutyLine) => (l ? { path: l.path, line: l.line } : null);
  for (const day of days) {
    const car = whoDoes(lines, 'car', day);
    // Two named in one line share it; two lines each giving it to somebody is what doesn't fit.
    if (car.who.length > 1 && car.from.length > 1) out.push({ day, words: `${long(day)}: ${joinNames(car.who.map(first))} ${car.who.length === 2 ? 'both' : 'all'} have the car.`, from: at(car.from.at(-1)) });
    const on = dayOf(cal, [...members], day).filter((h): h is Happening & { time: string } => !!h.time);
    const goes = (h: Happening, name: string) => h.who.some((w) => EVERYONE.test(w) || norm(w) === norm(name) || norm(w) === norm(first(name)));
    const pick = whoDoes(lines, 'pickup', day);
    for (const m of members) {
      const mine: { time: string; what: string; where: string; duty?: DutyLine }[] = on.filter((h) => goes(h, m.name)).map((h) => ({ time: h.time, what: briefly(plainText(h.what), 48) || 'something', where: h.where ?? '' }));
      const p = pick.from.find((l) => l.time && l.who.includes(m.name));
      if (p) mine.push({ time: p.time!, what: 'pick-up', where: '', duty: p });
      mine.sort((a, b) => a.time.localeCompare(b.time));
      for (let i = 1; i < mine.length; i++) {
        const [a, b] = [mine[i - 1], mine[i]];
        // The same thing written twice, or two things in one place, is no clash.
        if (min(b.time) - min(a.time) >= NEAR || norm(a.what) === norm(b.what) || (a.where && norm(a.where) === norm(b.where))) continue;
        out.push({ day, words: `${long(day)}: ${first(m.name)} has ${a.what} at ${said(a.time)} and ${b.what} at ${a.time === b.time ? 'the same time' : said(b.time)}.`, from: at(a.duty ?? b.duty) });
      }
    }
  }
  for (const id of ['pickup', 'cooking'] as const) {
    const week = days.filter((d) => id === 'cooking' || (dateOf(d).getDay() + 6) % 7 < 5);
    const bare = week.filter((d) => !whoDoes(lines, id, d).who.length);
    if (week.length >= 5 && bare.length === 1) out.push({ day: bare[0], words: `${long(bare[0])}: nobody is down for ${DUTY.get(id)!.of}.`, from: null });
  }
  return out.sort((a, b) => a.day.localeCompare(b.day));
}

// ── Changed by a press ──

const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dated = (day: string): string => { const d = dateOf(day); return `${WEEK[d.getDay()]} ${d.getDate()} ${d.toLocaleDateString('en-AU', { month: 'short' }).slice(0, 3)} ${d.getFullYear()}`; };
/** The line for it: "- Thu 31 Dec 2026: Ana has the car", or "- Every Thu: …". */
export function dutyLine({ duty, who, day, days, time }: Said): string {
  const d = DUTY.get(duty)!;
  const when = day ? dated(day) : days?.length === 7 ? 'Every day' : days?.length === 1 ? `Every ${WEEK[days[0]]}` : days?.length ? days.map((x) => WEEK[x]).join(', ') : 'Every day';
  return `- ${when}: ${who.length ? `${joinNames([...who])} ${d.does[who.length > 1 ? 1 : 0]}` : `nobody ${d.does[0]}`}${time ? ` at ${said(time)}` : ''}`;
}
/** The family calendar with who does it on one day, or on that day every week, said by one line; what other notes say of
 *  it is `others`. Every other line stays as it is. */
export function setDuty(text: string, members: readonly Member[], duty: DutyId, who: readonly string[], when: { day: string } | { weekday: number }, others: readonly DutyLine[] = [], today: string = isoOf(Date.now())): string {
  const day = 'day' in when ? when.day : null;
  const weekday = 'day' in when ? dateOf(when.day).getDay() : when.weekday;
  // Any day like it, with what is said of single days and single weeks left out.
  const like = day ?? addDays(today, (weekday - dateOf(today).getDay() + 7) % 7);
  const now = (from: string) => whoDoes([...readDuties(from, { path: '', members, own: true, written: today }), ...others].filter((l) => day || (!l.day && !l.from)), duty, like);
  const time = now(text).from.find((l) => l.time)?.time;
  const change = (add: string) => withSection(text, DUTY_SECTION, (body) => {
    const out = body.split('\n').flatMap((raw) => {
      const of = /^\s*(?:$|#|\|)/.test(raw) ? [] : dutiesOf(raw.replace(/^\s*(?:[-*+]|\d{1,3}[.)])\s+(?:\[[^\]]\]\s+)?/, ''), members, today);
      const mine = (s: Said) => s.duty === duty && (day ? s.day === day : !s.day && s.days?.length === 1 && s.days[0] === weekday);
      // What else its line says stays said.
      return of.some(mine) ? of.filter((s) => !mine(s)).map(dutyLine) : [raw];
    });
    return [out.join('\n').replace(/\s+$/, ''), add].filter(Boolean).join('\n');
  });
  const had = !!findSection(text, DUTY_SECTION);
  const bare = had ? change('') : text;
  const is = now(bare).who;
  // What is so already needs no line of its own.
  return is.length === who.length && who.every((w) => is.includes(w)) ? bare : change(dutyLine({ duty, who: [...who], ...(day ? { day } : { days: [weekday] }), ...(time && who.length && { time }) }));
}
