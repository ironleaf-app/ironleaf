// Lines that have probably stopped being true: something that was going to happen on a day now past, something said to hold
// until a day now past, a note marked good until a day that has come, and old facts (a price, a number, "at the moment") in
// notes still leaned on. Few and fair before many: a record of a day (a daily note, a meeting, a log) promises nothing about
// now, nor does a quotation, a done task or a finished project. Pure; tests/gone-by.test.mjs.

import { checkedOf } from './checked';
import { daysFrom, oneDay, sayAgo, sayDay, saySpan, type Span } from './day-count';
import { clauseAt, dayWordsIn, isOver, mayLean, plainOnly, wayOf } from './day-words';
import { isDayShaped } from './days';
import { isBoxDone, isFinished } from './finished';
import { TASK_LINE, titleFromPath } from './markdown';
import { isMeetingNote } from './meetings';
import { isRecordProps } from './module-records';
import { noteKindOf } from './notes-list';
import { ownLines, type OwnLine } from './own-lines';
import { periodStubTitle } from './periodic';
import { plainText } from './plain-text';
import { isPrivatePath } from './private';
import { saidDates } from './said-dates';
import { lineKey, meantIn, writtenOf, type NoteDays } from './written-on';

export type GoneKind = 'plan' | 'until' | 'check' | 'old';

export interface GoneNote {
  path: string;
  title: string;
  text: string;
  props: Record<string, unknown>;
  /** The day it was last changed, and the day it was made when that is known. */
  changed: string;
  made?: string | null;
  /** How many notes lead to it. */
  links: number;
  /** What is known of when its lines were written. */
  days: NoteDays | null;
  /** It is a template, or in a project that is over. */
  aside?: boolean;
}

export interface GoneLine {
  kind: GoneKind;
  path: string;
  title: string;
  /** The line, from 0, as it stands in the note. -1 for the whole note. */
  line: number;
  text: string;
  /** The sentence to show, without marks. */
  words: string;
  why: string;
  /** The day it was about, for its place in the list. */
  day: string;
  /** The part of them that says the day, as shown. */
  said?: string;
  /** The words that say the day, within the line, and where the day itself starts. */
  at?: { from: number; day: number; to: number };
  /** Its day leaned on the day it was written, so nothing in the line says it. */
  leans?: boolean;
  /** It was a run of days, a week or a month. */
  long?: boolean;
  task?: boolean;
  /** The same line keeps the same key, whatever is above it. */
  key: string;
  /** Others like it in the same note, not listed. */
  more?: number;
}

// ── Whether a note is about now ──────────────────────────────────────────────────────────────────────────────────────

const PAST_FOLDER = /(^|\/)(?:archived?|archives|old|done|finished|past|journals?|diary|logs?|history|publications?|editions|saved(?: pages| from [\w ]+)?|clippings?|transcripts?|mail|e-?mails?|newsletters?|letters|weekly updates|reviews|templates?|recently deleted)\//i;
const RECORD_TYPE = /^(?:e-?mail|mail|article|clipping|web ?page|bookmark|quote|order|invoice|recipe|edition|issue|letter|journal|diary|log|review|transcript|chat|highlight|book|decision|tasting|event|memory|post|newsletter)s?$/i;

/** Whether what a note says is said about now, so a day gone by in it matters. */
export function isAboutNow(n: Pick<GoneNote, 'path' | 'title' | 'props' | 'aside'>): boolean {
  if (n.aside || isPrivatePath(n.path) || PAST_FOLDER.test(n.path) || isDayShaped(n.path)) return false;
  const type = String(Array.isArray(n.props.type) ? n.props.type[0] : (n.props.type ?? '')).trim();
  if (RECORD_TYPE.test(type) || isRecordProps(n.props) || isFinished(n.props.status)) return false;
  // Kept from the web or from a letter box: somebody else's words.
  if (n.props.source || n.props.url || n.props.email_date || n.props.message_id) return false;
  const file = titleFromPath(n.path);
  return noteKindOf({ path: n.path, title: file, typeId: null, props: n.props }) !== 'daily' && !periodStubTitle(file) && !isMeetingNote(n.path, n.props);
}

// ── Whether a line is ────────────────────────────────────────────────────────────────────────────────────────────────

const LOG_HEAD = /^(?:.{0,30}\s)?(?:log|history|changes|changelog|change log|journal|diary|done|decisions?(?: made)?|minutes|archived?|past|previous(?:ly)?|last (?:week|month|year)|what happened|what we did|timeline|milestones|transcript|updates?|earlier|sources?|quotes?|references|captured|e-?mails?|reviews?|results?|dial-in)\b.{0,20}$/i;
/** Already looked after: an owner's day or a reminder (Tasks and Tidy up have those), or a line that says how it ended. */
const MARKED = /[📅🗓⏰✅❌⏳🛫🔁]|\bdue::?\s*\d{4}-|@due\(/u;
const SETTLED = /(?:,|\s[—–-]|\()\s{0,3}(?:done|ended|over|happened|finished|cancell?ed|called off|didn['’]t happen|not going ahead|sorted|paid|sent)\b[^.!?]{0,24}\)?[.!]?\s*$/iu;
const EVERY_YEAR = /birthday|anniversar|\bborn\b|every\s|each\s|\bannual|yearly|\bper\b|usually|always|whenever/i;
const MAYBE_SO = /(?:^|[^\p{L}])(?:if|unless|whether|would|could|might|maybe|perhaps|in case|suppose|either|for example|e\.g|such as|like)(?![\p{L}])/iu;

const UNTIL = /(?:^|[^\p{L}])(?:(?:until|till|til|through to|up to|valid (?:to|until|till|through)|good (?:to|until|till)|runs? (?:to|until|till)|expir(?:es?|ing)(?: on)?|ends?(?: on)?|ending(?: on)?|closes?(?: on)?|closing(?: on)?|finishes(?: on)?)(?: (?:the end of|the|midnight|close|noon|lunch) ?(?:on)?)?)\s{1,3}$/iu;
/** Said to be going to happen, whatever year it is read in. */
const WILL = /(?:^|[^\p{L}])(?:will|won['’]t|shall|going\s{1,3}to|gonna|(?:is|are|am)\s{1,3}(?:(?:now|all|still|not|also)\s{1,3})?(?:to\s{1,3}be|due|set|booked|scheduled|planned|expected|pencilled|confirmed|\p{L}{2,}ing)|needs?|must|should|ha(?:ve|s)\s{1,3}to|let['’]s|deadline)(?![\p{L}])|['’](?:ll(?![\p{L}])|(?:s|re|m)\s{1,3}(?:(?:now|all|still|not|also)\s{1,3})?(?:due|booked|scheduled|\p{L}{2,}ing)(?![\p{L}]))/iu;
/** "Booked in for 4 December", with the day right after it. */
const BOOKED = /(?:^|[^\p{L}])(?:(?:booked|scheduled|planned|pencilled|slated|expected|due|needed|promised|wanted|confirmed)(?:\s{1,3}(?:in|back|here|out))?\s{1,3}(?:for|by|before)|(?:booked|scheduled|expected|due)\s{1,3}(?:on|in)|due)\s{1,3}(?:the\s{1,3})?$/iu;
/** Or a verb that says so of something with no year in it. */
const HAPPENS = /(?:^|[^\p{L}])(?:start|open|begin|launch(?:e)?|arrive|land|leave|move|return|meet|happen|finishe?|ship|kick|come|goe?|fly|flie|switche?|change)s?(?![\p{L}])|(?:^|[^\p{L}])(?:is|are)\s{1,3}on(?![\p{L}])/iu;
const BY = /(?:^|[^\p{L}])(?:by|before|on|for|from|due)\s{1,3}(?:the\s{1,3})?$/iu;

/** Whether a clause with a day in it says something was going to happen then. */
function plans(clause: string, before: string, facts: { year: boolean; firm: boolean }): boolean {
  if (isOver(clause) || wayOf(clause) === 'back' || EVERY_YEAR.test(clause) || MAYBE_SO.test(clause)) return false;
  if (WILL.test(clause) || BOOKED.test(before)) return true;
  // "The lease starts on 1 July 2024" stays true for good; "we open on 4 December" does not.
  if (!facts.year && HAPPENS.test(clause)) return true;
  // "Ring Sam by 4 December"; or a day that could only be ahead, "tomorrow" or "next week".
  return facts.firm || (BY.test(before) && wayOf(clause) === 'ahead' && !HAPPENS.test(clause) && !/(?:^|[^\p{L}])(?:is|are)(?![\p{L}])/iu.test(clause));
}

/** The marks of a box a line stands in. */
const IN_BOX = /^\s*(?:>\s?)+/;

const sentenceOf = (line: string, from: number, to: number): { start: number; end: number } => {
  const lead = line.slice(Math.max(0, from - 400), from);
  const start = Math.max(0, from - lead.length + Math.max(0, ...[...lead.matchAll(/[.!?]\s+(?=[\p{Lu}\d“"*_[])/gu)].map((m) => m.index + m[0].length)));
  const end = line.slice(to, to + 400).search(/[.!?](?:\s|$)/);
  return { start, end: end < 0 ? Math.min(line.length, to + 400) : to + end + 1 };
};

/** Whether the line says anything beside its day: "tomorrow" on its own is half a list. */
const says = (line: string, from: number, to: number) => /\p{L}{2,}/u.test(`${line.slice(Math.max(0, from - 200), from)} ${line.slice(to, to + 200)}`);

interface Found {
  kind: 'plan' | 'until';
  span: Span;
  at: { from: number; day: number; to: number };
  leans: boolean;
  /** The year isn't written, and it could have been another. */
  loose: boolean;
  /** Said loosely: "in about three weeks". */
  about?: boolean;
}

function foundIn(l: OwnLine, n: GoneNote, today: string): Found | null {
  const task = TASK_LINE.exec(l.text.replace(IN_BOX, ''));
  if (l.table || l.entry || MARKED.test(l.text) || (task && isBoxDone(task[2])) || l.under.some((h) => h.length < 80 && LOG_HEAD.test(h))) return null;
  const words = plainOnly(l.text);
  const written = writtenOf(l, n.days);
  const near = written ?? { from: n.made ?? n.changed, to: n.changed };
  const all: (Found & { fair: boolean })[] = [];
  const add = (from: number, day: number, to: number, span: Span, facts: { year: boolean; firm: boolean; loose: boolean; about?: boolean; label: boolean }, leans: boolean) => {
    const c = clauseAt(words, from, to);
    const before = words.slice(c.start, day);
    const until = UNTIL.test(before);
    const asked = /^[^.!?]{0,240}\?/.test(words.slice(to, to + 242));
    // "Today: tasting at three" is a heading in a line.
    const { start, end } = sentenceOf(l.text, from, to);
    const fair = !asked && says(l.text, from, to) && !SETTLED.test(l.text.slice(start, end)) && !(facts.label && /^\s?:/.test(words.slice(to, to + 2))) && (until ? !isOver(c.words) && !EVERY_YEAR.test(c.words) && !MAYBE_SO.test(c.words) : plans(c.words, before, facts));
    all.push({ kind: until ? 'until' : 'plan', span, at: { from, day, to }, leans, loose: facts.loose, about: facts.about, fair });
  };
  const dates = saidDates(words, near);
  // So many days in one line is a list of them, not something said.
  if (dates.length > 12) return null;
  const early = new Map(saidDates(words, oneDay(near.from)).map((d) => [d.from, d.day]));
  for (const d of dates) {
    // A task with its day written is late on the Tasks page already.
    if (task) return null;
    const lead = /(?:by|before|on|until|till|from|due)\s{1,3}(?:the\s{1,3})?$/i.exec(words.slice(Math.max(0, d.from - 24), d.from))?.[0].length ?? 0;
    add(d.from - lead, d.from, d.to, oneDay(d.day), { year: d.year, firm: false, loose: !d.year && early.get(d.from) !== d.day, label: true }, false);
  }
  const leaning = written ? dayWordsIn(l.text) : [];
  if (leaning.length > 12) return null;
  if (written)
    for (const w of leaning) {
      const means = meantIn(w, written);
      if (!means || w.way === 'back' || w.way === 'either') continue;
      // It holds until the later of the two days it could be.
      const span = means.or && means.or.to > means.to ? means.or : means;
      // "This week" and "today" are a plan only when something is said to be going to happen in them.
      add(w.from, w.day, w.to, span, { year: false, firm: w.way === 'ahead' && (/^(?:by|before|due)$/.test(w.lead) || /morrow|tmrw|next|^in\s|new\syear|p[ōo]p[ōo]/i.test(w.words)), loose: false, about: means.about, label: w.way === 'now' }, true);
    }
  // A day still to come in the same line means it isn't finished with.
  if (!all.length || all.some((f) => f.span.to >= today)) return null;
  return all.filter((f) => f.fair).toSorted((a, b) => b.span.to.localeCompare(a.span.to))[0] ?? null;
}

// ── Old facts ────────────────────────────────────────────────────────────────────────────────────────────────────────

const FACTS: readonly [RegExp, string][] = [
  [/(?:^|[^\p{L}])(?:currently|at the moment|at present|for now|these days|right now|as it stands)(?![\p{L}])/iu, 'says how things are now'],
  [/(?:^|[^\p{L}])(?:code|pin|password|passcode|combination)\s{1,3}(?:is|for [\w ]{1,30} is|:)\s{0,3}\S*\d/iu, 'has a code in it'],
  [/(?:^|[^\p{L}\p{N}])(?:\$|A\$|NZ\$|£|€)\s?\d[\d,]*(?:\.\d\d)?\s{0,3}(?:a|an|per|each|\/|every|plus|an? hour|for)(?![\p{L}])|(?:costs?|price|charges?|rate|fee|rent)\s(?:is|are|of)?\s{0,3}(?:about |around )?(?:\$|£|€)\s?\d/iu, 'has a price in it'],
  [/(?<![\p{L}\p{N}])(?:\+?6[14]\s?\(?0?\)?\s?|\(?0)[2-9]\)?(?:[\s-]?\d){7,8}(?!\d)|(?<!\d)1[38]00(?:[\s-]?\d){6}(?!\d)/u, 'has a phone number in it'],
  [/(?<![\p{L}\p{N}/])\d{1,5}[a-z]?\s{1,2}(?:\p{Lu}[\p{L}'’]+\s{1,2}){1,3}(?:Street|St|Road|Rd|Avenue|Ave|Lane|Drive|Dr|Place|Court|Ct|Crescent|Cres|Parade|Pde|Terrace|Tce|Highway|Hwy)(?![\p{L}])/u, 'has an address in it'],
];
/** A year without a change, and at least this many notes leading to it. */
const OLD_DAYS = 365;
const OLD_LINKS = 3;

function oldIn(n: GoneNote, today: string): GoneLine[] {
  if (daysFrom(n.changed, today) < OLD_DAYS || n.links < OLD_LINKS) return [];
  const lines = ownLines(n.text, (l) => l.length < 2000 && FACTS.some(([re]) => re.test(l))).filter((l) => !l.entry && !l.under.some((h) => LOG_HEAD.test(h)));
  const ranked = lines.flatMap((l) => {
    const i = FACTS.findIndex(([re]) => re.test(plainOnly(l.text)));
    return i < 0 ? [] : [{ l, i }];
  }).sort((a, b) => a.i - b.i);
  const first = ranked[0];
  if (!first) return [];
  return [{ kind: 'old', path: n.path, title: n.title, line: first.l.line, text: first.l.text, words: plainText(first.l.text).slice(0, 400), day: n.changed, key: `old\n${lineKey(first.l.text)}`, why: `It ${FACTS[first.i][1]}. The note hasn’t changed since ${sayDay(n.changed, today)}, and ${n.links} notes lead to it.`, ...(ranked.length > 1 && { more: ranked.length - 1 }) }];
}

// ── The whole of it ──────────────────────────────────────────────────────────────────────────────────────────────────

const dueIn = (n: GoneNote, today: string): GoneLine[] => {
  const c = checkedOf(n.props);
  const row = (day: string, why: string): GoneLine[] => [{ kind: 'check', path: n.path, title: n.title, line: -1, text: '', words: n.title, day, why, key: `check\n${n.path.toLowerCase()}` }];
  if (c?.wrong) return row(c.wrong, `You said it was out of date on ${sayDay(c.wrong, today)}.`);
  return c?.again && c.again <= today ? row(c.again, `Checked on ${sayDay(c.on, today)}, and good until ${sayDay(c.again, today)}.`) : [];
};

function why(f: Found, today: string): string {
  const { from, to } = f.span;
  const long = daysFrom(from, to) > 7;
  const day = `${f.about && !long ? 'about ' : ''}${f.loose ? saySpan(f.span, today).replace(/^\p{L}{3} | \d{4}$/gu, '') : saySpan(f.span, today)}`;
  const when = f.loose || long ? '' : `, ${sayAgo(to, today)}`;
  if (f.kind === 'until') return `It was to hold until ${day}${when}.`;
  return `It was to happen ${f.about && !long ? '' : from === to ? 'on ' : long ? 'in ' : 'from '}${day}${when}.`;
}

const MOST = 3;
/** The lines of one note that have gone by, and the note itself when it is due to be looked at. */
export function goneIn(n: GoneNote, today: string): GoneLine[] {
  if (isPrivatePath(n.path) || n.aside) return [];
  const due = dueIn(n, today);
  if (!isAboutNow(n)) return due;
  const lines = ownLines(n.text, (l) => l.length < 20_000 && (/\d/.test(l) || mayLean(l) || /until|till/i.test(l))).flatMap((l): GoneLine[] => {
    const f = foundIn(l, n, today);
    if (!f) return [];
    const { start, end } = sentenceOf(l.text, f.at.from, f.at.to);
    const words = plainText((l.text.length > 220 ? l.text.slice(start, end) : l.text).replace(IN_BOX, ''));
    return [{ kind: f.kind, path: n.path, title: n.title, line: l.line, text: l.text, words, why: why(f, today), day: f.span.to, at: f.at, said: plainText(l.text.slice(f.at.from, f.at.to)), ...(f.leans && { leans: true }), ...((f.about || f.span.from !== f.span.to) && { long: true }), ...(TASK_LINE.test(l.text.replace(IN_BOX, '')) && { task: true }), key: lineKey(l.text) }];
  });
  // An old plan gives three lines, not a page of them; the next is there once one is dealt with.
  const few = lines.length > MOST ? lines.toSorted((a, b) => b.day.localeCompare(a.day)).slice(0, MOST).map((l, i) => (i === MOST - 1 ? { ...l, more: lines.length - MOST } : l)) : lines;
  return [...due, ...few, ...oldIn(n, today)];
}
