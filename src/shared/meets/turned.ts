// SPDX-License-Identifier: AGPL-3.0-or-later
// What changed your mind: one subject through time. The lines about it that say something it can be held to, an amount, a day,
// a name, a choice, yes or no, laid out oldest to newest, with the ones where it turned. Where the words alone show no turn
// an AI may point at the lines, by number only. Pure; tests/meetings-more.test.mjs.

import { linesOf } from '../answers';
import { rootsOf } from '../usual';
import { differ, readOf, type Read } from './against';

export interface TurnedNote {
  path: string;
  title: string;
  day: string;
  text: string;
}
export interface Thought {
  path: string;
  title: string;
  day: string;
  line: number;
  words: string;
}
export interface Stage {
  /** Where it was first said so, and every time it was said again. */
  first: Thought;
  again: Thought[];
  /** The figure or the word it turns on, and what it was before. None on the first. */
  is?: string;
  was?: string;
}
type Told = Thought & { read: Read };

const MOST = 40;
const only = (r: Read, by: string): Read | null => {
  const [kind, of] = by.split(':');
  const none: Read = { ...r, values: [], counts: [], days: [], people: [], choices: [], no: false };
  if (kind === 'no') return { ...none, no: r.no };
  // "Not $1,480" says what it isn't.
  if (r.no) return null;
  const out = kind === 'choice' ? { ...none, choices: r.choices.filter((c) => String(c.of) === of) } : kind === 'count' ? { ...none, counts: r.counts.filter((c) => c.of === of) } : kind === 'day' ? { ...none, days: r.days } : kind === 'who' ? { ...none, people: r.people } : { ...none, values: r.values.filter((v) => v.kind === kind && v.unit === (of ?? '')) };
  return out.choices.length + out.counts.length + out.days.length + out.people.length + out.values.length === 1 ? out : null;
};
const saidIn = (r: Read): string => r.values[0]?.said ?? r.counts[0]?.said ?? r.days[0]?.said ?? r.choices[0]?.said ?? r.people[0] ?? '';
const kindsOf = (r: Read): string[] => [...r.values.map((v) => (v.unit ? `${v.kind}:${v.unit}` : v.kind)), ...r.days.map(() => 'day'), ...r.counts.map((c) => `count:${c.of}`), ...r.choices.map((c) => `choice:${c.of}`), ...r.people.map(() => 'who'), 'no'];
/** What a line says it is about besides: "the lamps for the lane". */
const NARROWS = /(\p{L}{3,})\s+(?:for|in|at|on|over|under|by|along|beside|behind|inside|outside|near|from|of)\s+(?:the|our|a|an|their|his|her)\s+(\p{L}{3,})/giu;
const narrowed = (words: string, core: ReadonlySet<string>): string[] => [...words.matchAll(NARROWS)].flatMap((m) => (rootsOf(m[1]).some((r) => core.has(r)) ? rootsOf(m[2]) : []));
/** Two lines about the same subject can still be about two things of it. */
function sameThing(a: Told, b: Told, core: ReadonlySet<string>): boolean {
  if ([[a, b], [b, a]].some(([x, y]) => narrowed(x.words, core).some((r) => !core.has(r) && !rootsOf(y.words).includes(r)))) return false;
  const more = (t: Told) => [...t.read.core].filter((r) => !core.has(r));
  return core.size > 1 || (more(a).length <= 2 && more(b).length <= 2);
}
const alike = (a: Read, b: Read): number => { const both = [...a.core].filter((r) => b.core.has(r)).length; return both / Math.max(1, a.core.size + b.core.size - both); };

/** Every line about a subject, oldest first. */
export function aboutIt(subject: string, day: string, notes: readonly TurnedNote[], people: readonly string[], rare: (root: string) => boolean): Told[] {
  const it = readOf(subject, day, people);
  if (!it.core.size || ![...it.core].some(rare)) return [];
  const core = [...it.core];
  const some = new RegExp(`(?<!\\p{L})(?:${core.map((r) => r.replace(/[^\p{L}\p{N}]/gu, '.')).join('|')})`, 'iu');
  const out: Told[] = [];
  for (const n of notes) {
    if (!some.test(n.text)) continue;
    const seen = new Set<string>();
    for (const l of linesOf(n.text)) {
      const key = l.words.toLowerCase();
      if (/\?\s*$/.test(l.words) || seen.has(key) || !some.test(l.words)) continue;
      const read = readOf(l.words, n.day, people);
      const both = core.filter((r) => read.core.has(r));
      if (!both.some(rare) || both.length < (core.length <= 2 ? core.length : Math.ceil(core.length * 0.6))) continue;
      seen.add(key);
      out.push({ path: n.path, title: n.title, day: n.day, line: l.line, words: l.words, read });
    }
  }
  return out.sort((a, b) => a.day.localeCompare(b.day) || a.path.localeCompare(b.path) || a.line - b.line);
}

/** The stages it went through by what the lines say themselves; one stage: it was always the same. Empty: nothing to tell. */
export function stagesOf(subject: string, day: string, told: readonly Told[], people: readonly string[]): Stage[] {
  const it = readOf(subject, day, people);
  const { core } = it;
  const own = new Set(kindsOf(it).filter((k) => k !== 'no'));
  const best = { stages: [] as Stage[], score: 0 };
  for (const by of new Set(told.flatMap((t) => kindsOf(t.read)))) {
    const of = told.flatMap((t) => { const read = only(t.read, by); return read ? [{ t, read }] : []; });
    if (of.length < 2 || (by === 'no' && !of.some((x) => x.read.no))) continue;
    const stages: Stage[] = [];
    let now: (typeof of)[number] | null = null;
    for (const x of of) {
      if (now && (by === 'no' ? alike(now.t.read, x.t.read) < 0.7 : !sameThing(now.t, x.t, core))) continue;
      const says = now && differ(x.read, now.read, x.t.words, now.t.words, { day: x.t.day, settled: now.t.day });
      if (now && says === null) { if (by === 'no') stages.at(-1)!.again.push(bare(x.t)); continue; }
      if (now && says === 'same') { stages.at(-1)!.again.push(bare(x.t)); continue; }
      stages.push({ first: bare(x.t), again: [], ...(saidIn(x.read) && { is: saidIn(x.read) }), ...(now && saidIn(now.read) && { was: saidIn(now.read) }) });
      now = x;
    }
    const lines = stages.reduce((n, s) => n + 1 + s.again.length, 0);
    if (lines < 2) continue;
    const score = (stages.length > 1 ? 100 : 0) + (own.has(by) ? 50 : 0) + Math.min(lines, 20) + (by === 'no' ? -10 : 0);
    if (score > best.score) { best.stages = stages; best.score = score; }
  }
  return best.stages;
}
const bare = ({ path, title, day, line, words }: Told): Thought => ({ path, title, day, line, words });

// ── Where words alone don't show it ──
export const turnedSystem = 'You read dated lines out of one person’s notes, all about one subject, oldest first, and find how what they thought about it changed. Answer with the numbers of the lines that say what they thought, wanted or settled on, one number to a line, oldest first, leaving out lines that only mention it. Put a star after the number of a line where what they thought turned: it goes against or gives up what the line before it in your answer said. Nothing else. If what they thought never turned, put no stars. If no line says what they thought, answer 0.';
export const turnedAsk = (subject: string, told: readonly Thought[]): string => `Subject: ${subject}\n\n${told.map((t, i) => `${i + 1}. ${t.day}: ${t.words}`).join('\n')}`;
/** Its answer as stages, held to the lines it was given. */
export function readTurned(said: string, told: readonly Thought[]): Stage[] {
  const stages: Stage[] = [];
  let last = -1;
  for (const m of said.matchAll(/^\W{0,3}(\d{1,3})[.)]?\s*(\*?)/gm)) {
    const i = Number(m[1]) - 1;
    if (i <= last || !told[i]) continue;
    last = i;
    if (m[2] || !stages.length) stages.push({ first: told[i], again: [] });
    else stages.at(-1)!.again.push(told[i]);
  }
  return stages.length > 1 ? stages : [];
}
export const forTurned = (told: readonly Told[]): Thought[] => (told.length > MOST ? [...told.slice(0, 5), ...told.slice(-(MOST - 5))] : told).map(bare);
