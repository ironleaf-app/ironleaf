// What decides when something is finished: which few of its steps the last day hangs on, how far the rest can slip, and
// what would bring it forward most. Each step is given a day the way it really goes: by how late (or early) things on
// that person usually are, from the ones already done. The whole is then run through many times, so the answer is a likely
// span and not one day, and what decides it is what decides it most of the time. Pure, and the same every time it is
// asked. Nothing is guessed at in silence: a step with no day is counted and said. Tested in tests/decides.test.mjs.

import { addDays, dateOf, daysApart } from './hub';

export interface Step {
  key: string;
  /** Whoever has it; '' is the person themselves. */
  who: string;
  due: string | null;
  /** Not before this day. */
  start?: string | null;
  /** Done before it can be begun. */
  after?: readonly string[];
  /** Minutes it takes. */
  min?: number;
  /** The day the person's own weeks have room for it. */
  lands?: string | null;
  /** It happens on its day: a meeting, a delivery slot. */
  fixed?: boolean;
}
/** One that is done: who had it, the day it was due and the day it was. */
export interface Went {
  who: string;
  due: string;
  done: string;
}
export interface Usual {
  who: string;
  /** Days late in the middle of what they did; below nought is early. */
  late: number;
  /** Out of how many. */
  of: number;
}
export interface Decider {
  key: string;
  /** Of all the times it was run through, the part in which the last day hung on it. */
  often: number;
  /** How many days sooner the whole would end if this were done today. */
  gains: number;
  /** The day it is begun and the day it ends when all goes as it usually does. */
  from: string;
  to: string;
  /** It can't begin until the one before it in the chain is done. */
  held: boolean;
}
export interface Decided {
  /** The middle of all the runs, and the span four in five of them end in. */
  likely: string;
  early: string;
  late: string;
  /** The part of the runs that end by the day it is due; null: no day is due. */
  onTime: number | null;
  /** What it hangs on most, one after another, first to last. When nothing in particular does (`clear` is false), the few
   *  that are last most often. */
  chain: Decider[];
  clear: boolean;
  /** Days each of the others can slip in the usual run and not move the end. */
  slack: ReadonlyMap<string, number>;
  /** How many have a day (or follow one that has), and how many have none and are left out. */
  counted: number;
  none: string[];
  /** Whose ways were gone by. */
  usual: ReadonlyMap<string, Usual>;
}

const RUNS = 400;
const FEW = 3;
/** One late by more than this was forgotten, not late. */
const FAR = 45;
const LEFT = [1, 3, 5, 7, 10, 14];

/** The same numbers every time, so a page never says two things about the same steps. */
function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const name = (s: string) => s.trim().toLowerCase();
const middle = (of: readonly number[]): number => of[Math.floor((of.length - 1) / 2)] ?? 0;

/** How late what each person had usually was: sorted days, by their name in small letters. */
export function waysOf(went: readonly Went[]): Map<string, number[]> {
  const by = new Map<string, number[]>();
  for (const w of went) {
    const off = daysApart(w.due, w.done);
    if (!Number.isFinite(off) || off > FAR || off < -FAR) continue;
    by.set(name(w.who), [...(by.get(name(w.who)) ?? []), off]);
  }
  for (const v of by.values()) v.sort((a, b) => a - b);
  return by;
}

export function decides(steps: readonly Step[], went: readonly Went[], today: string, due: string | null): Decided | null {
  const ways = waysOf(went);
  const others = [...ways].flatMap(([who, v]) => (who ? v : [])).sort((a, b) => a - b);
  /** A person's own ways when there are enough of them, else everybody else's, else its word. */
  const wayOf = (who: string): readonly number[] => {
    const own = ways.get(name(who)) ?? [];
    return own.length >= FEW ? own : who && others.length >= FEW ? others : [0];
  };
  const all = new Map(steps.map((s) => [s.key, s]));
  // In an order where what comes before is looked at first; a ring of steps that wait on each other is cut where it closes.
  const order: Step[] = [];
  const before = new Map<string, string[]>();
  const state = new Map<string, 1 | 2>();
  const put = (s: Step) => {
    state.set(s.key, 1);
    const own: string[] = [];
    for (const k of new Set(s.after ?? [])) {
      const b = all.get(k);
      if (!b || state.get(k) === 1) continue;
      if (!state.has(k)) put(b);
      own.push(k);
    }
    before.set(s.key, own);
    state.set(s.key, 2);
    order.push(s);
  };
  for (const s of steps) if (!state.has(s.key)) put(s);

  const known = new Set<string>();
  for (const s of order) if (s.due || s.lands || before.get(s.key)!.some((k) => known.has(k))) known.add(s.key);
  const of = order.filter((s) => known.has(s.key));
  const none = steps.filter((s) => !known.has(s.key)).map((s) => s.key);
  if (!of.length) return null;
  const at = new Map(of.map((s, i) => [s.key, i]));
  const pre = of.map((s) => before.get(s.key)!.flatMap((k) => (at.has(k) ? [at.get(k)!] : [])));
  const long = of.map((s) => Math.max(1, Math.ceil((s.min ?? 60) / 240)));
  const way = of.map((s) => wayOf(s.who));
  const n = (iso: string) => daysApart(today, iso);
  const weekday = dateOf(today).getDay();
  /** That many days from now, or the Monday after when it is a weekend. */
  const workday = (x: number): number => ((weekday + x) % 7 === 6 ? x + 2 : (weekday + x) % 7 === 0 ? x + 1 : x);
  const dues = of.map((s) => (s.due ? n(s.due) : null));
  const lands = of.map((s) => (s.lands ? n(s.lands) : 0));
  const starts = of.map((s, i) => (s.start ? n(s.start) + long[i] - 1 : 0));

  /** One run: the day each ends (days from today), and what it was held by. `pick` gives a place in a list, 0 to 1. */
  const run = (pick: (i: number) => number, gone: number = -1): { end: number[]; by: number[]; last: number } => {
    const end: number[] = [];
    const by: number[] = [];
    let last = -1;
    let most = -1;
    for (let i = 0; i < of.length; i++) {
      const s = of[i];
      const u = pick(i);
      let e = 0;
      if (i !== gone) {
        const d = dues[i];
        if (d !== null) {
          const w = way[i];
          if (s.fixed && d >= 0) e = d;
          else if (d >= 0) e = d + w[Math.min(w.length - 1, Math.floor(u * w.length))];
          else {
            // Late already: only the ones that were later still say how much longer it will be.
            const more = w.filter((x) => x > -d);
            e = more.length >= 2 ? d + more[Math.min(more.length - 1, Math.floor(u * more.length))] : LEFT[Math.min(LEFT.length - 1, Math.floor(u * LEFT.length))];
          }
        }
        e = Math.max(0, e, lands[i], starts[i]);
      }
      let held = -1;
      if (i !== gone) for (const k of pre[i]) {
        const then = workday(end[k] + long[i]);
        if (then > e) (e = then), (held = k);
      }
      end.push(e);
      by.push(held);
      // Two that end on the same day are last as often as each other.
      if (e + u / 2 > most) (most = e + u / 2), (last = i);
    }
    return { end, by, last };
  };

  const seed = of.length * 7919 + n(of[0].due ?? of[0].lands ?? today);
  const go = (gone: number) => {
    const roll = dice(seed);
    return Array.from({ length: RUNS }, () => {
      const u = of.map(roll);
      return run((i) => u[i], gone);
    });
  };
  const runs = go(-1);
  const ends = runs.map((r) => r.end[r.last]).sort((a, b) => a - b);
  const often = new Float64Array(of.length);
  const chains = new Map<string, { n: number; of: number[] }>();
  /** The days each ended in the runs it decided: where it is when it matters. */
  const when: number[][] = of.map(() => []);
  for (const r of runs) {
    const c: number[] = [];
    for (let i = r.last; i >= 0; i = r.by[i]) c.unshift(i);
    for (const i of c) (often[i]++, when[i].push(r.end[i]));
    const key = c.join();
    const x = chains.get(key) ?? { n: 0, of: c };
    x.n++;
    chains.set(key, x);
  }
  const first = [...chains.values()].sort((a, b) => b.n - a.n)[0];
  const clear = first.n >= RUNS / 4;
  const top = clear ? first.of : [...often.keys()].filter((i) => often[i]).sort((a, b) => often[b] - often[a]).slice(0, 3);
  const mid = middle(ends);
  // One that decides it nearly as often stands beside it, though it is in another line of steps.
  const beside = !clear ? [] : [...often.keys()].filter((i) => !top.includes(i) && often[i] >= RUNS / 4).sort((a, b) => often[b] - often[a]).slice(0, 2);
  // The usual run: everybody at the middle of their ways. What the rest can slip in it.
  const usual = run(() => 0.499);
  const day = (x: number) => addDays(today, x);
  const ended = (i: number) => middle(when[i].toSorted((a, b) => a - b));
  const chain = [...top, ...beside].map((i, at): Decider => {
    const held = clear && at > 0 && at < top.length && pre[i].includes(top[at - 1]);
    return {
      key: of[i].key,
      often: often[i] / RUNS,
      gains: Math.max(0, mid - middle(go(i).map((r) => r.end[r.last]).sort((a, b) => a - b))),
      from: held ? day(ended(top[at - 1])) : [of[i].start ?? '', today].sort()[1],
      to: day(ended(i)),
      held,
    };
  });
  const whole = usual.end[usual.last];
  const room = usual.end.map((e) => whole - e);
  for (let i = of.length - 1; i >= 0; i--) for (const k of pre[i]) room[k] = Math.min(room[k], Math.max(0, room[i] + (usual.end[i] - long[i]) - usual.end[k]));
  const inChain = new Set(chain.map((c) => c.key));
  const slack = new Map(of.flatMap((s, i) => (inChain.has(s.key) ? [] : [[s.key, room[i]] as const])));
  const whose = new Map<string, Usual>();
  for (const s of of) {
    const own = ways.get(name(s.who));
    if (own && own.length >= FEW) whose.set(name(s.who), { who: s.who, late: middle(own), of: own.length });
  }
  return {
    likely: day(mid),
    early: day(ends[Math.floor(RUNS * 0.1)]),
    late: day(ends[Math.floor(RUNS * 0.9)]),
    onTime: due ? ends.filter((e) => e <= n(due)).length / RUNS : null,
    chain,
    clear,
    slack,
    counted: of.length,
    none,
    usual: whose,
  };
}

/** "about 7 times in 10" */
export function timesIn(part: number): string {
  const t = Math.round(part * 10);
  return t >= 10 ? 'nearly every time' : t <= 0 ? 'hardly ever' : t === 5 ? 'about half the time' : `about ${t} ${t === 1 ? 'time' : 'times'} in 10`;
}
