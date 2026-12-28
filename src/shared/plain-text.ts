// One line of a note shown outside the note, as plain words (29 Oct 2026, SPEC section A: raw markdown in
// summaries and cards, "Next: **Telstra invoice due Mon 26 Oct**"). Every card, summary and row that shows a
// line of a note uses plainText here, never the raw line. Pure: no reading, no writing.
import { linkWords } from './markdown';
import { plainLine } from './snippet';
import { unmarked } from './step-marks';
import { unstyled } from './text-style';

/** Words without the marks round them, everything else as it was: `**bold**`, `*leaning*`, a code mark, a `[[link]]`. For a name that is
 *  shown as it is written. A web address too long to read as part of it is said as the place it leads to. */
export const bareWords = (said: string): string => {
  const s = unstyled(said);
  return /[*`~]|\[\[|:\/\//.test(s) ? s.replace(/https?:\/\/(?:www\.)?([^\s/?#<>)”’]+)[^\s<>)”’]*/g, (all, place: string) => (all.length > 40 ? place : all)).replace(/\[\[[^\]|]+\|([^\]]+)\]\]/g, '$1').replace(/\[\[([^\]]+)\]\]/g, '$1').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/(^|[^*\w])\*(?=\S)([^*]*[^*\s])\*(?![*\w])/g, '$1$2').replace(/~~([^~]+)~~/g, '$1').replace(/`([^`]+)`/g, '$1') : s;
};

/** What a table's cell takes room for: its plain words, and any address written out in it. */
export const cellSays = (text: string): string => plainText(text.replace(/(^|\s)https?:\/\/(?=\S)/g, '$1'));

/** A line (or a few) of Markdown as one plain line: marks (a tick box's among them), links, images, tags and table bars gone,
 *  spaces tidied. */
export function plainText(text: string | null | undefined): string {
  if (!text) return '';
  let s = unmarked(unstyled(String(text).replace(/\r\n?/g, '\n')));
  // HTML comments are never words for a person (round 2: a card showed "<!-- the former host app keeps the
  // part below up to date"); a comment left open takes the rest with it.
  s = s.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<!--[\s\S]*$/, ' ');
  // Images and links keep their words, never their address; a link to a note keeps the note's name.
  s = s.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ');
  s = linkWords(s);
  // A raw link (bare, or in <…>) never shows: its address is not words. The "see" that led to it goes with it.
  s = s.replace(/(?<=\S)(?:\s*[,;:]\s*|\s+)see:?\s+(?=<?(?:https?|mailto):)/gi, ' ');
  s = s.replace(/<(?:https?|mailto):[^>\s]+>/g, ' ');
  s = s.replace(/\b(?:https?|mailto):[^\s<>"')\]]+/g, ' ');
  s = s.replace(/<\/?[a-z][^>]*>/gi, ' ');
  // Each source line plain in its own right (snippet.plainLine takes the marks off), then one line.
  s = s.split('\n').map((line) => plainLine(line, []).text).join(' ');
  return s.replace(/\s+/g, ' ').trim();
}

