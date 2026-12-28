// SPDX-License-Identifier: AGPL-3.0-or-later
// What a note can be made into. Each kind is a plan for a page: its size, whether it runs on from page to page or is one
// sheet laid out whole, what stands first, and what goes along. Pure.

import type { Role } from './story';

/** flow: pages that run on. sheet: everything on one page, sized to fill it. slides: one thing at a time. book: a workbook. */
export type Family = 'flow' | 'sheet' | 'slides' | 'book';
export interface DocKind {
  id: string;
  name: string;
  line: string;
  shelf: 'Read' | 'Show' | 'Run the work' | 'Technical';
  family: Family;
  /** Points. */
  w: number;
  h: number;
  /** A page of its own for the title. */
  cover?: boolean;
  contents?: boolean;
  /** Parts that come first, and last, whatever the note's order. */
  first?: Role[];
  last?: Role[];
  /** The strip under the title: what everyone looks for. */
  strip?: boolean;
  /** How large its words are, against a page to be read. */
  scale?: number;
  cols?: number;
  /** The word for it on its own cover, when the note doesn't say what it is. */
  label: string;
  /** Lines to sign or date at the end. */
  sign?: string[];
}

const A4 = { w: 595.28, h: 841.89 };
const A4L = { w: 841.89, h: 595.28 };
const A3L = { w: 1190.55, h: 841.89 };
const SLIDE = { w: 960, h: 540 };

export const KINDS: DocKind[] = [
  { id: 'report', name: 'Report', line: 'A cover, contents, the short version, then the whole story', shelf: 'Read', family: 'flow', ...A4, cover: true, contents: true, first: ['summary'], last: ['next', 'appendix'], label: 'Report' },
  { id: 'proposal', name: 'Proposal', line: 'What you want, why, what it costs, and where to sign', shelf: 'Read', family: 'flow', ...A4, cover: true, first: ['summary', 'decision'], last: ['risks', 'next', 'appendix'], label: 'Proposal', sign: ['Approved by', 'Date'] },
  { id: 'brief', name: 'Brief', line: 'The decision first, then why, with nothing around it', shelf: 'Read', family: 'flow', ...A4, strip: true, first: ['decision', 'summary'], last: ['next', 'appendix'], label: 'Brief' },
  { id: 'handout', name: 'Handout', line: 'A page or two to give out and keep', shelf: 'Read', family: 'flow', ...A4, cols: 2, first: ['summary'], last: ['next'], label: 'Handout' },
  { id: 'newsletter', name: 'Newsletter', line: 'News in columns under a nameplate', shelf: 'Read', family: 'flow', ...A4, cols: 2, label: 'Newsletter' },
  { id: 'slides', name: 'Slides', line: 'One thing on each, with your full words in the notes', shelf: 'Show', family: 'slides', ...SLIDE, scale: 1.5, last: ['next', 'appendix'], label: 'Presentation' },
  { id: 'one-pager', name: 'One-pager', line: 'The whole thing on one side of paper', shelf: 'Show', family: 'sheet', ...A4, cols: 2, first: ['summary', 'decision'], last: ['next'], label: 'At a glance' },
  { id: 'poster', name: 'Poster', line: 'Read from across a room', shelf: 'Show', family: 'sheet', w: 841.89, h: 1190.55, cols: 2, scale: 1.7, label: 'Poster' },
  { id: 'dashboard', name: 'Dashboard', line: 'Every number and chart on one wide page', shelf: 'Show', family: 'sheet', ...A3L, cols: 3, scale: 1.15, label: 'Dashboard' },
  { id: 'status', name: 'Status report', line: 'Where things stand, what changed, what needs a hand', shelf: 'Run the work', family: 'flow', ...A4, strip: true, first: ['summary'], last: ['risks', 'next'], label: 'Status report' },
  { id: 'plan', name: 'Project plan', line: 'The goal, the schedule, who does what, the risks', shelf: 'Run the work', family: 'flow', ...A4, cover: true, contents: true, first: ['summary', 'plan'], last: ['risks', 'next', 'appendix'], label: 'Project plan', sign: ['Agreed by', 'Date'] },
  { id: 'minutes', name: 'Minutes', line: 'Who came, what was decided, who does what by when', shelf: 'Run the work', family: 'flow', ...A4, strip: true, first: ['decision', 'next'], last: ['appendix'], label: 'Minutes' },
  { id: 'decision', name: 'Decision record', line: 'What was chosen, over what, and why', shelf: 'Run the work', family: 'flow', ...A4, strip: true, first: ['decision', 'summary'], last: ['next', 'appendix'], label: 'Decision record', sign: ['Decided by', 'Date'] },
  { id: 'design-doc', name: 'Technical design', line: 'Numbered sections, system drawings, tables and the numbers behind them', shelf: 'Technical', family: 'flow', ...A4, cover: true, contents: true, first: ['summary'], last: ['risks', 'next', 'appendix'], label: 'Technical design', sign: ['Checked by', 'Approved by', 'Date'] },
  { id: 'runbook', name: 'Runbook', line: 'Steps to follow in order, each with a box to tick', shelf: 'Technical', family: 'flow', ...A4, strip: true, last: ['appendix'], label: 'Runbook', sign: ['Done by', 'Date'] },
  { id: 'data-sheet', name: 'Data sheet', line: 'What it is, its figures and its limits, dense and exact', shelf: 'Technical', family: 'flow', ...A4, cols: 2, first: ['summary'], label: 'Data sheet' },
  { id: 'drawing', name: 'Drawing sheet', line: 'A3 with a frame, zones and a title block', shelf: 'Technical', family: 'sheet', ...A3L, cols: 3, scale: 1.1, label: 'Drawing' },
  { id: 'workbook', name: 'Workbook', line: 'Every table on its own sheet, with formats, totals and charts', shelf: 'Technical', family: 'book', ...A4L, label: 'Workbook' },
];
export const kindOf = (id: unknown): DocKind => KINDS.find((k) => k.id === id) ?? KINDS[0];
export const KIND_SHELVES = [...new Set(KINDS.map((k) => k.shelf))];
