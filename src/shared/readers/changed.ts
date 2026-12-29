// SPDX-License-Identifier: AGPL-3.0-or-later
// A page made for one reader, once the page it came from has changed: each line of theirs whose line has, with the old and
// the new, and how theirs would read. The way it was put for them is kept when only a figure, a day or a name moved. Pure.

import { factsOf } from '../before/shorter';
import { lineMark } from '../line-source';
import { noStories, tell } from '../line-story';
import { frontOf } from '../page-back';
import { isOurs, itemsOf, type Item } from './one-for';

/** Kept in Ironleaf's own folder on this PC for each page made for a reader. */
export interface Sister {
  path: string;
  /** The page it came from, and its lines as they were when this was made, or last settled from here. */
  from: string;
  page: string[];
  /** Each line of its own as it reads, and the mark of the line of that page it came from. */
  lines: { of: string; mine: string }[];
  /** New lines of that page that aren't wanted here. */
  left: string[];
}
export interface PageChange {
  key: string;
  is: 'changed' | 'gone' | 'new';
  /** The line of the page as it was, and as it is. */
  was: string;
  now: string;
  /** How theirs reads (null for a new line), and would. No `next` when yours says it another way by now: that is left to you. */
  mine: string | null;
  next: string | null;
  /** For a new line: the line of theirs it would go after. */
  after?: string;
}
/** A line's mark; a short one is its own words. */
export const markOf = (line: string): string => lineMark(line) || line.replace(/^[\s>]*(?:(?:[-*+]|\d{1,9}[.)])\s+)?(?:#{1,6}\s+)?/, '').trim().toLowerCase();

/** An item in one line. */
const flat = (i: Item): string => i.words.replace(/\n/g, ' ');
export const linesAsWas = (page: string, today: string): string[] => itemsOf(page, today).map(flat);

const swap = (line: string, was: string, now: string): string | null => {
  const [a, b] = [factsOf(was), factsOf(now)];
  const [out, come] = [a.filter((f) => !b.includes(f)), b.filter((f) => !a.includes(f))];
  if (!out.length || out.length !== come.length) return null;
  // Only when those are all that changed: anything else in the line may matter to them.
  let said = was;
  let mine = line;
  for (const [i, f] of out.entries()) {
    if (said.split(f).length !== 2 || mine.split(f).length !== 2) return null;
    said = said.replace(f, () => come[i]);
    mine = mine.replace(f, () => come[i]);
  }
  return said.replace(/\s+/g, ' ').trim() === now.replace(/\s+/g, ' ').trim() ? mine : null;
};

/** Which line of now each line of then is, by its words then: one reworded since is followed. */
function followed(was: readonly string[], now: readonly string[]): Map<string, number> {
  const stories = tell(tell(noStories(), { at: 1, text: was.join('\n') }), { at: 2, text: now.join('\n') });
  const had = new Set(was);
  const out = new Map<string, number>();
  stories.of.forEach((story, i) => {
    const first = story?.before ? story.changes.find((c) => c.kind === 'words')?.was ?? now[i] : now[i];
    if (had.has(first) && !out.has(first)) out.set(first, i);
  });
  return out;
}

/** The lines of a page as they read now, for what is kept of it: a line you have taken out is let go. */
export function asNow(s: Sister, text: string, today: string): Sister['lines'] {
  const theirs = linesAsWas(text, today);
  const at = followed(s.lines.map((l) => l.mine), theirs);
  return s.lines.flatMap((l) => (at.has(l.mine) ? [{ of: l.of, mine: theirs[at.get(l.mine)!] }] : []));
}

export function changesOf(s: Sister, page: string, text: string, today: string): PageChange[] {
  const has = itemsOf(page, today);
  const from = new Map([...followed(s.page, has.map(flat))].map(([w, i]) => [i, w]));
  const theirs = itemsOf(text, today);
  const at = followed(s.lines.map((l) => l.mine), theirs.map(flat));
  const mineOf = new Map(s.lines.flatMap((l) => (at.has(l.mine) ? [[l.of, { was: l.mine, is: theirs[at.get(l.mine)!] }] as const] : [])));
  const out: PageChange[] = [];
  const left = new Set(s.left);
  let after: string | undefined;
  const still = new Set<string>();
  has.forEach((item, i) => {
    const now = flat(item);
    const was = from.get(i);
    if (was === undefined) {
      // A heading or a word or two on its own is not news, and what is your own side's stays there.
      if (item.is === 'line' && !isOurs(now) && now.split(/\s+/).length > 3 && !left.has(markOf(now))) out.push({ key: `new\n${markOf(now)}`, is: 'new', was: '', now, mine: null, next: item.mark + item.words, ...(after && { after }) });
      return;
    }
    const of = markOf(was);
    still.add(of);
    const mine = mineOf.get(of);
    if (!mine) return;
    after = flat(mine.is);
    // How a heading is put is not news.
    if (was === now || item.is === 'heading') return;
    const own = flat(mine.is) !== mine.was;
    out.push({ key: `changed\n${of}\n${markOf(now)}`, is: 'changed', was, now, mine: mine.is.words, next: item.is === 'whole' ? (own ? null : item.words) : swap(mine.is.words, was, now) ?? (own || isOurs(now) ? null : item.words) });
  });
  for (const was of s.page) {
    const of = markOf(was);
    const mine = mineOf.get(of);
    if (still.has(of) || !mine || mine.is.is === 'heading') continue;
    still.add(of);
    out.push({ key: `gone\n${of}`, is: 'gone', was, now: '', mine: mine.is.words, next: '' });
  }
  // What was there and moved first, then what is gone, then what is new.
  const order = { changed: 0, gone: 1, new: 2 };
  return out.toSorted((a, b) => order[a.is] - order[b.is]);
}

/** Their page with it taken; null when the line has changed meanwhile. */
export function taken(text: string, c: PageChange, today: string): string | null {
  if (c.next === null) return null;
  const items = itemsOf(text, today);
  const lines = text.split('\n');
  if (c.is === 'new') {
    const at = c.after === undefined ? undefined : items.findLast((i) => flat(i) === c.after);
    const put = at ? at.to + 1 : frontOf(text).trimEnd().split('\n').length;
    const listed = (l: string | undefined): boolean => /^\s*(?:[-*+]|\d{1,9}[.)])\s/.test(l ?? '');
    const list = listed(c.next) && listed(lines[put - 1]);
    const above = /^(\s*)(\d{1,8})[.)]\s/.exec(lines[put - 1] ?? '');
    const next = above ? c.next.replace(/^\s*\d{1,9}(?=[.)]\s)/, () => above[1] + (Number(above[2]) + 1)) : c.next;
    lines.splice(put, 0, ...(list ? [next] : ['', next, ...(lines[put]?.trim() ? [''] : [])]));
    // The numbers after it move on by one.
    if (above && list) for (let i = put + 1, n = Number(above[2]) + 2; lines[i]?.startsWith(above[1]) && /^\d{1,8}[.)]\s/.test(lines[i].slice(above[1].length)); i++, n++) lines[i] = above[1] + lines[i].slice(above[1].length).replace(/^\d+/, String(n));
    return lines.join('\n');
  }
  const at = items.find((i) => i.words === c.mine);
  if (!at) return null;
  if (c.is === 'gone') {
    lines.splice(at.from, at.to - at.from + 1);
    // Not two empty lines where it was.
    if (!lines[at.from]?.trim() && !lines[at.from - 1]?.trim()) lines.splice(at.from, 1);
  } else lines.splice(at.from, at.to - at.from + 1, ...(at.is === 'whole' ? c.next : at.mark + c.next).split('\n'));
  return lines.join('\n');
}

/** What is kept once a change has been taken or left: that line is as it is now. */
export function settled(s: Sister, c: PageChange, did: 'taken' | 'left'): Sister {
  const now = markOf(c.now);
  const mine = c.next ? c.next.replace(/^\s*(?:>\s*)*(?:(?:[-*+]|\d{1,9}[.)])\s+)?/, '').replace(/\n/g, ' ') : '';
  if (c.is === 'new') return did === 'left' ? { ...s, left: [...new Set([...s.left, now])] } : { ...s, page: [...s.page, c.now], lines: [...s.lines, { of: now, mine }] };
  const of = markOf(c.was);
  const at = s.page.indexOf(c.was);
  if (c.is === 'gone') return { ...s, page: s.page.toSpliced(at, at < 0 ? 0 : 1), lines: s.lines.filter((l) => l.of !== of) };
  return { ...s, page: s.page.map((w, i) => (i === at ? c.now : w)), lines: s.lines.map((l) => (l.of === of ? { of: now, mine: did === 'taken' ? (c.is === 'changed' ? c.next!.replace(/\n/g, ' ') : mine) : l.mine } : l)) };
}
