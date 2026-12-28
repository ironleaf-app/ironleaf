// SPDX-License-Identifier: AGPL-3.0-or-later
// A whole page made into another kind of page. The parts it already has are put where they belong and called what that kind
// calls them; what is missing is added, ready to fill; everything else stays under its own name. Pure.

import { partNamed, readyPart, type ReadyPart } from './catalog';
import { newId, piecesOf, wordsIn, type Page, type Part } from './page';
import { turn } from './turn';

export interface Whole {
  id: string;
  name: string;
  say: string;
  /** Its parts, in order. `core` ones are added when they aren't there. */
  parts: readonly { id: string; core?: true; title?: string }[];
  /** Properties set on it; a value already there is left alone unless it is `type`. */
  front?(today: string): Record<string, string>;
  /** Every list becomes things to tick. */
  ticks?: true;
}

const of = (...ids: string[]) => ids.map((s) => (s.startsWith('+') ? { id: s.slice(1), core: true as const } : { id: s }));
export const WHOLES: readonly Whole[] = [
  { id: 'project', name: 'A project', say: 'Its steps, dates, people and risks, on a page that keeps count', front: () => ({ type: 'project', status: 'planning' }), parts: of('+summary', 'goal', 'scope', '+next', '+dates', 'plan', 'streams', '+people', '+risks', 'budget', '+decisions', '+updates', 'documents', 'notes') },
  { id: 'programme', name: 'A programme', say: 'Several workstreams, each with a lead, over one plan', front: () => ({ type: 'project', status: 'planning', layout: 'programme' }), parts: of('+summary', 'goal', '+streams', '+next', '+dates', '+plan', '+raci', 'people', '+risks', '+budget', '+decisions', '+updates', 'documents', 'notes') },
  { id: 'meeting', name: 'Meeting notes', say: 'Who was there, what was decided and who does what', front: (d) => ({ type: 'meeting', date: d }), parts: [{ id: 'people', title: 'Attendees' }, { id: 'agenda' }, { id: 'summary' }, { id: 'notes', core: true }, { id: 'decisions', core: true }, { id: 'next', core: true, title: 'Actions' }, { id: 'questions' }] },
  { id: 'report', name: 'A report', say: 'The short of it first, the detail after, what happens next at the end', parts: of('+summary', 'goal', 'status', 'measures', 'budget', 'plan', 'dates', 'risks', 'decisions', 'options', '+next', 'documents') },
  { id: 'brief', name: 'A one-page brief', say: 'What is asked for, why, what it costs and what happens next', parts: of('+goal', '+summary', '+options', 'benefits', '+budget', 'risks', '+next') },
  { id: 'decision', name: 'A decision', say: 'What had to be settled, what was weighed, and why', parts: of('+summary', '+options', 'proscons', 'risks', '+decisions', '+next') },
  { id: 'plan', name: 'A plan', say: 'The work on a calendar, who does it and what could stop it', parts: of('+goal', 'scope', '+plan', '+dates', '+raci', '+risks', 'budget', '+next') },
  { id: 'guide', name: 'A how-to', say: 'What you need, the steps, and what to do when it goes wrong', parts: of('+summary', 'needs', 'checklist', '+steps', '+tests', '+faq', 'glossary', 'documents') },
  { id: 'design', name: 'A technical design', say: 'What it has to do, how it fits together, and how it was checked', parts: of('+summary', 'scope', '+needs', '+system', 'options', 'assumptions', 'decisions', '+risks', '+tests', 'questions', 'glossary', 'documents') },
  { id: 'checklist', name: 'A checklist', say: 'Every line something to tick', ticks: true, parts: [] },
];

export interface Moved {
  /** What it was called, or nothing for what stood at the top. */
  from: string;
  to: string;
}
export interface Remade {
  page: Page;
  moved: Moved[];
  added: string[];
  kept: string[];
}

/** The page's properties with these in them. */
export function withFront(front: readonly string[], set: Record<string, string>): string[] {
  const has = front[0]?.trim() === '---';
  const close = has ? front.findIndex((l, i) => i > 0 && /^(?:---|\.\.\.)\s*$/.test(l)) : -1;
  const lines = close > 0 ? front.slice(1, close) : [];
  const rest = close > 0 ? front.slice(close + 1) : has ? [] : [...front];
  for (const [key, value] of Object.entries(set)) {
    const at = lines.findIndex((l) => new RegExp(`^${key}\\s*:`, 'i').test(l));
    if (at < 0) key === 'type' ? lines.unshift(`${key}: ${value}`) : lines.push(`${key}: ${value}`);
    else if (key === 'type' || !lines[at].split(':').slice(1).join(':').trim()) lines[at] = `${key}: ${value}`;
  }
  return lines.length ? ['---', ...lines, '---', ...(rest.length ? rest : [''])] : [...front];
}

/** A ready part, as a part of a page. */
export function fresh(ready: ReadyPart, level: number, today: string, taken: Iterable<string>, title = ready.title): Part {
  return { id: newId(title, taken), title, level, body: ['', ...ready.body(today).split('\n'), ''] };
}

/** The parts' headings all at one rank, with room for a page name over them. */
export function rankOf(page: Page): number {
  return page.parts[0]?.level ?? 2;
}

/** The shell of a part: its table's columns, its first tick-box, and none of its words. */
function shell(body: readonly string[]): string[] {
  const out: string[] = [];
  for (const p of piecesOf(body)) {
    const own = body.slice(p.from, p.to);
    const grid = p.kind === 'table' ? own : p.kind === 'drawing' ? own.filter((l) => /^\s*\|/.test(l)) : [];
    if (grid.length > 1) out.push(grid[0].trim(), grid[1].trim(), `|${'  |'.repeat(grid[0].trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).length)}`);
    else if (p.kind === 'tasks') out.push('- [ ] ');
    else if (p.kind === 'bullets') out.push('- ');
    else if (p.kind === 'steps') out.push('1. ');
    else continue;
    break;
  }
  return ['', ...out, ''];
}

export function remake(page: Page, whole: Whole, today: string): Remade {
  const level = Math.max(2, rankOf(page));
  const moved: Moved[] = [];
  const added: string[] = [];
  const left = page.parts.map((p) => ({ ...p, level: p.level === 1 ? 2 : p.level }));
  if (whole.ticks) {
    return { page: { ...page, top: turn(page.top, 'tasks') ?? page.top, parts: page.parts.map((p) => ({ ...p, body: turn(p.body, 'tasks') ?? p.body })) }, moved, added, kept: page.parts.map((p) => p.title) };
  }
  const ids = new Set(left.map((p) => p.id));
  const out: Part[] = [];
  let top = [...page.top];
  for (const want of whole.parts) {
    const ready = readyPart(want.id)!;
    const title = want.title ?? ready.title;
    const at = left.findIndex((p) => partNamed(p.title)?.id === want.id);
    if (at >= 0) {
      const [p] = left.splice(at, 1);
      // What is to be done is ticked off: a plain list under that name becomes one that can be.
      const body = want.id === 'next' ? turn(p.body, 'tasks') ?? p.body : p.body;
      if (p.title !== title) moved.push({ from: p.title, to: title });
      // Others that are the same thing under another name go inside it.
      const more: string[] = [];
      for (let i = left.findIndex((x) => partNamed(x.title)?.id === want.id); i >= 0; i = left.findIndex((x) => partNamed(x.title)?.id === want.id)) {
        const [x] = left.splice(i, 1);
        if (x.title !== title) moved.push({ from: x.title, to: title });
        more.push(...(x.title === title || x.title === p.title ? [] : ['', `${'#'.repeat(Math.min(6, level + 1))} ${x.title}`]), '', ...x.body.join('\n').trim().split('\n'), '');
      }
      out.push({ ...p, title, body: more.length ? [...body, ...more] : body });
      continue;
    }
    // What the page opens with is its summary, when it has no other.
    if (want.id === 'summary' && wordsIn(top) > 5) {
      const id = newId(title, ids);
      ids.add(id);
      moved.push({ from: '', to: title });
      out.push({ id, title, level, body: [...(top[0]?.trim() ? [''] : []), ...top, ...(top.at(-1)?.trim() ? [''] : [])] });
      top = [''];
      continue;
    }
    if (want.core) {
      // Its columns and nothing in them: an example would read as somebody's own.
      const p = { ...fresh(ready, level, today, ids, title), body: shell(ready.body(today).split('\n')) };
      ids.add(p.id);
      added.push(title);
      out.push(p);
    }
  }
  // What has no place in the new shape stands before how it ends, under its own name.
  const tail = out.findIndex((p, i) => i >= out.length - 2 && ['next', 'documents', 'updates'].includes(partNamed(p.title)?.id ?? ''));
  out.splice(tail < 0 ? out.length : tail, 0, ...left);
  return { page: { ...page, front: whole.front ? withFront(page.front, whole.front(today)) : page.front, top, parts: out }, moved, added, kept: left.map((p) => p.title) };
}

const norm = (t: string): string => partNamed(t)?.id ?? t.toLowerCase().replace(/^[\d.)\s]+/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** The page set out as another one is: the same parts, called the same, in the same order. Its own words stay its own. */
export function likeThat(page: Page, model: Page): Remade {
  const level = rankOf(page);
  const left = [...page.parts];
  const ids = new Set(left.map((p) => p.id));
  const moved: Moved[] = [];
  const added: string[] = [];
  const out: Part[] = model.parts.map((m) => {
    const at = left.findIndex((p) => norm(p.title) === norm(m.title));
    if (at >= 0) {
      const [p] = left.splice(at, 1);
      if (p.title !== m.title) moved.push({ from: p.title, to: m.title });
      return { ...p, title: m.title };
    }
    const id = newId(m.title, ids);
    ids.add(id);
    added.push(m.title);
    return { id, title: m.title, level, body: shell(m.body) };
  });
  return { page: { ...page, parts: [...out, ...left] }, moved, added, kept: left.map((p) => p.title) };
}
