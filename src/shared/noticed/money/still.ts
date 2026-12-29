// What was written down a year ago and may not be so any more: a price, a phone number, opening hours, an address, a rule,
// in a note nobody has touched since. A record of a day, something saved from elsewhere, a project that is over and a note
// already marked as checked are left alone. Pure.

import { checkedOf } from '../../checked';
import { daysSaid } from '../../carry/written';
import { isFinished } from '../../finished';
import { addDays } from '../../hub';
import { plainText } from '../../plain-text';
import { inMonth } from '../say';
import type { All, SeenNote } from '../types';
import { costsOf } from './said';

export type StillIs = 'price' | 'phone' | 'hours' | 'address' | 'rule';
export interface StillFact {
  is: StillIs;
  line: number;
  /** The line as it stands, and as it reads. */
  raw: string;
  words: string;
  /** The part of it to change: the line's words, or in a table the cell that says it. */
  from: number;
  to: number;
}
export interface Still {
  path: string;
  title: string;
  /** The day it was last changed, and that month in words. */
  day: string;
  since: string;
  /** At most three; `more` of them are in the note. */
  facts: StillFact[];
  more: number;
  /** What it is put away by. */
  key: string;
}

const PHONE = /(?<![\d$£€.,/-])(?:\+\d{1,3}[ -]?)?(?:\(\d{2,4}\)[ -]?\d{3,4}[ -]?\d{3,4}|0\d(?:[ -]?\d){7,8}|1[38]00[ -]?\d{3}[ -]?\d{3}|\d{3}[ -]\d{3}[ -]\d{4})(?![\d/])/;
const CLOCK = String.raw`(?:\d{1,2}(?:[:.]\d{2})?\s?(?:am|pm)|\d{1,2}[:.]\d{2}|noon|midday|midnight|dusk|dark|late)`;
const HOURS = new RegExp(String.raw`\b(?:open(?:s|ing\s+(?:hours|times))?|hours|clos(?:ed|es)|shuts)\b[^.;]{0,60}?(?:${CLOCK}|\d{1,2}\s?(?:–|-|to)\s?\d{1,2}\b(?!\s*(?:\p{L}|%|°))|\b(?:mon|tues|wednes|thurs|fri|satur|sun)days?\b)`, 'iu');
const ADDRESS = /\b\d{1,5}[A-Za-z]?(?:\/\d{1,5})?\s+(?:\p{Lu}[\p{L}’'-]+\s+){1,3}(?:Street|St|Road|Rd|Avenue|Ave|Lane|Ln|Drive|Dr|Court|Ct|Place|Pl|Parade|Pde|Terrace|Tce|Crescent|Cres|Highway|Hwy|Way|Wharf|Esplanade|Boulevard|Blvd|Close|Quay|Square)\b/u;
/** Said as where a place is, not as somewhere something happened. */
const PLACED = /^\W*\d|^[^:]{2,40}:|,|\b(?:address|deliver(?:y|ies)?|post|send|located|parking|entrance|office|shop|is at|are at|lives? at|find (?:us|them))\b/i;
const RULE = /\b(?:must(?: not|n[’']t)?|not allowed|allowed|no more than|at most|maximum|limit(?:ed)? (?:is|to|of)|needs? (?:a|an) \p{L}* ?(?:permit|licence|ticket|pass)|permits?|bins? (?:go|goes)|collected (?:on|every)|(?:days|weeks|months?)[’']? notice)\b/iu;
const RULED = /\d|\b(?:mon|tues|wednes|thurs|fri|satur|sun)days?\b|\b(?:permit|licence|council)\b/i;
const PRICED = /\b(?:price|cost|costs|rate|rates|fee|fees|hire|fare|rent|ticket|tickets|entry|charge|charges|levy|membership|per|each)\b/i;
const SUM = /[$£€]\s?\d/;
/** Not said as so now, or not to be shown. */
const LEAVE = /\?|~~|https?:\/\/|\b(?:was|were|used to|previously|no longer|expired|cancelled|quoted?|paid|received|sent|sold|maybe|perhaps|about|around|if|we should|need to|i must|we must|you must|password|passcode|pin|secret|licence key|api key|wi-?fi|login|combination)\b/i;
const NOT_HERE = /(?:^|\/)(?:archived?|old|journal|daily|diary|reading|saved|clippings|publications?|recipes?|templates?|spending|receipts?|invoices?|transcripts?|meetings?|quotes?)(?:\/|$)/i;
const NOT_TYPE = /^(?:bill|subscription|upkeep|appliance|vehicle|article|book|recipe|publication|edition|clipping|receipt|invoice|expense|spending|design|canvas|goal|trip|transcript|meeting|email|quote|highlights?)$/i;

function factsOf(n: SeenNote, today: string): StillFact[] {
  const out: StillFact[] = [];
  const priced = new Set(costsOf(n, today).filter((c) => !c.total && (c.per || PRICED.test(`${c.raw} ${n.title}`))).map((c) => c.line));
  let code = false;
  const lines = n.text.split(/\r?\n/);
  let front = /^---\s*$/.test(lines[0] ?? '');
  lines.forEach((raw, line) => {
    if (front) { if (line && /^---\s*$/.test(raw)) front = false; return; }
    if (/^\s*(?:```|~~~)/.test(raw)) { code = !code; return; }
    if (code || raw.length > 400 || !/[\p{L}\d]/u.test(raw) || /^\s*(?:#|>|<|!\[|\{|[-*+]\s+\[)/.test(raw) || /^[\s|:-]+$/.test(raw)) return;
    if (LEAVE.test(raw) || /\b(?:19|20)\d\d\b/.test(raw) || daysSaid(raw, n.day).length) return;
    const words = plainText(raw.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '').replace(/^\s*\||\|\s*$/g, '').replace(/(?:\s*\|)+\s*/g, ', ')).replace(/\s+/g, ' ').trim();
    if (words.length < 6 || words.length > 220) return;
    const is: StillIs | null = PHONE.test(words) ? 'phone' : HOURS.test(words) ? 'hours' : priced.has(line) || (SUM.test(words) && PRICED.test(words) && !/\btotal\b/i.test(words)) ? 'price' : ADDRESS.test(words) && PLACED.test(words.slice(0, ADDRESS.exec(words)!.index + 1)) ? 'address' : RULE.test(words) && RULED.test(words) ? 'rule' : null;
    if (!is) return;
    let [from, to] = [/^\s*(?:(?:[-*+]|\d+[.)])\s+)?/.exec(raw)![0].length, raw.trimEnd().length];
    if (/^\s*\|/.test(raw)) {
      const cells = [...raw.matchAll(/(?<=\|)[^|]+(?=\||$)/g)].filter((c) => /\d/.test(c[0]));
      const cell = cells.find((c) => (is === 'phone' ? PHONE : is === 'price' ? SUM : is === 'address' ? ADDRESS : /\d/).test(c[0])) ?? cells[0];
      if (!cell) return;
      from = cell.index + (cell[0].length - cell[0].trimStart().length);
      to = from + cell[0].trim().length;
    }
    out.push({ is, line, raw, words, from, to });
  });
  return out;
}

const WORTH: Record<StillIs, number> = { phone: 3, hours: 3, price: 3, address: 2, rule: 2 };
/** The notes with something in them that was so a year ago, what is likeliest to matter first, then the latest written. */
export function stillOf(all: All): Still[] {
  const before = addDays(all.today, -365);
  return all.notes.flatMap((n): (Still & { worth: number })[] => {
    if ((n.is !== 'note' && n.is !== 'person') || n.changed > before || /\b20\d\d\b|\bversion \d/i.test(n.title) || NOT_HERE.test(n.path.slice(0, n.path.lastIndexOf('/') + 1)) || NOT_TYPE.test(String(n.props.type ?? '')) || n.props.source || n.props.url || n.props.author) return [];
    if (checkedOf(n.props) || isFinished(String(n.props.status ?? '')) || all.project(n.project)?.over) return [];
    const facts = all.kept(n, (x) => factsOf(x, all.today));
    if (!facts.length) return [];
    const kinds = new Set(facts.map((f) => f.is));
    // One of each kind before a second of any.
    const first = facts.filter((f, i) => facts.findIndex((x) => x.is === f.is) === i);
    const shown = [...first, ...facts.filter((f) => !first.includes(f))].slice(0, 3).toSorted((a, b) => a.line - b.line);
    return [{ path: n.path, title: n.title, day: n.changed, since: inMonth(n.changed, all.today), facts: shown, more: facts.length - shown.length, key: `${n.path}\n${n.changed}`, worth: [...kinds].reduce((s, k) => s + WORTH[k], 0) }];
  }).sort((a, b) => b.worth - a.worth || b.day.localeCompare(a.day) || a.path.localeCompare(b.path)).map(({ worth: _w, ...s }) => s);
}
