// SPDX-License-Identifier: AGPL-3.0-or-later
// One part's words in another shape: a list as a table, a table as things to do, notes as steps. What it says stays; only
// the marks around it change. Pure.

import { bare, figureBlock, figureKind, gridAt, isFigureKind, shownAs, waysToShow, type FigureKind } from '../figure';
import { insideOf, piecesOf, wordsIn, type Piece } from './page';

export type Shape = 'bullets' | 'tasks' | 'steps' | 'table' | 'box' | 'columns' | 'words' | `drawing:${FigureKind}`;
export interface Turn {
  to: Shape;
  name: string;
}

const NAMES: Record<Exclude<Shape, `drawing:${string}`>, string> = { bullets: 'A list', tasks: 'Things to do', steps: 'Steps in order', table: 'A table', box: 'A box that stands out', columns: 'Two columns', words: 'Plain sentences' };
export const shapeName = (s: Shape): string => (s.startsWith('drawing:') ? figureKind(s.slice(8) as FigureKind).name : NAMES[s as keyof typeof NAMES]);

const ITEM = /^(\s*)(?:[-*+]|\d+[.)])\s+(?:\[(.)\]\s+)?(.*)$/;
interface Item {
  deep: number;
  done: boolean | null;
  text: string;
  /** Lines under it that are its own: deeper items and words that carry on. */
  under: string[];
}
function itemsOf(lines: readonly string[]): Item[] {
  const out: Item[] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    const m = ITEM.exec(line);
    if (m && m[1].length < 2) out.push({ deep: 0, done: m[2] === undefined ? null : /[xX]/.test(m[2]), text: m[3], under: [] });
    else out[out.length - 1]?.under.push(line);
  }
  return out;
}
const esc = (s: string): string => s.replace(/(?<!\\)\|/g, '\\|').replace(/\n/g, '<br>');
const line = (cells: readonly string[]): string => `| ${cells.map((c) => esc(c) || ' ').join(' | ')} |`;
const tableOf = (head: readonly string[], rows: readonly (readonly string[])[]): string[] => [line(head), line(head.map(() => '---')), ...rows.map((r) => line(head.map((_, i) => r[i] ?? '')))];

/** What a thing to do says, who has it and when it is due, as this app writes them. */
function taskBits(text: string): { what: string; who: string; due: string } {
  const bits = text.split(/\s+—\s+/);
  let [due, who] = ['', ''];
  const what = [bits[0]];
  for (const b of bits.slice(1)) {
    if (!due && /^due\s/i.test(b)) due = b.replace(/^due\s+/i, '');
    else if (!who && !due && b.length < 48 && !/\d{3}|[.!?]$/.test(b)) who = b;
    else what.push(b);
  }
  const on = /\s*📅\s*(\d{4}-\d{2}-\d{2})/u.exec(what.join(' — '));
  if (on && !due) return { what: what.join(' — ').replace(on[0], '').trim(), who, due: on[1] };
  return { what: what.join(' — '), who, due };
}

const beneath = (i: Item): string => i.under.map((l) => l.trim().replace(/^(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?/, '')).join('<br>');
const SPLIT = /^(\*\*[^*]+\*\*|[^:—–]{1,70}?)(?::|\s+[—–])\s+(.+)$/;

function listToTable(items: readonly Item[]): string[] {
  if (items.some((i) => i.done !== null)) {
    const rows = items.map((i) => ({ ...taskBits(i.text), done: i.done, more: beneath(i) }));
    const cols: [string, (r: (typeof rows)[number]) => string][] = [['What', (r) => r.what], ['Who', (r) => r.who], ['Due', (r) => r.due], ['Done', (r) => (r.done ? 'Yes' : '')], ['Notes', (r) => r.more]];
    const kept = cols.filter(([name, of], i) => i === 0 || name === 'Done' ? i === 0 || rows.some((r) => r.done) : rows.some((r) => of(r)));
    return tableOf(kept.map(([n]) => n), rows.map((r) => kept.map(([, of]) => of(r))));
  }
  const cut = items.map((i) => SPLIT.exec(i.text));
  if (cut.filter(Boolean).length < Math.max(1, items.length * 0.6)) {
    const more = items.some((i) => i.under.length);
    return tableOf(['What', ...(more ? ['Notes'] : [])], items.map((i) => [i.text, ...(more ? [beneath(i)] : [])]));
  }
  // Written by this app from a table: "**Orchard Lane**: Hours lost 62; Cost $40" has its columns' names in it.
  const segs = cut.map((m) => m?.[2].split(/;\s+/) ?? []);
  const wide = Math.max(...segs.map((s) => s.length));
  const names = Array.from({ length: wide }, (_, c) => {
    const said = segs.map((s) => s[c]).filter((s): s is string => !!s);
    if (said.length < 2) return '';
    const words = said.map((s) => s.split(' '));
    let n = 0;
    while (words.every((w) => w.length > n + 1 && w[n] === words[0][n])) n++;
    return words[0].slice(0, n).join(' ');
  });
  const deep = items.some((i) => i.under.length);
  const first = (i: number) => (cut[i]?.[1] ?? items[i].text).replace(/^\*\*(.+)\*\*$/, '$1');
  if (wide && names.every(Boolean)) return tableOf(['What', ...names, ...(deep ? ['Notes'] : [])], items.map((it, i) => [first(i), ...names.map((n, c) => (segs[i][c] ?? '').slice(n.length).trim()), ...(deep ? [beneath(it)] : [])]));
  return tableOf(['What', 'Notes'], items.map((it, i) => [first(i), [cut[i]?.[2] ?? '', beneath(it)].filter(Boolean).join('<br>')]));
}

const col = (head: readonly string[], re: RegExp): number => head.findIndex((h) => re.test(h.trim()));
function tableItems(source: string[], as: 'bullets' | 'tasks' | 'steps'): string[] {
  const at = source.findIndex((_, i) => gridAt(source, i));
  if (at < 0) return source;
  const { head, rows } = gridAt(source, at)!.grid;
  const cell = (r: string[], i: number) => (r[i] ?? '').replace(/\\\|/g, '|').replace(/<br\s*\/?>/gi, '; ').trim();
  if (as === 'tasks') {
    const [who, due, done] = [col(head, /^(who|owner|lead|assignee|person|by)$/i), col(head, /^(due|due date|by when|when|date|deadline)$/i), col(head, /^(done|status|state|complete)$/i)];
    const taken = [who, due, done].filter((i) => i > 0);
    const what = head.findIndex((_, i) => !taken.includes(i) && !/^#|^no\.?$/i.test(head[i].trim()));
    return rows.map((r) => {
      const state = done >= 0 ? cell(r, done) : '';
      const over = /^(yes|done|x|✓|complete[d]?|closed|finished)$/i.test(state);
      const more = head.flatMap((h, i) => (i === what || i === who || i === due || (i === done && (over || !state)) || !cell(r, i) ? [] : [`${h.trim()} ${cell(r, i)}`]));
      return `- [${over ? 'x' : ' '}] ${[`${cell(r, what)}${more.length ? ` (${more.join('; ')})` : ''}`, who >= 0 ? cell(r, who) : '', due >= 0 && cell(r, due) ? `due ${cell(r, due)}` : ''].filter(Boolean).join(' — ')}`;
    });
  }
  return rows.map((r, n) => {
    const more = head.slice(1).flatMap((h, i) => (cell(r, i + 1) ? [`${h.trim()} ${cell(r, i + 1)}`] : []));
    return `${as === 'steps' ? `${n + 1}.` : '-'} ${more.length ? `**${cell(r, 0)}**: ${more.join('; ')}` : cell(r, 0)}`;
  });
}

/** The page's lines cut into paragraphs of plain words and everything else, in order; put together again they are the same. */
export function paragraphsOf(lines: readonly string[]): { plain: boolean; own: string[] }[] {
  const out: { plain: boolean; own: string[] }[] = [];
  const inside = insideOf(lines);
  let plain = false;
  lines.forEach((l, i) => {
    const is = !inside[i] && !!l.trim() && !/^\s*(?:[-*+]\s|\d+[.)]\s|>|\||#{1,6}\s|!\[|<!--|```|~~~|\s{4})/.test(l);
    if (is && plain) out[out.length - 1].own.push(l);
    else out.push({ plain: is, own: [l] });
    plain = is;
  });
  return out;
}
/** One paragraph too long to take in at a look. */
export const isLong = (p: { plain: boolean; own: string[] }): boolean => p.plain && wordsIn(p.own) > 110 && sentences(p.own.join(' ')).length > 5;
export const sentences = (words: string): string[] => words.replace(/\s*\n\s*/g, ' ').split(/(?<=[.!?])\s+(?=[\p{Lu}\p{N}“"'*[])/u).map((s) => s.trim()).filter(Boolean);

function toItems(piece: Piece, own: string[], as: 'bullets' | 'tasks' | 'steps'): string[] | null {
  if (piece.kind === 'table') return tableItems(own, as);
  if (piece.kind === 'drawing') {
    const table = bare(own.slice(1, -1).join('\n'), own[0].replace(/^\s*[`~]+\s*figure\s*/i, ''));
    return table ? tableItems(table.split('\n').filter((l) => /^\s*\|/.test(l)), as) : null;
  }
  const list: Item[] = piece.kind === 'words' ? own.join('\n').split(/\n\s*\n/).flatMap(sentences).map((text) => ({ deep: 0, done: null, text, under: [] })) : itemsOf(own);
  let n = 0;
  return list.flatMap((i) => {
    n++;
    const mark = as === 'steps' ? `${n}. ` : as === 'tasks' ? `- [${i.done ? 'x' : ' '}] ` : '- ';
    // A list can't be ticked, so what was done says so.
    const text = as !== 'tasks' && i.done ? `${i.text} (done)` : as === 'tasks' && i.done === null && /\s\(done\)$/.test(i.text) ? i.text.replace(/\s\(done\)$/, '') : i.text;
    const over = as === 'tasks' && i.done === null && text !== i.text;
    return [`${over ? '- [x] ' : mark}${text}`, ...i.under];
  });
}

const infoOf = (fence: string): string => fence.replace(/^\s*[`~]+\s*figure\s*/i, '').trim();
const LISTY = new Set(['bullets', 'tasks', 'steps', 'table', 'drawing', 'words']);

/** The shapes a part's words can take, the drawings among them. */
export function turnsOf(lines: readonly string[]): Turn[] {
  const pieces = piecesOf(lines);
  const main = pieces.filter((p) => LISTY.has(p.kind));
  if (!main.length) return [];
  const kinds = new Set(main.map((p) => p.kind));
  const out: Shape[] = [];
  const solid = main.some((p) => p.kind !== 'words');
  const count = solid ? 2 : sentences(lines.slice(main[0].from, main[0].to).join(' ')).length;
  for (const to of ['bullets', 'tasks', 'steps'] as const) if ((!kinds.has(to) || kinds.size > (kinds.has('words') ? 2 : 1)) && count > 1) out.push(to);
  if (kinds.has('drawing') || [...kinds].some((k) => k === 'bullets' || k === 'tasks' || k === 'steps')) out.push('table');
  if (kinds.has('bullets') || kinds.has('steps')) out.push('words');
  for (const p of main) {
    const own = lines.slice(p.from, p.to);
    if (p.kind === 'table') out.push(...waysToShow(own.join('\n')).map((k): Shape => `drawing:${k}`));
    else if (p.kind === 'drawing' && /^\s*[`~]+\s*figure/i.test(own[0])) out.push(...waysToShow(own.slice(1, -1).join('\n'), infoOf(own[0])).slice(1).map((k): Shape => `drawing:${k}`));
    else if (p.kind === 'bullets' || p.kind === 'tasks' || p.kind === 'steps') out.push(...waysToShow(listToTable(itemsOf(own)).join('\n')).map((k): Shape => `drawing:${k}`));
  }
  if (turn(lines, 'columns')) out.push('columns');
  if (!kinds.has('drawing')) out.push('box');
  return [...new Set(out)].map((to) => ({ to, name: shapeName(to) }));
}

/** The same words in that shape; null when they can't take it. */
export function turn(lines: readonly string[], to: Shape): string[] | null {
  const pieces = piecesOf(lines);
  if (!pieces.length) return null;
  if (to === 'box') return ['', '> [!note]', ...lines.join('\n').trim().split('\n').map((l) => (l ? `> ${l}` : '>')), ''];
  if (to === 'columns') {
    // Down the middle of what it holds: between two pieces, or half way through the one there is.
    const blocks: string[][] = pieces.length > 1 ? pieces.map((p, i) => lines.slice(p.from, pieces[i + 1]?.from ?? lines.length)) : itemsOf(lines).length > 1 ? itemsOf(lines).map((_, i, all) => {
      const starts = lines.flatMap((l, k) => (ITEM.exec(l) && ITEM.exec(l)![1].length < 2 ? [k] : []));
      return lines.slice(starts[i], starts[i + 1] ?? (i === all.length - 1 ? pieces[0].to : undefined));
    }) : [];
    if (blocks.length < 2 || pieces.some((p) => p.kind === 'columns')) return null;
    const half = Math.ceil(blocks.length / 2);
    const side = (b: string[][]) => b.flat().join('\n').trim().split('\n');
    return ['', '<!-- columns:2 -->', '', ...side(blocks.slice(0, half)), '', '<!-- column -->', '', ...side(blocks.slice(half)), '', '<!-- end columns -->', ''];
  }
  const out: string[] = [];
  let at = 0;
  let turned = false;
  const listed = pieces.some((p) => LISTY.has(p.kind) && p.kind !== 'words');
  for (const p of pieces) {
    out.push(...lines.slice(at, p.from));
    const own = lines.slice(p.from, p.to);
    at = p.to;
    const made = ((): string[] | null => {
      // A list with only some of it to tick is not yet a list of things to do.
      if (!LISTY.has(p.kind) || (p.kind === to && !(to === 'tasks' && itemsOf(own).some((i) => i.done === null)))) return null;
      if (p.kind === 'words' && listed) return null;
      if (to === 'bullets' || to === 'tasks' || to === 'steps') return toItems(p, own, to);
      if (to === 'words') return p.kind === 'bullets' || p.kind === 'steps' ? [itemsOf(own).map((i) => [i.text, ...i.under.map((u) => u.trim().replace(/^(?:[-*+]|\d+[.)])\s+/, ''))].map((t) => (/[.!?:]$/.test(t) ? t : `${t}.`)).join(' ')).join(' ')] : null;
      if (to === 'table') {
        if (p.kind === 'drawing') return bare(own.slice(1, -1).join('\n'), infoOf(own[0]))?.split('\n') ?? null;
        return p.kind === 'table' || p.kind === 'words' ? null : listToTable(itemsOf(own));
      }
      const kind = to.slice(8);
      if (!isFigureKind(kind)) return null;
      if (p.kind === 'drawing') return /^\s*[`~]+\s*figure/i.test(own[0]) ? shownAs(own.slice(1, -1).join('\n'), infoOf(own[0]), kind)?.split('\n') ?? null : null;
      const table = p.kind === 'table' ? own : p.kind === 'words' ? null : listToTable(itemsOf(own));
      return table && waysToShow(table.join('\n')).includes(kind) ? figureBlock(kind, table.join('\n')).split('\n') : null;
    })();
    if (made) turned = true;
    out.push(...(made ?? own));
  }
  out.push(...lines.slice(at));
  return turned ? out : null;
}
