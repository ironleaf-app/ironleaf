// The day and the time in a line typed fast: "dentist 2:30 thurs", "gas bill due 5th", "mum's flight lands 6:40pm thurs
// 31st", "accounts wants it by end of jan". Looser than a task's own reader (src/shared/capture.ts), which this asks last:
// here a person sees the day beside their line and changes it with a press. Pure; tests/head.test.mjs.

import { parseDue } from '../capture';
import { addDays, isoDay, startOfDay } from '../days';

export interface When {
  due?: string;
  time?: string;
  /** Said as a last day: "by Friday", "due the 5th". */
  by?: boolean;
  /** The line without them, where they stood at one end of it or of a clause; else the line as it was. */
  rest: string;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const WEEK = '(mon(?:day)?|tue(?:s(?:day)?)?|wed(?:s|nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)';
const PART = '(?:\\s+(?:morning|arvo|afternoon|evening|night|lunchtime|am|pm)\\b)?';
const BY = '((?:by|before|due(?:\\s+(?:by|on|in|back))?|until|no\\s+later\\s+than)\\s+)?(?:(?:on|for|from|in)\\s+)?(?:the\\s+)?';
const LONG = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
/** Days everybody knows by a name. */
const NAMED: readonly [string, number, number][] = [
  ["new\\s+year['’]?s?\\s+eve|nye", 11, 31], ["new\\s+year['’]?s?(?:\\s+day)?", 0, 1], ['australia\\s+day', 0, 26], ["valentine['’]?s?(?:\\s+day)?", 1, 14], ['anzac\\s+day', 3, 25], ['halloween', 9, 31], ['(?:christmas|xmas)\\s+eve', 11, 24], ['boxing\\s+day', 11, 26], ['(?:christmas|xmas)(?:\\s+day)?(?!\\s+(?:party|lunch|dinner|drinks|cards?|tree|lights|presents?|do)\\b)', 11, 25],
];

interface Found {
  at: number;
  to: number;
  date: Date;
  by: boolean;
}

function daysIn(text: string, today: Date): Found[] {
  const base = startOfDay(today);
  const y = base.getFullYear();
  const out: Found[] = [];
  const scan = (pattern: string, make: (m: RegExpExecArray) => Date | null) => {
    const re = new RegExp(`(?<![\\p{L}\\p{N}'’])${BY}${pattern}(?![\\p{L}\\p{N}]|['’]s\\b)`, 'giu');
    for (let m = re.exec(text); m; m = re.exec(text)) {
      const date = make(m);
      if (date) out.push({ at: m.index, to: m.index + m[0].length, date, by: !!m[1] });
    }
  };
  const inMonth = (m: string, d: number): Date => {
    const i = MONTHS.indexOf(m.slice(0, 3).toLowerCase());
    const day = (year: number) => new Date(year, i, Math.min(d, new Date(year, i + 1, 0).getDate()));
    return day(y) < base ? day(y + 1) : day(y);
  };
  /** The next day of the month with this number, on this weekday when one is said with it. */
  const numbered = (n: number, week?: number): Date | null => {
    if (n < 1 || n > 31) return null;
    let first: Date | null = null;
    for (let k = 0; k < 3; k++) {
      const d = new Date(y, base.getMonth() + k, n);
      if (d.getDate() !== n || d < base) continue;
      first ??= d;
      if (week === undefined || d.getDay() === week) return d;
    }
    return first;
  };
  const weekday = (w: string) => LONG.indexOf(w.slice(0, 3).toLowerCase());

  scan(`${WEEK}(?:\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th))(?!\\s+(?:of\\s+)?${MONTH.replace('(', '(?:')})${PART}`, (m) => numbered(Number(m[3]), weekday(m[2])));
  scan(`(this\\s+(?:coming\\s+)?|next\\s+)?${WEEK}${PART}`, (m) => {
    const day = weekday(m[3]);
    const before = text.slice(0, m.index).trimEnd();
    // "Every Friday" is not one day; "I sat down", "in the sun", "got wed" are words.
    if (/\b(?:every|each|most|last)$/i.test(before) || /^(?:every|each|last)\b/i.test(m[0])) return null;
    if (/^(?:sat|sun|wed)$/i.test(m[3]) && (/\b(?:i|we|he|she|they|it|who|and|the|in|full|get|got|was|just|kid|kids)$/i.test(before) || /^\s*(?:down|on|in|at|with|next|there|through|safe|cream|room|hat)\b/i.test(text.slice(m.index + m[0].length)) || /\bthe\s+sun/i.test(m[0]))) return null;
    const ahead = (day - base.getDay() + 7) % 7;
    if (/^next/i.test(m[2] ?? '')) return addDays(addDays(base, 7 - ((base.getDay() + 6) % 7)), (day + 6) % 7);
    return addDays(base, ahead === 0 ? 7 : ahead);
  });
  scan(`(\\d{1,2})(?:st|nd|rd|th)(?=\\s*(?:$|[,.;:!?)]|\\d|(?:at|for|with|from|in|to|and|if|but|so|then|of\\s+next|instead|because|or|when|not|morning|arvo|afternoon|evening|night)\\b))`, (m) => {
    if (/\b(?:my|his|her|their|[\p{L}]+['’]s)\s*$/iu.test(text.slice(0, m.index))) return null;
    return numbered(Number(m[2]));
  });
  scan(`(early|mid|late|start\\s+of|beginning\\s+of|end\\s+of)[\\s-]+${MONTH}`, (m) => inMonth(m[3], /^early/i.test(m[2]) ? 7 : /^mid/i.test(m[2]) ? 15 : /^late/i.test(m[2]) ? 25 : /^end/i.test(m[2]) ? 31 : 1));
  // "By Feb", "due in March": its first day, so it is never too late.
  scan(`${MONTH}(?!\\s*\\d|\\s+(?:be|not|need|have|want)\\b)`, (m) => (m[1] && !/\d\s*(?:of\s+)?$/.test(text.slice(0, m.index)) ? inMonth(m[2], 1) : null));
  scan('(today|tonight|this\\s+(?:morning|arvo|afternoon|evening))', () => base);
  scan('(before|by)\\s+(?:the\\s+)?new\\s+(?:year|yr)\\b(?![\'’])', () => new Date(y, 11, 31));
  scan('(before|by)\\s+(?:the\\s+)?weekend', () => addDays(base, (5 - base.getDay() + 7) % 7));
  scan('((?:this|on\\s+the|over\\s+the|the)\\s+weekend)', () => (base.getDay() === 0 ? base : addDays(base, 6 - base.getDay())));
  for (const [words, month, day] of NAMED) scan(`(${words})`, () => new Date(new Date(y, month, day) < base ? y + 1 : y, month, day));
  // Whole dates ("14 Jan", "24/10"), "tomorrow", "in two weeks", "end of the week": a task's own reader.
  const own = parseDue(text, today);
  if (own) {
    const at = text.toLowerCase().indexOf(own.phrase.toLowerCase());
    const [yy, mm, dd] = own.iso.split('-').map(Number);
    if (at >= 0) out.push({ at, to: at + own.phrase.length, date: new Date(yy, mm - 1, dd), by: /^(?:by|before|due|until)\b/i.test(own.phrase) });
  }
  // "Thurs 31 Dec" is one day, not two: the date, which says more than its weekday, takes the weekday's words with it.
  for (const f of out) {
    const week = out.find((g) => g !== f && g.to < f.at && !text.slice(g.to, f.at).replace(/[\s,]+/g, '') && new RegExp(`${WEEK}$`, 'i').test(text.slice(g.at, g.to)));
    if (week) ((f.at = week.at), (f.by ||= week.by), (week.to = week.at));
  }
  // Of those that share words, the longest.
  return out.filter((f) => f.to > f.at).filter((f, i, out) => !out.some((g, j) => j !== i && g.at < f.to && f.at < g.to && (g.to - g.at > f.to - f.at || (g.to - g.at === f.to - f.at && j < i)))).sort((a, b) => a.at - b.at);
}

const NOT_AFTER = "(?!\\s*(?:%|x\\b|kg|km|m\\b|mm|cm|l\\b|ml|days?|weeks?|months?|years?|hours?|hrs?|mins?|minutes|people|of\\b|weeks|bags|boxes|times|\\$|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|st\\b|nd\\b|rd\\b|th\\b|\\/|:\\d|\\.\\d))";
const EVENING = /\b(?:dinner|drinks|party|movie|concert|gig|show|pub|tonight|evening|night|cinema|theatre)\b/i;

/** The time in it: "3pm", "2:30", "at 7", "thurs 7". `loose`: a bare number after a day or "at" is one too. */
function timeIn(text: string, loose: boolean): { at: number; to: number; time: string } | null {
  const said = (at: number, words: string, h: number, m: number, half?: string): { at: number; to: number; time: string } | null => {
    if (h > 23 || m > 59) return null;
    const lead = /^0/.test(words.replace(/^\D+/, ''));
    let hour = h;
    if (half) hour = (h % 12) + (/^p/i.test(half) ? 12 : 0);
    else if (h < 12 && !lead && !/\bin\s+the\s+morning\b|\bmorning\b/i.test(text) && (h < 7 || (h < 10 && EVENING.test(text)))) hour = h + 12;
    return { at, to: at + words.length, time: `${String(hour).padStart(2, '0')}:${String(m).padStart(2, '0')}` };
  };
  const lead = '(?:(?:at|from|by|@|around|about)\\s*)?';
  let m = new RegExp(`(?<![\\p{L}\\p{N}:./$])${lead}(\\d{1,2})(?:[:.](\\d{2}))?\\s*(a\\.?m\\.?|p\\.?m\\.?|[ap])(?![\\p{L}\\p{N}])`, 'iu').exec(text);
  if (m) return said(m.index, m[0], Number(m[1]), Number(m[2] ?? 0), m[3]);
  m = new RegExp(`(?<![\\p{L}\\p{N}:./$])${lead}(\\d{1,2}):(\\d{2})(?![\\p{L}\\p{N}:])`, 'iu').exec(text);
  if (m) return said(m.index, m[0], Number(m[1]), Number(m[2]));
  m = /(?<![\p{L}\p{N}])(?:(?:at|by|around)\s+)?(noon|midday|midnight)(?![\p{L}\p{N}])/iu.exec(text);
  if (m) return { at: m.index, to: m.index + m[0].length, time: /midnight/i.test(m[1]) ? '23:59' : '12:00' };
  if (!loose) return null;
  m = new RegExp(`(?<![\\p{L}\\p{N}:./$])(?:(?:at|@)\\s*|(?<=\\b${WEEK.replace('(', '(?:')}\\s))(\\d{1,2})(?![\\p{L}\\p{N}])${NOT_AFTER}`, 'iu').exec(text);
  return m && Number(m[1]) >= 1 && Number(m[1]) <= 12 ? said(m.index, m[0], Number(m[1]), 0) : null;
}

/** When a line says. `loose`: it is something to be at, so a bare hour is a time. */
export function whenIn(text: string, today: Date, loose = false): When {
  const clock = timeIn(text, loose);
  // The time's own words are blanked, so "14 Jan 6:45am" is not the sixth and places stay where they were.
  const bare = clock ? text.slice(0, clock.at) + ' '.repeat(clock.to - clock.at) + text.slice(clock.to) : text;
  const days = daysIn(bare, today);
  const day = days.find((d) => d.by) ?? days[0];
  // Its words are taken off only at one end of the line or of a clause: in the middle of a sentence they belong to it.
  const cuts = [clock, day && { at: day.at, to: day.to }].filter((c): c is { at: number; to: number; time: string } => !!c).sort((a, b) => b.at - a.at);
  let rest = text;
  for (const c of cuts) {
    const before = rest.slice(0, c.at).trimEnd();
    const after = rest.slice(c.to);
    if (!before || /[,;:–—-]$/.test(before) || /^\s*(?:$|[,;:.!?)–—-])/.test(after)) rest = `${before}${/^\s*[,;:.!?)]/.test(after) || !before ? after.trimStart() : ` ${after.trimStart()}`}`;
  }
  rest = rest.replace(/\s{2,}/g, ' ').replace(/\s+(?:on|at|by|for|due|before)(?:\s+the)?\s*$/i, '').replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/g, '').replace(/\s+([,.!?])/g, '$1').trim();
  return { ...(day ? { due: isoDay(day.date) } : {}), ...(clock ? { time: clock.time } : {}), ...(day?.by ? { by: true } : {}), rest: rest || text.trim() };
}
