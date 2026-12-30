// SPDX-License-Identifier: AGPL-3.0-or-later
// Where the ink on a note belongs once the note's words have changed: followed change by change while it is written
// here, and found again by its words when the note was changed somewhere else.

import { LINE_KEPT, NEAR_KEPT, type InkOn, type Tie } from './note-ink';

export interface Found {
  tie: Tie;
  /** Its line is gone: it stays by its neighbours until it is put somewhere. */
  lost: boolean;
}

const near = (lines: readonly string[], from: number, by: 1 | -1): string => {
  for (let i = from + by, n = 0; i >= 0 && i < lines.length && n < 40; i += by, n++) if (lines[i].trim()) return lines[i].trim().slice(0, NEAR_KEPT);
  return '';
};

/** The tie to these letters of a line, with what is needed to find them again. */
export function tieTo(lines: readonly string[], line: number, from: number, to: number, on: InkOn, tall = 1): Tie {
  const at = Math.max(0, Math.min(line, lines.length - 1));
  const words = lines[at] ?? '';
  const start = Math.max(0, Math.min(from, words.length));
  const end = Math.max(start, Math.min(to, words.length));
  return { on, line: at, words: words.slice(0, LINE_KEPT), before: near(lines, at, -1), after: near(lines, at, 1), from: start, to: end, said: words.slice(start, Math.min(end, start + NEAR_KEPT)), lines: Math.max(1, tall) };
}

/** How the ends of two versions agree: letters the same at the start, and at the end. */
function agree(a: string, b: string): [number, number] {
  const most = Math.min(a.length, b.length);
  let start = 0;
  while (start < most && a.charCodeAt(start) === b.charCodeAt(start)) start++;
  let end = 0;
  while (end < most - start && a.charCodeAt(a.length - 1 - end) === b.charCodeAt(b.length - 1 - end)) end++;
  return [start, end];
}

const starts = (lines: readonly string[]): number[] => {
  const out: number[] = [];
  let at = 0;
  for (const l of lines) out.push(at), (at += l.length + 1);
  return out;
};
const lineAt = (from: readonly number[], pos: number): number => {
  let [lo, hi] = [0, from.length - 1];
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (from[mid] <= pos) lo = mid;
    else hi = mid - 1;
  }
  return lo;
};

/** Each tie after a change made here. One whose line was taken out looks for the same line elsewhere (moved, pasted, undone). */
export function followTies(ties: ReadonlyMap<string, Found>, was: string, now: string): Map<string, Found> {
  const [head, tail] = agree(was, now);
  const by = now.length - was.length;
  const cut = was.length - tail;
  const old = was.split('\n');
  const next = now.split('\n');
  const [oldAt, nextAt] = [starts(old), starts(next)];
  const put = now.slice(head, now.length - tail);
  // Whole lines taken out with nothing put in their place, or with other lines in it.
  const [tookLines, putLines] = [was.slice(head, cut).split('\n').length, put.split('\n').length];
  const fewer = !put.trim() && tookLines > putLines;
  // Many lines changed at once, as when the note was changed in another app: only its words or its neighbours say where a line went.
  const many = tookLines > 1 && putLines > 1;
  const search = finder(next);
  const out = new Map<string, Found>();
  for (const [id, one] of ties) {
    const { tie } = one;
    if (tie.on === 'page') {
      out.set(id, one);
      continue;
    }
    const mine = Math.min(tie.line, old.length - 1);
    const [base, words] = [oldAt[mine], old[mine]];
    const over = base + words.length;
    // Its words are gone but were kept in mind: taken out and put back, or put somewhere else, they are its own again.
    if (one.lost || (!words.trim() && tie.words.trim())) {
      const again = search.same(tie);
      if (again !== null) {
        out.set(id, { tie: retie(next, tie, again), lost: false });
        continue;
      }
      if (one.lost) {
        const line = base > cut ? tie.line + next.length - old.length : tie.line;
        out.set(id, { tie: { ...tie, line: Math.max(0, Math.min(next.length - 1, line)) }, lost: true });
        continue;
      }
    }
    if (over < head) {
      out.set(id, one);
      continue;
    }
    if (base > cut) {
      const line = tie.line + next.length - old.length;
      out.set(id, line === tie.line ? one : { tie: { ...tie, line }, lost: false });
      continue;
    }
    const [a, b] = [base + Math.min(tie.from, words.length), base + Math.min(tie.to, words.length)];
    // Typed right at the edge of the letters is beside them, not among them.
    const start = a < head || (a === head && a < cut) ? a : a >= cut ? a + by : -1;
    const end = b <= head ? b : b >= cut ? b + by : -1;
    const gone = base >= head && over <= cut && over > base;
    const moved = gone || start < 0 ? (search.same(tie) ?? (gone ? search.like(tie) : null)) : null;
    if (moved !== null) {
      out.set(id, { tie: retie(next, tie, moved), lost: false });
      continue;
    }
    if (many && start < 0 && base >= head && over <= cut) {
      out.set(id, { tie: { ...tie, line: search.between(tie) }, lost: !!words.trim() });
      continue;
    }
    const at = start >= 0 ? start : Math.min(head, now.length);
    const line = lineAt(nextAt, at);
    const room = next[line].length;
    if (gone && fewer) out.set(id, { tie: { ...tie, line }, lost: true });
    else if (!next[line].trim() && words.trim()) out.set(id, { tie: { ...tie, line }, lost: false });
    else {
      const from = Math.min(at - nextAt[line], room);
      const to = Math.max(from, Math.min(room, (end < 0 ? head : end) - nextAt[line]));
      out.set(id, { tie: tieTo(next, line, from, to, tie.on, tie.lines), lost: false });
    }
  }
  return out;
}

/** The same letters in a line that has been found again. */
function retie(lines: readonly string[], tie: Tie, line: number): Tie {
  const words = lines[line];
  let from = tie.from;
  if (tie.said && words.slice(from, from + tie.said.length) !== tie.said) {
    let best = -1;
    for (let at = words.indexOf(tie.said), n = 0; at >= 0 && n < 400; at = words.indexOf(tie.said, at + 1), n++) if (best < 0 || Math.abs(at - tie.from) < Math.abs(best - tie.from)) best = at;
    from = best >= 0 ? best : Math.min(from, words.length);
  }
  return tieTo(lines, line, from, from + (tie.to - tie.from), tie.on, tie.lines);
}

const wordsOf = (line: string): string[] => line.slice(0, LINE_KEPT).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const alike = (a: readonly string[], b: ReadonlySet<string>): number => (a.length && b.size ? (2 * a.filter((w) => b.has(w)).length) / (a.length + b.size) : 0);

function finder(lines: readonly string[]) {
  let same: Map<string, number[]> | null = null;
  const whole = () => {
    if (same) return same;
    same = new Map();
    lines.forEach((l, i) => {
      if (!l.trim()) return;
      const key = l.slice(0, LINE_KEPT);
      const all = same!.get(key);
      if (all) all.push(i);
      else same!.set(key, [i]);
    });
    return same;
  };
  /** How well a line's neighbours are the ones it had, less how far it is from where it was. */
  const fits = (tie: Tie, i: number) => (tie.before && near(lines, i, -1) === tie.before ? 2 : 0) + (tie.after && near(lines, i, 1) === tie.after ? 2 : 0) - Math.min(1, Math.abs(i - tie.line) / 1000);
  const best = (tie: Tie, all: readonly number[]) => all.slice(0, 400).reduce((a, b) => (fits(tie, b) > fits(tie, a) ? b : a));
  return {
    /** The line with the very same words; the one among its old neighbours when there are several. */
    same(tie: Tie): number | null {
      const all = tie.words.trim() ? whole().get(tie.words) : undefined;
      return all ? best(tie, all) : null;
    },
    /** The line most like it, near where it was. */
    like(tie: Tie): number | null {
      const mine = wordsOf(tie.words);
      if (mine.length < 2) return null;
      let [at, score] = [-1, 0.5];
      for (let i = Math.max(0, tie.line - 300); i < Math.min(lines.length, tie.line + 300); i++) {
        if (!lines[i].trim()) continue;
        const words = alike(mine, new Set(wordsOf(lines[i])));
        if (words < 0.34) continue;
        const all = words + fits(tie, i) * 0.12;
        if (all > score) [at, score] = [i, all];
      }
      return at < 0 ? null : at;
    },
    /** Where it would stand between its old neighbours. */
    between(tie: Tie): number {
      const found = (words: string) => (words ? lines.findIndex((l) => l.trim().slice(0, NEAR_KEPT) === words) : -1);
      const [above, below] = [found(tie.before), found(tie.after)];
      return above >= 0 ? above : below >= 0 ? below : Math.max(0, Math.min(tie.line, lines.length - 1));
    },
  };
}

/** Every tie found again in the note as it is now, opened after anything may have happened to it. */
export function findTies(ties: ReadonlyMap<string, Tie>, text: string): Map<string, Found> {
  const lines = text.split('\n');
  const search = finder(lines);
  const out = new Map<string, Found>();
  for (const [id, tie] of ties) {
    if (tie.on === 'page') {
      out.set(id, { tie, lost: false });
      continue;
    }
    const here = lines[tie.line];
    if (here !== undefined && here.slice(0, LINE_KEPT) === tie.words && (tie.words.trim() ? near(lines, tie.line, -1) === tie.before || (search.same(tie) ?? tie.line) === tie.line : !lines.some((l) => l.trim()))) {
      out.set(id, { tie: retie(lines, tie, tie.line), lost: false });
      continue;
    }
    const line = search.same(tie) ?? search.like(tie);
    out.set(id, line !== null ? { tie: retie(lines, tie, line), lost: false } : tie.words.trim() ? { tie: { ...tie, line: search.between(tie) }, lost: true } : { tie: retie(lines, tie, search.between(tie)), lost: false });
  }
  return out;
}
