// SPDX-License-Identifier: AGPL-3.0-or-later
// Two answers to one fact: one note says 60 guests and another says 65. Only facts said the same way about the same thing
// are held against each other, and only where one of the two is meant to be true now: what a day's record said then is
// history. A thing that changes all the time (three answers or more) is a series, not a mistake. Pure;
// tests/two-answers.test.mjs.

import { linesOf } from './answers';
import type { CarryChange } from './carry';
import { daysApart } from './hub';
import { saidDates } from './said-dates';
import { rootsOf } from './usual';

export interface FactNote {
  path: string;
  title: string;
  text: string;
  /** The day it was written or last changed. */
  day: string;
  /** A record of a day (a meeting, a day's page): true then, whatever is true now. */
  record: boolean;
  /** What it belongs to; notes of one project are about one thing. */
  scope: string | null;
}
type Kind = 'count' | 'money' | 'measure' | 'time' | 'day' | 'words';
export interface Fact {
  path: string;
  line: number;
  /** The line as it is written, and where in it the value stands. */
  text: string;
  from: number;
  to: number;
  /** The value as written: "65", "$4,200", "3 pm". */
  said: string;
  kind: Kind;
  /** The same value, however written. */
  is: string;
  /** What it is a fact about, as roots and as words. */
  key: string;
  about: string;
  /** Said of the note's own subject ("Price: $400"), so only a note on the same subject can gainsay it. */
  own: boolean;
}
export interface Side extends Omit<Fact, 'key' | 'about' | 'own' | 'kind'> {
  title: string;
  day: string;
  record: boolean;
}
export interface TwoAnswers {
  /** The same as long as the same two things are said. */
  key: string;
  about: string;
  kind: Kind;
  scope: string | null;
  /** The two values, the one said last first, each with every place that says it, newest first. */
  a: Side[];
  b: Side[];
}

/** "1,250", never the comma after it. */
const NUM = String.raw`\d+(?:,\d{3})*`;
const MONEY = String.raw`(?:A\$|AU\$|NZ\$|US\$|\$|£|€)\s?${NUM}(?:\.\d{1,2})?(?:\s?[kKmM]\b)?`;
const TIME = String.raw`\d{1,2}(?::\d{2})?\s?(?:am|pm)\b|\d{1,2}:\d{2}\b`;
const MEASURE = String.raw`${NUM}(?:\.\d+)?\s?(?:mm|cm|km|m2|m²|sqm|m|kg|g|ml|l|litres?|metres?|tonnes?|kW|amps?|volts?|%)(?![\p{L}\d])`;
const COUNT = String.raw`${NUM}(?:\.\d+)?`;
const VALUE = new RegExp(`^(?:(${MONEY})|(${TIME})|(${MEASURE})|(${COUNT}))(?![\\d:.,]*\\d)`, 'iu');
/** Said as a guess, as it was, or as a change: no answer at all. */
const HEDGED = /\b(?:about|around|roughly|approx(?:imately)?|circa|nearly|almost|up to|at least|at most|under|over|more than|less than|fewer than|between|maybe|perhaps|if|each|per|every|extra|another|spare|was|were|used to|previously|before|instead of|not|no longer|old|last|from|down|went|or)\b|~|→|\?|\d\s?(?:-|–|to)\s?\d/i;
/** Things counted that are always changing, or are a length of time. */
const LOOSE = /^(?:days?|weeks?|months?|years?|hours?|hrs?|minutes?|mins?|seconds?|secs?|times?|people|persons?|things?|items?|tasks?|steps?|pages?|options?|questions?|notes?|photos?|pictures?|points?|parts?|ways?|others?|more|left|done|new|late|open|of|percent|am|pm|st|nd|rd|th|x|k|m|emails?|calls?|messages?|versions?|files?|lines?|rows?|words?|degrees?|stars?|places?|ideas?|copies|copy|kms?|dollars?|bucks|and|or|to|by|at|in|on|for|per|from|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b/i;
/** A fact that says nothing without the thing it is of: a price of what? */
const GENERIC = /^(?:price|cost|costs|rate|fee|total|subtotal|size|weight|length|width|height|depth|quantity|qty|amount|phone|mobile|email|address|number|age|duration|version|model|colour|color|unit|count|score|rating|hours|value|quote|balance|area|start|end|starts|ends|time|date|day|due|when|room|power|capacity|reference|ref|order|invoice)s?$/i;
/** Never held against anything: it moves by itself, or is only about the note. */
const NEVER = /^(?:status|progress|updated|modified|created|date|day|week|today|tomorrow|spent|paid|left|remaining|done|actual|actuals|so far|total so far|priority|tags?|type|version|page|step|item|no|yes|time|minutes|hours|score|mood|sleep|steps|weight|water|calories|temperature|weather|reading|odometer|mileage|kms?|balance|owner|note|notes|next|from|to|cc|subject|attendees|duration|length|estimate|spend|bpm|reps|sets|last .*|next .*|due|deadline)$/i;
/** Facts said in words, by names that only ever have one answer. */
const NAMED = /^(?:venue|caterer|supplier|builder|photographer|landlord|agent|printer|florist|architect|electrician|plumber|glazier|band|celebrant|hotel|airline|flight|gate|colour|color|paint|finish|contractor|insurer|accountant|solicitor|host|vet|school|doctor|dentist)$/i;

const SUBJECT = /(?:^|[.;,]\s+|\b(?:and|that|so|but)\s+)(?:the|our|their|its|a)\s+([\p{L}][\p{L}'’ -]{2,38}?)\s+(is|are|will be|costs?|comes to|holds?|seats?|sleeps?|opens? at|closes? at|starts? at|finish(?:es)? at|ends? at)\s+(?:now |at |set at |on |confirmed at |confirmed as )?$/iu;
const minutes = (s: string): number => { const m = /(\d{1,2})(?::(\d{2}))?\s?(am|pm)?/i.exec(s)!; return ((Number(m[1]) % 12) + (/pm/i.test(m[3] ?? '') ? 12 : !m[3] && Number(m[1]) >= 12 ? 12 : 0)) * 60 + Number(m[2] ?? 0); };
const amount = (s: string): number => Number(s.replace(/[^\d.]/g, '')) * (/k\s*$/i.test(s) ? 1e3 : /\dm\s*$/i.test(s) && /[$£€]/.test(s) ? 1e6 : 1);
const keyOf = (words: string): string => [...new Set(rootsOf(words))].sort().join(' ');

export function valueAt(s: string): { said: string; kind: Kind; is: string } | null {
  const m = VALUE.exec(s);
  if (!m) return null;
  const said = m[0].trim();
  if (m[1]) return { said, kind: 'money', is: String(amount(said)) };
  if (m[2]) return { said, kind: 'time', is: String(minutes(said)) };
  if (m[3]) return { said, kind: 'measure', is: said.toLowerCase().replace(/[\s,]/g, '') };
  return { said, kind: 'count', is: String(amount(said)) };
}

/** Every fact one note says plainly. */
export function factsIn(n: Pick<FactNote, 'path' | 'text' | 'day'>): Fact[] {
  const lines = n.text.split(/\r?\n/);
  const out: Fact[] = [];
  const put = (line: number, from: number, v: { said: string; kind: Kind; is: string }, about: string, own = false, more = '') => {
    const key = keyOf(`${about} ${more}`);
    if (!key || out.some((f) => f.line === line && f.from === from)) return;
    out.push({ path: n.path, line, text: lines[line], from, to: from + v.said.length, ...v, key: `${v.kind}:${key}`, about: about.trim(), own });
  };
  const seen = new Set<number>();
  for (const l of linesOf(n.text)) {
    const raw = lines[l.line];
    if (/^\s*(?:>|[-*+]\s+\[|!|<)|~~|https?:\/\//.test(raw)) continue;
    // "Guests: 60", "- Deposit: $500", "| Deposit | $500 |": the whole of a line.
    if (!seen.has(l.line)) {
      seen.add(l.line);
      const kv = /^(\s*(?:[-*+]\s+)?(?:\*\*|__)?)(\p{L}[\p{L}\d'’ /-]{1,36}?)((?:\*\*|__)?\s*:(?:\*\*|__)?\s+|(?:\*\*|__)?\s+[–—-]\s+)(\S.*)$/u.exec(raw) ?? /^(\s*\|\s*)(\p{L}[\p{L}\d'’ /-]{1,36}?)(\s*\|\s*)([^|]*?\S)\s*\|\s*$/u.exec(raw);
      if (kv && !NEVER.test(kv[2].trim())) {
        const from = kv[1].length + kv[2].length + kv[3].length;
        const rest = kv[4];
        const own = GENERIC.test(kv[2].trim());
        const v = valueAt(rest);
        const [d] = saidDates(rest, { from: n.day, to: n.day });
        if (d && d.from <= 5 && /^\W*$/.test(rest.slice(d.to))) { put(l.line, from + d.from, { said: rest.slice(d.from, d.to), kind: 'day', is: d.day }, kv[2], own); continue; }
        // Only the value, or the value and what it is of: "60", "60 guests", "$500 (paid by card)".
        if (v && !HEDGED.test(rest.replace(/\([^)]*\)/g, '')) && rest.slice(v.said.length).replace(/\([^)]*\)/g, '').split(/\s+/).filter(Boolean).length < 5 && !/^\s*[/x×]\s*\d/.test(rest.slice(v.said.length))) { put(l.line, from, v, kv[2], own); continue; }
        if (!v && NAMED.test(kv[2].trim()) && /^[\p{L}\d][^.,;:()|]{1,40}$/u.test(rest.trim()) && !HEDGED.test(rest)) { put(l.line, from, { said: rest.trim(), kind: 'words', is: rest.trim().toLowerCase().replace(/^the\s+/, '') }, kv[2], own); continue; }
      }
    }
    // Inside a sentence: "60 guests", "the deposit is $500".
    const at = raw.indexOf(l.words.slice(0, 24));
    const say = at < 0 ? l.words : raw.slice(at, at + l.words.length);
    const base = Math.max(0, at);
    for (const m of say.matchAll(/(?<![\p{L}\d.,:/$£€#-])(?:(?:A|AU|NZ|US)?\$|£|€)?\s?\d/gu)) {
      const i = m.index + (m[0].length - m[0].trimStart().length);
      const v = valueAt(say.slice(i));
      if (!v) continue;
      const before = say.slice(0, i);
      const after = say.slice(i + v.said.length);
      if (/\d\s?(?:-|–|—|to|or|and)\s*$/i.test(before) || HEDGED.test(before.trim().split(/\s+/).slice(-3).join(' ')) || HEDGED.test(after.split(/\s+/).slice(0, 3).join(' ').replace(/[.,;].*$/, ''))) continue;
      const s = SUBJECT.exec(before);
      if (s && !NEVER.test(s[1].trim()) && !/\b(?:first|second|third|last|next|other)\b/i.test(s[1])) { put(l.line, base + i, v, s[1], GENERIC.test(s[1].trim()), /^(?:is|are|will|costs?|comes)/i.test(s[2]) ? '' : s[2]); continue; }
      if (v.kind !== 'count' || Number(v.is) < 5) continue;
      const of = /^\s+(\p{Ll}[\p{L}'’-]+)(?:\s+(\p{Ll}[\p{L}'’-]+))?/u.exec(after);
      if (!of || LOOSE.test(of[1]) || /^\d{4}$/.test(v.said)) continue;
      const about = /s$/i.test(of[1]) && of[1].length > 3 ? of[1] : of[2] && !LOOSE.test(of[2]) && /s$/i.test(of[2]) ? `${of[1]} ${of[2]}` : '';
      if (about) put(l.line, base + i, v, about);
    }
  }
  return out;
}

const NEAR_YEARS = 400;
/** Whether two notes are about one thing: of one project, or by their names. */
function together(a: FactNote, b: FactNote, own: boolean): boolean {
  const [x, y] = [new Set(rootsOf(a.title)), new Set(rootsOf(b.title))];
  const both = [...x].filter((r) => y.has(r)).length;
  const least = Math.min(x.size, y.size);
  if (own) return both > 0 && both >= least && (a.scope === b.scope || both > 1);
  return (a.scope !== null && a.scope === b.scope) || (a.scope === b.scope && both > 1 && both >= least);
}

/** The two put in order by when each was said, or null when there is nothing to ask: an old answer that only a day's record
 *  gives, with what is meant to be true now said that day or since, is how it came to be what it is. */
export function fairly(t: TwoAnswers): TwoAnswers | null {
  const order = (of: readonly Side[]) => of.toSorted((x, y) => y.day.localeCompare(x.day) || x.path.localeCompare(y.path));
  const [a, b] = [order(t.a), order(t.b)].sort((x, y) => y[0].day.localeCompare(x[0].day) || x[0].path.localeCompare(y[0].path));
  if (Math.abs(daysApart(b[0].day, a[0].day)) > NEAR_YEARS) return null;
  const [ra, rb] = [a, b].map((of) => of.every((s) => s.record));
  if (ra && rb) return null;
  const stands = (of: readonly Side[]) => of.find((s) => !s.record)!.day;
  if ((rb && stands(a) >= b[0].day) || (ra && stands(b) >= a[0].day)) return null;
  return { ...t, a, b };
}

/** Everything said two ways, before anybody asks which day each was said (`fairly`). */
export function saidTwoWays(notes: readonly FactNote[], facts: ReadonlyMap<string, readonly Fact[]>, settled: ReadonlySet<string> = new Set()): TwoAnswers[] {
  const of = new Map(notes.map((n) => [n.path, n]));
  const by = new Map<string, Fact[]>();
  for (const n of notes) for (const f of facts.get(n.path) ?? []) by.set(f.key, [...(by.get(f.key) ?? []), f]);
  const out: TwoAnswers[] = [];
  for (const all of by.values()) {
    if (all.length < 2 || new Set(all.map((f) => f.is)).size < 2) continue;
    // Notes about one thing, one lot at a time.
    const left = [...all];
    while (left.length) {
      const lot = [left.shift()!];
      for (let grew = true; grew;) {
        grew = false;
        for (const f of [...left]) if (lot.some((x) => x.path === f.path || together(of.get(x.path)!, of.get(f.path)!, x.own || f.own))) { lot.push(f); left.splice(left.indexOf(f), 1); grew = true; }
      }
      // The same whichever note was read first.
      lot.sort((x, y) => x.path.localeCompare(y.path) || x.line - y.line || x.from - y.from);
      const values = [...new Set(lot.map((f) => f.is))];
      if (values.length !== 2 || new Set(lot.map((f) => f.path)).size < 2) continue;
      // One note that says both means two things by them.
      if (lot.some((f) => lot.some((x) => x.path === f.path && x.is !== f.is))) continue;
      const side = (is: string): Side[] => lot.filter((f) => f.is === is).map(({ key: _k, about: _a, own: _o, kind: _t, ...f }) => { const n = of.get(f.path)!; return { ...f, title: n.title, day: n.day, record: n.record }; });
      const [a, b] = values.map(side);
      if ([...a, ...b].every((s) => s.record)) continue;
      const first = lot[0];
      if (first.kind === 'count' && !/:/.test(first.text.slice(0, first.from)) && Math.max(Number(values[0]), Number(values[1])) > 2 * Math.min(Number(values[0]), Number(values[1]))) continue;
      const key = [first.key, ...values.toSorted(), of.get(first.path)!.scope ?? [...new Set(lot.map((f) => f.path))].sort()[0]].join('\n');
      if (settled.has(key)) continue;
      out.push({ key, about: first.about, kind: first.kind, scope: of.get(first.path)!.scope, a, b });
    }
  }
  return out;
}
export const latestFirst = (all: readonly TwoAnswers[]): TwoAnswers[] => all.toSorted((x, y) => y.a[0].day.localeCompare(x.a[0].day) || x.key.localeCompare(y.key));
export const twoAnswers = (...of: Parameters<typeof saidTwoWays>): TwoAnswers[] => latestFirst(saidTwoWays(...of).flatMap((t) => fairly(t) ?? []));

/** What puts the others right once somebody says which it is. A day's record keeps what was said that day. */
export function putRight(t: TwoAnswers, right: 'a' | 'b'): CarryChange[] {
  const is = t[right][0].said;
  return t[right === 'a' ? 'b' : 'a'].filter((s) => !s.record).map((s) => ({ path: s.path, line: s.line, text: s.text, next: s.text.slice(0, s.from) + is + s.text.slice(s.to) }));
}
