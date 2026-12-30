// SPDX-License-Identifier: AGPL-3.0-or-later
// The pages in one of OneNote's exports ("Single File Web Page", .mht) as notes. OneNote writes a page the way it is
// drawn: a table with no lines round everything to hold each part in its place, a tag as a small picture, a title that is
// only bigger words and the day it was made in grey under it. This reads what each of those means. Built from exports,
// not from OneNote.

import { writeBoxes } from '../../../shared/free-page';
import { firstWords } from '../source';
import { dayIn, timeIn } from './day';
import { writeBlocks, type Block } from './lines';
import { boxesOf, inches, spotsOn } from './places';
import type { Sign } from './signs';
import { find, lineOf, type Part } from './tree';
import { colourOf, lookIn, points, runsOf, said, writeRuns, type Look, type Run } from './words';

export interface OnePage {
  title: string;
  /** It had no title of its own: `title` is how it starts, as OneNote lists it. */
  untitled: boolean;
  /** YYYY-MM-DD, and the time when it says one. */
  day: string | null;
  time: string | null;
  part: Part;
  lang: string;
}

export interface PageHelp {
  /** A picture on the page, written as a link to its file; null when the export doesn't hold it. */
  picture(src: string, look: { words: string; width: number | null; height: number | null }): string | null;
  /** What the small picture of a tag shows. */
  sign(src: string): Sign;
  /** Where a link to another OneNote page goes now. */
  follow(href: string, words: string): string | null;
  /** A file that was attached: an export keeps only its name. */
  attached(name: string): string;
}

const STEP = 0.375;
const LINE = new Set(['', 'span', 'a', 'b', 'i', 'u', 's', 'strong', 'em', 'del', 'ins', 'strike', 'img', 'br', 'code', 'font', 'sub', 'sup', 'mark', 'input', 'cite', 'nobr', 'small', 'big', 'label', 'abbr', 'q', 'kbd', 'samp', 'var', 'time']);
const isLine = (p: Part) => LINE.has(p.tag) || p.tag.includes(':');
const GREY = /^#?(767676|595959|808080|7f7f7f|666666|gray|grey)$/i;

/** Every line on the page with words, in order, until `most`. */
function firstLines(part: Part, most: number, out: { p: Part; box: Part }[] = []): { p: Part; box: Part }[] {
  for (const p of part.of) {
    if (out.length >= most) break;
    if (/^(p|h[1-6])$/.test(p.tag)) {
      if (lineOf(p) || find(p, (x) => x.tag === 'img')) out.push({ p, box: part });
    } else if (!isLine(p)) firstLines(p, most, out);
  }
  return out;
}

/** The pages in an export, each with its title and day taken off it. */
export function pagesIn(top: Part, name: string): OnePage[] {
  const body = find(top, (p) => p.tag === 'body') ?? top;
  const lang = body.attrs.lang ?? find(top, (p) => p.tag === 'html')?.attrs.lang ?? 'en';
  // OneNote puts each page in a box as wide as the paper, and "Created with OneNote" after the last.
  const boxes = body.of.filter((p) => p.tag === 'div' && p.style['border-width'] === '100%');
  if (!boxes.length) {
    const head = find(top, (p) => p.tag === 'title');
    const meta = find(top, (p) => p.tag === 'meta' && /^created$/i.test(p.attrs.name ?? ''))?.attrs.content ?? '';
    const own = head ? lineOf(head) : '';
    const first = firstLines(body, 1)[0];
    if (first && /^h1$/.test(first.p.tag) && (!own || lineOf(first.p) === own)) return [{ title: lineOf(first.p), untitled: false, ...made(meta), part: without(body, [first.p]), lang }];
    return [{ title: own || name, untitled: false, ...made(meta), part: body, lang }];
  }
  return boxes.map((box) => {
    const [head, ...next] = firstLines(box, 3);
    const isDay = (l: { p: Part } | undefined) => !!l && GREY.test(l.p.style.color ?? '') && points(l.p.style['font-size'], 11) <= 10.5 && !!dayIn(lineOf(l.p), l.p.attrs.lang ?? lang);
    const titled = !!head && !isDay(head) && (points(head.p.style['font-size'], 11) >= 16 || /light|display/i.test(head.p.style['font-family'] ?? '') || isDay(next[0])) && firstLines(head.box, 2).length === 1;
    const at = titled ? next[0] : head;
    const day = isDay(at) ? at : undefined;
    const under = day ? (titled ? next[1] : next[0]) : undefined;
    const time = under && GREY.test(under.p.style.color ?? '') && under.box === day?.box ? timeIn(lineOf(under.p)) : null;
    const off = [titled && head.p, day?.p, time && under?.p].filter((p): p is Part => !!p);
    const part = without(box, off);
    const start = titled ? null : firstLines(part, 1)[0];
    return {
      title: titled ? lineOf(head.p) : (start && firstWords(lineOf(start.p))) || name,
      untitled: !titled,
      day: day ? dayIn(lineOf(day.p), day.p.attrs.lang ?? lang) : null,
      time,
      part,
      lang,
    };
  });
}

const made = (iso: string) => ({ day: /^\d{4}-\d{2}-\d{2}/.exec(iso)?.[0] ?? null, time: /T(\d{2}:\d{2})/.exec(iso)?.[1] ?? null });
const without = (p: Part, off: Part[]): Part => ({ ...p, of: p.of.filter((x) => !off.includes(x)).map((x) => (x.of.length ? without(x, off) : x)) });

/** The tags that rank a to-do rather than say something about it. */
const RANK: [RegExp, string][] = [[/priority 1$/i, ' ⏫'], [/priority 2$/i, ' 🔼']];
const PLAIN = /^to[- ]?do\b/i;

/** A page's words as Markdown. */
export function writePage(page: OnePage, help: PageHelp): string {
  return writeBlocks(blocksOf(page.part, { x: 0, cell: false, usual: usualSize(page.part) }, help));
}

/** A page whose parts stood beside each other, each in its place; null for one written from top to bottom. */
export function writePlaced(page: OnePage, help: PageHelp): string | null {
  const bands = spotsOn(page.part);
  const usual = usualSize(page.part);
  const boxes = bands && boxesOf(bands, (part) => writeBlocks(blocksOf(part, { x: 0, cell: false, usual }, help)));
  return boxes && boxes.length > 1 ? writeBoxes(boxes) : null;
}

interface Where {
  /** How far in this stands: one for each step OneNote's own outline takes. */
  x: number;
  cell: boolean;
  /** Inside a list: what isn't an item of it is under one. */
  listed?: boolean;
  /** The size most of the page is in. */
  usual: number;
}

function usualSize(part: Part): number {
  const by = new Map<number, number>();
  const count = (p: Part, size: number) => {
    const own = points(p.style['font-size'], size);
    if (p.tag === '') by.set(size, (by.get(size) ?? 0) + p.text.trim().length);
    for (const x of p.of) count(x, own);
  };
  count(part, 11);
  return [...by].sort((a, b) => b[1] - a[1])[0]?.[0] || 11;
}

function blocksOf(part: Part, at: Where, help: PageHelp): Block[] {
  const out: Block[] = [];
  let line: Part[] = [];
  const under = (steps: number): Where => ({ ...at, x: at.x + (at.listed ? Math.max(1, steps) : steps), listed: false });
  const flush = () => {
    if (line.some((p) => p.tag !== '' || p.text.trim())) out.push(...lineBlocks({ tag: 'p', attrs: {}, style: part.tag === 'li' ? {} : part.style, text: '', of: line }, under(0), help));
    line = [];
  };
  for (const p of part.of) {
    if (isLine(p)) {
      line.push(p);
      continue;
    }
    flush();
    const steps = Math.max(0, Math.round(inches(p.style['margin-left']) / STEP));
    if (p.tag === 'p') out.push(...lineBlocks(p, under(steps), help));
    else if (/^h[1-6]$/.test(p.tag)) out.push(...headBlock(p, at, help));
    else if (p.tag === 'blockquote') out.push(...quoteBlock(p, at, help));
    else if (p.tag === 'pre') out.push({ k: 'code', text: rawText(p).replace(/^\n+|\s+$/g, '') });
    else if (p.tag === 'hr') out.push({ k: 'rule' });
    // A list's own marks take a step, with a margin or without one: its first items stand level with the words above it.
    else if ((p.tag === 'ul' || p.tag === 'ol') && p.of.some((c) => c.tag === 'li')) out.push(...listBlocks(p, { ...at, x: at.x + (at.listed ? 1 : 0) + Math.max(0, steps - 1) }, help, out));
    // A list with no items in it is only an indent.
    else if (p.tag === 'ul' || p.tag === 'ol') out.push(...blocksOf(p, under(steps), help));
    else if (p.tag === 'table') out.push(...tableBlocks(p, at, help));
    else out.push(...blocksOf(p, at, help));
  }
  flush();
  return joined(out);
}

const rawText = (p: Part): string => (p.tag === '' ? p.text : p.tag === 'br' ? '\n' : p.of.map(rawText).join(''));

/** Lines of code one after another are one piece of code. */
function joined(blocks: Block[]): Block[] {
  const out: Block[] = [];
  for (const b of blocks) {
    const last = out[out.length - 1];
    if (b.k === 'code' && last?.k === 'code') last.text += `\n${b.text}`;
    else out.push(b);
  }
  return out;
}

interface Tags { task: ' ' | 'x' | null; after: string; rest: Part[] }

/** The tags on a line, taken off it. */
function tagsOf(p: Part, help: PageHelp): Tags {
  const found: Tags = { task: null, after: '', rest: [] };
  const say = (name: string, sign: Sign) => {
    if (sign !== 'sign') found.task = sign === 'done' ? 'x' : found.task ?? ' ';
    const rank = RANK.find(([is]) => is.test(name))?.[1];
    if (PLAIN.test(name)) found.after += rank ?? '';
    else {
      const tag = name.toLowerCase().replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
      if (/\p{L}/u.test(tag)) found.after += ` #${tag}`;
    }
  };
  // Pages saved another way say it in words: data-tag="to-do:completed,important".
  for (const t of (p.attrs['data-tag'] ?? '').split(',').filter(Boolean)) say(t.replace(/:completed$/, ''), /^to-do|:completed$|-(with|request|meeting|back)/.test(t) ? (/:completed$/.test(t) ? 'done' : 'open') : 'sign');
  const strip = (parts: Part[]): Part[] =>
    parts.flatMap((x) => {
      if (x.tag === 'input' && /^checkbox$/i.test(x.attrs.type ?? '')) {
        found.task = 'checked' in x.attrs ? 'x' : ' ';
        return [];
      }
      if (x.tag !== 'img') return [x.of.length ? { ...x, of: strip(x.of) } : x];
      if (!isTag(x)) return [x];
      // The icon beside a link to a file says nothing the link doesn't.
      if (x.attrs.alt !== 'GemIcon') say(x.attrs.alt, help.sign(x.attrs.src ?? ''));
      return [];
    });
  found.rest = strip(p.of);
  return found;
}
const isTag = (p: Part) => Number(p.attrs.width) > 0 && Number(p.attrs.width) <= 24 && Number(p.attrs.height) <= 24 && !!p.attrs.alt?.trim();

function pictureOf(help: PageHelp) {
  return (p: Part): string => {
    const size = (n: string | undefined) => (Number(n) > 0 ? Math.round(Number(n)) : null);
    const [width, height] = [size(p.attrs.width), size(p.attrs.height)];
    if (width && height && width <= 24 && height <= 24) return '';
    // OneNote's own guess at the words in a picture is a long list of them. Only a short line was written by somebody.
    const alt = (p.attrs.alt ?? '').trim();
    const words = /[\r\n\t]/.test(alt) || alt.length > 90 || /^(ink drawings|machine generated)/i.test(alt) ? '' : alt;
    return help.picture(p.attrs.src ?? '', { words, width, height }) ?? '(a picture that wasn’t in the export)';
  };
}

const ATTACHED = /<<\s*([^<>\n]+?\.[\p{L}\p{N}]{1,8})\s*>>/gu;

function wordsIn(parts: Part[], look: Look, size: number, help: PageHelp): Run[] {
  const runs = runsOf(parts, look, size, pictureOf(help));
  // A name is often cut in two by a change of language, so a line that is only an attached file is asked as a whole.
  const whole = runs.map((r) => r.text).join('');
  if (/^\s*<<[^<>]+>>\s*$/.test(whole) && whole.match(ATTACHED)) return [{ text: whole.replace(ATTACHED, (_, n: string) => help.attached(n)).trim(), look: {}, size, made: true }];
  return runs.map((r) => (r.made || !r.text.includes('<<') ? r : { ...r, text: r.text.replace(ATTACHED, (_, n: string) => help.attached(n)) }));
}

const trimLines = (s: string) => s.split('\n').map((l) => l.trim()).join('\n').trim();

function lineBlocks(p: Part, at: Where, help: PageHelp): Block[] {
  const tags = tagsOf(p, help);
  const size = points(p.style['font-size'], at.usual);
  const runs = wordsIn(tags.rest, lookIn(p, {}), size, help);
  const words = said(runs);
  const text = () => trimLines(writeRuns(runs, { cell: at.cell, follow: help.follow }).replace(/ {2,}/g, ' '));
  if (!words && !runs.some((r) => r.made && r.text.trim())) return tags.task || tags.after ? [{ k: 'line', x: at.x, text: tags.after.trim() }] : [{ k: 'gap' }];
  const shown = runs.filter((r) => r.text.trim() && !r.made);
  if (tags.task) return [{ k: 'item', x: at.x, mark: `- [${tags.task}] `, text: text() + tags.after }];
  if (!at.cell && words && shown.length && shown.every((r) => r.look.mono) && !runs.some((r) => r.made && r.text !== '\n')) return [{ k: 'code', text: runs.map((r) => r.text).join('').trimEnd() }];
  // Bigger words on a line of their own are how most people head a part of a page.
  if (!at.cell && words.length <= 90 && !/[.,;]$/.test(words) && shown.length && !runs.some((r) => r.made)) {
    const least = Math.min(...shown.map((r) => r.size));
    const big = least >= at.usual + 3 && least >= at.usual * 1.2;
    if (big || (least > at.usual && shown.every((r) => r.look.b))) return [{ k: 'head', n: big && least >= at.usual + 5 ? 2 : 3, text: bare(runs, at, help) + tags.after }];
  }
  return [{ k: 'line', x: at.x, text: text() + tags.after }];
}

/** A heading's words: what they look like is the heading's to say, so only what was marked inside it stays. */
function bare(runs: Run[], at: Where, help: PageHelp): string {
  const leans = leaning(runs);
  const plain = runs.map((r) => ({ ...r, look: { i: !leans && r.look.i, s: r.look.s, mark: r.look.mark, href: r.look.href } }));
  return trimLines(writeRuns(plain, { cell: at.cell, follow: help.follow }).replace(/\s+/g, ' '));
}
/** All of it slanted: OneNote's look for quotes and small headings, not something said about the words. */
const leaning = (runs: Run[]) => runs.every((r) => r.look.i || !r.text.trim());

function headBlock(p: Part, at: Where, help: PageHelp): Block[] {
  const tags = tagsOf(p, help);
  const runs = wordsIn(tags.rest, {}, at.usual, help);
  if (!runs.some((r) => r.text.trim())) return [{ k: 'gap' }];
  if (tags.task) return [{ k: 'item', x: at.x, mark: `- [${tags.task}] `, text: bare(runs, at, help) + tags.after }];
  // A note's own name is its first heading, so a page's stand one under it.
  return [{ k: 'head', n: Math.min(6, Number(p.tag[1]) + 1), text: bare(runs, at, help) + tags.after }];
}

function quoteBlock(p: Part, at: Where, help: PageHelp): Block[] {
  if (p.of.some((x) => !isLine(x))) {
    const inside = writeBlocks(blocksOf(p, at, help));
    return inside ? [{ k: 'quote', text: inside }] : [{ k: 'gap' }];
  }
  // OneNote slants every quote; ours are quotes already.
  const runs = wordsIn(p.of, {}, at.usual, help);
  if (leaning(runs)) for (const r of runs) r.look = { ...r.look, i: false };
  const lines = trimLines(writeRuns(runs, { cell: at.cell, follow: help.follow }));
  return lines ? [{ k: 'quote', text: lines }] : [{ k: 'gap' }];
}

/** How deep a list starts, by its marks: OneNote forgets to say so when an empty line came before it. */
const DEEPER: Record<string, number> = { circle: 1, a: 1, square: 2, i: 2 };

function listBlocks(list: Part, at: Where, help: PageHelp, above: Block[]): Block[] {
  const out: Block[] = [];
  const last = above.findLast((b) => b.k !== 'gap');
  const x = !at.x && !at.listed && (last?.k === 'item' || (last?.k === 'line' && last.x > 0)) ? DEEPER[list.attrs.type ?? ''] ?? 0 : at.x;
  const inside: Where = { ...at, x, listed: true };
  let n = Number(list.attrs.start) || 1;
  for (const p of list.of) {
    if (p.tag === '') continue;
    if (p.tag !== 'li') {
      out.push(...blocksOf({ tag: 'div', attrs: {}, style: {}, text: '', of: [p] }, inside, help));
      continue;
    }
    if (Number(p.attrs.value)) n = Number(p.attrs.value);
    const line = p.of.filter(isLine);
    const under = p.of.filter((c) => !isLine(c));
    const alone = !line.some((c) => c.tag !== '' || c.text.trim()) && under[0]?.tag === 'p' ? under.shift()! : null;
    const said = lineBlocks({ tag: 'p', attrs: { ...(p.attrs['data-tag'] ? { 'data-tag': p.attrs['data-tag'] } : {}) }, style: alone?.style ?? {}, text: '', of: alone ? alone.of : line }, { ...at, x, listed: false }, help);
    for (const b of said) {
      if (b.k === 'item') out.push(b);
      else if (b.k === 'gap') under.length && out.push({ k: 'item', x, mark: '- ', text: '' });
      else out.push({ k: 'item', x, mark: list.tag === 'ol' ? `${n}. ` : '- ', text: b.k === 'code' ? `\`${b.text}\`` : b.k === 'line' || b.k === 'head' ? b.text : '' });
    }
    n++;
    if (under.length) out.push(...blocksOf({ tag: 'div', attrs: {}, style: {}, text: '', of: under }, inside, help));
  }
  return out;
}

function tableBlocks(table: Part, at: Where, help: PageHelp): Block[] {
  const rows: Part[] = [];
  const gather = (p: Part) => p.of.forEach((x) => (x.tag === 'tr' ? rows.push(x) : /^(tbody|thead|tfoot)$/.test(x.tag) && gather(x)));
  gather(table);
  const cells = rows.map((r) => r.of.filter((c) => c.tag === 'td' || c.tag === 'th'));
  if (!cells.length) return [];
  const layout = 'cols' in table.attrs;
  const holds = cells.flat().some((c) => find(c, (p) => p.tag === 'table'));
  const wide = Math.max(...cells.map((r) => r.length));
  // The table that only holds a page's parts in place, one with another in it, and a box round some words: what is in
  // them, in the order it is read.
  if (layout || holds || (cells.length === 1 && wide === 1)) return cells.flat().flatMap((c) => {
    const inside = blocksOf(c, { ...at, x: 0 }, help);
    return inside.some((b) => b.k !== 'gap') ? [{ k: 'gap' } as Block, ...inside, { k: 'gap' } as Block] : [];
  });
  const text = (c: Part): string => {
    const shade = colourOf(c.style['background-color'] ?? c.style.background, 15);
    const words = blocksOf(c, { ...at, x: 0, cell: true }, help)
      .map((b) => (b.k === 'item' ? `${/^- \[/.test(b.mark) ? b.mark.slice(2) : b.mark === '- ' ? '• ' : b.mark}${b.text}` : b.k === 'gap' || b.k === 'rule' || b.k === 'table' ? '' : b.text))
      .join('<br>').replace(/\n/g, '<br>').replace(/^(<br>)+|(<br>)+$/g, '');
    return shade && words ? `<span style="background:${shade}">${words}</span>` : words;
  };
  const grid = cells.map((r) => r.map(text));
  while (grid.length && !grid[grid.length - 1].some(Boolean)) grid.pop();
  if (!grid.length) return [];
  const bold = /^\*\*((?:(?!\*\*).)+)\*\*$/;
  const headed = grid.length > 1 && (cells[0].some((c) => c.tag === 'th') || (grid[0].some(Boolean) && grid[0].every((c) => !c || bold.test(c))));
  if (headed) grid[0] = grid[0].map((c) => c.replace(bold, '$1'));
  return [{ k: 'table', rows: grid, headed }];
}
