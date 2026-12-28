// Two parts of a page Markdown has no mark for, as other apps write them: a page break (an empty div HTML knows) and a
// contents list ([TOC], as Typora and GitLab have it). Pure: the editor, the reader, print, Word and websites all ask here.

import { headingsWithLines } from './markdown';
import { idAt } from './text-style';

export const PAGE_BREAK = '<div style="page-break-after: always"></div>';
export const isPageBreak = (line: string): boolean => /^<div style="(?:page-)?break-after:\s*(?:always|page);?">\s*<\/div>$/i.test(line.trim());
export const isContents = (line: string): boolean => /^\[(?:TOC|\[_TOC_\])\]$/i.test(line.trim());

/** A note has one contents list, or one at each end. Hundreds, each of hundreds of headings, would never finish drawing. */
export const MOST_CONTENTS = 3;

export interface Contents {
  /** The heading as it is written, for a link to it. */
  text: string;
  /** As it is read: without a line's own name for links (^k3x9). */
  name: string;
  /** Steps in from the highest heading there is. */
  deep: number;
  line: number;
}
export function contentsOf(text: string): Contents[] {
  const all = headingsWithLines(text).filter((h) => h.text && h.level <= 4);
  // One heading at the very top is the title, not a part.
  const parts = all.length > 1 && all[0].level === 1 && all.slice(1).every((h) => h.level > 1) ? all.slice(1) : all;
  const top = parts.reduce((least, h) => Math.min(least, h.level), 9);
  return parts.map((h) => ({ text: h.text, name: h.text.slice(0, idAt(h.text)), deep: h.level - top, line: h.line }));
}
