// SPDX-License-Identifier: AGPL-3.0-or-later
// A page as numbered bits: every sentence, point, table and picture on it, so that an AI (or anybody) can say which of
// them belong together by their numbers. The words themselves are never copied out and back, so none can be lost. Pure.

import { boldLine } from './bold';
import { newId, piecesOf, type Page, type Part } from './page';

export interface Bit {
  n: number;
  /** The part it stands in; 'top' for what comes before the first heading. */
  part: string;
  kind: 'words' | 'item' | 'block';
  /** Its lines as they are written. */
  lines: string[];
  /** Bits of one written line share `line`; lines of one paragraph share `para`. */
  para: number;
  line: number;
}
export type BitsAs = 'words' | 'bullets' | 'tasks' | 'steps';
export interface Pile {
  title: string;
  take: number[];
  as?: BitsAs;
  /** What those bits said, so the same ones are found on a page somebody has written in since. */
  words?: string[];
}

const LISTED = /^(?:[-*+]|\d+[.)])\s+/;
const SHORT = /(?:^|[\s(\d])(?:a\.m|p\.m|mr|mrs|ms|dr|st|vs|no|nos|etc|approx|incl|e\.g|i\.e|eg|ie|cf|fig|p|pp|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|mon|tue|tues|wed|thu|thur|fri|sat|sun)\.$/i;
/** The sentences of a line however it is written: a full stop and a space end one, with a capital after it or not. */
export function saidIn(line: string): string[] {
  const out: string[] = [];
  for (const s of line.split(/(?<=[\p{L}\p{N})"'”’*\]][.!?]+["'”’)*]{0,2})\s+/u)) {
    const last = out[out.length - 1];
    if (last !== undefined && (SHORT.test(last) || /(?:^|\s)\p{L}\.$/u.test(last))) out[out.length - 1] = `${last} ${s}`;
    else if (s) out.push(s);
  }
  return out;
}

/** Every bit of a page, numbered from 1 in the order they are read. */
export function bitsOf(page: Page): Bit[] {
  const out: Bit[] = [];
  let para = 0;
  let line = 0;
  const each = (part: string, lines: readonly string[]): void => {
    // A smaller heading and what is under it stay together: one bit.
    const small = lines.findIndex((l, i) => /^ {0,3}#{1,6}\s/.test(l) && !lines.slice(0, i).some((x) => /^\s*(?:```|~~~)/.test(x)));
    const upTo = small < 0 ? lines : lines.slice(0, small);
    const add = (kind: Bit['kind'], own: string[]) => out.push({ n: out.length + 1, part, kind, lines: own, para, line: ++line });
    for (const p of piecesOf(upTo)) {
      const own = upTo.slice(p.from, p.to);
      para++;
      if (p.kind === 'words') {
        for (const l of own) {
          if (!l.trim()) para++;
          else {
            line++;
            for (const s of /^\s*<!--|^\s*\[\^/.test(l) || boldLine(l) !== null ? [l.trim()] : saidIn(l.trim())) out.push({ n: out.length + 1, part, kind: 'words', lines: [s], para, line });
          }
        }
      } else if (p.kind === 'bullets' || p.kind === 'tasks' || p.kind === 'steps') {
        const rows = own.filter((l) => l.trim());
        const edge = Math.min(...rows.filter((l) => LISTED.test(l.trim())).map((l) => l.search(/\S/)));
        let item: string[] = [];
        for (const l of rows) {
          if (item.length && LISTED.test(l.trim()) && l.search(/\S/) <= edge) add('item', item), (item = []);
          item.push(l);
        }
        if (item.length) add('item', item);
      } else add('block', own);
    }
    if (small >= 0) {
      const heads = lines.flatMap((l, i) => (i >= small && /^ {0,3}#{1,6}\s/.test(l) ? [i] : []));
      const rank = Math.min(...heads.map((i) => /^ {0,3}(#+)/.exec(lines[i])![1].length));
      const own = heads.filter((i) => /^ {0,3}(#+)/.exec(lines[i])![1].length === rank);
      const starts = own[0] === small ? own : [small, ...own];
      starts.forEach((i, k) => {
        para++;
        add('block', lines.slice(i, starts[k + 1] ?? lines.length).join('\n').trimEnd().split('\n'));
      });
    }
  };
  each('top', page.top);
  for (const p of page.parts) each(p.id, p.body);
  return out;
}

const plain = (b: Bit): string => b.lines.join(' ').replace(/\s+/g, ' ').trim();
/** The words of a pile, for finding it again. */
export const wordsOfPile = (bits: readonly Bit[], take: readonly number[]): string[] => take.flatMap((n) => bits.filter((b) => b.n === n).map(plain));

/** Bits written one after another: the way they stood when they stood together, or as a list. */
export function written(bits: readonly Bit[], as: BitsAs = 'words'): string[] {
  const out: string[] = [];
  let was: Bit | null = null;
  let count = 0;
  for (const b of bits) {
    if (as !== 'words' && b.kind !== 'block') {
      const [first, ...under] = b.lines;
      const m = /^\s*(?:[-*+]|\d+[.)])\s+(?:\[(.)\]\s+)?(.*)$/.exec(first);
      const mark = as === 'steps' ? `${++count}. ` : as === 'tasks' ? `- [${m?.[1] && m[1] !== ' ' ? 'x' : ' '}] ` : '- ';
      const done = as !== 'tasks' && m?.[1] && m[1] !== ' ' ? ' (done)' : '';
      if (was?.kind === 'block') out.push('');
      const lead = first.search(/\S/);
      out.push(`${mark}${(m?.[2] ?? first).trim()}${done}`, ...under.map((l) => (lead > 0 ? l.slice(Math.min(lead, l.search(/\S/))) : l)));
    } else if (was && b.kind === 'words' && was.kind === 'words' && b.line === was.line) out[out.length - 1] += ` ${b.lines[0]}`;
    else {
      if (was && !(was.para === b.para && was.kind === b.kind && b.kind !== 'block') && !(was.kind === 'item' && b.kind === 'item')) out.push('');
      out.push(...b.lines);
    }
    was = b;
  }
  return out;
}

const norm = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The page without some of its bits, found by what they say, and those bits as they were written. */
export function without(page: Page, words: readonly string[]): { page: Page; gone: string[] } {
  const bits = bitsOf(page);
  const out = new Set<Bit>();
  for (const w of words) {
    const b = bits.find((x) => !out.has(x) && plain(x) === w);
    if (b) out.add(b);
  }
  // A bold line over words that have all gone is the name of nothing.
  bits.forEach((b, i) => {
    if (b.kind !== 'words' || out.has(b) || boldLine(b.lines[0]) === null) return;
    const under = bits.slice(i + 1);
    const end = under.findIndex((x) => x.part !== b.part || (x.kind === 'words' && boldLine(x.lines[0]) !== null));
    const own = end < 0 ? under : under.slice(0, end);
    if (own.length && own.every((x) => out.has(x))) out.add(b);
  });
  const parts = new Set([...out].map((b) => b.part));
  const rest = (part: string, own: string[]): string[] => (parts.has(part) ? ['', ...written(bits.filter((b) => b.part === part && !out.has(b))), ''] : own);
  return {
    page: { ...page, top: rest('top', page.top), parts: page.parts.map((p) => ({ ...p, body: rest(p.id, p.body) })).filter((p) => !parts.has(p.id) || p.body.some((l) => l.trim())) },
    gone: written(bits.filter((b) => out.has(b))),
  };
}

/** The page with its bits put under headings. What nobody took stays where it was; a heading left with nothing under it
 *  goes, its name kept over its words when nothing else says it. Null when no pile holds anything. */
export function sorted(page: Page, piles: readonly Pile[], level: number): Page | null {
  const bits = bitsOf(page);
  const used = new Set<number>();
  const find = (p: Pile): Bit[] => {
    const seen = p.words
      ? p.words.flatMap((w) => bits.find((b) => !used.has(b.n) && plain(b) === w && used.add(b.n)) ?? [])
      : p.take.flatMap((n) => bits.find((b) => b.n === n && !used.has(n) && used.add(n)) ?? []);
    // Sentences of one line keep the order they were written in.
    return seen.map((b, i) => {
      const run = (d: number) => {
        let k = i;
        while (seen[k + d]?.line === b.line) k += d;
        return k;
      };
      const from = run(-1);
      return seen.slice(from, run(1) + 1).sort((x, y) => x.n - y.n)[i - from];
    });
  };
  const got = piles.map((p) => ({ title: p.title.replace(/^#+\s*/, '').trim(), as: p.as, own: find(p) })).filter((p) => p.title && p.own.length);
  if (!got.length) return null;
  // A line wholly in bold is the name of what is under it: it goes when its words have all gone to a heading, or with them.
  for (const [i, b] of bits.entries()) {
    const label = b.kind === 'words' && !used.has(b.n) ? boldLine(b.lines[0]) : null;
    const next = bits[i + 1];
    if (label === null || !next || !used.has(next.n) || next.part !== b.part) continue;
    used.add(b.n);
    const home = got.find((p) => p.own.includes(next))!;
    if (!norm(home.title).includes(norm(label))) home.own.splice(home.own.indexOf(next), 0, b);
  }
  const names = got.map((p) => norm(p.title));
  const ids = new Set<string>();
  const rest = (part: string, own: readonly string[]): string[] => {
    const mine = bits.filter((b) => b.part === part);
    if (!mine.some((b) => used.has(b.n))) return [...own];
    const left = written(mine.filter((b) => !used.has(b.n)));
    return left.length ? ['', ...left, ''] : [''];
  };
  const kept = page.parts.map((p): Part => ({ ...p, body: rest(p.id, p.body) }));
  const parts: Part[] = [];
  for (const p of got) {
    const at = kept.findIndex((k) => norm(k.title) === norm(p.title));
    const old = at < 0 ? null : kept.splice(at, 1)[0];
    const lines: string[] = [];
    // The name of a part that has gone, when it says something nothing else does ("Ana Reyes").
    let from = '';
    let run: Bit[] = [];
    const put = () => {
      if (run.length) lines.push(...(lines.length ? [''] : []), ...written(run, p.as));
      run = [];
    };
    for (const b of p.own) {
      const home = page.parts.find((x) => x.id === b.part);
      if (b.part !== from) {
        const gone = home && bits.find((x) => x.part === home.id) === b && !kept.some((k) => k.id === home.id && k.body.some((l) => l.trim())) && home.title !== old?.title && !names.some((n) => n.includes(norm(home.title)) || norm(home.title).includes(n));
        if (gone) {
          put();
          lines.push(...(lines.length ? [''] : []), `${'#'.repeat(Math.min(6, level + 1))} ${home.title}`);
        }
        from = b.part;
      }
      run.push(b);
    }
    put();
    const own = old?.body.some((l) => l.trim()) ? [...old.body.join('\n').trimEnd().split('\n'), '', ...lines, ''] : ['', ...lines, ''];
    const id = old?.id ?? newId(p.title, [...ids, ...page.parts.map((x) => x.id)]);
    ids.add(id);
    parts.push({ id, title: old?.title ?? p.title, level: old?.level ?? level, body: own });
  }
  const touched = new Set(bits.filter((b) => used.has(b.n)).map((b) => b.part));
  const left = kept.filter((k) => !touched.has(k.id) || k.body.some((l) => l.trim()));
  const top = touched.has('top') ? rest('top', page.top) : page.top;
  return { ...page, top, parts: [...parts, ...left] };
}
