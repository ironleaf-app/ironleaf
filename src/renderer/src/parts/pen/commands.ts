// The pen, the paper and a PDF to write on: what the line, the keys and the menus run.

import { inkFileOf } from '../../../../shared/note-ink';
import type { Command } from '../../state/commands';
import { getState } from '../../state/store';
import { askPaper, drawOn, ringChosen } from './out';
import { drawingOf, penNow, putPenAway } from './pen';

const canDraw: NonNullable<Command['when']> = (c) => getState().canEdit && !!c.path && inkFileOf(c.path) !== null;

export const PEN_COMMANDS: Command[] = [
  { id: 'pen', name: 'Draw on the page', keywords: 'pen ink draw annotate handwriting write by hand scribble stylus sketch circle arrow mark up', hotkey: 'Mod+Shift+P', icon: 'pencil', note: true, when: canDraw, run: (c) => (penNow().out === c.tab.id ? putPenAway() : drawOn(c.tab.id)) },
  { id: 'pen-highlighter', name: 'Draw with the highlighter', keywords: 'highlighter marker pen ink annotate yellow', icon: 'highlight', note: true, when: canDraw, run: (c) => drawOn(c.tab.id, 'marker') },
  { id: 'pen-ring', name: 'Draw a ring round the words chosen', keywords: 'pen ink circle selection', icon: 'pencil', editor: true, when: (c) => !!c.view && !c.view.state.selection.main.empty && canDraw(c), run: (c) => ringChosen(c.tab.id) },
  { id: 'pen-play', name: 'Play the drawing', keywords: 'pen ink replay redraw animate watch', icon: 'play', note: true, when: (c) => !!drawingOf(c.tab.id)?.any, run: (c) => drawingOf(c.tab.id)?.play() },
  { id: 'paper-look', lined: true, name: 'Paper: lines and colour…', keywords: 'ruled lined squared grid dotted cream yellow tint background notebook graph', icon: 'file', note: true, when: () => getState().canEdit, run: (c) => askPaper(c.tab.id) },
  { id: 'pdf-to-write-on', name: 'Insert a PDF to write on', keywords: 'pdf pages annotate handout form worksheet pen ink', icon: 'pdf', editor: true, when: canDraw, run: (c) => void import('./pdfInto').then((m) => m.choosePdf(c.tab.id, c.path!)) },
];

/** The ones the toolbar's Insert offers, by id. */
export const PEN_INSERTS: string[] = ['pdf-to-write-on'];
