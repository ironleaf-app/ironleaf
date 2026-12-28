// Leaning back needs nothing in the page while it is written: it lays its own over it (Over.tsx).

import type { Extension } from '@codemirror/state';
import type { EditorPlace } from '../types';

export const leanEditor = (_at: EditorPlace): Extension => [];
