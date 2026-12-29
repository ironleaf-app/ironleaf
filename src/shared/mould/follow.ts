// SPDX-License-Identifier: AGPL-3.0-or-later
// Links to a place in a page, once that place has gone to a note of its own: "[[Hall#The painters]]" becomes "[[The
// painters]]", in the page, in the notes made from it and in every other note that pointed there. Pure; tests/meetings-more.test.mjs.

import type { Draft } from './draft';
import { insideOf } from './page';

const nameOf = (path: string): string => path.split('/').pop()!.replace(/\.md$/i, '');
const norm = (s: string): string => s.replace(/\\\|/g, '|').replace(/[*_`~]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
/** What can be linked to in some words: their headings, and the lines with a mark of their own. */
function placesIn(text: string): Set<string> {
  const lines = text.split(/\r?\n/);
  const inside = insideOf(lines);
  const out = new Set<string>();
  lines.forEach((l, i) => {
    if (inside[i]) return;
    const h = /^ {0,3}#{1,6}[ \t]+(.*?)[ \t]*#*[ \t]*$/.exec(l)?.[1];
    if (h) out.add(norm(h));
    const mark = /(?:^|\s)(\^[\w-]+)\s*$/.exec(l)?.[1];
    if (mark) out.add(norm(mark));
  });
  return out;
}
export interface Homes {
  /** The page they were in. */
  page: string;
  /** Where each place that left it is now: the note, and the place in it unless it is the whole of the note. */
  now: Map<string, { path: string; whole: boolean }>;
  /** What can still be linked to in each of the notes. */
  has: Map<string, Set<string>>;
}
/** Every place in the page that is now in another note; empty when none has moved. */
export function homesOf(d: Draft, text: string): Homes {
  const mine = placesIn(text);
  const has = new Map([[d.path, mine]]);
  const made = Object.entries(d.others).filter(([, o]) => o.text !== o.was);
  for (const [p, o] of made) has.set(p, placesIn(o.text));
  // The part's own heading stays, over a line that says where it went: a link to it goes the whole way.
  const left = new Map(d.page.parts.flatMap((p) => {
    const to = /^Now (?:a (?:note|project) of its own: |in )\[\[([^\]|#]+)(?:#[^\]|]*)?\]\]$/.exec(p.body.join('\n').trim())?.[1];
    const path = to && made.find(([x]) => nameOf(x) === to)?.[0];
    return path ? [[norm(p.title), path] as const] : [];
  }));
  const now: Homes['now'] = new Map();
  for (const place of placesIn(d.was)) {
    const gone = left.get(place);
    if (mine.has(place) && !gone) continue;
    const at = gone ? [gone] : made.filter(([p]) => has.get(p)!.has(place)).map(([p]) => p);
    // Said in two of them: nobody can tell which was meant, so it stays as it is.
    if (at.length !== 1) continue;
    const whole = d.others[at[0]].was === null && (nameOf(at[0]).toLowerCase() === place || (!!gone && !has.get(at[0])!.has(place)) || norm(/^#\s+(.*)$/m.exec(d.others[at[0]].text)?.[1] ?? '') === place);
    now.set(place, { path: at[0], whole });
  }
  return { page: d.path, now, has };
}
const LINK = /\[\[([^\]|#]*)#([^\]|]+)((?:\\?\|[^\]]*)?)\]\]/g;
/** Some words with their links to what has moved pointing where it is now. `in_`: the note they are in. */
export function followed(text: string, h: Homes, in_: string): string {
  if (!h.now.size || !text.includes('#')) return text;
  const home = nameOf(h.page).toLowerCase();
  const full = h.page.replace(/\.md$/i, '').toLowerCase();
  const mine = h.has.get(in_);
  const lines = text.split('\n');
  const inside = insideOf(lines.map((l) => l.replace(/\r$/, '')));
  return lines.map((l, i) => (inside[i] && !/\[\[/.test(l) ? l : l.replace(LINK, (all, to: string, place: string, as: string) => {
    const said = to.trim().replace(/\.md$/i, '').toLowerCase();
    const own = !said;
    // Bare "#" is this note's own, and only what came out of the page can mean a place in it.
    if (own ? !mine : !(said === home || (said.includes('/') && (full === said || full.endsWith(`/${said}`))))) return all;
    // "Hall#Painters#Paint" names the way down to it: the last is the place.
    const last = norm(place.split('#').pop()!);
    if (own && mine!.has(last) && !(in_ === h.page && h.now.get(last)?.whole)) return all;
    const is = h.now.get(last);
    if (is) return is.path === in_ ? (is.whole ? all : `[[#${place.split('#').pop()}${as}]]`) : `[[${nameOf(is.path)}${is.whole ? '' : `#${place.split('#').pop()}`}${as}]]`;
    // It went, and what it pointed to stayed behind.
    return own && in_ !== h.page && h.has.get(h.page)!.has(last) ? `[[${nameOf(h.page)}#${place}${as}]]` : all;
  }))).join('\n');
}
