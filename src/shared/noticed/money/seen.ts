// Where a thing was last seen, from what the notes say in passing: "lent the ladder to Tom", "the spare key is with Dana",
// "put the warranty in the blue folder". What was said last holds, and a line saying it came back ends it. A thing still to
// be done, a recipe's steps and a meeting moved to Friday are not things put somewhere. Pure.

import { daysSaid } from '../../carry/written';
import { nameInLine } from '../../notes-list';
import { plainText } from '../../plain-text';
import { rootsOf } from '../../usual';
import { fullDay, upper } from '../say';
import type { All, From, SeenNote } from '../types';
import { tablesIn } from './tables';

export interface Seen {
  thing: string;
  /** "with Tom", "in the shed"; '' when all that is said is that it came back. */
  where: string;
  back?: true;
  /** Said only as where it is, not as where somebody put it: enough for a question, not for a bare word. */
  weak?: true;
  /** The day it was said, and whether it can be told as "since". */
  day: string;
  since?: true;
  from: From;
}
interface Read extends Seen { roots: string[]; head: string; at: number; words: string[] }

const ART = String.raw`(?:(?:the|my|our|your|his|her|their|both|all the|\p{Lu}[\p{L}]+[’']s)\s+)`;
const THING = String.raw`((?:\p{L}[\p{L}\d’'-]*\s+){0,4}?\p{L}[\p{L}\d’'-]*)`;
const WHO = String.raw`((?:(?:my|our|the)\s+)?(?:\p{Lu}[\p{L}’'-]+(?:\s+\p{Lu}[\p{L}’'-]+){0,2}|mum|dad|mother|father|sister|brother|neighbours?|next door|boss|landlord|builders?|office)(?:\s+next door)?)`;
const IN = String.raw`(in|inside|on|under|underneath|behind|above|at|by|beside|next to|on top of|with|into)`;
const PLACE = String.raw`((?:[\p{L}\d’'-]+\s*){1,9})`;
const re = (s: string) => new RegExp(s, 'iu');
// Names must start with a capital, so what holds one is read with its capitals.
const cased = (s: string) => new RegExp(s, 'u');
const PUT = '(?:[Pp]ut|[Ll]eft|[Ss]tored|[Ss]tashed|[Pp]acked|[Hh]id|[Hh]ung|[Tt]ucked|[Mm]oved|[Ll]ocked)';
const FORMS: { re: RegExp; read(m: RegExpExecArray): { thing: string; where: string; back?: true; weak?: true; put?: true } | null }[] = [
  // It came back.
  { re: re(String.raw`\b(?:got|brought|gave|had|has|given|handed|dropped|sent|picked|took)\s+${ART}?${THING}\s+back(?:\s+(?:from|to)\s+[\p{L} ’'-]+?)?(?:\s+(in|inside|on|under|behind|at)\s+${PLACE})?`), read: (m) => ({ thing: m[1], where: m[2] ? `${m[2]} ${m[3]}` : '', back: true }) },
  { re: re(String.raw`\b(?:returned|brought back|gave back|collected|picked up)\s+${ART}${THING}(?=\s+(?:from|to|today|yesterday|this|last|on)\b|[.,;!]|$)`), read: (m) => ({ thing: m[1], where: '', back: true }) },
  { re: re(String.raw`${ART}?${THING}\s+(?:is|are|came|come|has come|have come|was|were)\s+(?:now\s+)?(?:back|returned)\b(?:\s+(in|inside|on|under|behind|at)\s+${PLACE})?`), read: (m) => ({ thing: m[1], where: m[2] ? `${m[2]} ${m[3]}` : '', back: true }) },
  // It went to somebody.
  { re: cased(String.raw`\b(?:[Ll]ent|[Ll]end|[Ll]oaned)\s+(?:out\s+)?${ART}?${THING}\s+(?:out\s+)?to\s+${WHO}`), read: (m) => ({ thing: m[1], where: `with ${m[2]}` }) },
  { re: cased(String.raw`\b(?:[Ll]ent|[Ll]oaned)\s+${WHO}\s+${ART}${THING}(?=[.,;!]|\s+(?:for|until|on|over|this|so|to)\b|$)`), read: (m) => ({ thing: m[2], where: `with ${m[1]}` }) },
  { re: cased(String.raw`${WHO}\s+(?:has\s+)?(?:borrowed|took home|has got|still has|has)\s+(?:the|my|our)\s+${THING}(?=[.,;!]|\s+(?:for|until|since|on|over|this|so|to|again|still)\b|$)`), read: (m) => (/^(?:We|You|They|He|She|It|I|This|That)$/.test(m[1]) ? null : { thing: m[2], where: `with ${m[1]}`, ...(/borrowed|took home|still has/.test(m[0]) ? {} : { weak: true as const }) }) },
  { re: cased(String.raw`\b(?:[Bb]orrowed)\s+(?:the|a|an)\s+${THING}\s+from\s+${WHO}`), read: (m) => ({ thing: m[1], where: `with you, from ${m[2]}` }) },
  { re: cased(String.raw`\b(?:[Gg]ave|[Hh]anded)\s+${ART}${THING}\s+to\s+${WHO}`), read: (m) => ({ thing: m[1], where: `with ${m[2]}`, weak: true }) },
  // It was put somewhere.
  { re: re(String.raw`(?:^|[\s,;(])${PUT}\s+(?:away\s+)?${ART}${THING}\s+(?:back\s+|away\s+)?${IN}\s+${PLACE}`), read: (m) => ({ thing: m[1], where: `${m[2]} ${m[3]}`, put: true }) },
  { re: re(String.raw`(?:^|[\s,;(])(?:moved)\s+${ART}${THING}\s+to\s+((?:the|my|our|\p{L}+[’']s)\s+[\p{L}\d’' -]+)`), read: (m) => ({ thing: m[1], where: `in ${m[2]}`, put: true }) },
  // It is said to be there.
  { re: re(String.raw`(?:^|[.,;]\s+|\b(?:and|but|so)\s+)${ART}?${THING}\s+(?:is|are)\s+(?:now\s+|still\s+|always\s+)?(?:kept|stored|locked)\s+${IN}\s+${PLACE}`), read: (m) => ({ thing: m[1], where: `${m[2]} ${m[3]}` }) },
  { re: re(String.raw`(?:^|[.,;]\s+|\b(?:and|but|so)\s+)${ART}?${THING}\s+(?:lives?|hangs?)\s+${IN}\s+${PLACE}`), read: (m) => ({ thing: m[1], where: `${m[2]} ${m[3]}`, weak: true }) },
  { re: cased(String.raw`(?:^|[.,;]\s+)(?:[Tt]he\s+|[Mm]y\s+|[Oo]ur\s+)?${THING}\s+(?:is|are)\s+(?:now\s+|still\s+)?with\s+${WHO}`), read: (m) => ({ thing: m[1], where: `with ${m[2]}` }) },
  { re: re(String.raw`(?:^|[.,;]\s+|\b(?:and|but|so)\s+)${ART}${THING}\s+(?:is|are)\s+(?:now\s+|still\s+)?${IN}\s+${PLACE}`), read: (m) => ({ thing: m[1], where: `${m[2]} ${m[3]}`, weak: true }) },
  // A list of things and where they are.
  { re: cased(String.raw`^${THING}\s*(?::|\s[–—-])\s*(?:[Ll]ent to|[Ww]ith|[Ll]oaned to)\s+${WHO}`), read: (m) => ({ thing: m[1], where: `with ${m[2]}` }) },
  { re: re(String.raw`^${THING}\s*(?::|\s[–—-])\s*${IN}\s+${PLACE}`), read: (m) => ({ thing: m[1], where: `${m[2]} ${m[3]}`, weak: true }) },
];
/** Not said to have happened. */
const NOT_YET = /\?|\b(?:should|could|would|might|may|will|shall|must|can|cannot|can[’']t|if|never|not|don[’']t|didn[’']t|want(?:s|ed)?|needs?|need(?:ed)? to|remember|please|ask(?:ed|s)?|going to|wants to|plan|idea|has to|have to|let[’']s|used to|once)\b/i;
/** Nothing you can lose. */
const NO_THING = /\b(?:it|this|that|them|these|those|he|she|they|we|you|i|there|here|which|what|who|one|day|week|date|time|meeting|call|deadline|opening|price|question|job|task|step|project|event|talk|vote|idea|point|name|words?|word|email|message|note|pressure|focus|blame|order|decision|hour|start|end|rest|most|half|money|number|line|plan|trip|visit|lesson|class|shift|door|lights?|window|kettle|oven|heating|phone call|team|crew|people|kids|children|everyone|nobody|work|thing|things|stuff|report|update|review|answer|look|go|trouble|weather|house|party|dinner|lunch|breakfast|session|match|game|appointment)$/i;
/** What somebody did, not what they held: "given up and gone back to their cars", "has gone back". */
const NO_START = /^(?:(?:gone|come|been|went|going|never|not)(?=\s|$)|(?:up|down|off|on|in|away)(?=\s+and\b|$))/i;
const NO_PLACE = /^(?:in|on|at|by|with|into|under|inside|behind)\s+(?:(?:the|a|an|its|his|her|their|my|our)\s+)?(?:list|risk|once|least|calendar|diary|agenda|plan|budget|notes?|report|email|order|spreadsheet|system|record|hold|time|track|place|trouble|charge|progress|use|sale|offer|order|way|end|start|beginning|middle|morning|afternoon|evening|night|weekend|week|month|year|summer|winter|spring|autumn|past|future|case|doubt|question|review|discussion|full|total|general|good|bad|great|mind|play|works?|same|other|next|last|first|air|cards?|table|line|fire|it|this|that|them|us|me|him|which|what|front|back|two|three|four|five|six|\d+)\b/i;
const NO_DAY = /\b(?:mon|tues|wednes|thurs|fri|satur|sun)days?\b|\b(?:january|february|april|june|july|august|september|october|november|december)\b|\b\d{1,2}(?::\d\d)?\s?(?:am|pm)\b|\b(?:tomorrow|tonight|noon|midday)\b/i;
const STOP = /\s+(?:until|till|because|so|for|since|when|after|before|while|where|which|who|that|and|but|as|if|then|today|yesterday|this|last|on\s+(?:mon|tues|wednes|thurs|fri|satur|sun)day|on\s+(?:the\s+)?\d+|from|to)\b.*$/i;

function clean(got: { thing: string; where: string; back?: true }): { thing: string; where: string } | null {
  const thing = got.thing.replace(/^(?:the|my|our|your|a|an|some|now|just|also|then|out|back|over|i|we|and)\s+/gi, '').replace(/\s+(?:is|are|was|now|out|away|over)$/i, '').trim();
  let where = got.where.replace(/\binto\b/i, 'in').replace(/\s+/g, ' ').trim();
  if (!/^with you, from /.test(where)) where = where.replace(STOP, '').replace(/\s+(?:now|again|too|today|yesterday|there|here|just|safely|ok|okay)$/i, '').trim();
  if (!thing || thing.split(/\s+/).length > 5 || NO_THING.test(thing) || NO_START.test(thing) || /\d{3}/.test(thing) || !rootsOf(thing).length) return null;
  if (!got.back && (!where || /^\S+$/.test(where))) return null;
  if (where && (NO_PLACE.test(where) || NO_DAY.test(where))) return got.back ? { thing, where: '' } : null;
  return { thing, where };
}
const headOf = (thing: string): string => rootsOf(thing.split(/\s+(?:of|for|from|with)\s+/i)[0]).at(-1) ?? '';

function readNote(n: SeenNote, today: string): Read[] {
  const out: Read[] = [];
  const dated = n.is === 'day' || n.is === 'letter' || n.is === 'meeting';
  const put = (got: { thing: string; where: string }, line: number, words: string, day: string, sure: boolean, more: { back?: true; weak?: true }) => {
    const roots = rootsOf(got.thing);
    out.push({ thing: got.thing, where: got.where, day, ...(sure ? { since: true as const } : {}), ...more, roots, head: headOf(got.thing), at: line, words: got.thing.toLocaleLowerCase('en-AU').split(/\s+/), from: { path: n.path, line, title: n.title, words, day } });
  };
  if (/\|/.test(n.text) && /lent to|borrowed by|who has it|kept in|where it is|stored/i.test(n.text)) {
    for (const t of tablesIn(n.text)) {
      const at = t.head.findIndex((h, i) => i > 0 && /^(?:lent to|loaned to|borrowed by|who has it|kept in|where it is|stored(?: in)?)$/i.test(plainText(h).trim()));
      const on = t.head.findIndex((h) => /^(?:since|lent|date|when|from|on)$/i.test(plainText(h).trim()));
      if (at < 0) continue;
      for (const r of t.rows) {
        const [thing, where] = [plainText(r.cells[0]?.words ?? '').trim(), plainText(r.cells[at]?.words ?? '').trim()];
        const day = on < 0 ? undefined : daysSaid(r.cells[on]?.words ?? '', n.day)[0]?.iso;
        if (!thing || !where || /^[-–—]$/.test(where) || !rootsOf(thing).length) continue;
        put({ thing, where: /kept|stored|where/i.test(t.head[at]) ? (/^(?:in|on|at|under|with|behind|by)\b/i.test(where) ? where : `in ${where}`) : `with ${where}` }, r.line, r.raw.trim(), day && day <= today ? day : n.day, !!day && day <= today, {});
      }
    }
  }
  if (!/\b(?:lent|lend|loaned|borrowed|back|returned|collected|picked up|put|left|stored|stashed|packed|hid|hung|tucked|moved|locked|gave|handed|with|kept|lives?|hangs?|has|is|are|in|under)\b/i.test(n.text)) return out;
  let code = false;
  let front = /^---\r?\n/.test(n.text);
  n.text.split(/\r?\n/).forEach((raw, line) => {
    if (front) { if (line && /^---\s*$/.test(raw)) front = false; return; }
    if (/^\s*(?:```|~~~)/.test(raw)) { code = !code; return; }
    if (code || raw.length > 1200 || /^\s*(?:#{1,6}\s|\||<!--|\{|[-*+]\s+\[[^xX]\]|!\[)/.test(raw) || !/[\p{L}]{3}/u.test(raw)) return;
    const done = /^\s*[-*+]\s+\[[xX]\]/.test(raw);
    const ticked = done ? /✅️?\s*(\d{4}-\d{2}-\d{2})/u.exec(raw)?.[1] : undefined;
    const text = plainText(raw.replace(/^\s*(?:>\s*)*(?:[-*+]|\d+[.)])?\s*(?:\[[xX]\]\s+)?/, '').replace(/[📅✅⏳🛫➕]️?\s*\d{4}-\d{2}-\d{2}/gu, ' ')).replace(/\s+/g, ' ').trim();
    for (const s of text.split(/(?<=[.!?])\s+(?=[\p{Lu}\d])/u)) {
      if (s.length < 8 || s.length > 320 || (!done && s.endsWith('?'))) continue;
      for (const f of FORMS) {
        const m = f.re.exec(s);
        const got = m && f.read(m);
        const is = got && clean(got);
        if (!m || !got || !is) continue;
        // Why it went, or until when, is no doubt that it did: “lent the ladder to Tom so he can get at the gutters”.
        const end = m.index + m[0].length;
        if (!done && NOT_YET.test(s.slice(0, end) + s.slice(end).replace(/\b(?:so|because|until|till|before|while)\b.*$/iu, ''))) continue;
        const said = daysSaid(s, n.day).filter((d) => d.iso <= today).at(-1)?.iso;
        // "Put the butter in the pan" in a recipe is told to anybody: it needs a day, or somebody who did it.
        if (got.put && !dated && !done && !said && !/\b(?:I|we)\b(?:\s+(?:have|just|then|also))*\s+\p{L}+/iu.test(s.slice(0, m.index + m[0].indexOf(' ') + 8))) continue;
        put(is, line, s, ticked ?? said ?? n.day, !!(ticked ?? said) || dated, { ...(got.back ? { back: true as const } : {}), ...(got.weak ? { weak: true as const } : {}) });
        break;
      }
    }
  });
  return out;
}

/** Every line that says where a thing is, the latest first. */
const seenIn = (all: All): Read[] => all.notes.flatMap((n) => (n.is === 'project' && !/lent|borrow|put|left/i.test(n.text) ? [] : all.kept(n, (x) => readNote(x, all.today))))
  .sort((a, b) => b.day.localeCompare(a.day) || (a.from.path === b.from.path ? b.at - a.at : a.from.path.localeCompare(b.from.path)));
let had: { notes: All['notes']; of: Read[] } | null = null;

/** "Ladder, with Tom", and beside it "since 3 October", or the note that says it when no day is known. */
export function seenWords(s: Seen, today: string): { what: string; aside: string } {
  const where = s.back ? `back${s.where ? ` ${s.where}` : ''}` : s.where.replace(/^with you, from /, 'borrowed from ');
  const day = s.day === today ? 'since today' : `since ${fullDay(s.day, today)}`;
  return { what: `${upper(s.thing)}, ${where}`, aside: s.since ? day : `in “${nameInLine(s.from.title)}”` };
}

const ASKS = /^(?:where(?:[’']?s|\s+(?:is|are|did\s+(?:i|we)\s+(?:put|leave)|have\s+(?:i|we)\s+(?:put|left)|has|do\s+(?:i|we)\s+keep))|who(?:[’']?s|\s+has|\s+is)?\s+(?:got|has|borrowed)|who\s+has|(?:i[’']?ve\s+)?lost|last\s+seen|find)\s+/i;

/** Where the things some typed words name were last seen, the most likely first: at most three. */
export function whereIs(all: All, typed: string): Seen[] {
  const text = typed.trim().replace(/[\s?!.]+$/, '');
  const asks = ASKS.test(text);
  const q = rootsOf(text.replace(ASKS, '').replace(/\b(?:now|gone|got to|at the moment|kept)$/i, ''));
  if (!q.length || q.length > 5 || (!asks && text.split(/\s+/).length > 4)) return [];
  if (had?.notes !== all.notes) had = { notes: all.notes, of: seenIn(all) };
  const people = new Set(all.known.flatMap((p) => [p.toLowerCase(), p.split(/\s+/)[0].toLowerCase()]));
  const out: Read[] = [];
  for (const s of had.of) {
    if (!s.head || !q.includes(s.head) || people.has(s.thing.toLowerCase())) continue;
    const [more, less] = [q.every((r) => s.roots.includes(r)), s.roots.every((r) => q.includes(r))];
    if (!more && !(asks && less)) continue;
    // What was said last about a thing holds: “the ladder” is the long one too. The short ladder is another.
    if (out.some((o) => o.words.every((w) => s.words.includes(w)) || (o.back && s.words.every((w) => o.words.includes(w))))) continue;
    out.push(s);
  }
  return out.filter((s) => asks || !s.weak).slice(0, 3).map(({ roots: _r, head: _h, at: _a, words: _w, ...s }) => s);
}
