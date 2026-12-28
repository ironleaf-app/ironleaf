import { diffSeq, type DiffOp } from './note-diff';

type Pair = [DiffOp, string];

/** Use unchanged unique lines to split a large comparison before using the bounded line diff on each gap. */
export function liveLineDiff(before: string[], after: string[]): Pair[] {
  if ((before.length + 1) * (after.length + 1) <= 4_000_000) return diffSeq(before, after);
  const positions = (lines: string[]) => {
    const out = new Map<string, number>();
    lines.forEach((line, index) => out.set(line, out.has(line) ? -1 : index));
    return out;
  };
  const a = positions(before);
  const b = positions(after);
  const anchors: { from: number; to: number; previous?: number }[] = [];
  const increasing: number[] = [];
  for (const [line, from] of a) {
    const to = b.get(line);
    if (from < 0 || to === undefined || to < 0) continue;
    let low = 0;
    let high = increasing.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (anchors[increasing[middle]].to < to) low = middle + 1;
      else high = middle;
    }
    const previous = increasing[low - 1];
    increasing[low] = anchors.length;
    anchors.push({ from, to, previous });
  }

  if (!increasing.length) return diffSeq(before, after);
  const selected: (typeof anchors)[number][] = [];
  for (let i: number | undefined = increasing.at(-1); i !== undefined; i = anchors[i].previous) selected.push(anchors[i]);
  const output: Pair[] = [];
  let from = 0;
  let to = 0;
  for (const anchor of selected.reverse()) {
    for (const op of diffSeq(before.slice(from, anchor.from), after.slice(to, anchor.to))) output.push(op);
    output.push(['same', before[anchor.from]]);
    from = anchor.from + 1;
    to = anchor.to + 1;
  }
  for (const op of diffSeq(before.slice(from), after.slice(to))) output.push(op);
  return output;
}
