// The last look before words go to an AI or to another app: a line from the back of any page is taken out, whichever way it
// got there. The rest of the app is only ever given a page's front (indexer.ts), so this has nothing to do on most days; it
// is here for the day something is missed. tests/page-back.test.mjs.

import { backOf } from '../shared/page-back';

export const ON_THE_BACK = '[left out: on the back of a page, which only the person reads]';

/** A line without what only says how it is drawn. */
const said = (l: string): string => l.replace(/^[\s>]*(?:(?:[-*+]|\d{1,4}[.)])\s+)?(?:\[[ xX/-]\]\s*)?(?:#{1,6}\s+)?/, '').trim();
const plain = (l: string): string => l.replace(/[*_~`=|]+/g, '').replace(/\s+/g, ' ').trim();
/** Long enough to be this line and no other: "Ring Tom" on a back is no reason to take it out of somebody's day. */
const telling = (l: string): boolean => l.length >= (/\d/.test(l) ? 9 : 14);
const letter = (c: string | undefined): boolean => !!c && /[\p{L}\p{N}]/u.test(c);

function without(words: string, line: string): string {
  let out = '';
  let from = 0;
  for (let at = words.indexOf(line); at >= 0; at = words.indexOf(line, at + 1)) {
    if (at < from || (letter(words[at - 1]) && letter(line[0])) || (letter(words[at + line.length]) && letter(line.at(-1)))) continue;
    out += words.slice(from, at) + ON_THE_BACK;
    from = at + line.length;
  }
  return from ? out + words.slice(from) : words;
}

/** Takes the backs' lines out of words on their way out. What a page says on its front too is no secret. */
export function backGuard(o: { generation(): number; backs(): { front: string; whole: string }[] }): (words: string) => string {
  let at = -1;
  let lines: string[] = [];
  const fresh = () => {
    if (at === o.generation()) return;
    at = o.generation();
    const all = new Set<string>();
    for (const p of o.backs())
      for (const raw of (backOf(p.whole) ?? '').split('\n')) {
        const l = said(raw);
        for (const form of [l, plain(l)]) if (telling(form) && !p.front.includes(form)) all.add(form);
      }
    lines = [...all].sort((a, b) => b.length - a.length);
  };
  return (words) => {
    fresh();
    return lines.reduce((w, l) => (w.includes(l) ? without(w, l) : w), words);
  };
}
