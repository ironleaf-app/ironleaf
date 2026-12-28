// Blocks of your own, tabs, and a table you can filter: what the page needs while it is written.

import type { Extension } from '@codemirror/state';
import type { EditorPlace } from '../types';
import { blocksEditor } from './blockEdit';
import { tabsEditor } from './tabsEdit';

/** Only for a note on its sheet: a cell and a preview have neither. */
export const makeEditor = (at: EditorPlace): Extension => (at.tab ? [blocksEditor(at.path), tabsEditor(at.path)] : []);
