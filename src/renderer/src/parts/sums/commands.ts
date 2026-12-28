// Working numbers, answers typed with =, graphs and solving: what the line, the keys and the menus run.

import type { Command } from '../../state/commands';
import { insertBlock } from '../../editor/commands';
import type { EditorView } from '@codemirror/view';

export const GRAPH = '```graph\ny = a*x^2 - 4\na = 1\nx from -5 to 5\n```\n';
export const SOLVE = '```graph\nx^2 - 5x + 6 = 0\n```\n';
/** The block, with the caret in its first line. */
const putBlock = (view: EditorView, block: string): boolean => insertBlock(view, block, block.indexOf('\n', 9));

const working = (kind: 'number' | 'sum') => (ctx: { path?: string; view?: EditorView | null }) => {
  const { path } = ctx;
  if (!path) return;
  return Promise.all([import('./make'), import('../../state/commands')]).then(([m, c]) => {
    const view = c.wordsView();
    if (view) m.makeWorking(view, path, kind);
  });
};

export const SUMS_COMMANDS: Command[] = [
  { id: 'sums:number', name: 'Make this number work', keywords: 'variable formula what if drag number slider name spreadsheet calculate change', icon: 'sum', editor: true, hotkey: 'Alt+=', run: working('number') },
  { id: 'sums:answer', name: 'Put in a worked-out answer', keywords: 'sum formula calculate total equals add up add numbers average', icon: 'sum', editor: true, run: working('sum') },
  { id: 'sums:graph', name: 'Draw a graph', keywords: 'plot curve equation function maths math axes parabola line chart formula', icon: 'chart', editor: true, run: ({ view }) => void (view && putBlock(view, GRAPH)) },
  { id: 'sums:solve', name: 'Solve an equation', keywords: 'maths math algebra quadratic x steps homework roots zero', icon: 'math', editor: true, run: ({ view }) => void (view && putBlock(view, SOLVE)) },
];

/** The ones the toolbar's Insert offers, by id. */
export const SUMS_INSERTS: string[] = ['sums:number', 'sums:answer', 'sums:graph', 'sums:solve'];
