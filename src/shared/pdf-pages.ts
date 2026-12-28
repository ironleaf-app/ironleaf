// SPDX-License-Identifier: AGPL-3.0-or-later
// Pages of a document as people write them: "1-3, 7".

/** The pages asked for, in order, each once; none that isn't there. */
export function choosePages(words: string, pages: number): number[] {
  const out = new Set<number>();
  for (const part of words.slice(0, 2000).split(/[,;\s]+/)) {
    const m = /^(\d{1,5})(?:[-–](\d{1,5}))?$/.exec(part);
    if (!m) continue;
    const [a, b] = [Number(m[1]), Number(m[2] ?? m[1])];
    for (let n = Math.max(1, Math.min(a, b)); n <= Math.min(pages, Math.max(a, b)); n++) out.add(n);
  }
  return [...out].sort((a, b) => a - b);
}

export function pagesSaid(pages: readonly number[]): string {
  const all = [...new Set(pages)].sort((a, b) => a - b);
  const runs: [number, number][] = [];
  for (const n of all) {
    const last = runs[runs.length - 1];
    if (last && n === last[1] + 1) last[1] = n;
    else runs.push([n, n]);
  }
  return runs.map(([a, b]) => (a === b ? String(a) : `${a}-${b}`)).join(', ');
}
