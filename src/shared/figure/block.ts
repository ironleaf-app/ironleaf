// SPDX-License-Identifier: AGPL-3.0-or-later
// A table and a drawing are the same words with different fences: a table is shown as a drawing by putting it inside a
// ```figure block, and is a table again when it is taken out. Nothing in it is written again. Pure.

import { missing } from './draw';
import { kindsOf, others, turned } from './find';
import { figureKind, isFigureKind, type FigureKind } from './spec';
import { gridAt, readFigure, writeFigure } from './text';

/** A block's words, fenced. A fence inside them makes the one around them longer. */
export function figureBlock(kind: FigureKind, source: string): string {
  const longest = Math.max(2, ...[...source.matchAll(/^\s*(`{3,})/gm)].map((m) => m[1].length));
  const fence = '`'.repeat(longest + 1);
  return `${fence}figure ${kind}\n${source.replace(/\n+$/, '')}\n${fence}`;
}

const gridIn = (source: string): { at: number; next: number } | null => {
  const lines = source.split('\n');
  for (let at = 0; at < lines.length; at++) {
    const g = gridAt(lines, at);
    if (g) return { at, next: g.next };
  }
  return null;
};

/** The table inside a drawing, as it stands there, with its title over it; null when what it holds isn't a table. */
export function bare(source: string, info = ''): string | null {
  const g = gridIn(source);
  if (!g) return null;
  const lines = source.split('\n');
  const title = readFigure(source, info)?.title;
  return [...(title ? [`**${title}**`, ''] : []), ...lines.slice(g.at, g.next)].join('\n');
}

/** The kinds something can be shown as: a drawing's words, or a table's. The one it is now comes first. */
export function waysToShow(source: string, info = ''): FigureKind[] {
  const now = info.trim().split(/\s+/)[0];
  const f = isFigureKind(now) ? readFigure(source, now) : null;
  const g = gridIn(source);
  const byTable = g ? kindsOf(gridAt(source.split('\n'), g.at)!.grid).map((k) => k.kind) : [];
  const drawable = (k: FigureKind) => {
    const read = readFigure(source, k);
    return !!read && !missing(read);
  };
  return [...new Set([...(f ? [f.kind] : []), ...byTable.filter(drawable), ...(f && !missing(f) ? others(f) : [])])].slice(0, 10);
}

/** The same words as another kind of drawing: only the word after the fence changes when the new kind reads them as they are. */
export function shownAs(source: string, info: string, kind: FigureKind): string | null {
  const read = readFigure(source.replace(/^kind:.*\n/im, ''), kind);
  if (read && !missing(read)) return figureBlock(kind, source.replace(/^kind:.*\n/im, ''));
  const was = readFigure(source, info);
  const now = was && turned(was, kind);
  return now ? writeFigure(now) : null;
}
export const kindName = (k: FigureKind): string => figureKind(k).name;
