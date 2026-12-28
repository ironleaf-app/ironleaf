// Nothing here: a page being written is never changed by a try or by being put down.

import type { Extension } from '@codemirror/state';
import type { EditorPlace } from '../types';

export const trialEditor = (_at: EditorPlace): Extension => [];
