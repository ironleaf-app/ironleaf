// SPDX-License-Identifier: AGPL-3.0-or-later
// What a design is asked for, and what comes back. Pure.

import type { Section } from './sections';
import type { BrandContent } from '../brand-document';
import type { Ink } from '../figure/ink';
import type { Skin } from '../figure/skin';
import type { FigureKind } from '../figure/spec';
import type { DocKind } from './kinds';
import type { Style } from './styles';

/** Everything somebody chose about a design. The words stay in the note; this is only how they are shown. */
export interface Recipe {
  kind: string;
  style: string;
  /** Their brand's colour in place of the style's. */
  brand?: boolean;
  /** A dark or coloured sheet on white, for a printer. */
  day?: boolean;
  title?: string;
  dek?: string;
  /** Headings for a note that has none, with what goes under each (./sections). */
  sections?: Section[];
  /** Part ids, in the order they are wanted. Parts it doesn't name keep their own place. */
  order?: string[];
  hide?: string[];
  /** Other words for a part's heading. */
  heads?: Record<string, string>;
  /** Each figure (by part and block: "p2.1") as another kind, or as its plain table or list. */
  shown?: Record<string, FigureKind | 'plain'>;
  /** What a figure says, over the sentence worked out from its numbers. */
  says?: Record<string, string>;
  /** The few points a part comes down to, for a slide or a sheet with no room for all of it. */
  points?: Record<string, string[]>;
  /** The short version, in a few sentences. */
  short?: string[];
  /** Who it is by, and for, when they say. */
  by?: string;
  forWhom?: string;
  day0?: string;
  number?: string;
  version?: string;
}

/** What is handed over to be laid out and saved: the note's words as they are read for handing out, and the choices. */
export interface DesignInput {
  /** The note, from the top of the vault. */
  path: string;
  title: string;
  content: BrandContent;
  recipe: Recipe;
  /** Their brand's colour, name and logos (as addresses). */
  accent?: string | null;
  brandName?: string;
  logos?: { primary?: string; onDark?: string };
  today?: string;
}

export interface Page {
  w: number;
  h: number;
  ink: Ink[];
  /** The parts on it, first to last. */
  parts: string[];
  /** For whoever is speaking: the words that are not on the slide. */
  notes?: string;
  /** Its name, for the outline. */
  name: string;
}
export interface Check {
  ok: boolean;
  say: string;
}
export interface Made {
  kind: DocKind;
  style: Style;
  skin: Skin;
  title: string;
  pages: Page[];
  /** What the note says that this page has no room for. */
  left: string[];
  checks: Check[];
}
export interface MakeExtra {
  /** The person's own colour, and their logo with its shape (wide over high). */
  accent?: string | null;
  logo?: { src: string; ratio: number; dark?: string } | null;
  brandName?: string;
  /** Each picture's shape, wide over high. */
  shapes?: ReadonlyMap<string, number>;
  /** The day it was made, as said. */
  today?: string;
  /** Set with every computer's letters, for Word and PowerPoint. */
  office?: boolean;
}
