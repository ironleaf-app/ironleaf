// The pen, the paper and a PDF to write on: what / offers.

import type { SlashItem } from '../../editor/slash';
import { runCommand } from '../../state/commands';

const run = (id: string) => () => void setTimeout(() => runCommand(id));

export const PEN_SLASH: SlashItem[] = [
  { label: 'Draw on this page', detail: 'Take the pen out', about: 'Circle a word, draw an arrow, write in the margin. What you draw stays with its words.', keywords: 'pen ink draw annotate handwriting highlighter sketch', command: 'pen', run: run('pen') },
  { label: 'PDF to write on', detail: 'Its pages, in the note', about: 'Each page stands in the note as a picture, to draw on with the pen.', keywords: 'pdf pages annotate form handout worksheet', command: 'pdf-to-write-on', run: run('pdf-to-write-on') },
  { label: 'Ruled paper', detail: 'Lines, squares, dots or a tint', about: 'Rules the page, or gives it a colour. The words sit on the lines.', keywords: 'paper lines squared dotted cream yellow grid notebook', command: 'paper-look', run: run('paper-look') },
];
