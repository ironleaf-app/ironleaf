// The same laying out, chosen by an AI: by number only, so there is no word in it that wasn't said. What it can't be held to
// is put back as the rules had it. Pure.

import type { HeadContext } from '../head/sort';
import { sortLine } from '../head/sort';
import { isDoing } from '../noticed/alike';
import { upper } from '../noticed/say';
import { keyOf, mayBeOpen, namedFirst, pointsIn, sameThing, rootsSaid, type LaidOut, type Point } from './points';

/** A longer talk than this is laid out by its own turns. */
export const MOST_SAID = 500;

export const orderSystem = `Somebody thought aloud while walking, and their sentences are given to you, each with its number. Put them in order for them. You choose and order by number only. You never write a sentence.
Answer with these lines and nothing else:
about <name>: numbers
todo: numbers
open: numbers
out: numbers
There is one "about" line for each thing they talked about, in the order it first came up, however often they came back to it. The name is two to four of their own words for it, taken from those sentences. Its numbers are in the order that reads best.
"todo" is what they say they have to do themselves, or have to ask somebody to do.
"open" is what they asked or wondered and didn't settle anywhere in the talk.
"out" is only a sentence that says nothing at all ("where was I"), or one that says again what a fuller one says already.
Every number is on one "about" line and no other, or on "out". The talk as a whole is not a thing they talked about: somebody thinking about a party talks about the food, the music and the guests, and each has its own line. Example, from another talk:
about the food: 2, 3, 9
about the music: 5, 6
todo: 3, 6
open: 9
out: 1, 4, 7, 8`;

export const orderAsk = (points: readonly Point[]): string => points.map((p) => `${p.n}. ${p.words}`).join('\n');

const numbersIn = (s: string): number[] => (s.match(/\d+(?:\s*[-–]\s*\d+)?/g) ?? []).flatMap((m) => { const [a, b = a] = m.split(/\s*[-–]\s*/).map(Number); return b >= a && b - a < 200 ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : []; });

/** What it said, held to what was said. Nothing when it can't be used. */
export function readOrder(said: string, had: LaidOut, known: HeadContext): LaidOut | null {
  const all = new Map(pointsIn(had).map((p) => [p.n, p]));
  const lines: { name: string; of: number[] }[] = [];
  const groups: { name: string; of: number[] }[] = [];
  const lists = { todo: new Set<number>(), open: new Set<number>(), out: new Set<number>() };
  for (const line of said.split('\n')) {
    const about = /^\W*about\s+(.+?)\s*:\s*([\d\s,–-]+)\W*$/i.exec(line);
    if (about) {
      lines.push({ name: about[1].replace(/^["“*<]+|["”*>]+$/g, '').trim(), of: [...new Set(numbersIn(about[2]).filter((n) => all.has(n)))] });
      continue;
    }
    const list = /^\W*(todo|open|out)\s*:\s*([\d\s,–-]*)\W*$/i.exec(line);
    if (list) for (const n of numbersIn(list[2])) if (all.has(n)) lists[list[1].toLowerCase() as keyof typeof lists].add(n);
  }
  // On two lines, it goes with the one that says less besides: "the garden" holds everything, and "the gate" only the gate.
  const placed = new Set<number>();
  for (const l of lines) {
    const of = l.of.filter((n) => !lines.some((o) => o !== l && o.of.includes(n) && (o.of.length < l.of.length || (o.of.length === l.of.length && lines.indexOf(o) < lines.indexOf(l)))));
    for (const n of of) placed.add(n);
    if (of.length) groups.push({ name: l.name, of });
  }
  if (!groups.length || placed.size + lists.out.size < all.size * 0.6) return null;
  // One it lost goes after the one said before it.
  for (const n of [...all.keys()].toSorted((a, b) => a - b)) {
    if (placed.has(n)) continue;
    const near = groups.map((g) => ({ g, at: Math.max(...g.of.filter((x) => x < n), -1) })).toSorted((a, b) => b.at - a.at)[0];
    near.g.of.splice(near.at < 0 ? 0 : near.g.of.indexOf(near.at) + 1, 0, n);
  }
  const kept = [...all.values()].filter((p) => p.is !== 'left' && !lists.out.has(p.n));
  const subjects = groups.map(({ name, of }) => {
    const mine = of.map((n): Point => {
      const { item, why, is, ...p } = all.get(n)!;
      if (is === 'left') return { ...p, is, why };
      // Left out only where it is said somewhere else.
      if (lists.out.has(n) && kept.some((k) => sameThing(k.words, p.words, 0.5))) return { ...p, is: 'left', why: 'twice' };
      if (lists.open.has(n) && mayBeOpen(p.words)) return { ...p, is: 'open' };
      if (is === 'task' && item) return { ...p, is, item };
      if (lists.todo.has(n) && p.words.replace(/\b(?:if|because|when|so that|might|may)\b.*$/i, '').split(/\s+/).some((w) => isDoing(w))) {
        const line = sortLine(p.words, n, known, undefined, { kind: 'task', project: null, person: null });
        if (line.words) return { ...p, is: 'task', item: line };
      }
      return { ...p, is: 'point' };
    });
    // A name that isn't made of what they said is no name of theirs.
    const own = rootsSaid(of.map((n) => all.get(n)!.words).join(' '));
    const its = [...rootsSaid(name)];
    const fair = its.length > 0 && its.every((r) => own.has(r)) && name.split(/\s+/).length < 9;
    const first = had.subjects.find((s) => s.name && s.points.find((p) => p.is !== 'left')?.n === of[0])?.name ?? '';
    const opens = namedFirst(mine[0].words.replace(/^(?:also|then|but)\s+/i, ''));
    return { name: fair ? upper(name) : first || (/^(?:the|my|our|\p{Lu}\p{L}+$)/iu.test(opens) ? upper(opens) : ''), points: mine };
  });
  // Two by one name are one, and one that can't be named goes on from the one before it.
  const out: LaidOut['subjects'] = [];
  for (const s of subjects) {
    const same = s.name ? out.find((o) => keyOf(o.name) === keyOf(s.name)) : out.at(-1);
    if (same) same.points.push(...s.points);
    else out.push(s);
  }
  return { subjects: out };
}
