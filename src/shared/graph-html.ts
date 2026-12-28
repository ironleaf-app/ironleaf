// A graph, or an equation solved, as the page shows it: in Reading, on paper, and on a website made from the notes.

import { lettersOf, readGraph } from './plot';
import { keyOfCurves, prettySum, svgOf } from './plot-draw';
import { solve } from './solve';

/** The picture, what each line is, and what is solved: all of it there before anything can be dragged, for paper and print. */
export function graphHtml(source: string, esc: (s: string) => string): string {
  const g = readGraph(source);
  const letters = lettersOf(g);
  const solved = g.curves.flatMap((c) => {
    if (!c.solve) return [];
    const s = solve(c.solve, letters, g.x);
    const steps = s.steps.map((t) => `<li><span>${esc(t.words)}</span>${t.line ? `<b>${esc(t.line)}</b>` : ''}</li>`).join('');
    return [`<div class="x-sums-solved"><p><span>${esc(prettySum(c.said))}</span><b>${esc(s.answer)}</b></p>${steps ? `<ol>${steps}</ol>` : ''}</div>`];
  });
  const set = g.letters.map((l) => `<span class="x-sums-letter">${esc(l.name)} = ${esc(String(l.value).replace('-', '−'))}</span>`).join('');
  /** One equation says what it is beside its answer. */
  const alone = g.curves.length === 1 && solved.length === 1;
  const wrong = g.wrong.map((w) => `<p class="x-sums-wrong">Line ${w.line + 1}: ${esc(w.words)}</p>`).join('');
  return g.curves.length || g.wrong.length
    ? `${g.curves.length ? `<div class="x-sums-draw">${svgOf(g, letters)}</div>${alone && !set ? '' : `<p class="x-sums-names">${alone ? '' : keyOfCurves(g)}${set}</p>`}` : ''}${solved.join('')}${wrong}`
    : '<p class="x-sums-none">Write a line to draw, such as y = x^2 - 4.</p>';
}
