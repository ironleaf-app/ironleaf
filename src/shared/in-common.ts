// What notes of one kind have in common, for the figures at the top of their page: how many stand where, how far each
// has come, a number they all have, and the days ahead. Nothing is drawn from a fact that most of them lack, or that is
// the same for every one of them.

import { moneyWords, readMoney } from './finance';
import { isFinished, readHealthTone } from './finished';
import { ofTarget } from './goals';
import { readDay } from './timeline';
import { defaultView, FIELD_TAGS, groupBoard, knownProps, NO_VALUE, readDate, valueOf, valueText, type KnownProp, type ViewRow } from './views';

/** Fewer than this have nothing in common worth counting. */
const FEWEST = 3;
/** This many or fewer are each drawn by name. */
const EACH = 8;
const MOST_STAGES = 8;
export const SOON_DAYS = 30;

/** Where a thing stands, in an order of its own; then what sort of thing it is. */
const STANDS = ['status', 'stage', 'state', 'phase', 'health', 'priority'];
const SORTS = ['kind', 'category', 'course', 'cuisine', 'room', 'cycle', 'period', 'project'];
/** An hour, an address: they repeat, and mean nothing by it. */
const NO_SORT = /^(type|time|start_time|end_time|email|phone|mobile|url|link|address|cover|updated|created)$/i;
const MEASURES = ['amount', 'total', 'price', 'cost', 'value', 'fee', 'budget', 'rating', 'score', 'stars', 'minutes', 'time', 'hours', 'duration'];
const MONEY = /^(amount|total|price|cost|value|fee|budget|spent|paid|quote|quoted)$/i;
export const isMoney = (key: string): boolean => MONEY.test(key);
/** Numbers that name a thing or set it up: a sum of them says nothing. */
const NO_MEASURE = /^(year|number|no|num|nr|code|id|ref|reference|order|sort|rank|position|version|remind|reminder|edition|issue|volume|chapter|phone|mobile|postcode|zip|isbn|abn|acn|progress|current|start|target|start_value|target_value|week|month|day|port|page|pages)$/i;
const LAST_DAYS = ['due', 'by', 'deadline', 'next_due', 'expires', 'valid_until', 'renews', 'renewal', 'warranty', 'until', 'ends', 'rego_due', 'follow_up', 'date', 'when', 'starts', 'start', 'scheduled'];
/** Past one of these a thing has run out, rather than being late. */
const RUNS_OUT = /^(expires|valid_until|renews|renewal|warranty|until)$/i;
/** Past one of these nothing is wrong: it happened. */
const HAPPENS = /^(ends|date|when|starts|start|scheduled)$/i;

export type StageTone = 'ok' | 'warn' | 'bad';
export interface Stage {
  key: string;
  of: { id: string; label: string; n: number; tone?: StageTone }[];
}
export interface Measure {
  key: string;
  money: boolean;
  /** One for each note, the most first; else steps of a round size, the least first. */
  each: boolean;
  of: { id: string; label: string; n: number; paths: string[] }[];
  total: number;
}
export interface FarOne {
  path: string;
  title: string;
  part: number;
  /** Where it should be by now, when it has a first and a last day. */
  due: number | null;
  say: string;
  by: string | null;
}
export interface DayAhead {
  path: string;
  title: string;
  iso: string;
  late: boolean;
}
export interface InCommon {
  /** What they can be counted by and measured in, the likeliest first. */
  stages: string[];
  measures: string[];
  stage: Stage | null;
  /** The next way to count them, for when there is room for two. */
  also: Stage | null;
  measure: Measure | null;
  far: FarOne[];
  dates: { key: string; runsOut: boolean; of: DayAhead[] } | null;
  /** Where all of them stand, when that is the same for every one: "On track". */
  alike: string | null;
  over: ReadonlySet<string>;
  late: ReadonlySet<string>;
  soon: ReadonlySet<string>;
}

const first = (names: readonly string[], key: string) => (names.includes(key.toLowerCase()) ? names.indexOf(key.toLowerCase()) : names.length);
const inOrder = (names: readonly string[]) => (a: KnownProp, b: KnownProp) => first(names, a.key) - first(names, b.key) || b.count - a.count;
const numberIn = (r: ViewRow, key: string): number | null => {
  const v = valueOf(r, key);
  return typeof v === 'number' && Number.isFinite(v) ? v : isMoney(key) && typeof v === 'string' ? readMoney(v) : null;
};
const isOver = (r: ViewRow) => valueOf(r, 'done') === true || isFinished(valueText(valueOf(r, 'status')));

const saidIn = (r: ViewRow, key: string): string[] => [valueOf(r, key)].flat(3).map(valueText).filter(Boolean);

/** Every way they could be counted: a few different words, at least one of them said by more than one note. What the
 *  kind gives a choice of comes before what is only written. Tags last: a note can have several. */
function countable(rows: readonly ViewRow[], props: readonly KnownProp[], orderOf?: (key: string) => readonly string[]): string[] {
  const rank = (p: KnownProp) => (STANDS.includes(p.key.toLowerCase()) ? 0 : yesNo(p.key) ? 3 : orderOf?.(p.key).length ? 1 : 2) * 100 + first(STANDS, p.key) + first(SORTS, p.key);
  const yesNo = (key: string) => rows.every((r) => saidIn(r, key).every((w) => /^(yes|no|true|false)$/i.test(w)));
  const own = props
    .filter((p) => {
      if (p.list || NO_SORT.test(p.key) || (p.kind !== 'text' && p.kind !== 'checkbox') || p.count * 2 < rows.length || p.distinct < 2 || p.distinct > MOST_STAGES) return false;
      const said = rows.flatMap((r) => saidIn(r, p.key)).map((w) => w.toLowerCase());
      return new Set(said).size < said.length && Math.max(...said.map((w) => w.length)) <= 40;
    })
    .sort((a, b) => rank(a) - rank(b) || b.count - a.count)
    .map((p) => p.key);
  return tagsOf(rows).filter((t) => t.n > 1).length > 1 ? [...own, FIELD_TAGS] : own;
}

/** How many have each tag, the most first. One that every note has says nothing about any of them. */
function tagsOf(rows: readonly ViewRow[]): Stage['of'] {
  const count = new Map<string, { label: string; n: number }>();
  for (const t of rows.flatMap((r) => [...new Set(r.tags)])) count.set(t.toLowerCase(), { label: t, n: (count.get(t.toLowerCase())?.n ?? 0) + 1 });
  return [...count].map(([id, x]) => ({ id, ...x })).filter((t) => t.n < rows.length).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
}

const cap = (s: string) => s.charAt(0).toLocaleUpperCase('en-AU') + s.slice(1);
const unlinked = (s: string) => s.replace(/^\[\[(?:[^\]|]*\/)?([^\]|/#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]$/, (_m, to: string, as?: string) => as ?? to);

function stageOf(rows: readonly ViewRow[], key: string, order: readonly string[]): Stage {
  if (key === FIELD_TAGS) return { key, of: tagsOf(rows).slice(0, MOST_STAGES) };
  const stands = STANDS.includes(key.toLowerCase());
  const tone = (label: string): StageTone | undefined => (!stands ? undefined : isFinished(label) ? 'ok' : (readHealthTone(label) ?? undefined));
  const of = groupBoard(rows, { ...defaultView(), groupBy: key, groupOrder: [...order] })
    .filter((g) => g.rows.length)
    .map((g) => (g.key === NO_VALUE ? { id: '', label: 'Not said', n: g.rows.length } : { id: g.key, label: cap(unlinked(g.label)), n: g.rows.length, tone: tone(g.label) }));
  // Where things stand has an order; what sort they are does not, so the most come first.
  return { key, of: stands || (order.length && !SORTS.includes(key.toLowerCase())) ? of : of.sort((a, b) => Number(!a.id) - Number(!b.id) || b.n - a.n) };
}

/** A round step that puts a span into six or so. */
function stepOf(span: number, whole: boolean): number {
  const rough = span / 6;
  const ten = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((x) => x * ten).find((x) => x >= rough)!;
  return whole ? Math.max(1, Math.ceil(step)) : step;
}

function measureOf(rows: readonly ViewRow[], key: string, inMoney: (n: number) => string): Measure {
  const all = rows.flatMap((r) => {
    const n = numberIn(r, key);
    return n === null ? [] : [{ path: r.path, title: r.title, n }];
  });
  const money = isMoney(key);
  const total = all.reduce((sum, x) => sum + x.n, 0);
  if (all.length <= EACH) return { key, money, total, each: true, of: all.sort((a, b) => b.n - a.n).map((x) => ({ id: x.path, label: x.title, n: x.n, paths: [x.path] })) };
  const [lo, hi] = [Math.min(...all.map((x) => x.n)), Math.max(...all.map((x) => x.n))];
  const whole = all.every((x) => Number.isInteger(x.n));
  const step = whole && hi - lo <= 9 ? 1 : stepOf(hi - lo, whole);
  const from = Math.floor(lo / step) * step;
  const say = (n: number) => (money ? inMoney(n).replace(/\.00$/, '') : n.toLocaleString('en-AU'));
  const of = Array.from({ length: Math.floor((hi - from) / step) + 1 }, (_, i) => {
    const at = from + i * step;
    const paths = all.filter((x) => Math.floor((x.n - from) / step) === i).map((x) => x.path);
    return { id: String(at), label: step === 1 && whole ? say(at) : `${say(at)} to ${say(at + step)}`, n: paths.length, paths };
  });
  return { key, money, total, each: false, of };
}

const HAVE = ['current', 'read', 'page', 'done_so_far'];
const WANT = ['target_value', 'target', 'pages', 'goal'];

/** How far one has come, from a number out of a number or a share of its own. */
export function howFar(r: ViewRow, today: string): FarOne | null {
  const n = (names: readonly string[]) => names.map((k) => numberIn(r, k)).find((x) => x !== null) ?? null;
  const day = (names: readonly string[]) => names.map((k) => readDate(valueOf(r, k))?.iso).find(Boolean) ?? null;
  const [now, want, from] = [n(HAVE), n(WANT), n(['start_value']) ?? 0];
  const share = n(['progress']);
  const [start, by] = [day(['started', 'start', 'starts']), day(['by', 'due', 'deadline', 'ends'])];
  const between = start && by && start < by ? (readDay(today)! - readDay(start)!) / (readDay(by)! - readDay(start)!) : null;
  const due = between === null ? null : Math.min(1, Math.max(0, between));
  const one = (part: number, say: string): FarOne => ({ path: r.path, title: r.title, part: Math.min(1, Math.max(0, part)), due, say, by });
  if (now !== null && want !== null && want !== from) return one((now - from) / (want - from), ofTarget({ current: now, startValue: from, targetValue: want, unit: valueText(valueOf(r, 'unit')) }));
  return share !== null && share >= 0 && share <= 100 ? one(share / 100, `${Math.round(share)}%`) : null;
}

/** `stage` and `measure`: what the person chose to count by and to measure. `orderOf`: a fact's words in their own order. */
export function inCommon(rows: readonly ViewRow[], today: string, { stage: by, measure: of, orderOf, money = moneyWords }: { stage?: string; measure?: string; orderOf?(key: string): readonly string[]; money?(n: number): string } = {}): InCommon {
  const over = new Set(rows.filter(isOver).map((r) => r.path));
  const props = knownProps(rows);
  const enough = rows.length >= FEWEST;
  const stages = enough ? countable(rows, props, orderOf) : [];
  const measures = enough
    ? props
        .filter((p) => !NO_MEASURE.test(p.key) && (p.kind === 'number' || (p.kind === 'text' && isMoney(p.key))) && p.distinct > 1)
        .filter((p) => rows.filter((r) => numberIn(r, p.key) !== null).length * 2 >= rows.length)
        .sort(inOrder(MEASURES))
        .map((p) => p.key)
    : [];
  const stage = by && stages.includes(by) ? by : stages[0];
  const also = stages.find((k) => k !== stage);
  const measure = of && measures.includes(of) ? of : measures[0];

  const far = rows.filter((r) => !over.has(r.path)).flatMap((r) => howFar(r, today) ?? []);
  const dated = props
    .filter((p) => LAST_DAYS.includes(p.key.toLowerCase()) && p.count * 2 >= rows.length && rows.some((r) => readDate(valueOf(r, p.key))))
    .sort(inOrder(LAST_DAYS))[0]?.key;
  const days = dated
    ? rows.filter((r) => !over.has(r.path)).flatMap((r): DayAhead[] => {
        const iso = readDate(valueOf(r, dated))?.iso;
        return iso && (iso >= today || !HAPPENS.test(dated)) ? [{ path: r.path, title: r.title, iso, late: iso < today }] : [];
      })
    : [];
  const within = readDay(today)! + SOON_DAYS;
  const stands = props.filter((p) => STANDS.includes(p.key.toLowerCase()) && p.count === rows.length && p.distinct === 1).sort(inOrder(STANDS))[0];
  return {
    stages,
    measures,
    stage: stage ? stageOf(rows, stage, orderOf?.(stage) ?? []) : null,
    also: also ? stageOf(rows, also, orderOf?.(also) ?? []) : null,
    measure: measure ? measureOf(rows, measure, money) : null,
    far: far.length >= 2 && far.length * 2 >= rows.length - over.size ? far : [],
    dates: days.length ? { key: dated!, runsOut: RUNS_OUT.test(dated!), of: days.sort((a, b) => a.iso.localeCompare(b.iso)) } : null,
    alike: enough && stands ? cap(valueText(valueOf(rows[0], stands.key))) : null,
    over,
    late: new Set(days.filter((d) => d.late).map((d) => d.path)),
    soon: new Set(days.filter((d) => !d.late && readDay(d.iso)! <= within).map((d) => d.path)),
  };
}

/** Whether a note is one of those a line of the count says. */
export const standsAt = (r: ViewRow, key: string, id: string): boolean => {
  const said = saidIn(r, key).map((w) => w.toLowerCase());
  const one = key === FIELD_TAGS ? said : said.slice(0, 1);
  return id === '' ? !said.length : one.includes(id === 'true' ? 'yes' : id === 'false' ? 'no' : id);
};
