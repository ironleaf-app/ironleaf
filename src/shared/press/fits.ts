// SPDX-License-Identifier: AGPL-3.0-or-later
// What a note is ready to be: read from what is in it, with no AI. The first few are what somebody would most likely want,
// each with the reason in a few words. Pure.

import { figureKind } from '../figure/spec';
import { plural } from '../words';
import type { Story } from './story';

export interface Fit {
  kind: string;
  why: string;
}

export function fitsFor(story: Story): Fit[] {
  const blocks = story.parts.flatMap((p) => p.blocks);
  const figures = blocks.flatMap((b) => (b.k === 'figure' && b.sure >= 0.6 ? [b.spec.kind] : []));
  const has = (...kinds: string[]) => figures.some((k) => kinds.includes(k));
  const role = (r: string) => story.parts.some((p) => p.role === r);
  const tables = blocks.filter((b) => b.k === 'table' || (b.k === 'figure' && b.table)).length;
  const numeric = figures.filter((k) => figureKind(k).shelf === 'numbers').length;
  const words = story.parts.reduce((n, p) => n + p.blocks.reduce((m, b) => m + (b.k === 'text' ? b.runs.reduce((a, r) => a + r.t.split(/\s+/).length, 0) : b.k === 'list' ? b.items.length * 9 : 0), 0), 0);
  const steps = blocks.filter((b) => (b.k === 'list' && b.items.length > 3 && b.items.every((i) => i.n)) || (b.k === 'figure' && b.spec.kind === 'steps')).length;
  const people = story.people.some((p) => p.names.length > 1);
  const actions = blocks.some((b) => b.k === 'table' && b.actions);
  const score = new Map<string, { n: number; why: string }>();
  const add = (kind: string, n: number, why: string) => {
    const was = score.get(kind);
    score.set(kind, { n: (was?.n ?? 0) + n, why: was && was.n >= n ? was.why : why });
  };
  if (people && (actions || role('decision'))) add('minutes', 9, 'It says who came and what was decided');
  if (has('gantt', 'roadmap', 'timeline') && (has('risks') || role('risks') || role('plan'))) add('plan', 8, 'It has a schedule and its risks');
  else if (has('gantt', 'roadmap') || role('plan')) add('plan', 5, 'It has a schedule');
  if (has('network', 'sequence', 'layers', 'lanes', 'rack')) (add('drawing', 7, 'It draws a system'), add('design-doc', 7, 'It draws a system and explains it'));
  if (has('flow')) (add('drawing', 4, 'It has a flow chart'), add('design-doc', 3, 'It has a flow chart'));
  if (steps) add('runbook', role('plan') || numeric > 1 ? 3 : 7, 'It has steps to follow in order');
  if (numeric + (story.numbers.length ? 1 : 0) >= 3) add('dashboard', 6, `It has ${story.numbers.length ? 'key numbers and ' : ''}${numeric} chart${numeric === 1 ? '' : 's'}`);
  if (tables >= 3) add('workbook', 4, `It has ${tables} tables`);
  if (role('decision') && !people) (add('decision', 5, 'It comes to a decision'), add('proposal', 5, 'It asks for something'));
  if (words > 700 || story.parts.length > 7) add('report', 6, 'There is a lot to say');
  else add('report', 3.5, 'The whole of it, with a cover');
  add('one-pager', words < 900 ? 5 : 3, 'The whole of it on one side');
  add('slides', figures.length >= 3 ? 5.5 : 3, figures.length >= 3 ? `${plural(figures.length, 'thing')} to show` : 'One thing at a time');
  if (story.numbers.length && (role('next') || role('risks'))) add('status', 4.5, 'It says where things stand');
  add('brief', words < 500 ? 4 : 2, 'It is short enough to read in a minute');
  return [...score].sort((a, b) => b[1].n - a[1].n).slice(0, 5).map(([kind, x]) => ({ kind, why: x.why }));
}
