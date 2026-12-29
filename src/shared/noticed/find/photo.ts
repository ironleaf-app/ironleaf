// A picture and the notes: whether what it says is written beside it already, and which pages are about the thing its label
// is on: named on the label, or saying its number.

import type { PictureFact } from '../../photo/what';
import type { All } from '../types';

export interface PhotoIn {
  /** What it says is written already, on a page that shows it. */
  written: boolean;
  /** Somebody said to leave it. */
  left: boolean;
  /** A page shows it, so it stays where it is. */
  shown: boolean;
  homes: { path: string; title: string; why: string }[];
}
export const photoKey = (rel: string): string => `photo\n${rel}`;

const plain = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}-]+/gu, ' ').trim();
const whole = (v: string): RegExp => new RegExp(`(?<![\\p{L}\\p{N}-])${v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}-])`, 'iu');

/** `lines`: its words. `facts`: what its label says. */
export function photoIn(all: All, rel: string, lines: readonly string[], facts: readonly PictureFact[]): PhotoIn {
  const base = rel.split('/').pop()!;
  const says = ` ${plain(lines.join(' '))} `;
  const own = facts.length ? facts.map((f) => f.value) : lines.filter((l) => l.split(/\s+/).length > 1).slice(0, 4);
  // A voltage or a weight is on a thousand labels: only a number of its own says which thing it is.
  const which = facts.map((f) => f.value.trim()).filter((v) => v.length > 3 && /\d/.test(v) && !/^\d{1,4}(?:[.,]\d+)?\s?\p{L}{0,3}$/u.test(v)).map((v) => ({ v, re: whole(v) }));
  let written = false;
  let shown = false;
  const homes: (PhotoIn['homes'][number] & { rank: number })[] = [];
  for (const n of all.notes) {
    const here = n.text.includes(base) || n.text.includes(encodeURI(base));
    shown ||= here;
    if (here && own.length && own.every((w) => plain(n.text).includes(plain(w)))) written = true;
    if (n.is !== 'note' && n.is !== 'project') continue;
    const title = plain(n.title);
    const has = which.find((w) => w.re.test(n.title) || w.re.test(n.text));
    if (here) homes.push({ path: n.path, title: n.title, why: 'This picture is on it', rank: 0 });
    else if (has) homes.push({ path: n.path, title: n.title, why: `It says ${has.v}`, rank: has.re.test(n.title) ? 1 : 2 });
    else if (title.length > 4 && /[-\d ]/.test(title) && says.includes(` ${title} `)) homes.push({ path: n.path, title: n.title, why: 'The label names it', rank: 3 });
  }
  return { written, shown, left: all.left?.(photoKey(rel)) ?? false, homes: homes.sort((a, b) => a.rank - b.rank || (a.path < b.path ? -1 : 1)).slice(0, 4).map(({ rank: _, ...h }) => h) };
}

/** As the window asks it: the picture, its words and its facts in one. */
export function photoAsked(all: All, about: string): PhotoIn | null {
  try {
    const a = JSON.parse(about) as { rel: string; lines: string[]; facts: PictureFact[] };
    return photoIn(all, String(a.rel), a.lines.map(String), a.facts.map((f) => ({ name: String(f.name), value: String(f.value) })));
  } catch {
    return null;
  }
}
