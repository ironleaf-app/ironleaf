// Working numbers, answers typed with =, graphs and solving: what / offers.

import type { SlashItem } from '../../editor/slash';
import { runCommand } from '../../state/commands';
import { GRAPH, SOLVE } from './commands';

const later = (id: string) => () => void setTimeout(() => runCommand(id), 0);

export const SUMS_SLASH: SlashItem[] = [
  { label: 'Number', detail: 'One that works', keywords: 'working number variable what if drag slider formula', about: 'A number with a name. Drag it, and every sum that uses it follows.', preview: 'The van is $18,500', command: 'sums:number', run: later('sums:number') },
  { label: 'Sum', detail: 'An answer that keeps up', keywords: 'formula calculate total equals add answer working', about: 'An answer worked out from your named numbers, kept right as they change.', preview: 'We need $22,700', command: 'sums:answer', run: later('sums:answer') },
  { label: 'Graph', detail: 'Curves from their equations', keywords: 'plot curve function maths math axes parabola', about: 'Write y = and a line or a curve. Letters become sliders.', preview: GRAPH, command: 'sums:graph', run: later('sums:graph') },
  { label: 'Solve', detail: 'An equation, with its steps', keywords: 'equation algebra quadratic maths math x roots', about: 'Write an equation in x. The answer and the steps stand under it.', preview: SOLVE, command: 'sums:solve', run: later('sums:solve') },
];
