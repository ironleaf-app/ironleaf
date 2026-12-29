// What a note says something costs: the thing, the amount, how often, and the line it stands in. "Rent: $540 a week", "the
// scaffold is $420 a week", "$85 a day for the digger", a row of a table with a column of amounts. Only what is said
// plainly: a guess, a quote being weighed up, what something was, and a sum of several things are left out. Pure.

import { isIsoDay } from '../../hub';
import { isoDay, readDay } from '../../days';
import { plainText } from '../../plain-text';
import { rootsOf } from '../../usual';
import { tablesIn, TOTALS } from './tables';

export type Per = 'hour' | 'day' | 'week' | 'fortnight' | 'month' | 'quarter' | 'year' | '';
export interface Cost {
  /** What it is for, as written. */
  name: string;
  /** Its words as roots, so two ways of putting it are one. */
  key: string;
  v: number;
  /** "$420", as written. */
  said: string;
  per: Per;
  line: number;
  raw: string;
  /** The sentence it is in, where a line has several. */
  says: string;
  from: number;
  to: number;
  /** The day the row says, when it says one. */
  day?: string;
  /** Said as a word that only means something with the note's own name: "Price: $400". */
  own?: true;
  /** A total of what is above it. */
  total?: true;
}

const MONEY = String.raw`(?:(?:A|AU|NZ|US)?\$|£|€)\s?\d+(?:,\d{3})*(?:\.\d{1,2})?(?:k\b)?`;
const EVERY = String.raw`(?:\s*(?:\/\s?|\b(?:a|an|per|each|every)\s+)(hour|hr|day|week|wk|fortnight|month|mth|quarter|year|yr|annum)s?\b|\s+(hourly|daily|weekly|fortnightly|monthly|quarterly|yearly|annually|pw|pcm|p\.w\.|p\.a\.|pa)(?![\p{L}]))?`;
const SUM = new RegExp(`(${MONEY})(?:\\s+(?:plus|\\+|ex|inc)\\s+GST)?${EVERY}`, 'giu');
const PER: Record<string, Per> = { hour: 'hour', hr: 'hour', hourly: 'hour', day: 'day', daily: 'day', week: 'week', wk: 'week', weekly: 'week', pw: 'week', 'p.w.': 'week', fortnight: 'fortnight', fortnightly: 'fortnight', month: 'month', mth: 'month', monthly: 'month', pcm: 'month', quarter: 'quarter', quarterly: 'quarter', year: 'year', yr: 'year', annum: 'year', yearly: 'year', annually: 'year', pa: 'year', 'p.a.': 'year' };
export const perOf = (w: string | undefined): Per => PER[(w ?? '').trim().toLowerCase()] ?? '';
export const amountIn = (s: string): number => Number(s.replace(/[^\d.]/g, '')) * (/k\s*$/i.test(s) ? 1000 : 1);

/** Said as a guess, as something being weighed up, as it was, or as only a part. */
const UNSURE = /\b(?:between|maybe|perhaps|if|would|could|might|should|was|were|used to|previously|before|instead of|not|no longer|old (?:price|rate|rent|cost|fee|one)|last year|save[ds]?|saving|discount|off|deposit|refund(?:ed)?|bond|quote[ds]?|quoting|estimate[ds]?|budget(?:ed)?|limit|owes?|owed|won|offer(?:ed)?|asking)\b|~|→|\?|\d\s?(?:-|–)\s?[$£€]?\d/i;
/** The same, said of the figure itself: "about $90", "over $500". */
const ROUGH = /\b(?:about|around|roughly|approx\w*|circa|nearly|almost|(?<!went |gone |goes |go )up to|at least|at most|under|over|more than|less than|another|extra|an extra)\s*$/i;
const FROM = /\b(?:from|or)\s*$/i;
const LABEL = /^(\s*(?:[-*+]\s+(?!\[)|\d{1,3}[.)]\s+|>\s*)?)((?:\*\*|__)?\p{L}[\p{L}\d’'&/, ()-]{1,58}?(?:\*\*|__)?)(\s*:(?:\*\*|__)?\s*|\s+[–—-]\s+|\s+)$/u;
/** The same inside a paragraph: only with its colon. */
const LABEL_IN = /^()(\p{L}[\p{L}\d’'&/ -]{1,40}?)(\s*:\s*)$/u;
const BEFORE = /(?:^|[.;,]\s+|\b(?:and|that|so|but)\s+)(?:(?:the|our|their|its|your|my|a)\s+)?(\p{L}[\p{L}’'& -]{2,48}?)\s+(?:is|are|costs?|comes? to|came to|will be|will cost|runs? at|charged?|has gone up to|have gone up to|went up to|goes up to|goes to|went to|rises? to|rose to|(?:is\s+)?increas(?:es|ed|ing) to|gone up to)\s+(?:now\s+|at\s+|us\s+|set at\s+|still\s+)*$/iu;
const AFTER = /^\s*(?:for|on)\s+(?:(?:the|our|a|an)\s+)?(\p{L}[\p{L}’'& -]{2,40}?)(?=[.,;:()]|\s+(?:from|until|till|by|while|which|that|and|at|in|on|with|as|is|are)\b|$)/iu;
const PAYING = /\b(?:pay(?:ing)?|paid|costs? us|charg(?:es|ed|ing)(?: us)?|costing us|bills? us)\s+(?:\p{L}+\s+){0,2}$/iu;
const SAYS = /\b(?:is|are|we|i|you|they|pay\w*|paid|costs?|come|comes|goes|went|gone|up|to|now|for|and|will|at|of|got|get)\b/i;
/** Words that only say it is a price, not of what. */
const BARE = /^(?:price|cost|costs|rate|fee|fees|total|amount|charge|bill|rent|hire|it|that|this|they|premium|payment|paid|spent|final cost|total cost|actual cost)$/i;
const OWN = /^(?:price|cost|costs|rate|fee|fees|total|amount|charge|premium|payment|paid|spent|final cost|total cost|actual cost|total spent)$/i;
const AMOUNTS = /^(?:amount|price|cost|total|fee|premium|charge|paid|rate|spent)s?(?:\s*\(.*\))?$/i;
const THING = /^(?:what|item|items|description|details?|payee|name|supplier|bill|service|merchant|product|for|job|thing|cost of)$/i;
const DAY = /^(?:date|when|day|from|paid on|since)$/i;
const CYCLE = /^(?:cycle|how often|every|per|often)$/i;

const clean = (w: string): string => plainText(w).replace(/^(?:the|our|their|its|your|my|a|an)\s+/i, '').replace(/[\s,:–—-]+$/, '').trim();
export const keyOf = (name: string): string => rootsOf(name).toSorted().join(' ');

export function costsIn(text: string, today: string): Cost[] {
  const out: Cost[] = [];
  if (!/\d/.test(text)) return out;
  const put = (c: Omit<Cost, 'key'>) => {
    const key = keyOf(c.name);
    if (key && c.v > 0) out.push({ ...c, key });
  };
  const ref = new Date(`${today}T12:00:00`);
  for (const t of tablesIn(text)) {
    const at = (re: RegExp) => t.head.findIndex((h) => re.test(h.replace(/[*_`]/g, '').trim()));
    const [amount, day, cycle] = [at(AMOUNTS), at(DAY), at(CYCLE)];
    if (amount < 0) continue;
    let thing = at(THING);
    if (thing < 0 && day !== 0 && amount !== 0) thing = 0;
    for (const r of t.rows) {
      const cell = r.cells[amount];
      if (!cell || /<!--/.test(cell.words)) continue;
      const m = /(?:(?:A|AU|NZ|US)?\$|£|€)?\s?\d+(?:,\d{3})*(?:\.\d{1,2})?/.exec(r.raw.slice(cell.from, cell.to));
      const bare = cell.words.replace(/[*_`]/g, '').trim();
      if (!m || !new RegExp(`^${MONEY.replace('(?:(?:A|AU|NZ|US)?\\$|£|€)', '(?:(?:A|AU|NZ|US)?\\$|£|€)?')}${EVERY}$`, 'iu').test(bare)) continue;
      const total = TOTALS.test(r.cells.find((c) => c.words.trim())?.words.replace(/[*_`]/g, '') ?? '');
      const name = clean(thing < 0 ? t.under : r.cells[thing]?.words ?? '');
      const says = day < 0 ? null : readDay(r.cells[day]?.words, ref);
      const iso = says ? isoDay(says) : undefined;
      const from = cell.from + m.index + (m[0].length - m[0].trimStart().length);
      const every = new RegExp(`${EVERY}$`, 'iu').exec(bare);
      put({ name: total ? t.under || 'Total' : name, v: amountIn(m[0]), said: m[0].trim(), per: perOf(every?.[1] ?? every?.[2]) || (cycle < 0 ? '' : perOf(r.cells[cycle]?.words)), line: r.line, raw: r.raw, says: r.raw, from, to: from + m[0].trim().length, ...(iso && isIsoDay(iso) && /\d/.test(r.cells[day].words) ? { day: iso } : {}), ...(total ? { total: true as const } : {}), ...(thing < 0 && !t.under ? { own: true as const } : {}) });
    }
  }
  if (!/[$£€]/.test(text)) return out;
  let code = false;
  let front = /^---\r?\n/.test(text);
  let under = '';
  const lines = text.split(/\r?\n/);
  for (let line = 0; line < lines.length; line++) {
    const raw = lines[line];
    if (front) { if (line && /^---\s*$/.test(raw)) front = false; continue; }
    if (/^\s*(?:```|~~~)/.test(raw)) code = !code;
    const h = /^#{1,6}\s+(.*)$/.exec(raw);
    if (h) under = h[1];
    if (code || h || !/[$£€]\s?\d/.test(raw) || /^\s*\||^\s*[-*+]\s+\[|~~|<!--|https?:\/\//.test(raw)) continue;
    for (const m of raw.matchAll(SUM)) {
      const before = raw.slice(0, m.index);
      const after = raw.slice(m.index + m[0].length);
      const end = after.split(/[.;](?:\s|$)|\s+[–—]\s+/)[0];
      const start = before.split(/[.;]\s+(?=\p{Lu})|\s+[–—]\s+(?=[^$£€]*[$£€])/u).at(-1)!;
      if (UNSURE.test(`${start} ${end.split(/\s+/).slice(0, 8).join(' ')}`) || FROM.test(before) || ROUGH.test(before)) continue;
      const base = { v: amountIn(m[1]), said: m[1].trim(), per: perOf(m[2] ?? m[3]), line, raw, says: `${start}${m[0]}${end}`.trim(), from: m.index, to: m.index + m[1].length };
      const label = LABEL.exec(before) ?? (start === before ? null : LABEL_IN.exec(start.trimStart()));
      if (label && (label[3].trim() || (label[1].trim() && !SAYS.test(label[2]) && end.split(/\s+/).filter(Boolean).length < 6))) {
        const name = clean(label[2].replace(/\([^)]*\)/g, ''));
        const total = TOTALS.test(name) || /^(?:total|final|actual|came to)\b/i.test(name);
        const mine = OWN.test(name);
        put({ ...base, name: mine && under ? `${name}` : name, ...(mine ? { own: true as const } : {}), ...(total ? { total: true as const } : {}) });
        continue;
      }
      const s = BEFORE.exec(before.replace(/[*_`]/g, ''));
      const said = s && clean(s[1]);
      if (said && (!BARE.test(said) || OWN.test(said)) && said.split(/\s+/).length < 6) { put({ ...base, name: said, ...(OWN.test(said) ? { own: true as const } : {}) }); continue; }
      const a = AFTER.exec(after.replace(/[*_`]/g, ''));
      if (a && !BARE.test(clean(a[1])) && (base.per || PAYING.test(before))) put({ ...base, name: clean(a[1]) });
    }
  }
  return out;
}

// Several finders ask the same of one note: read once for all of them.
const had = new WeakMap<object, Cost[]>();
export function costsOf(n: { text: string }, today: string): readonly Cost[] {
  let of = had.get(n);
  if (!of) had.set(n, (of = /[$£€]|\|/.test(n.text) ? costsIn(n.text, today) : []));
  return of;
}

/** What an amount comes to in a week. An hourly rate needs its hours, so it says nothing by itself. */
export const inAWeek = (v: number, per: Per): number | null => ({ hour: null, day: v * 5, week: v, fortnight: v / 2, month: (v * 12) / 52, quarter: (v * 4) / 52, year: v / 52, '': null })[per];
/** How many times it comes in a year. */
export const inAYear: Record<Per, number> = { hour: 0, day: 260, week: 52, fortnight: 26, month: 12, quarter: 4, year: 1, '': 0 };
export const perWords: Record<Per, string> = { hour: ' an hour', day: ' a day', week: ' a week', fortnight: ' a fortnight', month: ' a month', quarter: ' a quarter', year: ' a year', '': '' };
