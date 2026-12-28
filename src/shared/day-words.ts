// Words that lean on the day they were written: "tomorrow", "on Friday", "next month", "in three weeks". Read later they
// mean another day, or none, so this finds them and says, from the day a line was written, the day or days it meant.
// Only words that are plainly about a day count: a name ("The Day After Tomorrow"), a habit ("every Friday"), something of
// a day's ("Friday's pie recipe"), quoted words, code and links are left alone. Pure; tests/day-words.test.mjs.

import { mondayOf, monthSpan, oneDay, plusDays, plusMonths, weekdayOf, yearSpan, type Span } from './day-count';

export interface Meant extends Span {
  /** Said loosely: "in three weeks" is about that day. */
  about?: boolean;
  /** The other day it could fairly be. */
  or?: Span;
}

export interface DayWord {
  /** Where it stands in its line. */
  from: number;
  to: number;
  words: string;
  /** "by", "until", "on": the word before it, when that is part of how it says the day. */
  lead: string;
  /** Where the day itself starts, after that word. */
  day: number;
  /** Whether it looks ahead of the day it was written, back, or neither is plain. */
  way: 'ahead' | 'back' | 'now' | 'either';
  /** What it meant, said on that day. */
  meant(written: string): Meant | null;
}

const FULL = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const WEEKDAY = '(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues?|weds?|thu(?:rs?)?|fri|sat|sun)';
const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*';
const PART = '(?:\\s{1,3}(?:(?:first thing|early|late)\\s{1,3})?(?:morning|afternoon|arvo|evening|night|lunch(?:time)?|midday|noon))?';
const COUNT = '(a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\\d{1,3}|a couple of|a few)';
const NUMBER: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, 'a couple of': 2, 'a few': 3 };
const UNIT = '(day|week|fortnight|month|year)s?';
const SPAN_UNIT = '(week|fortnight|month|quarter|year)';
const MAORI_DAYS: Record<string, number> = { rahina: 0, mane: 0, ratu: 1, turei: 1, raapa: 2, wenerei: 2, rapare: 3, taite: 3, ramere: 4, paraire: 4, rahoroi: 5, hatarei: 5, ratapu: 6 };

const S = '\\s{1,3}';
/** Every way of saying one, by name. The longest reading of the same words comes first. */
const FORMS: readonly [string, string][] = [
  ['twoOn', `(?:the${S})?day${S}after${S}tomorrow`],
  ['twoBack', `(?:the${S})?day${S}before${S}yesterday`],
  ['aheadOne', `(?:tomorrow|tmrw)${PART}`],
  ['backOne', `yesterday${PART}|last${S}night`],
  ['now', `(?:(?:later|earlier)${S})?today|tonight|this${S}(?:morning|afternoon|arvo|evening)|(?:by${S})?(?:the${S})?(?:end${S}of${S}(?:the${S})?day|eod|cob)`],
  ['aWeekOn', `(?:a${S}(?<onUnit>week|fortnight)${S}(?:from${S}|on${S})?(?<onDay>today|tomorrow|${WEEKDAY.slice(1, -1)})|(?:(?<weekLead>on|by|before|until|from)${S})?(?<weekDay>${FULL.join('|')})${S}week)`],
  ['weekday', `(?:(?<lead>on|by|before|until|till|til|from|since|after|for|due)${S})?(?:(?<which>this${S}(?:coming|past)|the${S}coming|this|next|last|coming)${S})?(?<day>${WEEKDAY.slice(1, -1)})${PART}`],
  ['weekend', `(?:(?<endLead>on|at|over|by|before|for|after|until)${S})?(?<endWhich>this${S}coming|this|next|last|the)${S}weekend`],
  ['inA', `in${S}(?:about${S})?${COUNT.replace('(', '(?<inCount>')}${S}${UNIT.replace('(', '(?<inUnit>')}(?:['’]s?)?(?:${S}time)?`],
  ['ago', `${COUNT.replace('(', '(?<agoCount>')}${S}${UNIT.replace('(', '(?<agoUnit>')}${S}ago`],
  ['run', `(?:in|over|for|during)${S}the${S}(?<runWay>last|past|next|coming)${S}(?:(?<runCount>two|three|four|five|six|seven|eight|nine|ten|twelve|\\d{1,3}|couple${S}of|few)${S})?${UNIT.replace('(', '(?<runUnit>')}`],
  ['end', `(?:(?:by|at|before)${S})?(?:the${S})?(?<edge>end|start|beginning|middle)${S}of${S}(?:(?<edgeWhich>the|this|next|last)${S})?${SPAN_UNIT.replace('(', '(?<edgeUnit>')}|(?<short>eow|eom|eoy)`],
  ['span', `(?:(?<bit>early|mid|late|later|earlier)[\\s-]{1,3})?(?<spanWhich>this|next|last)${S}${SPAN_UNIT.replace('(', '(?<spanUnit>')}`],
  ['afterNext', `(?:the${S})?(?<afterUnit>week|month|year)${S}after${S}next`],
  ['newYear', `(?:early${S})?in${S}the${S}new${S}year`],
  ['teReoDay', `(?<maoriLead>ā|hei|i)${S}te${S}(?<maoriDay>r[āa]hina|mane|r[āa]t[ūu]|t[ūu]rei|r[āa]apa|wenerei|r[āa]pare|t[āa]ite|r[āa]mere|paraire|r[āa]horoi|h[āa]tarei|r[āa]tapu)`],
  ['teReo', `(?<maoriWord>[āa]p[ōo]p[ōo]|inanahi|i${S}nanahi|i${S}t[ēe]nei${S}(?:r[āa]|p[ōo]|ata|ahiahi)|i${S}t[ēe]r[āa]${S}wiki|ā${S}t[ēe]r[āa]${S}wiki|i${S}t[ēe]nei${S}wiki)`],
];
const ANY = new RegExp(`(?<![\\p{L}\\p{N}_@#/.-])(?:${FORMS.map(([name, re]) => `(?<${name}>${re})`).join('|')})(?![\\p{L}\\p{N}_])`, 'giu');
/** Nothing here leans on a day: most lines, at the cost of one look. */
const MAYBE = /day|morrow|tmrw|night|week|month|quarter|year|morning|arvo|afternoon|evening|\b(?:mon|tues?|weds?|thu(?:rs?)?|fri|sat|sun|eo[dwmy]|cob)\b|p[ōo]p[ōo]|nanahi|tēnei|tenei|tērā|\bte\s/iu;
export const mayLean = (line: string): boolean => MAYBE.test(line);

// ── Is it a day at all ───────────────────────────────────────────────────────────────────────────────────────────────

const HIDE = /`[^`]*`|~~[^~]*~~|!?\[\[[^[\]]*\]\]|!?\[[^[\]]*\]\([^()\s]*\)|https?:\/\/\S+|<[^<>]*>|\$[^\s$](?:[^$]*[^\s$])?\$(?!\d)|“[^“”]{0,400}”|"[^"]{0,400}"|‘[^‘’]{0,400}’(?!\p{L})|(?<![*\p{L}])\*[^*\s][^*]*\*(?!\*)|(?<![_\p{L}])_[^_\s][^_]*_(?![_\p{L}])/gu;
/** The line with what isn't the person's own plain words blanked out, every letter still in its place. Maths stands
 *  tight inside its dollar signs; two prices in a line don't. */
export function plainOnly(line: string): string {
  if (!/[`[<$“"‘*_~=]|https?:/.test(line)) return line;
  return line.replace(HIDE, (m) => (/^[*_]/.test(m) && m.split(/\s/).length < 3 ? ` ${m.slice(1, -1)} ` : '\u0000'.repeat(m.length))).replace(/\*\*|==|__/g, '  ');
}

/** What a day is said to be right after it, so nothing is left to work out: "Friday 4 December", "tomorrow (Fri 20 Nov)". */
const SAID_AFTER = new RegExp(`^[\\s,(–—-]{1,4}(?:(?:the\\s{1,3})?(?:${WEEKDAY}[\\s,]{1,3})?(?:the\\s{1,3})?(?:\\d{1,2}(?:st|nd|rd|th)?(?:\\s{1,3}of)?\\s{1,3}${MONTH}|${MONTH}\\s{1,3}\\d{1,4}|\\d{4}|\\d{1,2}(?:st|nd|rd|th)|\\d{1,2}/\\d{1,2})(?![\\p{L}\\p{N}])|\\(?(?:about\\s{1,3})?${WEEKDAY}\\b)`, 'iu');
const SAID_BEFORE = new RegExp(`(?:\\d{1,2}(?:st|nd|rd|th)?\\s{1,3}${MONTH}(?:\\s{1,3}\\d{4})?|\\d{4}-\\d\\d-\\d\\d)[\\s,(–—:-]{1,3}$`, 'iu');
/** A number after a weekday is the day of a month, unless it is a time. */
const NUMBERED = /^[\s,]{1,3}(?:the\s{1,3})?\d{1,2}(?!\d|[:.]\d\d|\s?[ap]\.?m\b|\s?o['’]?clock|\s?(?:-|–|to)\s?\d{1,2}\s?[ap]m)/iu;
const NAMED_BEFORE = /(?:^|[^\p{L}])(?:black|good|man|ash|easter|shrove|cyber|casual|super|palm|bloody|fat|giving|whit|holy|maundy|spy|boxing|ruby|sheffield|joe|freaky|blue|taco|usa|girl)\s$/iu;
const EACH_BEFORE = /(?:^|[^\p{L}])(?:every|each|any|most|some|all|alternate|other|second|third|fourth|first|1st|2nd|3rd|4th|a|an|one|two|per|(?:last|first|second|third|fourth)\s{1,3}of)\s$/iu;
const OF_AFTER = /^\s{1,3}(?:of|in)\s{1,3}(?:the|each|every|a)\b/iu;
const HABIT = /(?:^|[^\p{L}])(?:every|each|always|usually|normally|mostly|typically|generally|often|whenever|weekly|fortnightly|monthly|daily|per|(?:mon|tues|wednes|thurs|fri|satur|sun)days|(?:morning|afternoon|evening|night|weekend)s)(?![\p{L}])/iu;

const HAD = "was|were|had|did|didn['’]t|wasn['’]t|went|came|got|said|told|took|gave|made|met|rang|sent|left|began|brought|bought|built|broke|paid|saw|spoke|found|lost|won|ran|fell|felt|kept|held|wrote|drove|ate|drank|slept|chose|flew|grew|hurt|thanks\\s{1,3}for|thank\\s{1,3}you\\s{1,3}for";
/** Past, whatever stands round it. "Closed until Monday" is not. */
const WAS = new RegExp(`(?:^|[^\\p{L}])(?:${HAD})(?![\\p{L}])`, 'iu');
const PAST = new RegExp(`(?:^|[^\\p{L}])(?:${HAD}|(?!(?:hundred|kindred|sacred|naked|wicked|embed|alfred|wilfred|ahmed|mohamm?ed|jared)(?!\\p{L}))\\p{L}{2,}[^e\\P{L}]ed|agreed)(?![\\p{L}])`, 'iu');
/** "is booked", "gets painted", "to be signed": said of now or later, however it is spelt. */
const STATE = /(?:^|[^\p{L}])(?:is|are|be|being|gets?|am|['’]s|['’]re|due|has|have|['’]ve)\s{1,3}(?:(?:all|now|still|not|to|be|\p{L}{2,}ly)\s{1,3}){0,2}\p{L}{3,}(?:ed|en|ne|wn|lt|pt|ut|id)(?![\p{L}])|(?:booked|scheduled|planned|expected|needed|wanted|slated|promised|pencilled)\s{1,3}(?:in\s{1,3})?(?:for|by|before)(?![\p{L}])|confirmed\s{1,3}for(?![\p{L}])/giu;
const AHEAD = /(?:^|[^\p{L}])(?:will|won['’]t|shall|going\s{1,3}to|gonna|must|should|needs?|due|can|let['’]s|lets|plans?\s{1,3}to|planning|hope\s{1,3}to|hoping|wants?|to\s{1,3}be|about\s{1,3}to|expects?|expecting|aim(?:ing)?|starts?|opens?|closes?|lands?|arrives?|begins?|ends?|go(?:es)?|comes?|leaves?|moves?|meets?|fly|flies|launch(?:es)?|ships|finish(?:es)?|happens|is|are|am|isn['’]t|aren['’]t)(?![\p{L}])|['’](?:ll|m|re)(?![\p{L}])/iu;
const DOING = /^[\s\-*+>\d.)[\]]*(?:(?:please|also|and|then|remember\s{1,3}to|don['’]t\s{1,3}forget\s{1,3}to|must|to)\s{1,3})?(?:ring|call|phone|e-?mail|send|ask|buy|book|order|pick|check|pay|post|bring|finish|start|get|go|meet|tell|remind|move|fix|clean|drop|collect|confirm|write|make|take|see|return|renew|chase|text|message|find|sort|submit|sign|print|paint|visit|cancel|invite|arrange|prepare|reply|answer|talk|hand|deliver|fit|roast|plan|review|update|clear|empty|wash|water|swap|replace|measure|pack|show|try|give|decide|choose|approve|draft|publish|lock)(?![\p{L}])/iu;

/** The part of the line one thing is said in: up to a full stop, a semicolon or a dash, and never far. */
export function clauseAt(line: string, from: number, to: number): { words: string; start: number } {
  const lead = line.slice(Math.max(0, from - 240), from);
  const tail = line.slice(to, to + 240);
  const start = Math.max(...[...lead.matchAll(/[.!?;:]\s|\s[—–-]\s|\|/g)].map((m) => m.index + m[0].length), 0);
  const end = tail.search(/[.!?;](?:\s|$)|\s[—–-]\s|\|/);
  return { words: `${lead.slice(start)}${line.slice(from, to)}${end < 0 ? tail : tail.slice(0, end)}`, start: Math.max(0, from - 240) + start };
}

/** Said of something over, in so many words. */
export const isOver = (clause: string): boolean => WAS.test(clause);

/** Which way a clause looks from the day it was written. */
export function wayOf(clause: string, begins = true): 'ahead' | 'back' | 'both' | 'none' {
  const calm = clause.replace(STATE, ' ');
  const back = PAST.test(calm);
  const ahead = AHEAD.test(clause) || (begins && DOING.test(clause)) || (calm !== clause && !back);
  return back && ahead ? 'both' : back ? 'back' : ahead ? 'ahead' : 'none';
}

/** The same for a day in it: what is said in its own part of the clause first ("eight bags came, and there is a wedding on
 *  Saturday"), then in all of it. */
function wayAt(clause: string, at: number): ReturnType<typeof wayOf> {
  const cuts = [...clause.matchAll(/,\s|\s(?:and|but|so|then)\s/g)].map((m) => m.index);
  const start = Math.max(0, ...cuts.filter((c) => c < at));
  const end = cuts.find((c) => c > at) ?? clause.length;
  // "The plumber said Monday": the day is still to come, whenever it was said.
  if (/(?:said|says|promised|reckons|thinks|hopes)\s{1,3}(?:on\s{1,3})?$/i.test(clause.slice(0, at))) return 'ahead';
  const own = wayOf(clause.slice(start, end), start === 0);
  return own === 'none' ? wayOf(clause) : own;
}

/** Two words with capitals after it, or one and then nothing: the name of something. */
const inAName = (after: string) => /^\s{1,3}\p{Lu}[\p{L}'’]*(?:\s{1,3}\p{Lu}|\s*$)/u.test(after);

// ── The day it meant ─────────────────────────────────────────────────────────────────────────────────────────────────

const plain = (s: string) => s.toLowerCase().replace(/\s+/g, ' ');
const dayIndex = (word: string) => FULL.findIndex((d) => d.startsWith(plain(word).slice(0, 3)));
const after = (written: string, day: number) => plusDays(written, (day - weekdayOf(written) + 7) % 7 || 7);
const before = (written: string, day: number) => plusDays(written, -((weekdayOf(written) - day + 7) % 7 || 7));

function weekdayMeant(day: number, which: string, back: boolean, unsure: boolean, written: string): Meant {
  const next = after(written, day);
  const prev = before(written, day);
  const same = weekdayOf(written) === day;
  if (which === 'last' || which === 'this past') return daysBackOf(prev, written) < 3 && which === 'last' ? { ...oneDay(prev), or: oneDay(plusDays(prev, -7)) } : oneDay(prev);
  if (which === 'next') {
    // Still to come this week, and "next" is most often the week after's: said on a Monday, next Tuesday is eight days off.
    const later = weekdayOf(written) < day;
    return later ? { ...oneDay(plusDays(next, 7)), or: oneDay(next) } : oneDay(next);
  }
  if (which === 'this' && same) return oneDay(written);
  if (which) return oneDay(next);
  if (same) return back ? { ...oneDay(written), or: oneDay(prev) } : { ...oneDay(next), or: oneDay(written) };
  if (unsure) return { ...oneDay(next), or: oneDay(prev) };
  return oneDay(back ? prev : next);
}
const daysBackOf = (iso: string, written: string) => (weekdayOf(written) - weekdayOf(iso) + 7) % 7 || 7;

function quarterSpan(iso: string, on: number): Span {
  const first = Math.floor((Number(iso.slice(5, 7)) - 1) / 3) * 3 + 1;
  const start = plusMonths(`${iso.slice(0, 4)}-${String(first).padStart(2, '0')}-01`, on * 3);
  return { from: start, to: plusDays(plusMonths(start, 3), -1) };
}
function unitSpan(unit: string, on: number, written: string): Span {
  if (unit === 'week') return { from: plusDays(mondayOf(written), on * 7), to: plusDays(mondayOf(written), on * 7 + 6) };
  if (unit === 'fortnight') return on > 0 ? { from: plusDays(written, 1), to: plusDays(written, 14) } : on < 0 ? { from: plusDays(written, -14), to: plusDays(written, -1) } : { from: written, to: plusDays(written, 13) };
  if (unit === 'month') return monthSpan(written, on);
  if (unit === 'quarter') return quarterSpan(written, on);
  return yearSpan(Number(written.slice(0, 4)) + on);
}
/** So many days, weeks, months or years on (or back). */
function moved(count: string, unit: string, sign: 1 | -1, written: string): Meant | null {
  const n = NUMBER[plain(count)] ?? Number(count);
  if (!n || n > 400) return null;
  const loose = /couple|few/.test(count);
  if (unit === 'day') return { ...oneDay(plusDays(written, sign * n)), ...(loose && { about: true }) };
  if (unit === 'week' || unit === 'fortnight') return { ...oneDay(plusDays(written, sign * n * (unit === 'week' ? 7 : 14))), about: true };
  if (unit === 'month') return n < 3 && !loose ? { ...oneDay(plusMonths(written, sign * n)), about: true } : { ...monthSpan(plusMonths(written, sign * n)), about: true };
  return n < 60 ? { ...monthSpan(plusMonths(written, sign * n * 12)), about: true } : null;
}
function lastDays(count: string | undefined, unit: string, way: string, written: string): Span | null {
  const n = !count ? 1 : /couple/i.test(count) ? 2 : /few/i.test(count) ? 3 : NUMBER[plain(count)] ?? Number(count);
  if (!n || n > 400) return null;
  const on = /next|coming/i.test(way);
  const far = (sign: 1 | -1) => (unit === 'day' ? plusDays(written, sign * n) : unit === 'week' ? plusDays(written, sign * n * 7) : unit === 'fortnight' ? plusDays(written, sign * n * 14) : plusMonths(written, sign * n * (unit === 'month' ? 1 : 12)));
  return on ? { from: plusDays(written, 1), to: far(1) } : { from: far(-1), to: written };
}

type Groups = Record<string, string | undefined>;
/** Which way it looks and what it meant, for each way of saying one. Null when these words, here, are no day. */
function readAs(name: string, g: Groups, way: ReturnType<typeof wayOf>, clause: string): Pick<DayWord, 'way' | 'meant'> | null {
  const is = (way: DayWord['way'], meant: (w: string) => Meant | null) => ({ way, meant });
  const on = (n: number) => is(n > 0 ? 'ahead' : n < 0 ? 'back' : 'now', (w) => oneDay(plusDays(w, n)));
  switch (name) {
    case 'twoOn': return on(2);
    case 'twoBack': return on(-2);
    case 'aheadOne': return on(1);
    case 'backOne': return on(-1);
    case 'now': return on(0);
    case 'aWeekOn': {
      const day = g.weekDay ?? g.onDay!;
      const more = g.onUnit && plain(g.onUnit) === 'fortnight' ? 14 : 7;
      const start = (w: string) => (/today/i.test(day) ? w : /tomorrow/i.test(day) ? plusDays(w, 1) : after(w, dayIndex(day)));
      return is('ahead', (w) => oneDay(plusDays(start(w), more)));
    }
    case 'weekday': {
      const lead = plain(g.lead ?? '');
      const which = plain(g.which ?? '');
      const short = g.day!.length < 6;
      // "He sat", "in the sun", "we wed": a short name is a day only with its capital, or with "by fri".
      if (short && ((!lead && !which) || (/^[a-z]/.test(g.day!) && /^(?:sat|sun|wed|mon)$/i.test(g.day!) && lead !== 'by' && which !== 'next'))) return null;
      const day = dayIndex(g.day!);
      const firm = /^(?:by|before|until|till|til|due)$/.test(lead);
      const past = way === 'back' && (!firm || WAS.test(clause));
      const back = which.startsWith('last') || which === 'this past' || lead === 'since' || (!which && past);
      const unsure = !which && lead !== 'since' && !firm && (way === 'none' || way === 'both');
      return is(back ? 'back' : unsure ? 'either' : 'ahead', (w) => weekdayMeant(day, which === 'coming' || which === 'the coming' || which === 'this coming' ? 'coming' : which, back, unsure, w));
    }
    case 'weekend': {
      const which = plain(g.endWhich!);
      if (which === 'the' && !g.endLead) return null;
      const back = which === 'last' || (which === 'the' && way === 'back');
      const unsure = which === 'the' && (way === 'none' || way === 'both') && !/^(?:by|before|until)$/i.test(g.endLead ?? '');
      const both = (w: string, weeks: number): Span => ({ from: plusDays(mondayOf(w), 5 + weeks * 7), to: plusDays(mondayOf(w), 6 + weeks * 7) });
      return is(back ? 'back' : unsure ? 'either' : 'ahead', (w) => {
        if (back) return both(w, -1);
        if (which === 'next') return weekdayOf(w) < 5 ? { ...both(w, 1), or: both(w, 0) } : both(w, 1);
        return unsure ? { ...both(w, 0), or: both(w, -1) } : both(w, 0);
      });
    }
    case 'inA': {
      // "Swings by forty points in a week" is how fast, not when.
      if (way === 'back' || (/^(?:an?|one)$/i.test(g.inCount!) && (/day/i.test(g.inUnit!) || way !== 'ahead'))) return null;
      return is('ahead', (w) => moved(g.inCount!, plain(g.inUnit!), 1, w));
    }
    case 'ago': return is('back', (w) => moved(g.agoCount!, plain(g.agoUnit!), -1, w));
    case 'run': return is(/next|coming/i.test(g.runWay!) ? 'ahead' : 'back', (w) => lastDays(g.runCount, plain(g.runUnit!), g.runWay!, w));
    case 'end': {
      const unit = g.short ? { w: 'week', m: 'month', y: 'year' }[g.short.slice(2).toLowerCase()]! : plain(g.edgeUnit!);
      const which = plain(g.edgeWhich ?? 'the');
      const step = which === 'next' ? 1 : which === 'last' ? -1 : 0;
      const edge = plain(g.edge ?? 'end');
      return is(step < 0 || way === 'back' ? 'back' : 'ahead', (w) => {
        const span = unitSpan(unit, step, w);
        // A working week ends on its Friday; said at a weekend, on the next one.
        if (edge === 'end') return oneDay(unit === 'week' ? plusDays(span.from, weekdayOf(w) > 4 && !step ? 11 : 4) : span.to);
        if (edge !== 'middle') return { ...oneDay(span.from), about: true };
        return { ...oneDay(plusDays(span.from, unit === 'week' ? 2 : unit === 'month' ? 14 : 182)), about: true };
      });
    }
    case 'span': {
      const which = plain(g.spanWhich!);
      const step = which === 'next' ? 1 : which === 'last' ? -1 : 0;
      return is(step > 0 ? 'ahead' : step < 0 ? 'back' : 'now', (w) => unitSpan(plain(g.spanUnit!), step, w));
    }
    case 'afterNext': return is('ahead', (w) => unitSpan(plain(g.afterUnit!), 2, w));
    // In January and February the new year is the one it is.
    case 'newYear': return is('ahead', (w) => (Number(w.slice(5, 7)) < 3 ? null : { ...monthSpan(`${Number(w.slice(0, 4)) + 1}-01-01`), about: true }));
    case 'teReoDay': {
      const day = MAORI_DAYS[bareLetters(g.maoriDay!)];
      const back = plain(g.maoriLead!) === 'i';
      return is(back ? 'back' : 'ahead', (w) => oneDay(back ? before(w, day) : after(w, day)));
    }
    case 'teReo': {
      const said = bareLetters(g.maoriWord!).replace(/\s+/g, ' ');
      if (said === 'apopo') return on(1);
      if (said.endsWith('nanahi')) return on(-1);
      if (said === 'i tera wiki') return is('back', (w) => unitSpan('week', -1, w));
      if (said === 'a tera wiki') return is('ahead', (w) => unitSpan('week', 1, w));
      return said.endsWith('wiki') ? is('now', (w) => unitSpan('week', 0, w)) : on(0);
    }
    default: return null;
  }
}
const bareLetters = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

/** The day words of one line of a note, in order. */
export function dayWordsIn(line: string): DayWord[] {
  if (!mayLean(line)) return [];
  const words = plainOnly(line);
  const out: (DayWord & { bare: boolean })[] = [];
  let bare = 0;
  for (const m of words.matchAll(ANY)) {
    const g = m.groups as Groups;
    const form = FORMS.find(([name]) => g[name] !== undefined)![0];
    const from = m.index;
    const to = from + m[0].length;
    const ahead = words.slice(to, to + 48);
    const back = words.slice(Math.max(0, from - 40), from);
    const clause = clauseAt(words, from, to);
    const starts = !/[\p{L}\p{N}]/u.test(words.slice(clause.start, from).replace(/^\s*(?:[-*+]|\d{1,9}[.)])\s+(?:\[.\]\s+)?/, ''));
    const weekly = form === 'weekday' || form === 'weekend' || form === 'aWeekOn';
    if (form === 'weekday' && !g.which) bare++;
    if (SAID_AFTER.test(ahead) || SAID_BEFORE.test(back) || NAMED_BEFORE.test(back) || inAName(ahead)) continue;
    // "Today" or "Next Week" with a capital in the middle of a sentence is the name of something.
    if (!weekly && /^\p{Lu}/u.test(m[0]) && !/^\p{Lu}{3}$/u.test(m[0]) && (!starts || /\s\p{Lu}/u.test(m[0]))) continue;
    if (weekly && (NUMBERED.test(ahead) || OF_AFTER.test(ahead) || HABIT.test(clause.words) || EACH_BEFORE.test(back))) continue;
    if (form === 'end' && (HABIT.test(clause.words) || EACH_BEFORE.test(back))) continue;
    if (/^['’]s?(?!\p{L})/iu.test(ahead) && (weekly || form === 'now')) continue;
    if (form === 'weekday') {
      // Open Monday to Friday; Mon–Fri.
      if (new RegExp(`^\\s{0,2}(?:to|till|until|through|–|—|-|/|&)\\s{0,2}${WEEKDAY}\\b`, 'iu').test(ahead) || new RegExp(`${WEEKDAY}\\s{0,2}(?:to|–|—|-|/|&)\\s{0,2}$`, 'iu').test(back)) continue;
      // The Friday box, Thursday lunch: a day on its own counts only where nothing hangs on it.
      if (!g.lead && !g.which && /^\s{1,3}(?!(?:and|or|at|if|for|with|then|so|but|because|when|after|before|from|by|to|about|first|instead|as|is|was|will|in)\b)[\p{Ll}]/u.test(ahead)) continue;
    }
    if (form === 'inA' && /(?:times|once|twice|days|hours|\d)\s{1,3}$/i.test(back)) continue;
    const said = wayAt(clause.words, from - clause.start);
    // With a time after it, it is something arranged.
    const way = said === 'none' && /^\s{1,3}(?:at\s{1,3}\d|\d{1,2}(?::\d\d|\s?[ap]m))/i.test(ahead) ? 'ahead' : said;
    const read = readAs(form, g, way, clause.words);
    const lead = g.lead ?? g.endLead ?? g.weekLead ?? '';
    if (read) out.push({ from, to, day: from + (lead ? lead.length + /^\s*/.exec(m[0].slice(lead.length))![0].length : 0), words: line.slice(from, to).replace(/\*\*|==|__/g, '').replace(/\s+/g, ' '), lead: plain(lead), bare: form === 'weekday' && !g.which, ...read });
  }
  // Several days of the week in one line, and nothing that says when: how a week goes, not one week.
  const weekly = bare > 1 && !out.some((w) => !w.bare) && (bare > 2 || wayOf(words.slice(0, 400)) === 'none');
  const left = out.filter((w) => !weekly || !w.bare);
  // "Fire the kiln tomorrow and unload it on Sunday": one that could be either goes the way of the rest.
  const sure = new Set(left.map((w) => w.way).filter((w) => w === 'ahead' || w === 'back'));
  return left.map(({ bare: _, ...w }) => (w.way === 'either' && sure.size === 1 ? { ...w, way: [...sure][0], meant: (d: string) => settled(w.meant(d), sure.has('ahead'), d) } : w));
}
/** Of two days it could be, the one on this side of the day it was written. */
function settled(m: Meant | null, ahead: boolean, written: string): Meant | null {
  if (!m?.or) return m;
  const { or, ...first } = m;
  return first.from > written === ahead ? first : { ...first, ...or };
}
