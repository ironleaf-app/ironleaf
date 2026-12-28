// SPDX-License-Identifier: AGPL-3.0-or-later
// Steps an assistant or another app gives for one page, carried out on its words as they are. Only the page itself is
// changed here: a step that makes or adds to another note is left out and said so. Pure.

import { readSteps } from './ask';
import { draftText, lostFrom, startDraft } from './draft';
import { partNamed } from './catalog';
import { saidStep } from './said';

const HERE = new Set(['move', 'rename', 'turn', 'add', 'new', 'under', 'apart', 'whole', 'write', 'drop', 'join', 'heads', 'tidy']);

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
