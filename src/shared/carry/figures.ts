// A figure that changed in one note, carried the way a moved day is: the same named figure where it still says the old one,
// and the sums written from it (so many at so much, and the total under them) with what they come to now. A sum is only
// offered where the old figures really made the old total. What was said on a day gone stays as it was said. Pure.

import { rootsOf } from '../usual';
import { factsIn } from '../two-answers';
import { costsIn, perOf } from '../noticed/money/said';
import { tablesIn, TOTALS } from '../noticed/money/tables';
import { about, type Carry, type CarryNote, type CarryPlace } from './find';
import { plainWords, type Moved } from './moved';
import { daysSaid } from './written';

export interface Num {
  from: number;
  to: number;
  said: string;
  v: number;
}
const NUM = /(?<![\p{L}\d.,:/#-])(?:(?:(?:A|AU|NZ|US)?\$|£|€)\s?)?\d+(?:,\d{3})*(?:\.\d+)?(?:k\b)?(?![\d:/]|[,.]\d|(?:st|nd|rd|th)\b|\s?(?:am|pm)\b)/giu;
const OFF = /`[^`]*`|\]\([^)]*\)|https?:\/\/\S+|<!--.*?-->|\[\[[^\]]*\]\]|(?:📅|⏳|🛫|✅|❌|➕|⏰)️?\s*\S+|\[[a-z-]+::[^\]]*\]/giu;
export const amount = (s: string): number => Number(s.replace(/[^\d.]/g, '')) * (/k\s*$/i.test(s) ? 1000 : 1);

/** Every figure in a line that is an amount: no days, times, links or numbers in names. */
export function numbersIn(line: string, ref: string): Num[] {
  if (!/\d/.test(line)) return [];
  const off = [...[...line.matchAll(OFF)].map((m) => [m.index, m.index + m[0].length]), ...daysSaid(line, ref).map((d) => [d.from, d.to])];
  return [...line.matchAll(NUM)].map((m) => ({ from: m.index, to: m.index + m[0].length, said: m[0], v: amount(m[0]) })).filter((n) => !off.some(([a, b]) => n.from < b && n.to > a));
}

/** `v` written the way `like` writes its own: its sign, its commas, its cents. */
export function sayFigure(like: string, v: number): string {
  const sign = /^(?:(?:A|AU|NZ|US)?\$|£|€)\s?/i.exec(like)?.[0] ?? '';
  const k = /k\s*$/i.test(like) && v % 100 === 0;
  const n = k ? v / 1000 : v;
  const own = /\.(\d+)/.exec(like)?.[1].length ?? 0;
  const places = k ? 0 : own || (Number.isInteger(Math.round(n * 1000) / 1000) ? 0 : 2);
  const said = n.toLocaleString('en-AU', { useGrouping: /,/.test(like) || (n >= 1000 && amount(like) < 1000 && !!sign), ...(k ? {} : { minimumFractionDigits: places, maximumFractionDigits: places }) });
  return `${sign}${said}${k ? /k\s*$/i.exec(like)![0] : ''}`;
}

const HISTORY = /\b(?:was|were|used to|previously|before|instead of|not|no longer|old|last (?:year|month|week|time)|up from|down from|went|quoted?|estimate[ds]?|paid)\b|~|→/i;
const THEN = /^\W*(?:before(?=\W*$|[.,;])|last (?:year|month|week|time)|at first|previously|until|→|to\s+[$£€]?\d)/i;
const DONE = /^\s*(?:>\s*)*(?:[-*+]|\d{1,9}[.)])\s+\[[xX-]\]/;
const FRONT = /^---\r?\n[\s\S]*?\n---(?=\r?\n|$)/;
const frontLines = (text: string): number => (FRONT.exec(text)?.[0].split('\n').length ?? 0);
const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.006;

/** The figures a sum on one line is made of, and the one that is what they come to: "40 × $12 = $480", or a row of a
 *  table where two of them multiply to a third. */
function sumOn(line: string, nums: readonly Num[], at: number): { of: number[]; is: number; how: 'times' | 'plus' } | null {
  const row = /^\s*\|/.test(line);
  const last = nums.length - 1;
  if (!row && nums.length > 2 && /\+/.test(line) && at < last && near(nums.slice(0, last).reduce((n, x) => n + x.v, 0), nums[last].v) && /=|\b(?:is|comes to|total)\b/i.test(line.slice(nums[last - 1].to, nums[last].from))) return { of: nums.slice(0, last).map((_, i) => i), is: last, how: 'plus' };
  if (!row && !/[×*@=]|\bx\b|\b(?:at|comes? to|each|per|an? \p{L}+)\b/iu.test(line)) return null;
  for (let is = 0; is < nums.length; is++) {
    if (is === at || nums[is].v < 10) continue;
    for (let b = 0; b < nums.length; b++) {
      if (b === is || b === at || nums[b].v <= 1 || nums[at].v <= 1) continue;
      if (near(nums[at].v * nums[b].v, nums[is].v) && (row || is > Math.max(at, b))) return { of: [at, b], is, how: 'times' };
    }
  }
  return null;
}

interface Change { at: number; was: number; now: number }
/** What follows on a line and in its table from figures that changed there: the sum on the line, then the total under it. */
function follow(lines: readonly string[], tables: ReturnType<typeof tablesIn>, i: number, first: Change, ref: string): { line: number; n: Num; now: number }[] {
  const out: { line: number; n: Num; now: number }[] = [];
  const nums = numbersIn(lines[i], ref);
  // The line as it added up before.
  const before = nums.map((n, k) => (k === first.at ? { ...n, v: first.was } : n));
  const changed: Change[] = [first];
  const sum = sumOn(lines[i], before, first.at);
  if (sum) {
    const now = sum.how === 'plus' ? sum.of.reduce((t, k) => t + (k === first.at ? first.now : before[k].v), 0) : sum.of.reduce((t, k) => t * (k === first.at ? first.now : before[k].v), 1);
    if (!near(nums[sum.is].v, now)) { out.push({ line: i, n: nums[sum.is], now }); changed.push({ at: sum.is, was: before[sum.is].v, now }); }
  }
  const t = tables.find((x) => x.rows.some((r) => r.line === i));
  if (!t) return out;
  const row = t.rows.findIndex((r) => r.line === i);
  if (TOTALS.test(t.rows[row].cells[0]?.words ?? '')) return out;
  for (const c of changed) {
    const col = t.rows[row].cells.findIndex((x) => x.from <= nums[c.at].from && x.to >= nums[c.at].to);
    const at = t.rows.findIndex((r, k) => k > row && TOTALS.test(r.cells.find((x) => x.words.trim())?.words.replace(/[*_`]/g, '') ?? ''));
    if (col < 1 || at < 0) continue;
    const of = t.rows.slice(0, at).map((r, k) => { const [n, ...more] = numbersIn(r.cells[col]?.words ?? '', ref); return k === row ? c.was : more.length ? NaN : n?.v ?? (r.cells[col]?.words.trim() ? NaN : 0); });
    const cell = t.rows[at].cells[col];
    const [total] = cell ? numbersIn(lines[t.rows[at].line], ref).filter((n) => n.from >= cell.from && n.to <= cell.to) : [];
    if (total && near(of.reduce((a, b) => a + b, 0), total.v)) out.push({ line: t.rows[at].line, n: total, now: total.v - c.was + c.now });
  }
  return out;
}

export interface Named { line: number; from: number; to: number; v: number; key: string; name: string; per: string; own: boolean; sign: string }
const signOf = (s: string): string => /^[^\d\s]*/.exec(s)![0];
/** Every figure a note gives a name to. */
export function namedIn(n: { path: string; text: string; day?: string | null }, today: string): Named[] {
  const out: Named[] = factsIn({ path: n.path, text: n.text, day: n.day ?? today }).filter((f) => ['money', 'measure', 'count'].includes(f.kind)).map((f) => {
    const digits = /[^\s\p{L}%²]*\d[\d,.]*(?:k\b)?/iu.exec(f.said)![0];
    return { line: f.line, from: f.from, to: f.from + digits.length, v: amount(digits), key: rootsOf(f.about).toSorted().join(' '), name: f.about, per: per(f.text.slice(f.to)), own: f.own, sign: signOf(f.said) || f.said.slice(digits.length).trim().toLowerCase() };
  });
  for (const c of costsIn(n.text, today)) if (!out.some((f) => f.line === c.line && f.from === c.from)) out.push({ line: c.line, from: c.from, to: c.to, v: c.v, key: c.key, name: c.name, per: c.per, own: !!c.own, sign: signOf(c.said) });
  return out;
}
const per = (after: string): string => { const m = /^\s*(?:\/\s?|\b(?:a|an|per|each)\s+)(hour|day|week|fortnight|month|quarter|year)\b/i.exec(after); return m ? perOf(m[1]) : ''; };

/** Every figure that changed in one note between two of its versions, where the rest of its line stayed as it was. */
export function figuresMovedIn(path: string, before: string, after: string, today: string): Moved[] {
  if (before === after) return [];
  const [old, now] = [before.split(/\r?\n/), after.split(/\r?\n/)];
  const count = new Map<string, number>();
  for (const l of now) count.set(l, (count.get(l) ?? 0) + 1);
  const shape = (l: string) => { let out = l; for (const n of numbersIn(l, today).reverse()) out = `${out.slice(0, n.from)}\u0001${out.slice(n.to)}`; return out.replace(/\s+/g, ' ').trim(); };
  const gone = new Map<string, string[]>();
  for (const l of old) {
    const n = count.get(l) ?? 0;
    if (n) count.set(l, n - 1);
    else if (/\d/.test(l)) gone.set(shape(l), [...(gone.get(shape(l)) ?? []), l]);
  }
  if (!gone.size) return [];
  const there = new Set(old);
  const front = frontLines(after);
  const lines = after.split(/\r?\n/);
  let named: Named[] | null = null;
  const tables = after.includes('|') ? tablesIn(after) : [];
  let code = false;
  return now.flatMap((l, i): Moved[] => {
    if (/^\s*(?:```|~~~)/.test(l)) code = !code;
    if (code || i < front || there.has(l) || !/\d/.test(l) || DONE.test(l) || /🔁|<!--=/u.test(l)) return [];
    const was = gone.get(shape(l))?.shift();
    if (!was) return [];
    const [a, b] = [numbersIn(was, today), numbersIn(l, today)];
    const at = b.findIndex((n, k) => !near(n.v, a[k]?.v ?? NaN));
    if (a.length !== b.length || at < 0 || b.some((n, k) => k !== at && !near(n.v, a[k].v)) || !a[at].v || !b[at].v) return [];
    named ??= namedIn({ path, text: after }, today);
    const f = named.find((x) => x.line === i && x.from <= b[at].from && x.to >= b[at].to - 1);
    // With no name and nothing worked out from it, there is nothing to look for.
    if (!f && !follow(lines, tables, i, { at, was: a[at].v, now: b[at].v }, today).length) return [];
    const words = f?.name ?? plainWords(l, today).split(/\s*[:×=]\s*|\s+[–—-]\s+/)[0].slice(0, 60);
    return words ? [{ path, words, from: a[at].said.trim(), to: b[at].said.trim(), kind: 'figure', line: l, at }] : [];
  });
}

export interface FigureNote extends CarryNote {
  /** A letter: what it said was sent. */
  letter?: boolean;
}

export function carryFigure(moved: Moved, notes: readonly FigureNote[], today: string): Carry {
  const [was, is] = [amount(moved.from), amount(moved.to)];
  const places: CarryPlace[] = [];
  const digits = String(Math.floor(was));
  const might = new RegExp(`(?<![\\d.])${digits.replace(/\B(?=(\d{3})+$)/g, ',?')}(?!\\d)${was >= 1000 && was % 100 === 0 ? `|(?<!\\d)${String(was / 1000).replace('.', '\\.')}k\\b` : ''}`, 'i');
  const own = notes.find((n) => n.path === moved.path);
  const mine = own && moved.line ? namedIn(own, today).find((f) => own.text.split(/\r?\n/)[f.line] === moved.line && near(f.v, is)) : undefined;
  const thing = about(moved.words);
  const key = mine?.key ?? rootsOf(moved.words).toSorted().join(' ');
  const roots = new Set(key.split(' ').filter(Boolean));
  const sign = signOf(moved.from);
  const put = (n: CarryNote, line: number, text: string, d: Num, now: number, why: CarryPlace['why']) => {
    const id = `${n.path}\n${line}\n${d.from}`;
    if (!places.some((p) => p.id === id)) places.push({ id, path: n.path, title: n.title, line, text, from: d.from, to: d.to, said: d.said, says: sayFigure(d.said, now), day: '', why, task: false });
  };
  for (const n of notes) {
    const here = n.near || n.linked || n.path === moved.path;
    if (n.path !== moved.path && !might.test(n.text)) continue;
    const lines = n.text.split(/\r?\n/);
    const front = frontLines(n.text);
    const tables = n.text.includes('|') ? tablesIn(n.text) : [];
    const gone = n.letter || (!!n.day && n.day < today);
    const facts = namedIn(n, today);
    let code = false;
    let under = new Set<string>();
    lines.forEach((text, i) => {
      if (/^\s*(?:```|~~~)/.test(text)) code = !code;
      const h = /^#{1,6}\s+(.*)$/.exec(text);
      if (h) under = about(h[1]);
      if (code || i < front || DONE.test(text)) return;
      if (n.path === moved.path && text === moved.line) {
        for (const s of follow(lines, tables, i, { at: moved.at ?? -1, was, now: is }, today)) put(n, s.line, lines[s.line], s.n, s.now, 'sum');
        return;
      }
      if (!might.test(text) || /<!--=/.test(text)) return;
      // A row or a line with a day that has gone says what it was then.
      const then = gone || daysSaid(text, today).some((d) => d.iso < today);
      const row = /^\s*\|/.test(text);
      const part = (in_: ReadonlySet<string>) => (thing.size ? [...thing].filter((w) => in_.has(w)).length / thing.size : 0);
      numbersIn(text, today).forEach((d, k, all) => {
        if (!near(d.v, was) || (signOf(d.said) && sign && signOf(d.said) !== sign) || (!!sign && !signOf(d.said) && !row)) return;
        const f = facts.find((x) => x.line === i && x.from <= d.from && x.to >= d.to - 1);
        if ((HISTORY.test(text.slice(Math.max(0, d.from - 40), d.from)) || THEN.test(text.slice(d.to))) && !then) return;
        // Another rate for the same thing ("$90 a day", "$90 a week") is another figure.
        if (f && mine && ((f.per && mine.per && f.per !== mine.per) || (f.sign && mine.sign && f.sign !== mine.sign))) return;
        // Its own sentence, where a line has several.
        const says = about(row ? text : (text.slice(0, d.from).split(/[.;]\s+/).at(-1) ?? '') + text.slice(d.from).split(/[.;](?:\s|$)/)[0]);
        const wide = new Set([...says, ...under, ...about(n.title)]);
        const whole = !!f && f.key === key && (!f.own || (here && [...about(n.title)].some((w) => about(own?.title ?? '').has(w))));
        const sum = sumOn(text, all, k);
        const same = here && (whole || (part(says) >= 0.6 && (d.v >= 20 || !!signOf(d.said))) || (!!sum && part(wide) >= 0.6));
        const maybe = !same && ((whole && roots.size > 1) || (here && !!signOf(d.said) && was >= 100 && part(wide) > 0) || (roots.size > 1 && part(says) === 1));
        if (!same && !maybe) return;
        put(n, i, text, d, is, then ? 'record' : same ? 'same' : 'maybe');
        // It was still right by the old figure, so its own sum moves with it.
        if (same && !then) for (const s of follow(lines, tables, i, { at: k, was, now: is }, today)) put(n, s.line, lines[s.line], s.n, s.now, 'sum');
      });
    });
  }
  const order: CarryPlace['why'][] = ['same', 'sum', 'maybe', 'record'];
  places.sort((a, b) => order.indexOf(a.why) - order.indexOf(b.why) || (Number(b.path === moved.path) - Number(a.path === moved.path) || a.title.localeCompare(b.title) || a.path.localeCompare(b.path)) || a.line - b.line || a.from - b.from);
  return { moved, places };
}
