// What a note holds, for the slip beside it: the people and meetings it links to and the links still to be written. And
// how far down its words the page has gone, for its fore-edge.

import { isMeetingNote } from './meetings';
import { keyWords } from './note-page';
import { isPersonNote } from './tasks';
import type { OutgoingLink } from './types';

export interface NoteParts {
  people: string[];
  meetings: string[];
  /** The names of links that reach nothing yet, as they were written. */
  unwritten: string[];
}

type Props = Record<string, unknown> | undefined;

/** A person or a meeting: said by name on the slip, not as a page to read. */
export const isThing = (path: string, props: Props): boolean => isPersonNote(path, props) || isMeetingNote(path, props);

/** What a note is to one that names it among its facts: "In its people", "Its project", "Made from this". A day's note, whose
 *  day is the fact's `value`, is told what happened on it: "Last done this day". */
export function namedAs(key: string, value?: unknown): string {
  if (/^made_from$/i.test(key)) return 'Made from this';
  if (/^who$/i.test(key)) return 'Who does it';
  if (/^also$/i.test(key)) return 'Named in it';
  if (/^absent$/i.test(key)) return 'Wasn’t there';
  const said = keyWords(key.toLowerCase());
  if (/^\d{4}-\d\d-\d\d/.test(String(value ?? ''))) return said === 'date' ? 'On this day' : `${said.charAt(0).toLocaleUpperCase('en-AU')}${said.slice(1)} this day`;
  return `${/[^s]s$|^people$/i.test(said) ? 'In its' : 'Its'} ${said}`;
}

export function partsOf(links: readonly OutgoingLink[], propsOf: (path: string) => Props): NoteParts {
  const people = new Set<string>();
  const meetings = new Set<string>();
  const unwritten = new Map<string, string>();
  for (const l of links) {
    if (l.resolved) {
      const props = propsOf(l.resolved);
      if (isPersonNote(l.resolved, props)) people.add(l.resolved);
      else if (isMeetingNote(l.resolved, props)) meetings.add(l.resolved);
      continue;
    }
    const target = l.target.split('#')[0].trim();
    // A file that isn't here, a secret or a web address is not a note waiting to be written.
    if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target) || (/\.[a-z0-9]{2,5}$/i.test(target) && !/\.md$/i.test(target))) continue;
    if (!unwritten.has(target.toLowerCase())) unwritten.set(target.toLowerCase(), target.replace(/\.md$/i, ''));
  }
  return { people: [...people], meetings: [...meetings], unwritten: [...unwritten.values()] };
}

/** A note on a card beside another: the day it is about, when its name says one, and when it last changed. */
export interface NearOne {
  title: string;
  say: string;
  day?: string;
  at: number;
}

/** Three or more of one name, told apart only by their days, as one card: the last of them, with when the next is and how
 *  many there are. The rest stay where they were. */
export function oneEach<T extends NearOne>(cards: readonly T[], today: string, words: (day: string) => string): T[] {
  const names = new Map<string, T[]>();
  for (const c of cards) {
    const name = c.day ? c.title.toLocaleLowerCase('en-AU') : `${names.size}\n`;
    names.set(name, [...(names.get(name) ?? []), c]);
  }
  const out: T[] = [];
  for (const group of names.values()) {
    const all = group.length;
    if (all < 3) {
      out.push(...group);
      continue;
    }
    const byDay = group.toSorted((a, b) => a.day!.localeCompare(b.day!));
    const last = byDay.findLast((c) => c.day! <= today);
    const next = byDay.find((c) => c.day! > today);
    const say = !last ? `Next ${words(next!.day!)}, ${all} in all` : next ? `${words(last.day!)}, next ${words(next.day!)}, ${all} in all` : `${words(last.day!)}, and ${all - 1} before it`;
    out.push({ ...(last ?? next!), say });
  }
  return out;
}

/** A project's History: what its page used to say, kept beside it. */
export const isHistoryNote = (path: string): boolean => /(?:^|\/)History\.md$/i.test(path);

/** A line that is a row of links with next to nothing said about any of them ("See also: A · B · C"), so it says
 *  nothing about the one it is read for. */
export function onlyLinks(line: string): boolean {
  const links = line.match(/\[\[[^\]]+\]\]/g) ?? [];
  if (links.length < 3) return false;
  const rest = line.replace(/\[\[[^\]]+\]\]/g, ' ').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return rest.length <= links.length;
}

/** Cards of one name, told apart by where each is kept: "Notes, Bakery partnership". `place` is what a note belongs to;
 *  those about a day are told apart by their days. */
export function toldApart<T extends { title: string; path: string; day?: string }>(cards: readonly T[], place: (path: string) => string): T[] {
  const names = new Map<string, number>();
  for (const c of cards) names.set(c.title.toLowerCase(), (names.get(c.title.toLowerCase()) ?? 0) + 1);
  return cards.map((c) => {
    const at = (!c.day && names.get(c.title.toLowerCase())! > 1) || c.title === 'History' ? place(c.path) : '';
    return at && at !== c.title ? { ...c, title: `${c.title}, ${at}` } : c;
  });
}

const when = (c: NearOne): number => (c.day ? Date.parse(`${c.day}T12:00`) : c.at);
/** The latest first: by the day each is about, or by when it last changed. */
export const latestFirst = <T extends NearOne>(cards: readonly T[]): T[] => cards.toSorted((a, b) => when(b) - when(a));

/** How much of the words has gone past the top of the page, 0 to 1; null where all of them fit on it at once.
 *  `above` is how far the words start above the top, `words` how tall they are, `room` how much of the page shows. */
export function downPage(above: number, words: number, room: number): number | null {
  const over = words - room;
  if (over <= 8) return null;
  return Math.max(0, Math.min(1, above / over));
}

/** A line of a note with what stands round it, to read it in its place: whole paragraphs, lists and drawings, from the
 *  heading above it to the next one, and no more than about `most` lines of them. */
export function passage(text: string, line: number, most = 24): string {
  const lines = text.split('\n');
  const parts: { from: number; to: number; heading: boolean }[] = [];
  let i = lines[0] === '---' ? lines.indexOf('---', 1) + 1 : 0;
  while (i < lines.length) {
    if (!lines[i].trim()) {
      i++;
      continue;
    }
    const from = i;
    const heading = /^#{1,6}\s/.test(lines[i]);
    const fence = /^\s*(`{3,}|~{3,})/.exec(lines[i])?.[1];
    if (fence) {
      do i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence));
      i++;
    } else if (heading) i++;
    else while (i < lines.length && lines[i].trim() && !/^#{1,6}\s|^\s*(?:`{3,}|~{3,})/.test(lines[i])) i++;
    parts.push({ from, to: i, heading });
  }
  const at = parts.findIndex((p) => line >= p.from && line < p.to);
  if (at < 0) return '';
  const cut = (p: { from: number; to: number }) => lines.slice(p.from, p.to);
  let own = cut(parts[at]);
  if (own.length > most) {
    // Part of a long list or table: its heading row stays, and it starts at a line that isn't inside another.
    const head = /^\s*\|?\s*:?-{2,}/.test(own[1] ?? '') ? own.slice(0, 2) : [];
    let start = Math.max(head.length, line - parts[at].from - Math.floor(most / 2));
    while (start > head.length && /^\s/.test(own[start])) start--;
    own = [...head, ...own.slice(start, start + most)];
  }
  let room = most - own.length;
  const out = [own];
  for (let k = at - 1; k >= 0 && !parts[at].heading; k--) {
    const size = parts[k].to - parts[k].from;
    if (!parts[k].heading && size > room) break;
    out.unshift(cut(parts[k]));
    room -= size;
    if (parts[k].heading) break;
  }
  for (let k = at + 1; k < parts.length && !parts[k].heading && parts[k].to - parts[k].from <= room; k++) {
    out.push(cut(parts[k]));
    room -= parts[k].to - parts[k].from;
  }
  return out.map((p) => p.join('\n')).join('\n\n');
}
