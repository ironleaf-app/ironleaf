// SPDX-License-Identifier: AGPL-3.0-or-later
// A page laid out freely: words, pictures, tables and ticks put anywhere on it. It is still one plain note. Each box of
// it follows a line that says where it stands, hidden from anything that reads Markdown:
//
//   <!-- box 72 150 420 -->     from the left, from the top, how wide
//
// so its ticks, links and words are found, sent and synced as any other note's are, and another app shows the boxes one
// under the other. docs/FORMAT.md says it for people.

import { frontMatterRange, readProps } from './frontmatter';
import { isFreePage } from './notebooks';
import { setNoteProp } from './views';

export interface Box {
  left: number;
  top: number;
  width: number;
  text: string;
}

/** How far down the page's own top reaches, its name and its day: no box is over it. */
export const TOP = 130;
/** Where the first box goes, under the page's name and day. */
export const FIRST = { left: 72, top: 150, width: 640 };
export const NARROWEST = 90;
export const WIDEST = 2400;
/** No box is put further out than this, whatever a file says. */
const FURTHEST = 20_000;

const MARK = /^<!-- box (-?\d+(?:\.\d+)?) +(-?\d+(?:\.\d+)?) +(\d+(?:\.\d+)?) *-->[ \t]*$/i;
export const isBoxLine = (line: string): boolean => MARK.test(line);
/** What an assistant is told of the marks when it reads one. */
export const FREE_PAGE_WORDS = 'A free page: its words are in boxes laid out by hand. Each box starts with a line such as <!-- box 72 150 420 --> (how far from the left, how far from the top, how wide) and holds what follows, up to the next. Keep those lines as they are. New words go inside the box they belong to, or in a new box at the end with a mark of its own, clear of the others. Never speak of the marks to the person';
/** A mark among a box's own words (in code that shows one, say) is written with a second space, and is only words. */
const ownWords = (text: string): string => (text.includes('<!-- box') ? text.replace(/^<!-- (?=box )/gm, '<!--  ') : text);

const within = (n: number, from: number, to: number): number => Math.round(Math.min(to, Math.max(from, n)));
export const placed = (b: Box): Box => ({ ...b, left: within(b.left, 0, FURTHEST), top: within(b.top, TOP, FURTHEST), width: within(b.width, NARROWEST, WIDEST) });

/** A guess at how tall a box is, for where nothing has drawn it. */
const tall = (b: Pick<Box, 'text' | 'width'>): number => b.text.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil((l.length * 8.2) / Math.max(NARROWEST, b.width))), 0) * 27 + 24;

/** A box as it stands in the file, and where its words begin there. */
export interface Read extends Box {
  from: number;
}
/** The boxes of a page's words. What stands before the first mark, or on a page with none, is a box where a page starts;
 *  under everything else when there is something there already. A mark counts wherever it is: code left open in one box
 *  doesn't take the boxes after it for its own. */
export function readBoxes(body: string): Read[] {
  const out: Read[] = [];
  let at: Omit<Read, 'text'> | null = null;
  let some: string[] = [];
  let loose = '';
  let pos = 0;
  const end = () => {
    // One empty line stands between a box and the next mark, and the last one ends the file: neither is the person's.
    if (at) out.push({ ...at, text: some.join('\n').replace(/\n$/, '') });
    else loose = some.join('\n');
    some = [];
  };
  for (const raw of body.split('\n')) {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    const m = line.startsWith('<!--') ? MARK.exec(line) : null;
    if (m) {
      end();
      const { left, top, width } = placed({ left: Number(m[1]), top: Number(m[2]), width: Number(m[3]), text: '' });
      at = { left, top, width, from: Math.min(body.length, pos + raw.length + 1) };
    } else some.push(line);
    pos += raw.length + 1;
  }
  end();
  const words = loose.replace(/^\n+|\n+$/g, '');
  if (words) {
    const top = out.length ? Math.max(...out.map((b) => b.top + tall(b))) + 28 : FIRST.top;
    out[out.length ? 'push' : 'unshift']({ ...FIRST, top, text: words, from: body.search(/[^\r\n]/) });
  }
  return out;
}

/** Whether one box is read before another: those level with each other go from left to right. */
export function inOrder<T extends Box>(boxes: readonly T[]): T[] {
  return [...boxes].sort((a, b) => (Math.abs(a.top - b.top) < 24 ? a.left - b.left || a.top - b.top : a.top - b.top));
}

const written = (b: Box): string => `<!-- box ${Math.round(b.left)} ${Math.round(b.top)} ${Math.round(b.width)} -->\n${ownWords(b.text)}`;
export const writeBoxes = (boxes: readonly Box[]): string => (boxes.length ? `${boxes.map(written).join('\n\n')}\n` : '');

/** A page's properties as they are written, and the words after them. */
export function halved(text: string): [head: string, body: string] {
  const at = frontMatterRange(text)?.to ?? 0;
  return [text.slice(0, at), text.slice(at)];
}
/** The page's properties as they are written, and its boxes. */
export function openFree(text: string): { head: string; boxes: Read[] } {
  const [head, body] = halved(text);
  return { head, boxes: readBoxes(body).map((b) => ({ ...b, from: b.from + head.length })) };
}
export const closeFree = (head: string, boxes: readonly Box[]): string => (head && !head.endsWith('\n') ? `${head}\n` : head) + writeBoxes(boxes);

/** A page's words without the marks, box after box as they are read: the page as an ordinary one. */
export const inOneColumn = (body: string): string => {
  const boxes = inOrder(readBoxes(body)).map((b) => b.text.replace(/^\n+|\s+$/g, '')).filter(Boolean);
  return boxes.length ? `${boxes.join('\n\n')}\n` : '';
};
/** A free page as an ordinary one, for what works on a page from top to bottom; any other note as it is. */
export function asLines(text: string): string {
  const [head, body] = halved(text);
  return head.includes('page') && isFreePage(readProps(head)) ? setNoteProp(head + inOneColumn(body), 'page', null) : text;
}
/** An ordinary page's words as one box, to be taken apart from there. */
export const inOneBox = (body: string): string => {
  const words = body.replace(/^\s*\n|\s+$/g, '');
  return words ? writeBoxes([{ ...FIRST, text: words }]) : '';
};
