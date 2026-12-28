// SPDX-License-Identifier: AGPL-3.0-or-later
// A look over a page: what would make it easier to read and to work from, found here with no AI and nothing sent. Each
// find says what it saw in a line and carries the steps that put it right, the same ones a person takes by hand, so it
// is undone the same way. Only what is plainly so: a list of guesses is worse than none. Pure.

import { findFigures } from '../figure/find';
import { kindName } from '../figure/block';
import { plural } from '../words';
import { partNamed } from './catalog';
import { boldHeads, EMPTY_POINT, type Step } from './draft';
import { piecesOf, wordsIn, type Page, type Part } from './page';
import { isLong, paragraphsOf, turnsOf } from './turn';

export interface Find {
  id: string;
  /** The part it is about; 'top' for what stands before the first. */
  part: string;
  /** What was seen. */
  say: string;
  /** What the button does, in two or three words. */
  does: string;
  steps: Step[];
}

const standIns = (body: readonly string[]): number => boldHeads(body).length;
const nothingIn = (p: Part): boolean => !/[\p{L}\p{N}]/u.test(p.body.join('\n').replace(/<!--[\s\S]*?-->/g, '').replace(/\[[ xX]\]/g, ''));
const quoted = (title: string): string => `“${title}”`;
const ORDER = ['second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
/** Drawings that say more than the table they come from. */
const SAYS_MORE: Record<string, string> = { gantt: 'Its dates are easier to follow drawn along a line', timeline: 'Its dates are easier to follow drawn along a line', risks: 'Its risks can be seen on a grid', line: 'Its numbers move over time', area: 'Its numbers move over time' };

export function lookOver(page: Page): Find[] {
  const out: Find[] = [];
  const { parts } = page;
  const put = (f: Find) => void out.push(f);

  // Bold lines standing in for headings: the page has no parts to work with until they are.
  const bold = standIns(page.top);
  if (bold > 1) put({ id: 'heads:top', part: 'top', say: `${plural(bold, 'bold line')} stand in for headings`, does: 'Make them headings', steps: [{ op: 'heads', id: 'top' }] });

  const blank = page.top.filter((l) => EMPTY_POINT.test(l)).length;
  if (blank) put({ id: 'blank:top', part: 'top', say: `The opening has ${plural(blank, 'point')} with nothing in ${blank === 1 ? 'it' : 'them'}`, does: blank === 1 ? 'Take it out' : 'Take them out', steps: [{ op: 'tidy', id: 'top', what: 'blank' }] });
  if (paragraphsOf(page.top).some(isLong)) put({ id: 'long:top', part: 'top', say: 'The opening is too long to take in at a look', does: 'Break it up', steps: [{ op: 'tidy', id: 'top', what: 'long' }] });

  const met = new Map<string, Part>();
  parts.forEach((p, i) => {
    const name = p.title.trim().toLowerCase();
    const first = met.get(name);
    if (name && first) {
      put({ id: `same:${p.id}`, part: p.id, say: `Two parts are called ${quoted(p.title)}`, does: 'Put them together', steps: [{ op: 'join', id: p.id, to: first.id }] });
      return;
    }
    met.set(name, p);
    if (nothingIn(p)) {
      put({ id: `empty:${p.id}`, part: p.id, say: `${quoted(p.title)} has nothing in it`, does: 'Take it off', steps: [{ op: 'drop', id: p.id }] });
      return;
    }
    const words = wordsIn(p.body);
    const pieces = piecesOf(p.body);
    const kinds = new Set(pieces.map((x) => x.kind));
    const heads = standIns(p.body);
    const inner = p.body.filter((l) => new RegExp(`^#{${p.level + 1}}\\s`).test(l)).length;
    if (heads > 1) put({ id: `heads:${p.id}`, part: p.id, say: `${quoted(p.title)} uses ${plural(heads, 'bold line')} as headings`, does: 'Make them headings', steps: [{ op: 'heads', id: p.id }] });
    else if (inner > 2 && words > 500) put({ id: `apart:${p.id}`, part: p.id, say: `${quoted(p.title)} is ${words} words in ${plural(inner, 'section')}`, does: 'Make each a part', steps: [{ op: 'apart', id: p.id }] });

    const ready = partNamed(p.title);
    if (ready?.id === 'next' || /^(?:to[- ]?dos?|actions?(?: items?)?|next steps?|tasks?)$/i.test(p.title.trim())) {
      if ((kinds.has('bullets') || kinds.has('steps')) && !kinds.has('tasks') && turnsOf(p.body).some((t) => t.to === 'tasks')) put({ id: `tick:${p.id}`, part: p.id, say: `Nothing in ${quoted(p.title)} can be ticked off`, does: 'Make them tasks', steps: [{ op: 'turn', id: p.id, to: 'tasks' }] });
    }
    // One table, and what it holds is plainly a schedule, a risk list or a run of numbers.
    const table = pieces.filter((x) => x.kind === 'table');
    if (table.length === 1 && !kinds.has('drawing')) {
      const found = findFigures(p.body.slice(table[0].from, table[0].to).join('\n'))[0];
      const why = found && found.sure >= 0.8 ? SAYS_MORE[found.spec.kind] : undefined;
      const to = `drawing:${found?.spec.kind}` as const;
      if (why && turnsOf(p.body).some((t) => t.to === to)) put({ id: `draw:${p.id}`, part: p.id, say: `${quoted(p.title)} is a table. ${why}`, does: `Draw the ${kindName(found.spec.kind).toLowerCase()}`, steps: [{ op: 'turn', id: p.id, to: to as never }] });
    }
    const long = paragraphsOf(p.body).filter(isLong);
    if (long.length) put({ id: `long:${p.id}`, part: p.id, say: long.length > 1 ? `${quoted(p.title)} has ${plural(long.length, 'paragraph')} too long to take in at a look` : `A paragraph in ${quoted(p.title)} runs to ${wordsIn(long[0].own)} words`, does: long.length > 1 ? 'Break them up' : 'Break it up', steps: [{ op: 'tidy', id: p.id, what: 'long' }] });
    const blank = p.body.filter((l) => EMPTY_POINT.test(l)).length;
    if (blank) put({ id: `blank:${p.id}`, part: p.id, say: `${quoted(p.title)} has ${plural(blank, 'point')} with nothing in ${blank === 1 ? 'it' : 'them'}`, does: blank === 1 ? 'Take it out' : 'Take them out', steps: [{ op: 'tidy', id: p.id, what: 'blank' }] });
    if (i > 1 && /^(?:summary|in short|tl;?dr|overview|key points|executive summary)$/i.test(p.title.trim())) put({ id: `first:${p.id}`, part: p.id, say: `${quoted(p.title)} comes ${ORDER[i - 1] ?? 'near the end'}`, does: 'Put it first', steps: [{ op: 'move', id: p.id, before: parts[0].id }] });
  });
  // What is under one name twice comes together first: what is wrong with either is then said once.
  return out.sort((a, b) => Number(b.id.startsWith('same:')) - Number(a.id.startsWith('same:')));
}
