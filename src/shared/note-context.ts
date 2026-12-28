// What sits at the foot of a note (src/renderer/src/components/NoteFoot.tsx): the line of another note that links here or
// names this note, cut down to a readable snippet with the link or the name marked; and the notes most like this one by
// what they share (tags, properties, links to the same notes), rarest first, with what they share named. (19 Oct 2026:
// both apps "premium-looking and packed with features" for 5.0.0.)

import { plainLine } from './snippet';
import { parseWikilink } from './markdown';

export interface Snippet {
  text: string;
  /** [start, end) in `text` of each link to this note, or each time its name is written without a link. */
  ranges: [number, number][];
  /** Words left out before and after (the line was longer than the snippet). */
  cutStart: boolean;
  cutEnd: boolean;
}

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
const lower = (s: string) => s.trim().toLowerCase();
const baseName = (target: string) => {
  const clean = decode(target).replace(/\\/g, '/').replace(/\.md$/i, '');
  return lower(clean.split('/').pop() ?? clean);
};
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * A line of another note as the foot shows it: links read as their words, Markdown marks left out, and the links to this
 * note (by any of `names`: its title and aliases) marked; where none is a link, the names written as plain words are
 * marked instead. A long line is cut to about `max` characters round the first mark, on word breaks.
 */
export function snippetOf(raw: string, names: string[], max = 180): Snippet {
  const wanted = new Set(names.map(lower).filter(Boolean));
  let text = '';
  const ranges: [number, number][] = [];
  let last = 0;
  const re = /!?\[\[([^[\]\n]+?)\]\]|!?\[([^[\]\n]*(?:\[[^[\]\n]*){0,8})\]\(((?=[^)\s])[^()\s]*(?:\([^()\s]*){0,8})\)/g;
  for (const m of raw.matchAll(re)) {
    text += raw.slice(last, m.index);
    let shown: string;
    let target: string;
    if (m[1] !== undefined) {
      const link = parseWikilink(m[1]);
      target = link.target;
      const name = link.target.split('/').pop() ?? link.target;
      shown = link.alias ?? (name || (link.heading ?? ''));
    } else {
      target = m[3].replace(/#.*$/, '');
      shown = m[2] || baseName(target);
    }
    const start = text.length;
    text += shown;
    if (target && (wanted.has(baseName(target)) || wanted.has(lower(decode(target).replace(/\.md$/i, ''))))) ranges.push([start, text.length]);
    last = (m.index ?? 0) + m[0].length;
  }
  text += raw.slice(last);
  // A mention not linked yet: the name itself is what to see.
  if (!ranges.length) {
    for (const name of names) {
      if (!name.trim()) continue;
      const word = new RegExp(`(?<![\\p{L}\\p{N}_])${escape(name.trim())}(?![\\p{L}\\p{N}_])`, 'giu');
      for (const m of text.matchAll(word)) ranges.push([m.index ?? 0, (m.index ?? 0) + m[0].length]);
    }
    ranges.sort((a, b) => a[0] - b[0]);
  }
  const plain = plainLine(text, ranges);
  const full = plain.text.trim() ? plain.text : '';
  const lead = full.length - full.trimStart().length;
  let body = full.trim();
  let marks = plain.ranges.map(([a, b]) => [a - lead, b - lead] as [number, number]).filter(([a, b]) => b > 0 && a < body.length);
  if (body.length <= max) return { text: body, ranges: marks, cutStart: false, cutEnd: false };
  // Round the first mark: a little before it, the rest after, cut where words break.
  const focus = marks[0]?.[0] ?? 0;
  let start = Math.max(0, Math.min(focus - Math.floor(max * 0.3), body.length - max));
  if (start > 0) {
    const space = body.indexOf(' ', start);
    if (space >= 0 && space < focus) start = space + 1;
  }
  let end = Math.min(body.length, start + max);
  if (end < body.length) {
    const space = body.lastIndexOf(' ', end);
    if (space > start + max * 0.6) end = space;
  }
  const cutStart = start > 0;
  const cutEnd = end < body.length;
  body = body.slice(start, end);
  marks = marks.map(([a, b]) => [Math.max(0, a - start), Math.min(body.length, b - start)] as [number, number]).filter(([a, b]) => b > a);
  return { text: body, ranges: marks, cutStart, cutEnd };
}




/** The foot's search: every word typed is in the note's name, its folder or what is shown of it. */
export function matchesQuery(query: string, ...fields: string[]): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = fields.join('\n').toLowerCase();
  return words.every((w) => hay.includes(w));
}
