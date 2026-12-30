// What the parts add to the page while it is written.

import type { Extension } from '@codemirror/state';
import type { EditorPlace } from './types';
import { leanEditor } from './lean/editor';
import { sumsEditor } from './sums/editor';
import { penEditor } from './pen/editor';
import { storyEditor } from './story/editor';
import { sendEditor } from './send/editor';
import { daysEditor } from './days/editor';
import { trialEditor } from './trial/editor';
import { makeEditor } from './make/editor';
import { figureEditor } from './figure/editor';
import { meetsEditor } from './meets/editor';
import { heapEditor } from './heap/editor';

export const partsEditor = (at: EditorPlace): Extension => [leanEditor(at), sumsEditor(at), penEditor(at), storyEditor(at), sendEditor(at), daysEditor(at), trialEditor(at), makeEditor(at), figureEditor(at), meetsEditor(at), heapEditor(at)];
/** One box of a free page: all but what belongs to the page as a whole (its ink, its working numbers, its meeting). */
export const boxEditor = (at: EditorPlace): Extension => [storyEditor(at), daysEditor(at), makeEditor(at), heapEditor(at)];
