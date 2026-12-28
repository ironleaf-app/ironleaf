// SPDX-License-Identifier: AGPL-3.0-or-later
// What an AI is asked about a design, and what is taken from its answer. It is asked for choices and for words, never for
// a page: which kind, which style, what comes first, a headline that says the point, what each figure shows. Every number
// it writes has to be one of the note's own or the words are left out, and anything it gets wrong is left as it was, so an
// answer can only make a design better. Pure.

import { figureKind, isFigureKind } from '../figure/spec';
import { writeFigure } from '../figure/text';
import { KINDS, kindOf } from './kinds';
import type { Recipe } from './made';
import { figureId, partWords } from './plan';
import { sayFigure } from './say';
import { STYLES } from './styles';
import { wordsOf, type Story, type TableBlock } from './story';

const tableText = (t: TableBlock): string => {
  const row = (c: TableBlock['head']) => `| ${c.map((x) => wordsOf(x).replace(/\|/g, '/').replace(/\s+/g, ' ')).join(' | ')} |`;
  return [row(t.head), `|${t.head.map(() => '---').join('|')}|`, ...t.rows.slice(0, 40).map(row), ...(t.rows.length > 40 ? [`(${t.rows.length - 40} more rows)`] : [])].join('\n');
};

/** The note as the AI reads it: each part and each figure with the id it is spoken of by. */
export function outlineOf(story: Story): string {
  const out = [`Title: ${story.title}`, story.dek ? `Opens with: ${story.dek}` : '', ...story.sub, story.numbers.length ? `Key numbers: ${story.numbers.map((n) => `${n.label} ${n.value}${n.note ? ` (${n.note})` : ''}`).join('; ')}` : '', ...story.people.map((p) => `${p.label}: ${p.names.join(', ')}`)].filter(Boolean);
  for (const p of story.parts) {
    out.push('', `[part ${p.id}] ${p.title || '(before the first heading)'}`);
    let n = 0;
    for (const b of p.blocks) {
      if (b.k === 'figure') {
        const id = figureId(p.id, ++n);
        out.push(`[figure ${id}] now ${b.spec.kind}${b.also.length ? `, could be ${b.also.join(', ')}` : ''}. It says: ${b.spec.title || sayFigure(b.spec, p.title) || 'nothing yet'}`, b.table ? tableText(b.table) : writeFigure(b.spec));
      } else if (b.k === 'table') out.push(tableText(b));
      else out.push(partWords({ ...p, blocks: [b] }));
    }
  }
  return out.join('\n').slice(0, 90_000);
}

export const pressSystem = (): string => `You are the editor of a design studio. Somebody has a note, and wants it made into something to hand over. The pages are laid out by software that never makes a mistake; you decide what they say and in what order. Think like the best consulting partner, magazine editor and technical writer in one: the reader should get the point from the title, the headings and the captions alone.

You answer with one JSON object and nothing else. Leave out anything you would not change. The fields:
- "kind": one of ${KINDS.map((k) => k.id).join(', ')}
- "style": one of ${STYLES.map((s) => s.id).join(', ')}
- "title": the title, in at most 9 words. A claim when the note has one ("Two branches cause most of the lost hours"), else what it is about.
- "dek": one or two sentences under the title, at most 34 words: what this is and what the reader should take from it.
- "short": the short version, 2 to 4 sentences of at most 26 words each. The answer first, then why, then what is needed.
- "order": part ids, in the order they should come. Decisions and asks near the front, detail later.
- "hide": part ids that this reader does not need (a log, links, housekeeping). Few or none.
- "heads": {part id: new heading}. For slides, a sentence of at most 14 words that says the slide's point. For anything else, keep a plain heading unless it is vague.
- "says": {figure id: caption}. What the figure proves, at most 15 words, with its number. Never "Chart of" or "Overview of".
- "shown": {figure id: another kind it could be}, only when that shows the point better. "plain" shows its table.
- "points": {part id: [2 to 4 points of at most 14 words]}, for slides, posters and one-pagers.
- "say": one plain sentence to the person about what you did.

Rules that are checked by software, and what breaks them is thrown away:
- Every number must be in the note. Never work out a new one, never round in a way that changes it.
- Never add a fact, a name, a date, a promise or an opinion that is not in the note. If the note does not say why, do not say why.
- Use the ids exactly as given.
How to write: the note's own language and spelling, plain words, short sentences, active verbs, no slogans, no exclamation marks, no dashes in place of a comma or a full stop, no Title Case.`;

const KEPT: (keyof Recipe)[] = ['kind', 'style', 'title', 'dek', 'short', 'order', 'hide', 'heads', 'says', 'shown', 'points'];
/** What it is asked. With `words`, a change to the design as it stands; without, the whole of it. */
export function pressAsk(recipe: Recipe, words: string, choose: boolean): string {
  const now = Object.fromEntries(KEPT.filter((k) => recipe[k] !== undefined).map((k) => [k, recipe[k]]));
  const kind = kindOf(recipe.kind);
  if (words.trim() && Object.keys(now).length > 2) return `The design as it stands:\n${JSON.stringify(now)}\n\nThe person asks: ${words.trim().slice(0, 2000)}\n\nAnswer with the JSON of what changes, and nothing that stays the same.`;
  return `${choose ? 'Choose the kind and the style that suit this note best, then edit it for that.' : `It is to be a ${kind.name.toLowerCase()} (${kind.line.toLowerCase()}). Keep "kind" and "style" as they are. Edit the note for it.`}${words.trim() ? `\n\nThe person says: ${words.trim().slice(0, 2000)}` : ''}\n\nAnswer with the JSON. Give a title, a dek, the short version, a caption for every figure, and an order${kind.family === 'flow' && !choose ? '' : ', with points for every part that has more than a figure'}.`;
}

// ── What is taken from the answer ────────────────────────────────────────────────────────────────────────────────────

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** The JSON object in an answer (a code fence or words around it dropped, trailing commas forgiven), or null. */
export function jsonIn(text: string): Record<string, unknown> | null {
  let t = String(text ?? '');
  const fence = /```(?:json)?\s*\n?([\s\S]*?)```/i.exec(t);
  if (fence) t = fence[1];
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  t = t.slice(a, b + 1);
  for (const s of [t, t.replace(/,\s*([}\]])/g, '$1')])
    try {
      return obj(JSON.parse(s));
    } catch {
      // Tried again without its trailing commas.
    }
  return null;
}

/** The numbers some words hold, as values (412,000 and $412k are both 412000). */
export function numbersIn(s: string): number[] {
  const out: number[] = [];
  for (const m of String(s).matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k|m|bn|million|billion|thousand)?\b/gi)) {
    const n = Number(m[1].replace(/,/g, ''));
    if (Number.isFinite(n)) out.push(n * (/^k|thousand/i.test(m[2] ?? '') ? 1e3 : /^(?:m|million)$/i.test(m[2] ?? '') ? 1e6 : /^b/i.test(m[2] ?? '') ? 1e9 : 1));
  }
  return out;
}
/** Whether a number is the note's: exactly, or the same when rounded to what was written ($412k for $412,350). */
export const known = (n: number, pool: readonly number[]): boolean => pool.some((p) => p === n || (n !== 0 && Math.abs(p - n) / Math.abs(n) < 0.006));

const SMALL = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

export interface Suggestion {
  recipe: Recipe;
  /** What it says it did. */
  say: string;
  /** How many things were left out because the note does not hold them. */
  dropped: number;
}

/** The answer read into a recipe over the one there was. Null when there is nothing to take. */
export function readSuggestion(text: string, story: Story, was: Recipe, choose = false): Suggestion | null {
  const a = jsonIn(text);
  if (!a) return null;
  const all = outlineOf(story);
  const pool = numbersIn(all);
  const lower = all.toLowerCase();
  let dropped = 0;
  const words = (v: unknown, most: number): string | null => {
    if (typeof v !== 'string') return null;
    const s = v.replace(/<[^>]*>/g, ' ').replace(/\*\*|__|`|^#+\s*/g, '').replace(/\s*[\u2014\u2013]\s*(?=\D)/g, ', ').replace(/!+/g, '.').replace(/\s+/g, ' ').trim();
    if (!s) return null;
    // Counts up to twelve are often counted rather than quoted ("six branches"); written as words they have to be in it.
    const wrong = numbersIn(s).some((n) => !known(n, pool) && !(n <= 12 && Number.isInteger(n) && (lower.includes(SMALL[n]) || story.parts.some((p) => p.blocks.length === n || p.blocks.some((b) => (b.k === 'list' && b.items.length === n) || (b.k === 'table' && b.rows.length === n) || (b.k === 'figure' && ((b.spec.items?.length ?? 0) === n || (b.spec.rows?.length ?? 0) === n || (b.spec.nodes?.length ?? 0) === n)))))));
    if (wrong || s.split(' ').length > most * 1.6) {
      dropped++;
      return null;
    }
    return s;
  };
  const parts = new Set(story.parts.map((p) => p.id));
  const figures = new Map(story.parts.flatMap((p) => {
    let n = 0;
    return p.blocks.flatMap((b) => (b.k === 'figure' ? [[figureId(p.id, ++n), b] as const] : []));
  }));
  const next: Recipe = { ...was };
  if (typeof a.kind === 'string' && KINDS.some((k) => k.id === a.kind) && (choose || a.kind !== was.kind)) next.kind = a.kind;
  if (typeof a.style === 'string' && STYLES.some((s) => s.id === a.style)) next.style = a.style;
  const title = words(a.title, 14);
  if (title) next.title = title.replace(/\.$/, '');
  const dek = words(a.dek, 40);
  if (dek) next.dek = dek;
  const short = list(a.short).map((s) => words(s, 32)).filter((s): s is string => !!s).slice(0, 5);
  if (short.length) next.short = short;
  const order = [...new Set(list(a.order).filter((x): x is string => typeof x === 'string' && parts.has(x)))];
  if (order.length > 1) next.order = order;
  if (Array.isArray(a.hide)) {
    const hide = [...new Set(a.hide.filter((x): x is string => typeof x === 'string' && parts.has(x)))];
    // A design with most of the note gone is a mistake, not a choice.
    if (hide.length < Math.max(2, story.parts.length * 0.6)) next.hide = hide;
  }
  const said = (v: unknown, has: (id: string) => boolean, most: number, old?: Record<string, string>) => {
    const got = Object.entries(obj(v)).flatMap(([id, s]) => {
      const w = has(id) ? words(s, most) : null;
      return w ? [[id, w.replace(/\.$/, '')] as const] : [];
    });
    return got.length ? { ...old, ...Object.fromEntries(got) } : old;
  };
  next.heads = said(a.heads, (id) => parts.has(id) && id !== 'top', 18, was.heads);
  next.says = said(a.says, (id) => figures.has(id), 22, was.says);
  const shown = Object.entries(obj(a.shown)).filter((e): e is [string, 'plain'] => {
    const f = figures.get(e[0]);
    return !!f && (e[1] === 'plain' || (isFigureKind(e[1]) && (f.also.includes(e[1]) || f.spec.kind === e[1]) && !!figureKind(e[1])));
  });
  if (shown.length) next.shown = { ...was.shown, ...Object.fromEntries(shown) };
  const points = Object.entries(obj(a.points)).flatMap(([id, v]) => {
    const p = parts.has(id) ? list(v).map((s) => words(s, 20)).filter((s): s is string => !!s).slice(0, 5) : [];
    return p.length > 1 ? [[id, p] as const] : [];
  });
  if (points.length) next.points = { ...was.points, ...Object.fromEntries(points) };
  for (const k of ['heads', 'says'] as const) if (!next[k]) delete next[k];
  if (JSON.stringify(next) === JSON.stringify(was)) return null;
  return { recipe: next, say: words(a.say, 60) ?? '', dropped };
}
