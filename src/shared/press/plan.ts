// SPDX-License-Identifier: AGPL-3.0-or-later
// A story put in the order its page wants, with whatever somebody changed: parts moved, left out and renamed, figures shown
// another way. Pure.

import { missing } from '../figure/draw';
import { fromGrid, numberCols, writeFigure } from '../figure/text';
import { turned } from '../figure/find';
import type { DocKind } from './kinds';
import type { Recipe } from './made';
import { sayFigure } from './say';
import { cleaned, sectioned } from './sections';
import { saysAll } from './set';
import { gridOf, plainRun, wordsOf, type Block, type FigureBlock, type Item, type Part, type Story } from './story';

/** What its numbers count, from the head of their column. */
const aboutOf = (f: FigureBlock): string => {
  if (!f.table) return '';
  const g = gridOf(f.table);
  const c = numberCols(g)[0];
  return c ? g.head[c.i] : '';
};

export interface Planned extends Part {
  /** Its blocks, each with the name its figure is known by. */
  blocks: (Block & { id?: string; says?: string })[];
  points?: string[];
}
export interface Plan {
  title: string;
  dek: string;
  parts: Planned[];
  /** Tables behind figures that don't print every number. */
  data: { title: string; table: Extract<Block, { k: 'table' }> }[];
}

/** A figure's own words as a plain list, for whoever would rather read it. */
export function plainOf(f: FigureBlock): Block {
  if (f.table) return f.table;
  const items: Item[] = (f.spec.items ?? []).map((i, k) => ({ runs: [{ t: `${i.when ? `${i.when}: ` : ''}${i.label}`, b: !!i.note }, ...(i.note ? [{ t: `. ${i.note}` }] : []), ...(i.value ? [{ t: `: ${i.value}` }] : [])], deep: 0, ...(f.spec.kind === 'steps' || f.spec.kind === 'cycle' ? { n: `${k + 1}.` } : {}) }));
  if (items.length) return { k: 'list', items };
  return { k: 'code', text: writeFigure(f.spec).split('\n').slice(1, -1).join('\n') };
}

export function shownAs(f: FigureBlock, as: string | undefined): Block {
  if (!as || as === f.spec.kind) return f;
  if (as === 'plain') return plainOf(f);
  const spec = f.table ? fromGrid(as as FigureBlock['spec']['kind'], gridOf(f.table)) : turned(f.spec, as as FigureBlock['spec']['kind']);
  return spec && !missing(spec) ? { ...f, spec: { ...spec, title: f.spec.title ?? spec.title, source: f.spec.source } } : f;
}

export function orderOf(story: Story, kind: DocKind, recipe: Recipe): Part[] {
  const rank = (p: Part) => (!p.title ? -1 : kind.first?.includes(p.role) ? kind.first.indexOf(p.role) : kind.last?.includes(p.role) ? 100 + kind.last.indexOf(p.role) : 50);
  const own = story.parts.map((p, i) => ({ p, i })).sort((a, b) => rank(a.p) - rank(b.p) || a.i - b.i).map((x) => x.p);
  if (!recipe.order?.length) return own;
  const asked = recipe.order.map((id) => own.find((p) => p.id === id)).filter((p): p is Part => !!p);
  // Parts written since stand where the page would have put them.
  own.forEach((p, i) => {
    if (asked.includes(p)) return;
    const before = own.slice(0, i).reverse().find((q) => asked.includes(q));
    asked.splice(before ? asked.indexOf(before) + 1 : 0, 0, p);
  });
  return asked;
}

/** A figure's id: its part, and which of the part's figures it is. */
export const figureId = (part: string, n: number) => `${part}.${n}`;

export function planOf(note: Story, kind: DocKind, recipe: Recipe): Plan {
  const story = sectioned(note, recipe.sections);
  const data: Plan['data'] = [];
  const parts = orderOf(story, kind, recipe)
    .filter((p) => !recipe.hide?.includes(p.id))
    .map((p): Planned => {
      let figures = 0;
      const given = recipe.sections?.find((x) => x.title === p.title && p.id.startsWith('s-'));
      const clean = given && !given.own && recipe.points?.[p.id];
      const blocks = (clean ? cleaned(p.blocks, clean, given.as) : p.blocks).map((b): Planned['blocks'][number] => {
        if (b.k !== 'figure') return b;
        const id = figureId(p.id, ++figures);
        // A runbook's steps are ticked off, not admired; and a figure nobody is sure of waits to be asked for.
        // More than a slide or one page can hold and still be read stays a table there: a table carries on.
        const many = kind.family !== 'flow' && Math.max(b.spec.rows?.length ?? 0, b.spec.items?.length ?? 0, b.spec.cells?.length ?? 0) > (kind.family === 'slides' ? 16 : 24);
        const as = recipe.shown?.[id] ?? (many && b.table ? 'plain' : kind.id === 'runbook' && ['steps', 'cycle'].includes(b.spec.kind) ? 'plain' : b.sure < 0.6 ? 'plain' : undefined);
        const now = shownAs(b, as);
        if (now.k !== 'figure') return { ...now, id } as Planned['blocks'][number];
        const says = recipe.says?.[id] || now.spec.title || sayFigure(now.spec, aboutOf(now));
        // A drawing that can't say every number it was drawn from has its table at the back, in anything that runs on.
        const some = ['line', 'area', 'scatter', 'spread', 'small', 'stacked', 'pareto'].includes(now.spec.kind);
        if (kind.family === 'flow' && now.table && (some || !saysAll(now, writeFigure(now.spec)))) data.push({ title: says || p.title, table: now.table });
        return { ...now, spec: { ...now.spec, id }, id, says };
      });
      const ticked = kind.id === 'runbook' ? blocks.map((b) => (b.k === 'list' && b.items.some((x) => x.n) ? { ...b, items: b.items.map((x) => (x.n && x.tick === undefined ? { ...x, tick: false, runs: [{ t: `${x.n} `, b: true }, ...x.runs] } : x)) } : b)) : blocks;
      return { ...p, title: recipe.heads?.[p.id] || p.title, blocks: ticked, points: recipe.points?.[p.id] };
    });
  const short = recipe.short?.filter(Boolean) ?? [];
  if (short.length) {
    const own = parts.find((p) => p.role === 'summary');
    const text = short.map((s): Block => ({ k: 'text', runs: plainRun(s) }));
    if (own) own.blocks = [...text, ...own.blocks.filter((b) => b.k !== 'text')];
    else parts.splice(parts[0] && !parts[0].title ? 1 : 0, 0, { id: 'short', title: 'In short', role: 'summary', blocks: text });
  }
  return { title: recipe.title || story.title, dek: recipe.dek ?? story.dek, parts: parts.some((p) => p.blocks.length) ? parts.filter((p) => p.blocks.length) : parts, data };
}

/** Every word a part says, for the notes under a slide. */
export const partWords = (p: Part): string => p.blocks.map((b) => (b.k === 'text' || b.k === 'head' ? wordsOf(b.runs) : b.k === 'list' ? b.items.map((i) => `${i.tick === undefined ? (i.n ?? '\u2022') : i.tick ? '\u2611' : '\u2610'} ${wordsOf(i.runs)}`).join('\n') : b.k === 'quote' || b.k === 'callout' ? b.paras.map(wordsOf).join('\n') : b.k === 'code' ? b.text : b.k === 'figure' ? (b.table ? tableWords(b.table) : writeFigure(b.spec).split('\n').slice(1, -1).join('\n')) : b.k === 'table' ? tableWords(b) : '')).filter(Boolean).join('\n\n');
const tableWords = (t: Extract<Block, { k: 'table' }>) => t.rows.map((r) => r.map((c, i) => `${wordsOf(t.head[i])}: ${wordsOf(c)}`).join('; ')).join('\n');
