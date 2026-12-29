// The same thing under other words: "the wobbly bench" is "defective workstation 4", because a line says so, because both
// have the same number on them, or because both stand in the same place and are the same sort of thing. Only the first is
// told as so; the others are asked. Pure; tests/find-more.test.mjs measures it on twenty pairs.

import { rootsOf } from '../../usual';
import type { All, From } from '../types';
import { linesOf } from './lines';
import { namesOf } from './names';

export interface SamePair {
  a: string;
  b: string;
  /** A line says so, or somebody has: nothing to ask. */
  sure: boolean;
  /** Why: "both have WS-04 on them". '' where the line itself says it. */
  why: string;
  from: From[];
}
export interface AlsoAs extends SamePair {
  key: string;
  /** Where the other name stands. */
  lines: From[];
}

/** Sorts of thing: two that stand in one place may be one when they are of a sort. */
const SORTS: readonly string[] = [
  'bench workbench workstation table desk station', 'van ute truck car vehicle wagon', 'gate door entry entrance', 'shed store storeroom garage lockup', 'pump motor compressor',
  'light lamp lantern', 'tap faucet valve spigot', 'fridge freezer coolroom', 'heater boiler furnace geyser', 'printer copier', 'ladder stepladder steps', 'fence railing rail handrail',
  'oven stove cooker range', 'sign board noticeboard', 'laptop computer pc terminal', 'tank cistern', 'chair stool seat', 'shelf rack shelving', 'trolley cart barrow wheelbarrow', 'boat dinghy skiff tinny',
  'mower lawnmower', 'saw chainsaw', 'drain gutter downpipe', 'window skylight', 'tree gum oak', 'machine unit', 'bin skip', 'alarm siren', 'camera cam',
];
const sortOf = new Map(SORTS.flatMap((s, i) => s.split(' ').flatMap((w) => rootsOf(w).map((r) => [r, i] as const))));
const sort = (thing: string): number | undefined => { const r = rootsOf(thing.replace(/\s*\d+[a-z]?$/i, '')).at(-1); return r === undefined ? undefined : sortOf.get(r); };
const numbers = (s: string): string => (s.match(/\d+/g) ?? []).join(' ');
const key = (s: string): string => rootsOf(s).toSorted().join(' ') + (numbers(s) ? ` ${numbers(s)}` : '');
export const pairKey = (a: string, b: string): string => [key(a), key(b)].sort().join('\n');

/** Kept by the notes themselves: whoever asks is handed them in a wrapper of their own each time. */
let had: { of: All['notes']; pairs: SamePair[] } | null = null;
export function samePairs(all: All): SamePair[] {
  if (had?.of === all.notes) return had.pairs;
  const read = all.notes.map((n) => namesOf(all, n));
  const no = new Set(read.flatMap((r) => r.not.map(([a, b]) => pairKey(a, b))));
  const out = new Map<string, SamePair>();
  const people = new Set(all.known.flatMap((p) => [p.toLowerCase(), p.split(/\s+/)[0].toLowerCase()]));
  const names = (s: string) => people.has(s.toLowerCase());
  const put = (p: SamePair) => {
    const [x, y] = [rootsOf(p.a), rootsOf(p.b)];
    const k = pairKey(p.a, p.b);
    if (no.has(k) || names(p.a) || names(p.b) || !x.length || !y.length || (key(p.a) === key(p.b))) return;
    // One is only the other said shorter.
    if (!p.sure && (x.every((r) => y.includes(r)) || y.every((r) => x.includes(r)))) return;
    const was = out.get(k);
    if (!was || (p.sure && !was.sure)) out.set(k, p);
  };
  // A long meaning is a sentence about the thing, not a name for it.
  for (const r of read) for (const n of r.named) if (n.is === 'same' || n.b.split(/\s+/).length < 6) put({ a: n.a, b: n.b, sure: true, why: '', from: [n.from] });
  const by = <T,>(list: readonly T[], of: (t: T) => string) => { const got = new Map<string, T[]>(); for (const t of list) got.set(of(t), [...(got.get(of(t)) ?? []), t]); return got; };
  for (const [id, of] of by(read.flatMap((r) => r.tagged), (t) => t.id)) {
    const each = [...by(of, (t) => key(t.thing)).values()].map((l) => l[0]);
    // On many things it is no number of one thing: an order, a drawing, a street.
    if (each.length < 2 || each.length > 3) continue;
    for (const [i, a] of each.entries()) for (const b of each.slice(i + 1)) put({ a: a.thing, b: b.thing, sure: false, why: `both have ${id.toLocaleUpperCase('en-AU')} on them`, from: [a.from, b.from] });
  }
  for (const [place, of] of by(read.flatMap((r) => r.placed), (p) => p.place)) {
    for (const mine of by(of.filter((p) => sort(p.thing) !== undefined), (p) => String(sort(p.thing))).values()) {
      const each = [...by(mine, (p) => key(p.thing)).values()].map((l) => l[0]);
      // Two with a number each are two; three of a sort in one place are three.
      if (each.length !== 2 || (numbers(each[0].thing) && numbers(each[1].thing))) continue;
      put({ a: each[0].thing, b: each[1].thing, sure: false, why: `both are ${place}`, from: [each[0].from, each[1].from] });
    }
  }
  const pairs = [...out.values()].sort((a, b) => Number(b.sure) - Number(a.sure) || pairKey(a.a, a.b).localeCompare(pairKey(b.a, b.b)));
  had = { of: all.notes, pairs };
  return pairs;
}

/** What the typed words name goes by as well, and the lines that call it that. */
export function alsoAs(all: All, typed: string): AlsoAs | null {
  const q = rootsOf(typed);
  if (!q.length || q.length > 6 || typed.length > 90) return null;
  const named = (s: string) => { const r = rootsOf(s); return r.length > 0 && r.every((x) => q.includes(x)) && q.length - r.length < 3 && (numbers(s) === '' || numbers(typed).split(' ').includes(numbers(s).split(' ')[0]) || numbers(typed) === ''); };
  for (const p of samePairs(all)) {
    const [a, b] = [named(p.a), named(p.b)];
    if (a === b) continue;
    const [mine, other] = a ? [p.a, p.b] : [p.b, p.a];
    const k = `same\n${pairKey(p.a, p.b)}`;
    if (all.left?.(k)) continue;
    const want = rootsOf(other);
    const digits = numbers(other).split(' ').filter(Boolean);
    const lines = all.notes.flatMap((n): From[] => {
      const text = n.text.toLowerCase();
      if (!want.every((r) => text.includes(r))) return [];
      return linesOf(all, n).flatMap((l): From[] => {
        if (l.words.length > 1200 || (p.sure && p.from.some((f) => f.path === n.path && f.line === l.line))) return [];
        const has = new Set(rootsOf(l.words));
        const plain: string[] = l.words.match(/\d+/g) ?? [];
        return want.every((r) => has.has(r)) && digits.every((d) => plain.includes(d)) ? [{ path: n.path, line: l.line, title: n.title, words: l.words, ...(l.sure && { day: l.day }) }] : [];
      });
    }).toSorted((x, y) => (y.day ?? '').localeCompare(x.day ?? '') || x.path.localeCompare(y.path) || (x.line ?? 0) - (y.line ?? 0));
    if (!lines.length) continue;
    return { a: mine, b: other, sure: p.sure || !!all.left?.(`yes\n${k}`), why: p.why, from: p.from, key: k, lines };
  }
  return null;
}
