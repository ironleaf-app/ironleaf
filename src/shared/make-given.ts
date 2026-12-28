// SPDX-License-Identifier: AGPL-3.0-or-later
// Blocks and tabs in a copy given to somebody (a page to share, a document, Word, a website): a block is its name and its
// lines as a short list, never its code; tabs are every part, one under another, each under its name. Pure.

import { blockAsWords, blocksIn } from './block-note';
import { plainTabs, tabsIn } from './page-tabs';

export function makeGiven(text: string): string {
  let lines = text.split('\n');
  // From the last to the first, so the places of the ones before still hold.
  for (const set of tabsIn(text).reverse()) lines.splice(set.start, set.end - set.start + 1, ...plainTabs(lines, set));
  const blocks = blocksIn(lines.join('\n'));
  if (!blocks.length) return lines.join('\n');
  lines = [...lines];
  for (const b of blocks.reverse()) lines.splice(b.start, b.end - b.start + 1, ...blockAsWords(b.name, b.source).trimEnd().split('\n').map((l) => (l ? b.indent + l : l)));
  return lines.join('\n');
}
