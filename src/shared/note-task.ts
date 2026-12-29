// A task line in a note, read for the editor (8.0 section E, 29 Oct 2026): its owner and its day, as chips beside
// the words while writing. The line itself stays the one plain way the rest of Ironleaf reads (src/shared/tasks.ts,
// src/shared/hub.ts, src/shared/project-file.ts): "- [ ] What — Owner · by 24 Oct", or the canonical "📅 2026-10-24"
// the Tasks page writes. A day typed in plain words ("fri", "next tue", "13 nov") is read here and, once the cursor
// leaves the line, written as that canonical day (see plainDateRewrite), so it never slides to next week. Pure, so
// the tests check it without a window.

import { MARK } from './step-marks';
import { DAY_PHRASE, PART_OF_DAY_RE, isoDay, looseDayWords, readDay } from './days';
import { TASK_LINE } from './markdown';
import { isoOf, midDay, plainDay, timeOfDay } from './hub';
import { minutesWords, readMinutes, readTaskRepeat, repeatBadge } from './task-plan';
import { shortTime } from './task-said';
import { parseTaskLine } from './tasks';
import { taskTail } from './task-tail';
const WEEKDAY = '(?:mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)';
const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
/** A day in plain words at the end of a task line (the whole phrase, for reading and for writing it canonically).
 *  A weekday with its numbered day comes first, whole ("Thursday the 19th"), so the weekday alone is never
 *  taken with the numbered day left dangling (6 Nov 2026, HOLD 5). */
const PLAIN_AT_END = new RegExp(
  `${WEEKDAY},?\\s+(?:the\\s+)?\\d{1,2}(?:st|nd|rd|th)(?:\\s+(?:of\\s+)?${MONTH}(?:,?\\s+\\d{4})?)?|(?:next\\s+|this\\s+)?${WEEKDAY}|\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}(?:,?\\s+\\d{4})?|${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?|tomorrow|today|tonight|in\\s+\\d+\\s+(?:days?|weeks?)`,
  'i',
);
const LEAD_IN = '(?:(?:by|before|due(?:\\s+on|\\s+by)?|until|on|this|for)\\s+)?';
const DAY_PHRASE_AT_END = new RegExp(`(?:^|[\\s,·(]+)${LEAD_IN}(${PLAIN_AT_END.source}),?\\s*$`, 'i');
const DAY_PHRASE_AT_START = new RegExp(`^\\s*,?\\s*${LEAD_IN}(${PLAIN_AT_END.source})(?![\\w/'’-])`, 'i');
/** The day some words name, when they name a known one. */
function whichDay(words: string, ref: Date): string | null {
  const day = looseDayWords(words, ref) ? null : readDay(words, ref);
  return day ? isoDay(day) : null;
}
const CANONICAL_DUE = /(?:📅|🗓️?)\s*\d{4}-\d{2}-\d{2}|\[due::?\s*\d{4}-\d{2}-\d{2}\]?|due::?\s*\d{4}-\d{2}-\d{2}|@due\(\s*\d{4}-\d{2}-\d{2}\s*\)?/i;

const stripLink = (s: string) =>
  s
    .replace(/!?\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g, (_m, target: string, alias?: string) => (alias ?? target.split('/').pop() ?? target).trim())
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, (_m, words: string) => words)
    .replace(/^@/, '')
    .trim();

/** A time of day beside a day: "at 3pm", "3:30 pm", "15:00", "noon", and "at 3" when it stands right by the day. */
const CLOCK = /(?:\s+(?:at|@)\s*|\s+|^)(\d{1,2}(?:[:.]\d{2})?\s?[ap]\.?m\.?|\d{1,2}:\d{2}|noon|midday)(?![\w:])|\s+at\s+(\d{1,2})(?![\w:.%/-]*\d)(?![\w%:])/gi;
const PART_AT_END = /\s+(?:in\s+the\s+)?(?:morning|afternoon|evening|night|arvo)\s*$/i;

/** A day said with its time, anywhere in the words ("Ring the plumber tomorrow at 3pm about the tap"): with a time it is
 *  plainly a day, so it needn't end the line as a day by itself does. Null when there is none (9.0). */
export function timedDay(text: string, ref: Date = new Date()): { due: string; time: string; from: number; to: number } | null {
  for (const m of text.matchAll(CLOCK)) {
    let time: string | null;
    if (m[2]) {
      // "At 3" is the afternoon and "at 9" the morning, as anybody arranging a day means them.
      const h = Number(m[2]);
      time = h >= 1 && h <= 12 ? `${String(h < 7 ? h + 12 : h).padStart(2, '0')}:00` : null;
    } else time = /noon|midday/i.test(m[1]) ? '12:00' : timeOfDay(m[1].replace('.', /\d\.\d/.test(m[1]) ? ':' : '.'));
    if (!time) continue;
    const end = m.index + m[0].length;
    const before = text.slice(0, m.index).replace(PART_AT_END, '');
    const was = DAY_PHRASE_AT_END.exec(before);
    if (was) {
      const lead = /^[\s,·(]*/.exec(was[0])![0].length;
      const day = whichDay(was[1], ref);
      if (day) return { due: day, time, from: was.index + lead, to: end + (/^\)/.test(text.slice(end)) ? 1 : 0) };
    }
    const next = DAY_PHRASE_AT_START.exec(text.slice(end));
    if (next) {
      const day = whichDay(next[1], ref);
      if (day) return { due: day, time, from: m.index + /^\s*/.exec(m[0])![0].length, to: end + next[0].length };
    }
  }
  return null;
}

export interface TaskChips {
  done: boolean;
  /** The words of the task, without its owner tail or its day. */
  words: string;
  /** Who has it, as shown (links read as their name); every owner chips, the note owner included (p16). */
  owner: string | null;
  /** The owner as written, and where it sits in the line ([from, to) in the line). */
  ownerRaw: string | null;
  ownerSpan: [number, number] | null;
  /** Its day, YYYY-MM-DD, however it was written. */
  due: string | null;
  /** The time said with it, HH:MM. */
  time?: string;
  /** The day's words as a chip shows them ("Today", "Tomorrow", "Fri 13 Nov"). */
  dueWords: string | null;
  /** Where the day is written in the line ([from, to) in the line), lead word ("by") included. */
  dueSpan: [number, number] | null;
  /** The day was typed in plain words (not the canonical 📅 day). */
  plain: boolean;
  /** Separators the chips replace (the tail's dash, the dots between chips): hidden where chips show, so no
   *  stray "–" or "·" sits beside them. Only separators and spaces, never prose ([from, to) in the line). */
  hideSpans: [number, number][];
}

export interface TaskMark {
  /** Where it is written in the line, the space before it included. */
  at: number;
  end: number;
  /** What it says, or '' for one that is only a machine's (a task's own id). */
  words: string;
}
const SAYS: Record<string, string> = { '✅': 'done', '❌': 'dropped', '➕': 'added', '⏳': 'planned', '🛫': 'starts', '🔺': 'most pressing', '⏫': 'pressing', '🔼': 'in between', '🔽': 'can wait', '⏬': 'can wait' };

/** The other marks on a task's line, in words: when it was done, when it starts, that it repeats, how pressing it is. The
 *  day it is for has its own chip, and what it waits on is said at the line's end. */
export function taskMarks(line: string, ref: Date = new Date()): TaskMark[] {
  const head = TASK_LINE.exec(line);
  if (!head || line.includes('⏰')) return [];
  const from = head[1].length + head[2].length + head[3].length;
  return marksIn(line.slice(from), ref).map((m) => ({ ...m, at: from + m.at, end: from + m.end }));
}
/** The same, of a task's words alone. */
export function marksIn(text: string, ref: Date = new Date()): TaskMark[] {
  const today = isoOf(ref);
  return [...text.matchAll(MARK)].map((m) => {
    const raw = m[0].trimEnd();
    const took = m[4] ?? m[5];
    const long = took === undefined ? null : readMinutes(took, Infinity);
    const words = took !== undefined ? (long === null ? '' : m[4] ? `takes ${minutesWords(long)}` : `${minutesWords(long)} spent`) : m[1] ? `${SAYS[m[1]]} ${midDay(plainDay(m[2], today))}` : m[3] ? SAYS[m[3]] : /^\s*🔁/u.test(raw) ? ((r) => (r ? repeatBadge(r).toLowerCase().replace(/\b(sun|mon|tue|wed|thu|fri|sat)\b/g, (d) => d[0].toUpperCase() + d.slice(1)) : 'repeats'))(readTaskRepeat(raw)) : '';
    return { at: m.index, end: m.index + raw.length, words };
  });
}

/** A due day's tone, the one colour rule for Live chips and Reading spans (10.0 third round F9): done dims
 *  however late, a past day reads red, today reads as today, anything else is quiet. */
export function dueChipTone(due: string, todayIso: string, done: boolean): 'today' | 'overdue' | 'done' | '' {
  if (done) return 'done';
  if (due < todayIso) return 'overdue';
  if (due === todayIso) return 'today';
  return '';
}

/** "Today", "Tomorrow", "Yesterday", else "Fri 13 Nov" (with the year when it is not this one). */
export function dueChipWords(iso: string, ref: Date = new Date()): string {
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  const today = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
  const days = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - today.getTime()) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()];
  const mo = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()];
  return `${wd} ${d.getDate()} ${mo}${d.getFullYear() !== ref.getFullYear() ? ` ${d.getFullYear()}` : ''}`;
}


/**
 * A task line's owner and day, with where each is written., the format project files and meetings write, read by
 * today.ts and project-hub.ts); the day is the canonical 📅 day, a "by/due" day, or a plain-words day at the
 * line's end. A reminder line (⏰) is left to the reminders.
 */
export function taskChips(line: string, ref: Date = new Date(), ownNames: readonly string[] = []): TaskChips | null {
  const parsed = parseTaskLine(line, ref);
  if (!parsed || parsed.reminder) return null;
  const head = TASK_LINE.exec(line);
  if (!head) return null;
  const textAt = head[1].length + head[2].length + head[3].length;
  const text = head[4];

  let ownerRaw: string | null = null;
  let ownerSpan: [number, number] | null = null;
  // The tail after the dash: "— Who · by when" segments, in order (src/shared/project-file.ts reads the same way). A
  // plain hyphen counts only with a middot ("x - Sam · by fri"; Nov 2026 audit): "Buy milk - dark" is prose, not a who.
  const tail = taskTail(text);
  const hyphen = !tail ? /\s+-\s+(.+)$/.exec(text) : null;
  const match = tail ?? (hyphen?.[1]?.includes('·') ? hyphen : null);
  const body = match?.[1] ?? null;
  if (body && match) {
    let at = match.index + match[0].length - body.length;
    const parts = body.split(/\s+·\s+/);
    const seps = [...body.matchAll(/\s+·\s+/g)];
    parts.forEach((part, i) => {
      const trimmed = part.replace(CANONICAL_DUE, '').trim();
      const start = at + part.indexOf(trimmed);
      if (trimmed && !/^(?:by|due|before|on)\b/i.test(trimmed) && !readDay(trimmed, ref) && !timedDay(trimmed, ref)) {
        if (!ownerRaw) {
          ownerRaw = trimmed;
          ownerSpan = [textAt + start, textAt + start + trimmed.length];
        }
      }
      // Past the separator's own width (Nov 2026 audit): "  ·  " is five characters, not three.
      at += part.length + (seps[i]?.[0].length ?? 0);
    });
  }

  let due: string | null = parsed.due;
  let dueSpan: [number, number] | null = null;
  let plain = false;
  const canonical = CANONICAL_DUE.exec(text);
  // The time written straight after its day belongs to it: "Today at 1 pm", never a chip and then "13:00".
  let clock = '';
  let at: string | undefined;
  const spoken = canonical || parsed.done ? null : timedDay(text, ref);
  // A time told in passing, "(it failed, 28 Dec 07:54)", is not the day the task is due, and Tasks doesn't take it for one.
  const timed = spoken && !parsed.due && text.slice(0, spoken.from).lastIndexOf('(') > text.slice(0, spoken.from).lastIndexOf(')') ? null : spoken;
  if (canonical && due) {
    const after = canonical.index + canonical[0].length;
    const time = parsed.time ? /^\s+\d{1,2}:\d{2}(?=\s|$)/.exec(text.slice(after)) : null;
    if (time) clock = ` at ${shortTime(new Date(`${due}T${parsed.time}`))}`;
    dueSpan = [textAt + canonical.index, textAt + after + (time?.[0].length ?? 0)];
  } else if (timed) {
    due = timed.due;
    plain = true;
    at = timed.time;
    clock = ` at ${shortTime(new Date(`${due}T${at}`))}`;
    // The weekday before it is part of the day: "Thu 7 Jan" is one chip, never "Thu" and then a chip that says it again.
    const weekday = /\b(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+$/i.exec(text.slice(0, timed.from));
    dueSpan = [textAt + (weekday?.index ?? timed.from), textAt + timed.to];
  } else {
    // A "by …" day, or a plain-words day standing at the end. When tasks.ts already read the due, the span
    // must read that same day (p16): the first phrase in the words ("failed on Friday") is not the due when
    // the tail names one ("due 2026-11-05"), so a later phrase that reads the due wins over the first.
    const isLead = (s: string) => /^(?:,\s*|\s+)?\(?\s*(?:by|before|due(?:\s+on|\s+by)?|no\s+later\s+than|until|on)\b/i.test(s);
    const isoOfMatch = (m: RegExpExecArray): string | null => {
      const day = readDay((m[1] ?? m[2] ?? m[3] ?? m[0]).trim().replace(/^\(/, ''), ref);
      return day ? isoDay(day) : null;
    };
    let phrased = DAY_PHRASE.exec(text);
    if (phrased && parsed.due && isLead(phrased[0])) {
      const firstIso = isoOfMatch(phrased);
      if (firstIso && firstIso !== parsed.due) {
        const g = new RegExp(DAY_PHRASE.source, `${DAY_PHRASE.flags}g`);
        let gm: RegExpExecArray | null;
        while ((gm = g.exec(text)) !== null) {
          if (gm[0].length === 0) { g.lastIndex++; continue; }
          if (isLead(gm[0]) && isoOfMatch(gm) === parsed.due) { phrased = gm; break; }
          if (g.lastIndex > text.length + 1) break;
        }
      }
    }
    const endMatch = phrased && isLead(phrased[0]) ? phrased : null;
    const bare = endMatch ? null : new RegExp(`[\\s,·(]+(${PLAIN_AT_END.source})[.!]?\\s*$`, 'i').exec(text);
    const m = endMatch ?? bare;
    if (m) {
      const phrase = (m[1] ?? m[2] ?? m[3] ?? m[0]).trim();
      const day = readDay(phrase.replace(/^\(/, ''), ref);
      // Loose words stay words, never a chip (6 Nov 2026, e2, as the minutes and the PDF keep it): a
      // span or a bare weekday on its own weekday names no known day, and a part of a day straight
      // after a figureless day ("by Thursday morning") makes the whole phrase loose, never half read.
      const partAfter = PART_OF_DAY_RE.test(text.slice(m.index + m[0].length));
      // A ticked line's "Thursday" was a Thursday that has been: read from today it would name the next one.
      const loose = looseDayWords(phrase.replace(/^\(/, ''), ref) || ((partAfter || parsed.done) && !/\d/.test(phrase));
      // A day gone by that nothing calls the task's own ("whether it renewed on 27 Dec") is when something happened.
      const been = !!day && isoDay(day) < isoDay(ref) && !/^[\s,(]*(?:by|before|due|no\s+later\s+than|until)\b/i.test(m[0]);
      if (day && !loose && !been) {
        due = isoDay(day);
        plain = true;
        const from = textAt + m.index + (m[0].startsWith(' ') || m[0].startsWith(',') ? 1 : 0);
        dueSpan = [m.index === 0 ? textAt : from, textAt + m.index + m[0].replace(/[.!]?\s*$/, '').length];
      }
    }
  }
  if (due && !dueSpan && parsed.due) {
    // Read by tasks.ts (a 📅 day with a time, a day's note linked): shown as a chip, its span is the mark itself.
    const at = text.search(/📅|🗓|due::?|@due/i);
    if (at >= 0) dueSpan = [textAt + at, textAt + text.length];
  }

  // A double dash ("— Alex Chen — due 2026-11-05") or a comma ("— Priya Nair, due 2026-11-06") reads as one
  // part, so the owner would swallow the due: the owner stops where the due starts, trailing separators off, so
  // each chip owns its own words (p14, Nov 2026; p16-owner-tail, 4 Nov 2026: a date in an owner line is never a person).
  if (ownerSpan && dueSpan && dueSpan[0] > ownerSpan[0] && dueSpan[0] < ownerSpan[1]) {
    const cut = line.slice(ownerSpan[0], dueSpan[0]).replace(/[\s·—–,;:\-]+$/, '').trim();
    if (cut) {
      ownerRaw = cut;
      ownerSpan = [ownerSpan[0], ownerSpan[0] + cut.length];
    } else {
      ownerRaw = null;
      ownerSpan = null;
    }
  }

  // Every owner chips, the note owner included (p16): ownNames stays on the signature for its callers, but
  // no longer keeps a name as bare text with a stray dash and dot.
  void ownNames;
  const owner = ownerRaw ? stripLink(ownerRaw) : null;
  const ownerAt: [number, number] | null = owner ? ownerSpan : null;
  // The words without the tail or the day, as a list shows them (the tail's own extra words stay in the line).
  let words = parsed.words;
  if (match && (ownerRaw || due)) words = text.slice(0, match.index).trim() || words;
  else if (dueSpan && plain) words = `${text.slice(0, dueSpan[0] - textAt)} ${text.slice(dueSpan[1] - textAt)}`.replace(/\s{2,}/g, ' ').trim() || words;
  // The separators the chips replace (p14): the tail's dash when the first chip sits where the tail starts, and
  // whatever sits between two chips when it is only separators and spaces. A separator between visible words
  // stays.
  const hideSpans: [number, number][] = [];
  const linked = !!ownerRaw?.includes('[[');
  if (match && body) {
    const dashAt = textAt + match.index;
    const bodyAt = textAt + match.index + match[0].length - body.length;
    const dueInTail = !!dueSpan && dueSpan[0] >= bodyAt;
    if (((ownerAt && !linked && ownerAt[0] === bodyAt) || (dueInTail && dueSpan![0] === bodyAt)) && bodyAt > dashAt) hideSpans.push([dashAt, bodyAt]);
    // A linked owner is drawn as a mention, which carries no margin of its own: the dash hides and
    // one space of the separator stays, so no em dash shows beside the chip (6 Nov 2026, e2).
    else if (ownerAt && linked && ownerAt[0] === bodyAt && bodyAt > dashAt + 1) hideSpans.push([dashAt + 1, bodyAt]);
  }
  if (ownerAt && dueSpan) {
    const gap: [number, number] | null = ownerAt[1] <= dueSpan[0] ? [ownerAt[1], dueSpan[0]] : dueSpan[1] <= ownerAt[0] ? [dueSpan[1], ownerAt[0]] : null;
    if (gap && gap[1] > gap[0] && /^[\s·—–,;:\-]+$/.test(line.slice(gap[0], gap[1]))) hideSpans.push(gap);
  }
  return {
    done: parsed.done,
    words,
    owner,
    ownerRaw,
    ownerSpan: ownerAt,
    due,
    ...(at ? { time: at } : {}),
    dueWords: due ? `${dueChipWords(due, ref)}${clock}` : null,
    dueSpan,
    plain,
    hideSpans,
  };
}

/**
 * Writing a plain-words day the canonical way once the cursor leaves its line: "- [ ] Call Sam by fri" becomes
 * "- [ ] Call Sam 📅 2026-11-13". Null when the line is not a task, has a canonical day already, or holds no
 * plain-words day. The change is in line places ([from, to) in the line), as the editor takes them.
 */
export function plainDateRewrite(line: string, ref: Date = new Date()): { from: number; to: number; insert: string } | null {
  if (line.includes('⏰')) return null;
  const chips = taskChips(line, ref);
  if (!chips?.due || !chips.plain || !chips.dueSpan) return null;
  const [from, to] = chips.dueSpan;
  // A trailing block id (" ^id") stays after the day.
  const block = /\s\^[A-Za-z0-9-]+\s*$/.exec(line);
  const insert = `📅 ${chips.due}${chips.time ? ` ${chips.time}` : ''}`;
  // Said in the middle of the words, the day goes to the end of the line, where every other task keeps it.
  const end = block?.index ?? line.length;
  const after = line.slice(to, end).trim();
  if (chips.time && /^[.!]$/.test(after)) return { from, to: end, insert: block ? `${insert} ` : insert };
  if (chips.time && /[\p{L}\p{N}]/u.test(after)) return { from: /^[,.;:!?)]/.test(after) && line[from - 1] === ' ' ? from - 1 : from, to: end, insert: `${after} ${insert}` };
  if (block && to > block.index) return { from, to: block.index, insert: `${insert} ` };
  return { from, to, insert };
}

/** Words that say it has happened: a line of a diary, not something to do. */
const HAPPENED = /\b(?:was|were|met|had|went|said|came|did|got|saw|rang|called|sent|happened|yesterday|ago|last)\b/i;

/**
 * A line of plain words with a day in them ("Ring the plumber tomorrow at 3pm"), read as the task it could be: the line it
 * would become and its day in words. Null for anything that reads as writing: a heading, a quote, a finished sentence,
 * something that has happened, a day gone by.
 */
export function plainOffer(line: string, ref: Date = new Date()): { line: string; day: string } | null {
  if (line.length > 160 || TASK_LINE.test(line)) return null;
  const m = /^(\s*)((?:[-*+]|\d{1,9}[.)])\s+)?(.+)$/.exec(line);
  if (!m || /^(?:#|>|\||<|!|\[|`|~|\$|---|\w[\w ]*::)/.test(m[3]) || /[.!?…:]\s*$|[.!?]\s+\p{Lu}/u.test(m[3].replace(/\b[ap]\.m\.\s*$/i, '')) || HAPPENED.test(m[3])) return null;
  const as = `${m[1]}${m[2] ?? '- '}[ ] ${m[3]}`;
  const chips = taskChips(as, ref);
  const put = plainDateRewrite(as, ref);
  if (!put || !chips?.due || !chips.dueWords || chips.due < isoOf(ref)) return null;
  // A day in the middle with no time to it belongs to the sentence round it.
  if (!chips.time && as.slice(put.to).trim()) return null;
  const next = as.slice(0, put.from).replace(/\s+(?:for|on|by|at|from|in)\s*$/i, ' ') + put.insert + as.slice(put.to);
  // The day alone, or one bare word with it, is a heading of somebody's own ("Friday", "Lunch friday").
  const left = next.replace(put.insert, '').replace(/^\s*(?:[-*+]|\d{1,9}[.)])\s+\[ \]\s+/, '').trim();
  if (left.split(/\s+/).length < 2) return null;
  return { line: next, day: chips.dueWords.replace(/^(?:Today|Tomorrow)/, (w) => w.toLowerCase()) };
}

/** Selected words as one task line (any list or box marks they already carry are not doubled). */
export function taskLineFor(words: string): string {
  const clean = words
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*+]|\d{1,9}[.)])\s+(?:\[.\]\s+)?/, '').replace(/^#{1,6}\s+/, '').trim())
    .filter(Boolean)
    .join(' ');
  return clean ? `- [ ] ${clean}` : '- [ ] ';
}

/** What selecting words offers (8.0 section E): each with the words the chat is given, so nothing is sent unseen. */
export const SELECTION_ACTIONS = [
  { id: 'task', label: 'Make a task', hint: 'Turn the selected words into a tick-box task here' },
  { id: 'summarise', label: 'Summarise', hint: 'Ask the assistant for a short summary', ask: 'Summarise this in a few plain sentences:' },
  { id: 'reply', label: 'Draft a reply', hint: 'Ask the assistant to draft a reply', ask: 'Draft a reply to this, in my voice, ready to send:' },
  { id: 'actions', label: 'Turn into actions', hint: 'Ask the assistant for the actions in it', ask: 'Turn this into clear actions, each with who does it and by when where it says:' },
] as const;

