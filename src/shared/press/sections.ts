// SPDX-License-Identifier: AGPL-3.0-or-later
// A note with no headings given some for the page it is made into. Each paragraph (a long one by its sentences), list,
// table and drawing has a number; a section names the numbers under it. The note itself is not touched. Pure.

import { saidIn } from '../mould/bits';
import { roleOf, wordsOf, type Block, type Item, type Part, type Story } from './story';

export interface Section {
  title: string;
  take: number[];
  as?: 'steps' | 'bullets';
  /** Shown in the note's own words, though cleaner ones were written for it. */
  own?: boolean;
  /** How each began, so that a note written in since still finds them. */
  words: string[];
}
interface Unit {
  n: number;
  block: Block;
  /** Sentences of one paragraph share its number. */
  of: number;
}

const wordsIn = (b: Block): string => (b.k === 'text' || b.k === 'head' ? wordsOf(b.runs) : b.k === 'list' ? b.items.map((i) => wordsOf(i.runs)).join(' ') : b.k === 'table' ? b.head.map(wordsOf).join(' ') : b.k === 'code' ? b.text : b.k === 'figure' ? (b.spec.title ?? '') || (b.table?.head.map(wordsOf).join(' ') ?? b.spec.kind) : b.k === 'quote' || b.k === 'callout' ? b.paras.map(wordsOf).join(' ') : b.k);
const key = (b: Block): string => `${b.k}:${wordsIn(b).replace(/\s+/g, ' ').trim().slice(0, 60)}`;

/** Whether a story wants sections: one part, or none with a name, and more in it than a page takes in at a look. */
export const lumped = (s: Story): boolean => s.parts.filter((p) => p.title).length < 2 && unitsOf(s).length > 3;

export function unitsOf(s: Story): Unit[] {
  const out: Unit[] = [];
  let of = 0;
  for (const p of s.parts)
    for (const block of p.blocks) {
      of++;
      const bare = block.k === 'text' && block.runs.every((r) => Object.keys(r).filter((k) => k !== 't' && r[k as keyof typeof r]).length === 0);
      const own = bare ? saidIn(wordsOf(block.runs)) : [];
      if (own.length > 1) for (const t of own) out.push({ n: out.length + 1, block: { k: 'text', runs: [{ t }] }, of });
      else out.push({ n: out.length + 1, block, of });
    }
  return out;
}

/** The story with its sections; what no section names comes last, under a heading that says so. The same story when there are none. */
export function sectioned(s: Story, sections: readonly Section[] | undefined): Story {
  if (!sections?.length) return s;
  const units = unitsOf(s);
  const used = new Set<Unit>();
  const put = (own: Unit[], as?: Section['as']): Block[] => {
    const out: Block[] = [];
    let was: Unit | null = null;
    for (const u of own) {
      const last = out[out.length - 1];
      if (as && u.block.k === 'text') {
        const item = (n: number): Item => ({ runs: (u.block as Extract<Block, { k: 'text' }>).runs, deep: 0, ...(as === 'steps' ? { n: `${n}.` } : {}) });
        if (last?.k === 'list' && was?.block.k === 'text') last.items.push(item(last.items.length + 1));
        else out.push({ k: 'list', items: [item(1)] });
      } else if (last?.k === 'text' && u.block.k === 'text' && was?.of === u.of && was.n + 1 === u.n) out[out.length - 1] = { k: 'text', runs: [{ t: `${wordsOf(last.runs)} ${wordsOf(u.block.runs)}` }] };
      else out.push(u.block);
      was = u;
    }
    return out;
  };
  const ids = new Set<string>();
  const parts = sections.flatMap((x): Part[] => {
    const own = x.words.flatMap((w) => units.find((u) => !used.has(u) && key(u.block) === w && used.add(u)) ?? []);
    if (!own.length) return [];
    const base = `s-${x.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'part'}`;
    let id = base;
    for (let n = 2; ids.has(id); n++) id = `${base}-${n}`;
    ids.add(id);
    return [{ id, title: x.title, role: roleOf(x.title), blocks: put(own, x.as) }];
  });
  if (!parts.length) return s;
  // A name with nothing left under it, or a word or two by themselves ("check."), is not worth a heading.
  const over = units.filter((u) => !used.has(u));
  const left = put(over.filter((u, i) => (u.block.k === 'head' ? !!over[i + 1] && over[i + 1].n === u.n + 1 && over[i + 1].block.k !== 'head' : u.block.k !== 'text' || wordsIn(u.block).split(/\s+/).length > 3 || /\d/.test(wordsIn(u.block)))));
  return { ...s, parts: [...parts, ...(left.length ? [{ id: 'left', title: 'Also in the note', role: 'plain' as const, blocks: left }] : [])] };
}

/** Sections as they are kept, from the numbers somebody named. */
export function sectionsFrom(s: Story, raw: readonly { title: string; take: number[]; as?: Section['as'] }[]): Section[] {
  const units = unitsOf(s);
  const used = new Set<number>();
  return raw.flatMap((x) => {
    const take = x.take.filter((n) => n >= 1 && n <= units.length && !used.has(n) && used.add(n));
    return x.title && take.length ? [{ title: x.title, take, ...(x.as ? { as: x.as } : {}), words: take.map((n) => key(units[n - 1].block)) }] : [];
  });
}
/** A section's words written cleanly (its points), in place of the jottings they were made from. What isn't words stays. */
export function cleaned(blocks: readonly Block[], points: readonly string[], as?: Section['as']): Block[] {
  // A table or a drawing with no words beside it says it all: the same again as a list is one too many.
  if (!blocks.some((b) => b.k === 'text' || b.k === 'list')) return [...blocks];
  const said: Block[] = as ? [{ k: 'list', items: points.map((t, i) => ({ runs: [{ t }], deep: 0, ...(as === 'steps' ? { n: `${i + 1}.` } : {}) })) }] : points.map((t) => ({ k: 'text', runs: [{ t }] }));
  return [...said, ...blocks.filter((b) => !['text', 'list', 'head'].includes(b.k))];
}
export const unitWords = (u: Unit): string => wordsIn(u.block);
