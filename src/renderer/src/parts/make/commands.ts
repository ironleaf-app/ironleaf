// Blocks of your own, tabs, and a table you can filter: what the line, the keys and the menus run.

import type { EditorView } from '@codemirror/view';
import { deskIn, deskNear } from '../../editor/tableDesk';
import type { Command, CommandContext } from '../../state/commands';
import { openBlock } from './open';
import { askInSight } from './readAsks';
import { stepReadTab } from './readTabs';
import { insertTabs, stepTab } from './tabsEdit';

/** The page of the note in front while it is read. */
const readPage = () => document.querySelector<HTMLElement>('.d-sheet[data-front] .reading');
const ed = (run: (view: EditorView) => unknown) => (c: CommandContext) => void (c.view && run(c.view));
const step = (by: 1 | -1) => (c: CommandContext) => {
  const page = c.view ? null : readPage();
  if (c.view) stepTab(c.view, by);
  else if (page) stepReadTab(page, by);
};
const tabsHere = (c: CommandContext) => !!(c.view ? c.view.dom.querySelector('.x-make-tabs') : readPage()?.querySelector('.x-make-tabs'));

export const MAKE_COMMANDS: Command[] = [
  { id: 'insert-own-block', name: 'Insert a block of your own…', keywords: 'custom block widget html embed app countdown habits score timer wheel decision colours loan mood who brings what', icon: 'dice', editor: true, run: ed((v) => import('./put').then((m) => m.choosePut(v))) },
  { id: 'blocks', name: 'Blocks of your own', keywords: 'custom block widget make a block html css script code countdown habits score timer wheel gallery', icon: 'dice', run: () => openBlock(null) },
  { id: 'block-new', name: 'Make a block', keywords: 'new custom block widget html css script code build', icon: 'code', run: () => openBlock({ path: 'new', name: '' }) },
  { id: 'insert-tabs', name: 'Insert tabs', keywords: 'tab set switch sections parts pages in a note', icon: 'layers', editor: true, run: ed(insertTabs) },
  { id: 'tabs-next', name: 'Tabs in this note: the next one', keywords: 'switch tab forward', hotkey: 'Alt+PageDown', icon: 'layers', note: true, when: tabsHere, run: step(1) },
  { id: 'tabs-before', name: 'Tabs in this note: the one before', keywords: 'switch tab previous back', hotkey: 'Alt+PageUp', icon: 'layers', note: true, when: tabsHere, run: step(-1) },
  {
    id: 'table-filter', name: 'Table: filter it', keywords: 'search the rows find values sort only to look at least most', icon: 'filter', note: true,
    when: (c) => !!(c.view ? (deskIn(c.view) ?? deskNear(c.view)) : readPage()?.querySelector('table[data-askable]')),
    run: (c) => {
      const page = c.view ? null : readPage();
      if (c.view) void (deskIn(c.view) ?? deskNear(c.view))?.ask();
      else if (page && c.path) askInSight(page, c.path);
    },
  },
];

/** The ones the toolbar's Insert offers, by id. */
export const MAKE_INSERTS: string[] = ['insert-tabs', 'insert-own-block'];
