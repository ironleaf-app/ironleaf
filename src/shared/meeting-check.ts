// What to look over once a meeting is written up: the names, days and amounts in its notes, each beside the words that
// were said and the moment they were said, the doubtful ones first. Worked out from the note and its transcript alone,
// so it reads the same whoever wrote the notes, with the AI on or off. Pure: no files, no window.

import { isIsoDay } from './hub';
import { isoDay as isoOf, readDay } from './days';
import { numbersSaid, partsSaid, saysDay, telling, type HeardLine, type Said } from './meeting-job';
import { dueWords, matchPerson, nameSaid, transcriptSupport, type TranscriptSupport } from './meeting-notes';
import { withoutTranscript } from './meeting-words';
import { plainText } from './plain-text';

export type CheckKind = 'name' | 'day' | 'amount';

/** One name, day or amount in a meeting's notes. */
export interface Check {
  id: string;
  kind: CheckKind;
  /** As the note writes it: "$1,800", "24 Oct 2026", "Friday". */
  value: string;
  /** Every way the notes write it: "13 Jan" and "13 January" are one day. */
  forms: string[];
  /** The day it is, when it is one (YYYY-MM-DD). */
  iso?: string;
  /** The first line it stands in, as it reads. */
  line: string;
  /** How many lines it stands in. */
  places: number;
  /** Why it wants a look; null when it was heard as it is written. */
  doubt: string | null;
  /** Something worth knowing about one that was heard: "Worked out from Friday". */
  aside?: string;
  said: Said | null;
}

const MONTH = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
const WEEKDAY = '(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)';
const SHORT_DAY = '(?:Mon|Tues?|Wed|Thu(?:rs)?|Fri|Sat|Sun)';
const DAY = new RegExp(
  [
    '\\b\\d{4}-\\d{2}-\\d{2}\\b',
    `\\b(?:(?:${WEEKDAY}|${SHORT_DAY}),? )?(?:the )?\\d{1,2}(?:st|nd|rd|th)?(?: of)? ${MONTH}\\b(?:,? \\d{4}\\b)?`,
    `\\b(?:(?:${WEEKDAY}),? )?the \\d{1,2}(?:st|nd|rd|th)\\b`,
    `\\b(?:next |this )?${WEEKDAY}\\b(?![’']s)`,
  ].join('|'),
  'g',
);
const SCALED = '(?:\\s?(?:k|m|bn)\\b|\\s(?:hundred|thousand|million|billion)\\b)?';
const FIGURE = '\\d+(?:,\\d{3})*(?:\\.\\d+)?';
const AMOUNT = new RegExp(
  [
    `(?:\\b[A-Z]{1,3})?[$€£¥]\\s?${FIGURE}${SCALED}`,
    `\\b${FIGURE}\\s?(?:%|per cent\\b|percent\\b)`,
    `\\b${FIGURE}${SCALED}(?:\\s(?:dollars|cents|pounds|euros)\\b)?`,
  ].join('|'),
  'g',
);
const SCALE: Record<string, number> = { hundred: 100, k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, bn: 1e9, billion: 1e9 };

/** The figure an amount stands for: "$1.2k" is 1200. */
export function figureIn(amount: string): number | null {
  const m = /(\d+(?:,\d{3})*(?:\.\d+)?)\s?([a-z]+)?/i.exec(amount);
  return m ? Math.round(Number(m[1].replace(/,/g, '')) * (SCALE[(m[2] ?? '').toLowerCase()] ?? 1) * 1e4) / 1e4 : null;
}

/** Every figure in what was said, in digits or in words. */
function figuresSaid(text: string): Set<number> {
  const out = new Set<number>([...numbersSaid(text)].map(Number));
  for (const m of text.matchAll(new RegExp(`${FIGURE}${SCALED}`, 'gi'))) {
    const n = figureIn(m[0]);
    if (n !== null) out.add(n);
  }
  for (const n of partsSaid(text)) out.add(n);
  return out;
}

const TEENS = ['thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TIES = ['thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
/** The figure that sounds like this one: fifteen and fifty, fourteen thousand and forty thousand. */
export function soundsLike(n: number): { n: number; words: string } | null {
  for (const by of [1, 1e3, 1e6]) {
    const v = n / by;
    const teen = v - 13;
    if (Number.isInteger(teen) && teen >= 0 && teen < 7) return { n: (teen + 3) * 10 * by, words: `${TEENS[teen]} and ${TIES[teen]}` };
    const ty = v / 10 - 3;
    if (Number.isInteger(ty) && ty >= 0 && ty < 7) return { n: (ty + 13) * by, words: `${TEENS[ty]} and ${TIES[ty]}` };
  }
  return null;
}

/** A line of the notes with what isn't its words taken out: its marks, links' brackets, a reminder's clock. */
const wordsOf = (raw: string): string => plainText(raw.replace(/<!--.*?-->/g, ' ').replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?/, '').replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, '$1').replace(/\[\[([^\]|#]*)[^\]]*\]\]/g, (_, to: string) => to.split('/').at(-1)!).replace(/⏰/g, '')).replace(/([.!?])\s+[—·]\s+/g, '$1 ').replace(/\s+[—·]\s+/g, ', ').replace(/\s+/g, ' ').trim();

/** The notes' own lines: no fields at the top, no transcript, no headings, nothing the person was only told. */
function written(text: string): string[] {
  const body = withoutTranscript(text.replace(/^---\n[\s\S]*?\n---(?:\n|$)/, ''));
  return body.split('\n').filter((l) => l.trim() && !/^\s*(?:#|>|\||!\[|```|<|---)/.test(l));
}

const overlap = (about: readonly string[], heard: string): number => {
  const has = new Set(telling(heard));
  return about.filter((w) => has.has(w)).length;
};

/** The line said that a line of the notes most likely came from, of those that say the value. */
function moment(line: string, heard: readonly HeardLine[], says: (text: string) => boolean): { said: Said; close: number } | null {
  const about = [...new Set(telling(line))].filter((w) => !/^\d/.test(w));
  let best: { i: number; close: number } | null = null;
  for (const [i, h] of heard.entries()) {
    if (!says(h.text)) continue;
    const near = [-2, -1, 0, 1, 2].map((d) => heard[i + d]).filter((x) => x?.part === h.part).map((x) => x.text).join(' ');
    const close = overlap(about, h.text) * 2 + overlap(about, near);
    if (!best || close > best.close) best = { i, close };
  }
  if (!best) return null;
  const h = heard[best.i];
  return { said: { quote: saying(h.text, says), at: h.at, part: h.part }, close: best.close };
}

const sentences = (text: string): string[] => (text.replace(/\s+/g, ' ').trim().match(/[^.!?]+(?:[.!?](?=\S)[^.!?]*)*[.!?]*\s*/g) ?? []).map((s) => s.trim()).filter(Boolean);

/** The sentence that says it, with the one before when it is short. */
function saying(text: string, says: (text: string) => boolean): string {
  const all = sentences(text);
  const i = all.findIndex(says);
  if (i < 0) return text.trim().slice(0, 220);
  return (all[i].length < 40 && i > 0 ? `${all[i - 1]} ${all[i]}` : all[i]).slice(0, 260);
}

const NOT_AMOUNTS = new RegExp(`^\\s?(?:am|pm|a\\.m|p\\.m|o[’']clock|st|nd|rd|th|of ${MONTH}|${MONTH})\\b`, 'i');
const LOOSE = new RegExp(`\\b(?:tomorrow|today|next week|this week|end of (?:the )?(?:week|month)|${WEEKDAY})\\b`, 'i');

const DAYS_NEAR = 14 * 86_400_000;
/** Whether some words say a day: itself, or a weekday, "tomorrow" or "the 17th" that comes to it. */
function saysThis(t: string, value: string, iso: string, meeting: string): boolean {
  if (saysDay(t, iso, null, meeting)) return true;
  const there = transcriptSupport([{ at: 0, text: t }]);
  if (!new RegExp(MONTH).test(value) && /\d/.test(value) && !isIsoDay(value)) return there.days.has(String(Number(iso.slice(8))));
  const off = new Date(`${iso}T12:00:00`).getTime() - new Date(`${meeting}T12:00:00`).getTime();
  if (off === 86_400_000 && there.lowers.has('tomorrow')) return true;
  return off >= 0 && off <= DAYS_NEAR && !!there.weekdays?.has(inFull(iso).toLowerCase());
}

function daysIn(line: string, meeting: string): { value: string; iso: string | null }[] {
  const from = isIsoDay(meeting) ? new Date(`${meeting}T12:00:00`) : new Date();
  return [...line.matchAll(DAY)].map((m) => {
    const value = m[0];
    if (/^\d{4}-/.test(value)) return { value, iso: value };
    // The date says which day it is, whatever weekday was written beside it.
    const day = readDay((/\d.*[A-Z]/.test(value) ? value.replace(/^\p{L}+,? (?=\d|the )/u, '') : value).replace(/^(?:next|this) /i, '').replace(/(^|\b\p{L}+,? )the (?=\d)/u, '$1').replace(/ of /, ' '), from);
    return { value, iso: day ? isoOf(day) : null };
  });
}

function amountsIn(line: string): string[] {
  const bare = line.replace(DAY, (d) => ' '.repeat(d.length)).replace(/\b\d{1,2}[:.]\d{2}\s?(?:am|pm)?\b/gi, (t) => ' '.repeat(t.length));
  return [...bare.matchAll(AMOUNT)].flatMap((m) => {
    const value = m[0].trim();
    const after = bare.slice(m.index + m[0].length);
    const before = bare.slice(0, m.index);
    const plain = /^\d+$/.test(value);
    // Not amounts: a clock's hour, a year, a number that is part of a name ("Phase 2", "Level 4", "V2", "M365").
    if (NOT_AMOUNTS.test(after) || (plain && /^(?:19|20)\d\d$/.test(value)) || /[\p{L}\p{N}/-]$/u.test(before) || /^[-/]?\p{L}/u.test(after)) return [];
    if (/(?:^|\s)(?:speaker|voice|person|version|phase|part|step|page|item)\s$/iu.test(before)) return [];
    if (plain && /(?:^|\s)(?:\p{Lu}[\p{L}]*|number|no|unit|level|phase|part|version|room|step|page|item|week|stage|at|by|from|to|until|before|after)\.?\s$/u.test(before) && !/^\s\p{Ll}/u.test(after)) return [];
    return [value];
  });
}

/** Names the notes use that nobody said, or that are new here and were only heard: each with why. */
function namesIn(line: string, o: CheckFacts, support: TranscriptSupport): { value: string; doubt: string | null; aside?: string }[] {
  const at = [...o.there, ...(o.me ? [o.me] : [])];
  return [...line.matchAll(/(?<![\p{L}\p{N}])\p{Lu}[\p{L}’'-]*\p{Ll}[\p{L}’'-]*(?: (?:(?:van|der|de|von|la|di|al|bin|Ní|Mac) )*\p{Lu}[\p{L}’'-]*\p{Ll}[\p{L}’'-]*)*/gu)].flatMap((m) => {
    const value = m[0].replace(/[’']s$/, '');
    // Only somebody the notes know, and who was not at the meeting: the rest are places, brands and starts of sentences.
    const who = matchPerson(value, o.people);
    if (!who || matchPerson(value, at) || nameSaid(value, support)) return [];
    return [{ value, doubt: 'Nobody says this name in the recording.' }];
  });
}

export interface CheckFacts {
  /** The meeting's day (YYYY-MM-DD), or '' when it has none. */
  date: string;
  /** What the note is called: a day or a number in its name isn't something it says. */
  title?: string;
  /** Who was there: its own list, and the voices that have names. */
  there: readonly string[];
  /** Everyone the person keeps a note on. */
  people: readonly string[];
  me?: string | null;
}

const MOST = 40;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const inFull = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-AU', { weekday: 'long' });

/** The names, days and amounts in a meeting's notes, the doubtful ones first, else in the order they are written. */
export function checksIn(text: string, heard: readonly HeardLine[], o: CheckFacts): Check[] {
  if (!heard.length) return [];
  const support = transcriptSupport(heard.map((h) => ({ at: h.at ?? 0, text: h.text })));
  const figures = heard.map((h) => figuresSaid(h.text));
  // "Forty-two and a half thousand, not thirty": the thousands are said once for both.
  const has = (n: number) => (t: string) => figuresSaid(t).has(n) || (n >= 1000 && n % 1000 === 0 && /\b(?:thousand|grand|\d+k)\b/i.test(t) && figuresSaid(t).has(n / 1000));
  const found = new Map<string, Check & { close: number }>();
  const add = (kind: CheckKind, key: string, value: string, line: string, more: () => Omit<Check, 'id' | 'kind' | 'value' | 'forms' | 'line' | 'places'> & { close?: number }) => {
    const id = `${kind}:${key}`;
    const had = found.get(id);
    if (!had) return void found.set(id, { close: 0, ...more(), id, kind, value, forms: [value], line, places: 1 });
    if (had.line !== line) had.places++;
    if (!had.forms.includes(value)) had.forms.push(value);
    // The line that says most about it is the one to show, with the moment that fits it best.
    const now = more();
    if ((now.close ?? 0) > had.close) Object.assign(had, now, { line, value });
  };
  for (const line of written(text).flatMap((raw) => sentences(wordsOf(raw)))) {
    // Its own name isn't something it says.
    const own = o.title && o.title.length > 2 ? line.split(o.title).join(' '.repeat(o.title.length)) : line;
    for (const { value, iso } of daysIn(own, o.date)) {
      // The meeting's own day, by its date or by name ("the Thursday catch-up").
      if (iso && (iso === o.date || (new RegExp(`^${WEEKDAY}$`).test(value) && value === inFull(o.date || iso) && !support.weekdays?.has(value.toLowerCase())))) continue;
      add('day', iso ?? value.toLowerCase(), value, line, () => {
        const at = iso && o.date ? moment(line, heard, (t) => saysThis(t, value, iso, o.date)) : moment(line, heard, (t) => t.toLowerCase().includes(value.toLowerCase()));
        const named = new RegExp(`^${WEEKDAY}|^${SHORT_DAY}\\b`).exec(value)?.[0];
        if (iso && named && /\d/.test(value) && !inFull(iso).startsWith(named.slice(0, 3))) return { iso, doubt: `The ${Number(iso.slice(8))}${['th', 'st', 'nd', 'rd'][/1[123]$/.test(iso) ? 0 : Math.min(Number(iso.slice(9)), 4) % 4]} is a ${inFull(iso)}.`, said: at?.said ?? null, close: at?.close };
        if (!at) return { ...(iso ? { iso } : {}), doubt: 'Nobody says this day in the recording.', said: null };
        const heardOf = transcriptSupport([{ at: 0, text: at.said.quote }]);
        const loose = iso && /\d/.test(value) && !heardOf.numbers.has(String(Number(iso.slice(8)))) ? LOOSE.exec(at.said.quote)?.[0] : null;
        const twin = iso ? soundsLike(Number(iso.slice(8))) : null;
        const other = twin && twin.n <= 31 && heardOf.days.has(String(twin.n));
        return { ...(iso ? { iso } : {}), doubt: other ? `${cap(twin!.words)} are both said there.` : null, ...(loose ? { aside: `Worked out from “${loose}”` } : {}), said: at.said, close: at.close };
      });
    }
    for (const value of amountsIn(own)) {
      const n = figureIn(value);
      if (n === null || (n < 3 && !/[$€£¥%]/.test(value))) continue;
      add('amount', `${/%|per ?cent/i.test(value) ? '%' : /[$€£¥]|dollars/.test(value) ? '$' : ''}${n}`, value, line, () => {
        const at = moment(line, heard, has(n));
        const twin = soundsLike(n);
        if (!at) {
          const heardTwin = twin && moment(line, heard, has(twin.n));
          if (heardTwin) return { doubt: `Heard as ${twin!.n.toLocaleString('en-AU')}. ${cap(twin!.words)} sound alike.`, said: heardTwin.said, close: heardTwin.close };
          return { doubt: 'Nobody says this figure in the recording.', said: null };
        }
        const both = twin && figures.some((f) => f.has(twin.n));
        const doubt = both ? `${twin!.n.toLocaleString('en-AU')} is said as well, and ${twin!.words} sound alike.`
          : at.close === 0 && telling(line).length > 3 ? 'Said, but maybe about something else.' : null;
        return { doubt, ...(twin && !both && !doubt ? { aside: `${cap(twin.words)} sound alike` } : {}), said: at.said, close: at.close };
      });
    }
    for (const { value, doubt } of namesIn(own, o, support)) add('name', value.toLowerCase(), value, line, () => ({ doubt, said: null }));
  }
  const all = [...found.values()].map(({ close: _, ...c }): Check => c);
  return [...all.filter((c) => c.doubt), ...all.filter((c) => !c.doubt)].slice(0, MOST);
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A day written the way another was: "24 Oct 2026" to "31 Oct 2026", "Friday" to "Monday", "the 4th" to "the 11th". */
export function dayLike(was: string, iso: string): string {
  const day = new Date(`${iso}T12:00:00`);
  const n = Number(iso.slice(8));
  if (isIsoDay(was)) return iso;
  const said = (o: Intl.DateTimeFormatOptions) => day.toLocaleDateString('en-AU', o);
  const nth = `${n}${/1[123]$/.test(String(n)) ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
  if (new RegExp(`^(?:next |this )?${WEEKDAY}$`).test(was)) return said({ weekday: 'long' });
  const month = new RegExp(MONTH).exec(was)?.[0];
  const weekday = new RegExp(`^(?:${WEEKDAY}|${SHORT_DAY})`).exec(was)?.[0];
  const front = weekday ? `${said({ weekday: weekday.length > 5 ? 'long' : 'short' })} ` : '';
  if (!month) return `${front}the ${nth}`;
  if (/^\d{1,2} [A-Z][a-z]{2} \d{4}$/.test(was)) return dueWords(iso);
  const year = / \d{4}$/.test(was) || iso.slice(0, 4) !== String(new Date().getFullYear()) ? ` ${iso.slice(0, 4)}` : '';
  return `${front}${/\d(?:st|nd|rd|th)/.test(was) ? nth : n}${/ of /.test(was) ? ' of' : ''} ${said({ month: month.length > 4 || /^(?:May|June|July)$/.test(month) ? 'long' : 'short' })}${year}`;
}

/** One name, day or amount put right wherever the notes say it, however it is written there. What was said is never
 *  touched. `to`: the words for it, or its new day (YYYY-MM-DD) for a day. */
export function putRight(text: string, c: Pick<Check, 'kind' | 'forms'>, to: string): { text: string; count: number } {
  // Only the notes' own lines: the transcript under them says what was said.
  const mine = new Set(withoutTranscript(text).split('\n'));
  let count = 0;
  const forms = c.forms.toSorted((a, b) => b.length - a.length);
  const mark = new RegExp(`(?<![\\p{L}\\p{N}.,$€£¥])(?:${forms.map(esc).join('|')})(?![\\p{L}\\p{N}%]|[.,]\\d)`, 'gu');
  const next = text.split('\n').map((l) => (!mine.has(l) || /^\s*>\s*\*\*\d/.test(l) ? l : l.replace(mark, (was) => (count++, c.kind === 'day' ? dayLike(was, to) : to)))).join('\n');
  return { text: next, count };
}
