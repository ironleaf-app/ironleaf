// Blocks of your own, tabs, and a table you can filter: what / offers.

import { blockAsWords, blockOfPath } from '../../../../shared/block-note';
import { newTabs } from '../../../../shared/page-tabs';
import { READY_NAMES, startsNow } from '../../../../shared/blocks-ready/names';
import type { SlashItem } from '../../editor/slash';
import { getState } from '../../state/store';

export const MAKE_SLASH: SlashItem[] = [
  {
    label: 'Tabs',
    detail: 'Parts of a page, one at a time',
    about: 'Each tab holds anything a page can. Other apps show the parts one under another, with their names.',
    keywords: 'tab set switch sections parts days',
    preview: () => newTabs(['Monday', 'Tuesday'], 'Pick up the hire van by ten.').replace(/<!--.*?-->\n\n?/g, ''),
    command: 'insert-tabs',
    run: (v) => void import('./tabsEdit').then((m) => m.insertTabs(v)),
  },
  ...READY_NAMES.map((r): SlashItem => ({
    label: r.name,
    detail: 'A block that works',
    about: r.about,
    keywords: `block widget ${r.keywords}`,
    preview: () => blockAsWords(r.name, startsNow(r.show ?? r.starts, new Date())),
    run: (v) => void import('./put').then((m) => m.putReady(v, r.name)),
  })),
  { label: 'A block of your own', picker: true, detail: 'One you made, or a ready one', about: 'Small working things: a countdown, a score, a wheel, or one you make.', keywords: 'custom block widget html app make', command: 'insert-own-block', run: (v) => void import('./put').then((m) => m.choosePut(v)) },
];

/** The blocks kept in the notes, by name; read each time / is typed, so one just made is there. */
export function ownBlocks(): SlashItem[] {
  const ready = new Set(READY_NAMES.map((r) => r.name));
  return getState().notes.flatMap((n) => {
    const name = blockOfPath(n.path);
    if (!name || ready.has(name)) return [];
    return [{ label: name, detail: 'A block of yours', keywords: 'block widget own', run: (v) => void Promise.all([import('./put'), import('./known')]).then(async ([put, known]) => { const b = await known.findBlock(name, n.path); if (b) put.putBlock(v, b); }) } satisfies SlashItem];
  });
}
