// Every finder, in one list: a new one is a file in finders/ and a line here.

import { badSign } from './finders/bad-sign';
import { lastDay } from './finders/last-day';
import { lesson } from './finders/lesson';
import { moving } from './finders/moving';
import { leave } from './finders/leave';
import { nobody } from './finders/nobody';
import { oddNumber } from './finders/odd-number';
import { reason } from './finders/reason';
import { crept } from './finders/crept';
import { delay } from './finders/delay';
import { enough } from './finders/enough';
import { still } from './finders/still';
import { tomorrow } from './finders/tomorrow';
import { took } from './finders/took';
import { uncancelled } from './finders/uncancelled';
import { weather } from './finders/weather';
import { threeTimes } from './finders/three-times';
import { notAsked } from './finders/not-asked';
import { quiet } from './finders/quiet';
import { thanks } from './finders/thanks';
import { twoOfOne } from './finders/two-of-one';
import { will } from './finders/will';
import { likes } from './finders/likes';
import { needless } from './finders/needless';
import { subjects } from './finders/subjects';
import { asked } from './finders/asked';
import { noPage } from './finders/no-page';
import type { All, Finder, NoticedBy } from './types';

export * from './types';

export const FINDERS: readonly Finder[] = [
  nobody,
  oddNumber,
  took,
  crept,
  reason,
  uncancelled,
  delay,
  still,
  weather,
  lastDay,
  lesson,
  moving,
  threeTimes,
  badSign,
  quiet,
  notAsked,
  twoOfOne,
  thanks,
  will,
  likes,
  needless,
  subjects,
  enough,
  tomorrow,
  leave,
  asked,
  noPage,
];

/** What one finder says, checked: named by it, with something to say, never the same twice. */
export function findWith(f: Finder, all: All, gone: ReadonlySet<string>): NoticedBy[] {
  const seen = new Set<string>();
  return f.find(all).flatMap((n) => {
    const key = `${f.id}\n${n.key}`;
    if (gone.has(key) || seen.has(key) || !n.words.trim()) return [];
    seen.add(key);
    return [{ ...n, key, ...(n.also && { also: n.also.map((k) => `${f.id}\n${k}`) }), by: f.id, rank: Math.max(0, Math.min(1, n.rank)) }];
  });
}
/** The most worth seeing first. No finder has more than two before every other has had its first. */
export function inOrder(of: readonly NoticedBy[]): NoticedBy[] {
  const nth = new Map<string, number>();
  return of
    .toSorted((a, b) => b.rank - a.rank || a.key.localeCompare(b.key))
    .map((n) => { const i = nth.get(n.by) ?? 0; nth.set(n.by, i + 1); return { n, at: n.rank - Math.max(0, i - 1) * 0.15 }; })
    .sort((a, b) => b.at - a.at || a.n.key.localeCompare(b.n.key))
    .map((x) => x.n);
}
