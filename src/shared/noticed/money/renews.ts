// Free trials that end and subscriptions that renew, with the last day to stop each, from what notes and mail say. One that
// was stopped, or that somebody says they are keeping, is left alone; so is a trial of anything but a thing you pay for. Pure.

import { daysSaid } from '../../carry/written';
import { addDays, dateOf, isIsoDay } from '../../hub';
import { plainText } from '../../plain-text';
import { rootsOf } from '../../usual';
import type { All, From, SeenNote } from '../types';
import { amountIn, costsOf, perOf, perWords } from './said';

export interface Renews {
  key: string;
  name: string;
  /** Who to write to, when a letter said it. */
  who: string;
  is: 'trial' | 'renews';
  /** The day it ends or renews, and the last day to stop it. */
  day: string;
  by: string;
  /** What it is from then: "$14 a month"; '' when it isn't said. */
  cost: string;
  from: From;
}

const TRIAL = /\b(?:free\s+(?:\p{L}+[\s-]){0,2}trial|trial)\b/iu;
const FREE = /\bfree\s+(?:\p{L}+[\s-]){0,2}trial\b/iu;
const RENEWS = /\b(?:auto[- ]?)?renew(?:s|al|ing|ed)?\b|\brolls? over\b|\bnext (?:payment|charge|bill)\b|\bwill be (?:charged|billed|renewed)\b/i;
const ENDS = /\b(?:until|till|ends?|ending|expires?|expiring|runs? out|finish(?:es)?|is over|up)\b/i;
const PAID = /\b(?:subscription|subscribed|membership|plan|app|software|streaming|account|charged?|card|billed|per month|a month|a year|per year)\b|[$£€]\s?\d/i;
const SUBSCRIBED = /\b(?:subscription|subscribed|membership|plan|licen[cs]e key|app|software|streaming|hosting|domain)\b/i;
/** Somebody trying something out, not a thing that starts to cost. */
const TRYING = /\btrial (?:shift|run|period (?:of|for) (?:employment|work)|roast|pour|session|lesson|day)s?\b|\bon trial\b/i;
const SETTLED = /\b(?:cancell?ed|cancelling|stopped|unsubscribed|closed (?:it|the account)|keep(?:ing)? (?:it|this|the|them)|staying with|signed up for (?:the|a|another) (?:full )?year|paid for (?:it|the year)|decided (?:to keep|on)|not renewing|won[’']t renew|will not renew)\b/i;
const MONEY_AFTER = /((?:A|AU|NZ|US)?[$£€]\s?\d+(?:,\d{3})*(?:\.\d{1,2})?)\s*(?:(?:\/\s?|\b(?:a|an|per|each|every)\s+)(week|month|quarter|year)|(weekly|monthly|quarterly|yearly|annually))/i;
const NOTICE = /\b(\d{1,2}|an?|one|two|three|seven|fourteen)[- ](hours?|days?|weeks?|months?)(?:[’']s?)?\s*(?:notice|before)/i;
const LONG = /\b(\d{1,2})[- ](day|week|month)\b[^.]{0,24}\btrial\b/i;
const YEARLY = /\b(?:annual(?:ly)?|yearly|every year|each year|a year|per year)\b/i;
const FEW: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, seven: 7, fourteen: 14 };
const SPARE = /^(?:the|a|an|our|my|your|this|that|its?|new|for|of|with|on|to|and|free|\d+[- ]day)\s+/i;
const HOLLOW = /^(?:it|this|that|free|trial|subscription|membership|plan|account|the|your|my|our|annual|yearly|monthly|we|i|they|card|which|there|app)$/i;

const tidy = (w: string | undefined): string => {
  let s = plainText(w ?? '').replace(/^[\s>*+-]+|[\s:,.–—-]+$/g, '').trim();
  while (SPARE.test(s)) s = s.replace(SPARE, '');
  s = s.replace(/(?:’s|'s)$/, '').replace(/\s+(?:annual|yearly|monthly|free|\d+[- ]day)$/i, '').trim();
  return !s || HOLLOW.test(s) || s.split(/\s+/).length > 6 || /\d{4}|[$£€?]/.test(s) || rootsOf(s).length === 0 ? '' : s;
};
const NAME = String.raw`(\p{L}[\p{L}\d’'&.+ -]{1,46}?)`;
const NAMED = [
  new RegExp(String.raw`\b(?:trial|subscription|membership|plan)\s+(?:of|for|with|to|at)\s+${NAME}(?=\s+(?:is|ends?|until|till|expires?|runs?|renews?|finish\w*|will|on|that|which|from|and|costs?|rolls?|auto)\b|\s*[,.;:(–—]|$)`, 'iu'),
  new RegExp(String.raw`(?:^|\byour\s+|\b(?:the|my|our)\s+|[.;:]\s+)${NAME}\s+(?:free\s+|\d+[- ]day\s+|annual\s+|yearly\s+|monthly\s+)*(trial|subscription|membership|plan)\b`, 'iu'),
  new RegExp(String.raw`^${NAME}\s*(?::|\s[–—-]\s|\()`, 'u'),
  new RegExp(String.raw`^${NAME}\s+(?:auto[- ]?renews?|renews?|rolls? over)\b`, 'iu'),
];

interface Seen { found: (Omit<Renews, 'key'> & { roots: string[] })[]; settled: { roots: Set<string>; line: string }[] }
function readNote(n: SeenNote, today: string): Seen {
  const out: Seen = { found: [], settled: [] };
  if (!/trial|renew|rolls? over|cancel|subscri|unsubscri|keep|membership|billed|charged/i.test(n.text)) return out;
  const letter = n.is === 'letter' && !n.sent;
  const sender = letter ? n.people[0] ?? '' : '';
  const lines = n.text.split(/\r?\n/);
  let code = false;
  let front = /^---\s*$/.test(lines[0] ?? '');
  lines.forEach((raw, line) => {
    if (front) { if (line && /^---\s*$/.test(raw)) front = false; return; }
    if (/^\s*(?:```|~~~)/.test(raw)) code = !code;
    if (code || !raw.trim() || /^\s*\|/.test(raw)) return;
    const near = `${lines[line - 1] ?? ''} ${raw} ${lines[line + 1] ?? ''}`;
    if (SETTLED.test(raw)) out.settled.push({ roots: new Set(rootsOf(`${n.is === 'note' || letter ? n.title : ''} ${sender} ${near}`)), line: raw });
    if (/^\s*[-*+]\s+\[|~~|<!--/.test(raw) || !(TRIAL.test(raw) || RENEWS.test(raw)) || TRYING.test(raw) || SETTLED.test(raw) || /\?\s*$/.test(raw)) return;
    const said = raw.replace(/^\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+/, '').replace(/^#{1,6}\s+/, '');
    for (const s of said.split(/(?<=[.!?])\s+(?=[\p{Lu}\d])/u)) {
      const trial = TRIAL.test(s) && (FREE.test(s) || (letter && /\byour\b/i.test(s)) || PAID.test(near));
      const renews = !trial && RENEWS.test(s) && (SUBSCRIBED.test(s) || (letter && SUBSCRIBED.test(n.text)));
      if (!trial && !renews) continue;
      const days = daysSaid(s, n.day);
      const word = (trial ? ENDS : RENEWS).exec(s);
      const next = word ? days.find((d) => d.from >= word.index) ?? (trial ? undefined : days[0]) : undefined;
      const long = trial && LONG.exec(s);
      const began = long && /\b(?:start(?:s|ed)?|began|begins|signed up|is on|from)\b/i.test(s) ? days[0]?.iso ?? (letter || n.is === 'day' ? n.day : '') : '';
      let day = next?.iso ?? (began && long ? (long[2] === 'month' ? monthOn(began, Number(long[1])) : addDays(began, Number(long[1]) * (long[2] === 'week' ? 7 : 1))) : '');
      if (!day || !isIsoDay(day)) continue;
      // Once a year comes round again, unless somebody says it was stopped.
      if (renews && YEARLY.test(near)) for (let i = 0; day < today && i < 3; i++) day = `${Number(day.slice(0, 4)) + 1}${day.slice(4)}`;
      if (day < today || !isIsoDay(day)) continue;
      const name = NAMED.map((r) => tidy(r.exec(s)?.[1])).find(Boolean) || tidy(sender) || (n.is === 'note' || letter ? tidy(n.title.replace(TRIAL, '').replace(/\b(?:subscription|membership)\b/i, '')) : '');
      if (!name) continue;
      const kind = trial ? '' : (NAMED[1].exec(s)?.[2] ?? '').toLocaleLowerCase('en-AU');
      const m = MONEY_AFTER.exec(s) ?? MONEY_AFTER.exec(near);
      const rate = m ? { v: m[1], per: perOf(m[2] ?? m[3]) } : costsOf(n, today).filter((c) => c.per && Math.abs(c.line - line) < 6).map((c) => ({ v: c.said, per: c.per }))[0];
      const ask = NOTICE.exec(lines.slice(line, line + 6).join(' '));
      const early = ask ? (/^h/i.test(ask[2]) ? Math.ceil((Number(ask[1]) || FEW[ask[1].toLowerCase()] || 24) / 24) : (Number(ask[1]) || FEW[ask[1].toLowerCase()] || 1) * (/^m/i.test(ask[2]) ? 30 : /^w/i.test(ask[2]) ? 7 : 1)) : trial ? 0 : 1;
      out.found.push({ name: kind && tidy(NAMED[1].exec(s)?.[1]) === name ? `${name} ${kind}` : name, roots: rootsOf(name), who: sender, is: trial ? 'trial' : 'renews', day, by: addDays(day, -early), cost: rate && amountIn(rate.v) > 0 ? `${rate.v}${perWords[rate.per]}` : '', from: { path: n.path, line, title: n.title, words: raw.trim(), day: n.day } });
      break;
    }
  });
  return out;
}
const monthOn = (iso: string, n: number): string => { const d = dateOf(iso); const to = new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), 28), 12); return `${to.getFullYear()}-${String(to.getMonth() + 1).padStart(2, '0')}-${String(to.getDate()).padStart(2, '0')}`; };

/** Everything still to be stopped or kept, the first day to come first. */
export function toStop(all: All): Renews[] {
  const read = all.notes.map((n) => ({ n, got: all.kept(n, (x) => readNote(x, all.today)) }));
  const by = new Map<string, { of: Seen['found'][number]; n: SeenNote }>();
  for (const { n, got } of read) for (const of of got.found) {
    if (of.day < all.today) continue;
    const key = of.roots.toSorted().join(' ');
    const had = by.get(key);
    // What was said last about it holds.
    if (!had || n.day > had.n.day || (n.day === had.n.day && n.path < had.n.path)) by.set(key, { of, n });
  }
  // A bill of its own is one somebody keeps on purpose; a job to stop it means it is in hand.
  const wanted = all.notes.filter((n) => n.props.type === 'bill').map((n) => new Set(rootsOf(n.title)));
  const inHand = all.jobs.filter((j) => /\b(?:stop|cancel|end|unsubscribe|leave|renew|keep)\b/i.test(j.words)).map((j) => new Set(rootsOf(j.words)));
  const has = (in_: ReadonlySet<string>, roots: readonly string[]) => roots.every((r) => in_.has(r));
  return [...by].flatMap(([key, { of, n }]): Renews[] => {
    if ([...wanted, ...inHand].some((w) => has(w, of.roots))) return [];
    if (read.some((r) => r.got.settled.length > 0 && r.n.day >= n.day && r.got.settled.some((s) => has(s.roots, of.roots)))) return [];
    const { roots: _, ...rest } = of;
    return [{ key: `${key}\n${of.day}`, ...rest }];
  }).sort((a, b) => a.by.localeCompare(b.by) || a.key.localeCompare(b.key));
}
