// SPDX-License-Identifier: AGPL-3.0-or-later
// A page as the parts it is made of: what stands at its top, then each heading of the first rank with everything under it.
// Read and written back it is the same page, to the letter. Pure.

export type PieceKind = 'words' | 'bullets' | 'tasks' | 'steps' | 'table' | 'drawing' | 'code' | 'box' | 'columns' | 'picture';
/** A run of a part's lines that are one thing. */
export interface Piece {
  kind: PieceKind;
  from: number;
  /** The line after it. */
  to: number;
}

export interface Part {
  /** Lasts as long as the page is held, whatever the part comes to be called. */
  id: string;
  title: string;
  level: number;
  /** Its lines after the heading. */
  body: string[];
  /** The part it was written straight under, with no line between. */
  tight?: string;
}

export interface Page {
  /** The properties, fences and all. */
  front: string[];
  /** The page's own name, when it is written as its one first-rank heading. */
  name: string | null;
  /** What stands before the first part. */
  top: string[];
  parts: Part[];
  /** How its lines end, and whether the last one does. */
  end: '\n' | '\r\n';
  shut: boolean;
}

const HEADING = /^ {0,3}(#{1,6})[ \t]+(.*?)[ \t]*#*[ \t]*$/;
const FENCE = /^\s*(?:>\s?)*(`{3,}|~{3,})/;

/** Which lines are inside a code block, a hidden comment, columns or a box: a hash there is no heading. */
export function insideOf(lines: readonly string[]): boolean[] {
  const out: boolean[] = [];
  let fence = '';
  let hidden = false;
  let columns = false;
  for (const line of lines) {
    const mark = FENCE.exec(line)?.[1];
    if (fence) {
      out.push(true);
      if (mark && mark[0] === fence[0] && mark.length >= fence.length && !line.trim().slice(mark.length).trim()) fence = '';
      continue;
    }
    if (hidden) {
      out.push(true);
      if (line.includes('-->')) hidden = false;
      continue;
    }
    if (mark && !/^\s*>/.test(line)) {
      fence = mark;
      out.push(true);
      continue;
    }
    if (/^\s*<!--\s*columns/i.test(line)) columns = true;
    out.push(columns);
    if (/^\s*<!--\s*end\s+columns/i.test(line)) columns = false;
    else if (/^\s*<!--/.test(line) && !line.includes('-->')) hidden = true;
  }
  return out;
}

const slug = (s: string): string => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'part';
/** A name no other part has. */
export function newId(title: string, taken: Iterable<string>): string {
  const all = new Set(taken);
  const base = slug(title);
  for (let n = 1; ; n++) {
    const id = n === 1 ? base : `${base}-${n}`;
    if (id !== 'top' && !all.has(id)) return id;
  }
}

export function readPage(text: string): Page {
  const end = text.includes('\r\n') ? '\r\n' : '\n';
  const shut = /\n$/.test(text);
  const lines = text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
  let at = 0;
  if (lines[0]?.trim() === '---') {
    const close = lines.findIndex((l, i) => i > 0 && /^(?:---|\.\.\.)\s*$/.test(l));
    if (close > 0) at = close + 1;
  }
  const front = lines.slice(0, at);
  const rest = lines.slice(at);
  const inside = insideOf(rest);
  const heads = rest.flatMap((l, i) => {
    const m = inside[i] ? null : HEADING.exec(l);
    return m ? [{ i, level: m[1].length, title: m[2] }] : [];
  });
  let name: string | null = null;
  const first = heads[0];
  if (first?.level === 1 && heads.filter((h) => h.level === 1).length === 1) {
    // Only when nothing but the page's own beginning stands over it.
    if (rest.slice(0, first.i).every((l) => !l.trim())) {
      name = rest[first.i];
      heads.shift();
    }
  }
  const rank = Math.min(...heads.map((h) => h.level));
  const own = heads.filter((h) => h.level === rank);
  const from = name === null ? 0 : first!.i + 1;
  const lead = name === null ? [] : rest.slice(0, first!.i);
  const ids: string[] = [];
  const parts = own.map((h, k): Part => {
    const id = newId(h.title, ids);
    ids.push(id);
    const tight = h.i > 0 && rest[h.i - 1].trim() ? { tight: ids[k - 1] ?? 'top' } : {};
    return { id, title: h.title, level: h.level, body: rest.slice(h.i + 1, own[k + 1]?.i ?? rest.length), ...tight };
  });
  return { front: [...front, ...lead], name, top: rest.slice(from, own[0]?.i ?? rest.length), parts, end, shut };
}

const trimmed = (lines: readonly string[]): string[] => {
  const out = [...lines];
  while (out.length && !out[out.length - 1].trim()) out.pop();
  return out;
};
/** A part as it is written. */
export const partLines = (p: Part): string[] => [`${'#'.repeat(p.level)} ${p.title}`, ...p.body];

export function writePage(p: Page): string {
  const out: string[] = [...p.front];
  const put = (lines: readonly string[], apart: boolean): void => {
    if (!lines.length) return;
    if (apart && out.length && out[out.length - 1].trim() && (out.length > p.front.length || !p.front.length)) out.push('');
    out.push(...lines);
  };
  if (p.name !== null) put([p.name], false);
  put(p.top, false);
  p.parts.forEach((part, i) => put(partLines(part), part.tight !== (p.parts[i - 1]?.id ?? 'top')));
  // The page ends the way it did: a part moved to the end brings no empty lines of its own there.
  return `${(p.shut ? trimmed(out) : out).join(p.end)}${p.shut ? p.end : ''}`;
}

const LIST = /^\s*(?:[-*+]|\d+[.)])\s+/;
/** What a part is made of. */
export function piecesOf(lines: readonly string[]): Piece[] {
  const out: Piece[] = [];
  let i = 0;
  const push = (kind: PieceKind, to: number) => {
    const last = out[out.length - 1];
    // Two paragraphs are one run of words; two lists with a blank line between are one list.
    if (last && last.kind === kind && ['words', 'bullets', 'tasks', 'steps'].includes(kind)) last.to = to;
    else out.push({ kind, from: i, to });
    i = to;
  };
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    const mark = FENCE.exec(line)?.[1];
    if (mark && !/^\s*>/.test(line)) {
      let k = i + 1;
      while (k < lines.length && !(lines[k].trim().startsWith(mark) && !lines[k].trim().slice(mark.length).replace(/[`~]/g, '').trim())) k++;
      push(/^\s*[`~]+\s*(?:figure|mermaid|chart|graph)\b/i.test(line) ? 'drawing' : 'code', Math.min(lines.length, k + 1));
    } else if (/^\s*<!--\s*columns/i.test(line)) {
      let k = i + 1;
      while (k < lines.length && !/^\s*<!--\s*end\s+columns/i.test(lines[k])) k++;
      push('columns', Math.min(lines.length, k + 1));
    } else if (/^\s*>/.test(line)) {
      let k = i + 1;
      while (k < lines.length && /^\s*>/.test(lines[k])) k++;
      push('box', k);
    } else if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|?\s*:?-+:?\s*(?:\||$)/.test(lines[i + 1] ?? '')) {
      let k = i + 1;
      while (k < lines.length && /^\s*\|/.test(lines[k])) k++;
      push('table', k);
    } else if (LIST.test(line)) {
      let k = i + 1;
      while (k < lines.length && (LIST.test(lines[k]) || (/^\s{2,}\S/.test(lines[k]) && lines[k - 1].trim()))) k++;
      const items = lines.slice(i, k).filter((l) => LIST.test(l) && !/^\s{2,}/.test(l));
      push(items.some((l) => /^\s*[-*+]\s+\[.\]\s/.test(l)) ? 'tasks' : items.length > 0 && items.every((l) => /^\s*\d/.test(l)) ? 'steps' : 'bullets', k);
    } else if (/^\s*!\[/.test(line)) push('picture', i + 1);
    else {
      let k = i + 1;
      while (k < lines.length && lines[k].trim() && !LIST.test(lines[k]) && !/^\s*(?:>|\||!\[|```|~~~|<!--\s*columns)/.test(lines[k])) k++;
      push('words', k);
    }
  }
  return out;
}

const LISTED = new Set<PieceKind>(['tasks', 'bullets', 'steps']);
const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
export const wordsIn = (lines: readonly string[]): number => (lines.join('\n').replace(/^\s*(?:`{3,}|~{3,}).*$/gm, '').match(/[\p{L}\p{N}][\p{L}\p{N}'’.,-]*/gu) ?? []).length;
/** What is in it, in a few words: "table of 6 rows, 3 of 5 done". */
export function holds(lines: readonly string[]): string {
  const said: string[] = [];
  for (const p of piecesOf(lines)) {
    const own = lines.slice(p.from, p.to);
    const items = own.filter((l) => LIST.test(l) && !/^\s{2,}/.test(l) && /[\p{L}\p{N}]/u.test(l.replace(LIST, '').replace(/^\[.\]/, '')));
    const rows = own.filter((l) => /^\s*\|/.test(l)).slice(2).filter((l) => /[\p{L}\p{N}]/u.test(l)).length;
    if (p.kind !== 'table' && LISTED.has(p.kind) && !items.length) continue;
    if (p.kind === 'tasks') said.push(`${items.filter((l) => /\[[xX]\]/.test(l)).length} of ${items.length} done`);
    else if (p.kind === 'table') said.push(rows ? `table of ${count(rows, 'row')}` : 'table to fill in');
    else if (p.kind === 'bullets') said.push(`list of ${items.length}`);
    else if (p.kind === 'steps') said.push(count(items.length, 'step'));
    else if (p.kind === 'drawing') said.push('drawing');
    else if (p.kind === 'picture') said.push('picture');
  }
  const words = wordsIn(lines);
  if (!said.length) return words ? count(words, 'word') : 'nothing yet';
  return [...new Set(said)].slice(0, 3).join(', ');
}

const words = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
/** A page that came from another process, or null when it isn't one. */
export function asPage(v: unknown): Page | null {
  const p = v as Partial<Page> | null;
  if (!p || typeof p !== 'object' || !Array.isArray(p.parts)) return null;
  const parts = p.parts.flatMap((x: Partial<Part> | null) => (x && typeof x.id === 'string' && typeof x.title === 'string' ? [{ id: x.id, title: x.title, level: Math.min(6, Math.max(1, Number(x.level) || 2)), body: words(x.body) }] : []));
  return { front: words(p.front), name: typeof p.name === 'string' ? p.name : null, top: words(p.top), parts, end: p.end === '\r\n' ? '\r\n' : '\n', shut: p.shut !== false };
}
