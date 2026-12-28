// SPDX-License-Identifier: AGPL-3.0-or-later
// What a step did, said to somebody. Pure.

import { readyPart } from './catalog';
import type { Step } from './draft';
import { shapeName } from './turn';
import { WHOLES } from './whole';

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
    case 'sort': return `its words put under ${s.into.length === 1 ? s.into[0].title : `${s.into.length} headings`}`;
    case 'like': return 'set out like another note';
    case 'scatter': return 'every part made a note of its own';
  }
}
