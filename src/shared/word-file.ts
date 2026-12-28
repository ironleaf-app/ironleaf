// SPDX-License-Identifier: AGPL-3.0-or-later
// What a note's Word file is made of (9.0): its words with how each is drawn, its lists, tables and pictures, as plain data.
// The window reads it off the note as laid out for paper (renderer lib/wordOf.ts); the main process writes the file from it
// (main/word-file.ts), so the tests can write one too.

import type { Paper } from './paper';

export interface WordPicture {
  /** A PNG or JPEG as a data address. */
  data: string;
  /** Pixels on the page, 96 to the inch. */
  w: number;
  h: number;
  alt: string;
  /** Beside the words, on this side. */
  beside?: 'left' | 'right';
}
export interface WordRun {
  text?: string;
  bold?: boolean;
  italic?: boolean;
  under?: boolean;
  strike?: boolean;
  /** Six hex digits, no hash. */
  color?: string;
  fill?: string;
  /** Pixels. */
  size?: number;
  font?: string;
  sup?: boolean;
  sub?: boolean;
  link?: string;
  /** A new line inside the paragraph. */
  br?: boolean;
  picture?: WordPicture;
  /** An equation, as LaTeX. */
  maths?: string;
}
export type WordAlign = 'left' | 'center' | 'right' | 'justify';
export type WordStyle = 'title' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'quote' | 'code' | 'caption';
export interface WordPara {
  kind: 'p';
  style?: WordStyle;
  runs: WordRun[];
  align?: WordAlign;
  /** Lines as far apart as this, one being single. */
  lead?: number;
  /** A line of a list: which list it is, how deep, and what it counts from. */
  list?: { id: number; level: number; ordered: boolean; from: number };
  /** Steps in from the left, for what stands under a line of a list. */
  indent?: number;
  tick?: 'done' | 'open';
  /** A panel behind it, and a bar down its left. */
  shade?: string;
  bar?: string;
  /** Starts a new page. */
  fresh?: boolean;
  /** Kept close to what comes after it, as lines of one list are. */
  close?: boolean;
  /** On the same page as what comes after it. */
  keep?: boolean;
}
export interface WordCell {
  blocks: WordBlock[];
  fill?: string;
  span?: number;
}
export interface WordTable {
  kind: 'table';
  /** Each column's share of the width, in pixels. */
  widths: number[];
  rows: { head: boolean; cells: WordCell[] }[];
  /** Columns laid side by side, with no lines round them. */
  bare?: boolean;
}
export type WordBlock = WordPara | WordTable | { kind: 'rule' };

export interface WordFile {
  title: string;
  date: string;
  paper: Paper;
  /** The letters and the size of ordinary words, and of what is written like code. */
  font: string;
  mono: string;
  size: number;
  ink: string;
  rule: string;
  accent: string;
  /** The room between lines, one being single. */
  lead: number;
  heads: Record<'title' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6', { font: string; size: number; color: string }>;
  blocks: WordBlock[];
}

/** Fonts that come with Ironleaf and are on few other computers, as the nearest one Word has. */
const NEAREST: Record<string, string> = { besley: 'Georgia', 'source serif': 'Cambria', 'source serif 4': 'Cambria', 'ia quattro': 'Calibri', 'ia mono': 'Consolas', 'ia writer quattro': 'Calibri', 'system-ui': 'Calibri', 'ui-serif': 'Cambria', 'ui-monospace': 'Consolas', serif: 'Cambria', 'sans-serif': 'Calibri', monospace: 'Consolas' };
export function fontForWord(stack: string): string {
  const name = (/^\s*(?:"([^"]+)"|'([^']+)'|([^,]+))/.exec(stack)?.slice(1).find(Boolean) ?? '').trim();
  const known = NEAREST[name.toLowerCase()];
  if (known) return known;
  return /^[\p{L}\p{N} ._-]{1,80}$/u.test(name) ? name : 'Calibri';
}
