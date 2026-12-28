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
import { saidIn } from '../mould/bits';
import { sayFigure } from './say';
import { lumped, sectioned, sectionsFrom, unitsOf, unitWords } from './sections';
import { daysWithin, settles, strangers } from '../facts-said';
import { STYLES } from './styles';
import { wordsOf, type Story, type TableBlock } from './story';

const tableText = (t: TableBlock): string => {
  const row = (c: TableBlock['head']) => `| ${c.map((x) => wordsOf(x).replace(/\|/g, '/').replace(/\s+/g, ' ')).join(' | ')} |`;
  return [row(t.head), `|${t.head.map(() => '---').join('|')}|`, ...t.rows.slice(0, 40).map(row), ...(t.rows.length > 40 ? [`(${t.rows.length - 40} more rows)`] : [])].join('\n');
};

/** The note as the AI reads it: each part and each figure with the id it is spoken of by. */
export function outlineOf(story: Story): string {
  const out = [`Title: ${story.title}`, story.dek ? `Opens with: ${story.dek}` : '', ...story.sub, story.numbers.length ? `Key numbers: ${story.numbers.map((n) => `${n.label} ${n.value}${n.note ? ` (${n.note})` : ''}`).join('; ')}` : '', ...story.people.map((p) => `${p.label}: ${p.names.join(', ')}`)].filter(Boolean);
  // A note in one lump is given by its numbered pieces, for somebody to say which belong together.
  if (lumped(story)) {
    out.push('', 'This note has no headings. Its pieces, numbered:', ...unitsOf(story).map((u) => `[${u.n}] ${u.block.k === 'table' ? tableText(u.block) : u.block.k === 'figure' && u.block.table ? tableText(u.block.table) : unitWords(u)}`));
    return out.join('\n').slice(0, 90_000);
  }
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

/** What each look is right for: an AI told only what they look like chooses the plainest every time. */
const SUITS: Record<string, string> = {
  blueprint: 'plans, projects, launches, anything to be built or set up',
  nightplan: 'programmes, roadmaps, technical designs and dashboards, on a screen',
  drafting: 'building work, fit-outs, quotes, workshops',
  schematic: 'networks, electronics, systems and how they connect',
  notebook: 'trips, experiments, personal plans, how-tos',
  technical: 'long specifications and standards only',
  boardroom: 'decisions for directors, contracts, money asked for',
  swiss: 'reviews after something went wrong, one-pagers, anything urgent',
  datasheet: 'products, software and equipment, with figures and limits',
  quiet: 'people, hiring, policies, letters',
  editorial: 'stories, ideas, research, proposals to be read',
  display: 'events, invitations, posters',
  annual: 'results: a month, a quarter, a year of numbers',
  broadsheet: 'news, updates and newsletters',
  terminal: 'software, code, servers and their runbooks',
};
export const pressSystem = (): string => `You are the editor of a design studio. Somebody has a note, and wants it made into something to hand over. The pages are laid out by software that never makes a mistake; you decide what they say and in what order. Think like the best consulting partner, magazine editor and technical writer in one: the reader should get the point from the title, the headings and the captions alone.

You answer with one JSON object and nothing else. Leave out anything you would not change. The fields:
- "kind": what it is to be. One of:
${KINDS.map((k) => `  ${k.id}: ${k.line}`).join('\n')}
- "style": how it looks. Choose the one whose character fits the subject and the reader, not the safest one. One of:
${STYLES.map((s) => `  ${s.id}: ${s.line.charAt(0).toLowerCase()}${s.line.slice(1)}. Suits ${SUITS[s.id] ?? 'most things'}`).join('\n')}
- "title": the title, in at most 9 words. What the note itself concludes ("Two branches cause most of the lost hours"), else what it is about. When something is still to be decided, the title says what is to be decided, never the answer.
- "dek": one or two sentences under the title, at most 34 words: what this is and what the reader should take from it.
- "short": the short version, as a list of 2 to 4 sentences of at most 26 words each: ["First.", "Second."]. The answer first, then why, then what is needed.
- "sections": only when the note has no headings: [{"title":"What it costs","take":[3,4],"as":"bullets","points":["..."]}], 3 to 7 short plain headings in the order this reader needs, with every numbered piece under one of them. "points" is what will be printed under the heading: what those pieces say, written cleanly for this reader in short whole sentences (at most 24 words each, as many as it takes). Keep every fact, name, date and figure; leave out the chat, the asides and the "check this". "as":"steps" for things done in order, "bullets" for loose points, left out for paragraphs. A table or a drawing among the pieces is printed as it is: do not say it again. Then "order", "hide", "heads" and "points" are not needed.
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
- Never settle what the note leaves open. When people in it want different things, or it says "leaning", "maybe" or "need to decide", say so in those words: who wants what, and by when it has to be settled. Nothing is agreed, chosen or done unless the note says it is.
- Use the ids exactly as given.
How to write: the note's own language and spelling, plain words, short sentences, active verbs, no slogans, no exclamation marks, no dashes in place of a comma or a full stop, no Title Case.`;

const KEPT: (keyof Recipe)[] = ['kind', 'style', 'title', 'dek', 'short', 'sections', 'order', 'hide', 'heads', 'says', 'shown', 'points'];
/** What it is asked. With `words`, a change to the design as it stands; without, the whole of it. */
export function pressAsk(recipe: Recipe, words: string, choose: boolean): string {
  const now = Object.fromEntries(KEPT.filter((k) => recipe[k] !== undefined).map((k) => [k, k === 'sections' ? recipe.sections!.map(({ title, take, as }) => ({ title, take, ...(as ? { as } : {}) })) : recipe[k]]));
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
  for (const m of String(s).matchAll(/([$£€]\s?)?(\d[\d,]*(?:\.\d+)?)\s*(k|m|bn|million|billion|thousand)?\b/gi)) {
    const n = Number(m[2].replace(/,/g, ''));
    // An m after a number is metres unless there is money before it.
    const size = /^m$/i.test(m[3] ?? '') && !m[1] ? '' : (m[3] ?? '');
    if (Number.isFinite(n)) out.push(n * (/^k|thousand/i.test(size) ? 1e3 : /^(?:m|million)$/i.test(size) ? 1e6 : /^b/i.test(size) ? 1e9 : 1));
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
export function readSuggestion(text: string, story: Story, was: Recipe, choose = false, asked = ''): Suggestion | null {
  const a = jsonIn(text);
  if (!a) return null;
  const all = outlineOf(story);
  const pool = [...numbersIn(`${all}\n${asked}`), ...daysWithin(all)];
  // The names of its own looks are not names it made up.
  const own = [...KINDS, ...STYLES].map((x) => x.name).join(' ');
  const lower = all.toLowerCase();
  let dropped = 0;
  const words = (v: unknown, most: number): string | null => {
    if (typeof v === 'string' && (settles(v, story.parts.length ? all : '') || strangers(v, `${all}\n${asked}\n${own}`).length)) {
      dropped++;
      return null;
    }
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
  const next: Recipe = { ...was };
  const rawSections = lumped(story) ? list(a.sections).map(obj) : [];
  if (rawSections.length) {
    const given = sectionsFrom(story, rawSections.map((x) => ({ title: words(x.title, 10)?.replace(/\.$/, '') ?? '', take: list(x.take).map(Number).filter(Number.isInteger), ...(x.as === 'steps' || x.as === 'bullets' ? { as: x.as } : {}) })));
    if (given.length > 1) {
      next.sections = given;
      for (const k of ['order', 'hide', 'heads', 'points', 'says', 'shown'] as const) delete next[k];
    }
  }
  const cut = sectioned(story, next.sections);
  const parts = new Set(cut.parts.map((p) => p.id));
  const figures = new Map(cut.parts.flatMap((p) => {
    let n = 0;
    return p.blocks.flatMap((b) => (b.k === 'figure' ? [[figureId(p.id, ++n), b] as const] : []));
  }));
  // The kind and the style somebody chose are theirs, until they ask for a change or for them to be chosen.
  const free = choose || (!!asked.trim() && !!(was.title || was.short || was.order || was.sections));
  if (free && typeof a.kind === 'string' && KINDS.some((k) => k.id === a.kind)) next.kind = a.kind;
  if (free && typeof a.style === 'string' && STYLES.some((s) => s.id === a.style)) next.style = a.style;
  const title = words(a.title, 14);
  if (title) next.title = title.replace(/\.$/, '');
  const dek = words(a.dek, 40);
  if (dek) next.dek = dek;
  // The short version comes as sentences or as one run of them.
  const short = (typeof a.short === 'string' ? saidIn(a.short) : list(a.short)).map((s) => words(s, 32)).filter((s): s is string => !!s).slice(0, 5);
  if (short.length) next.short = short;
  const order = [...new Set(list(a.order).filter((x): x is string => typeof x === 'string' && parts.has(x)))];
  if (order.length > 1) next.order = order;
  if (Array.isArray(a.hide)) {
    const hide = [...new Set(a.hide.filter((x): x is string => typeof x === 'string' && parts.has(x)))];
    // A design with most of the note gone is a mistake, not a choice.
    if (hide.length < Math.max(2, cut.parts.length * 0.6)) next.hide = hide;
  }
  const said = (v: unknown, has: (id: string) => boolean, most: number, old?: Record<string, string>) => {
    const got = Object.entries(obj(v)).flatMap(([id, s]) => {
      const w = has(id) ? words(s, most) : null;
      // Pages that number their parts do it themselves.
      return w ? [[id, w.replace(/\.$/, '').replace(/^\d{1,2}[.)]\s+(?=\S)/, '')] as const] : [];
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
  const bySection = next.sections && rawSections.length ? cut.parts.flatMap((p) => rawSections.filter((x) => typeof x.title === 'string' && x.title.replace(/\.$/, '').trim() === p.title && x.points).map((x) => [p.id, x.points] as const)) : [];
  const points = [...Object.entries(obj(a.points)), ...bySection].flatMap(([id, v]) => {
    // A section's are all that is printed of it, so when one had to be left out the note's own words are printed.
    const its = bySection.some(([x]) => x === id);
    const all_ = list(v).filter((s) => typeof s === 'string' && s.trim());
    const p = parts.has(id) ? all_.map((s) => words(s, its ? 32 : 20)).filter((s): s is string => !!s).slice(0, its ? 24 : 5) : [];
    return (its ? p.length === all_.length && p.length > 0 : p.length > 1) ? [[id, p] as const] : [];
  });
  if (points.length) next.points = { ...was.points, ...Object.fromEntries(points) };
  for (const k of ['heads', 'says'] as const) if (!next[k]) delete next[k];
  if (JSON.stringify(next) === JSON.stringify(was)) return null;
  return { recipe: next, say: words(a.say, 60) ?? '', dropped };
}

/** Asked, and asked once more when the answer can't be used. Null when neither can. */
export async function askDesign<T extends { text: string }>(turn: (more: string) => Promise<T>, story: Story, was: Recipe, words: string, choose: boolean): Promise<(T & { read: Suggestion }) | null> {
  const first = await turn('');
  const a = readSuggestion(first.text, story, was, choose, words);
  // A note in one lump with no sections given is a page nobody can find their way in.
  const bare = !!a && lumped(story) && !a.recipe.sections;
  if (a && !bare) return { ...first, read: a };
  const got = await turn(bare ? '\n\nYou answered this before without "sections", and this note has no headings. Give the whole answer again with "sections": every numbered piece under a heading, each with its "points".' : '\n\nYour last answer could not be used. Answer with the JSON object only: no words before or after it.');
  const b = readSuggestion(got.text, story, was, choose, words);
  return b && (!a || b.recipe.sections) ? { ...got, read: b } : a ? { ...first, read: a } : null;
}
