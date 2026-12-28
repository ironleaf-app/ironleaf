// SPDX-License-Identifier: AGPL-3.0-or-later
// Steps an assistant or another app gives for one page, carried out on its words as they are. Only the page itself is
// changed here: a step that makes or adds to another note is left out and said so. Pure.

import { readSteps } from './ask';
import { draftText, lostFrom, startDraft, type Step } from './draft';
import { partNamed, readyPart } from './catalog';
import { shapeName } from './turn';
import { WHOLES } from './whole';

const HERE = new Set(['move', 'rename', 'turn', 'add', 'new', 'under', 'apart', 'whole', 'write', 'drop', 'join', 'heads', 'tidy']);

/** A step in a few words. */
export function saidStep(s: Step, name: (id: string) => string): string {
  switch (s.op) {
    case 'move': return `${name(s.id)} moved`;
    case 'rename': return `${name(s.id)} called ${s.title}`;
    case 'turn': return `${name(s.id)} as ${shapeName(s.to).toLowerCase()}`;
    case 'add': return `${readyPart(s.part)?.title ?? s.part} added`;
    case 'new': return `${s.title} added`;
    case 'write': return `${name(s.id)} written again`;
    case 'under': return `${name(s.id)} put under the part before it`;
    case 'apart': return `${name(s.id)} taken apart`;
    case 'own': return `${name(s.id)} made a ${s.project ? 'project' : 'note'} of its own`;
    case 'send': return `${name(s.id)} moved to ${s.to.split('/').pop()!.replace(/\.md$/i, '')}`;
    case 'bring': return `${s.title} brought in`;
    case 'drop': return `${name(s.id)} taken off`;
    case 'whole': return `made into ${(WHOLES.find((w) => w.id === s.to)?.name ?? 'another page').toLowerCase()}`;
    case 'join': return `${name(s.id)} put together with ${name(s.to)}`;
    case 'tidy': return s.what === 'blank' ? `empty points taken out of ${name(s.id)}` : `long paragraphs in ${name(s.id)} broken up`;
    case 'heads': return `bold lines in ${s.id === 'top' ? 'the opening' : name(s.id)} made headings`;
    case 'like': return 'set out like another note';
    case 'scatter': return 'every part made a note of its own';
  }
}

const today = (d = new Date()): string => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');

export interface Arranged {
  text: string;
  /** What was done, in a few words. */
  did: string;
  /** What wasn't, for the one who asked; empty when all of it was. */
  not: string;
}

export function arranged(path: string, text: string, steps: unknown): Arranged {
  const all = (Array.isArray(steps) ? steps : []).slice(0, 60);
  if (!all.length) throw new Error('Give the steps to take, in order.');
  const here = all.filter((s) => HERE.has(String((s as { op?: unknown } | null)?.op)));
  const was = startDraft(path, text);
  const told = readSteps(JSON.stringify({ steps: here }), was, { today: today(), taken: () => false, projects: 'Projects' }, null);
  const names = new Map(was.page.parts.map((p) => [p.id, p.title]));
  const name = (id: string) => names.get(id) ?? partNamed(id)?.title ?? id;
  const missed = (told?.dropped ?? 0) + all.length - here.length;
  if (!told || !told.steps.length) throw new Error(`None of those steps could be taken, so nothing was changed. Its parts are: ${was.page.parts.map((p) => p.title).join('; ') || 'none, it has no headings'}.`);
  const gone = lostFrom(told.draft).length;
  return {
    text: draftText(told.draft),
    did: told.steps.map((s) => saidStep(s, name)).join('; '),
    not: `${missed ? ` ${missed === 1 ? 'One step' : `${missed} steps`} could not be taken: check the part’s heading and the shapes it can take.` : ''}${gone ? ` ${gone === 1 ? 'One line says' : `${gone} lines say`} something else now.` : ''}`,
  };
}
