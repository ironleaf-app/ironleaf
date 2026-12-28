// What each part of version 10 joins the app through. A part is a folder here; each file in it has one job, and the lists
// beside this file (commands.ts, slash.ts, editor.ts, note.tsx, blocks.ts, read.ts, fill.ts) are the only places that know them all.

import type { WidgetType } from '@codemirror/view';
import type { ComponentType, RefObject } from 'react';
import type { MarkdownIt } from 'markdown-it';
import type { MenuItem } from '../components/Menu';

/** The note an editor holds. `tab` is '' in a cell, a preview or a test. */
export interface EditorPlace {
  path: string;
  tab: string;
}

/** What a part is given on a note's sheet. */
export interface NotePlace {
  path: string;
  tabId: string;
  title: string;
  /** The note's words as they stand (read again a few times a second while it is written). */
  text: string;
  mode: 'live' | 'reading' | 'source';
  canEdit: boolean;
  isPrivate: boolean;
  /** Shown on paper, page by page. */
  onPaper: boolean;
  /** The box the page scrolls in, and what lies over it is placed against. */
  within: RefObject<HTMLDivElement | null>;
  /** To a line (counted from 0). */
  jump(line: number): void;
  /** New words for the whole note, through the editor when it is open, so Undo takes it back. */
  change(next: string): void;
}

export interface NotePart {
  /** A strip between the toolbar and the page. Draws nothing when it has nothing to say. */
  Above?: ComponentType<NotePlace>;
  /** Laid over the page, inside the box that scrolls it. */
  Over?: ComponentType<NotePlace>;
  /** At the right of the note's head, before its tools. */
  Head?: ComponentType<NotePlace>;
  /** For the note's menu: `view` goes in its View group, `page` in its Note group. */
  menu?(at: { path: string; tabId: string; canEdit: boolean }): { view?: MenuItem[]; page?: MenuItem[] };
}

/** Draws a ``` block while writing: its words without the fences, and the note it is in. */
export type BlockMaker = (source: string, path: string, info?: string) => WidgetType;

export interface ReadPart {
  /** ``` blocks by the word after the fence: the HTML of the box fill.ts then fills. Every value from the note is escaped with `esc`. */
  fences?: Record<string, (source: string, line: number | '', esc: (s: string) => string, info?: string) => string>;
  /** Markup of its own inside the words (a markdown-it rule). */
  words?(md: MarkdownIt): void;
}
