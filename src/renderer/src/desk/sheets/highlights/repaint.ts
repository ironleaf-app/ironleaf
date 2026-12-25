// A mark in another colour, or taken off, on the line it is written on.

import { type HlColour, type LibraryHighlight, tidy } from '../../../../../shared/highlights-index';
import { closeMark, highlightsInLine, openMark } from '../../../lib/highlights';

type Mark = Pick<LibraryHighlight, 'kind' | 'text' | 'colour'>;

function wrap(words: string, to: HlColour | null): string {
  if (!to) return words;
  // Words with = in them can't be told from the signs round them, so they are marked the other way.
  if (to === 'yellow' && /^=|==|=$|^\s|\s$/.test(words)) return `<mark class="nv-yellow">${words}</mark>`;
  return `${openMark(to)}${words}${closeMark(to)}`;
}

/** The line as it would be, or null where the mark isn't on it any more. `to` null is no mark at all. */
export function repaint(line: string, h: Mark, to: HlColour | null): string | null {
  const is = (words: string) => tidy(words).slice(0, 1200) === h.text;
  const m = highlightsInLine(line).find((x) => x.colour === h.colour && is(line.slice(x.innerFrom, x.innerTo)));
  // A book's line is one highlight, and wears no mark while it is yellow.
  if (h.kind === 'book') {
    const own = /^([-*]\s+)(.*?)((?:\s*\*\([^)]*\)\*)?\s*\^bk-[a-z0-9]+\s*)$/.exec(line);
    const words = own && (m ? line.slice(m.innerFrom, m.innerTo) : own[2]);
    return own && words && is(words) ? `${own[1]}${wrap(words, to === 'yellow' ? null : to)}${own[3]}` : null;
  }
  return m ? `${line.slice(0, m.from)}${wrap(line.slice(m.innerFrom, m.innerTo), to)}${line.slice(m.to)}` : null;
}
