// To the page of blocks, on one of them when it is given.

import type { BlockFound } from '../../../../shared/block-note';
import { setWorkspace } from '../../state/layout';
import * as W from '../../state/workspace';

/** The page of blocks shows one by its note, or by its name when it came with Ironleaf. */
export const blockPath = (b: Pick<BlockFound, 'path' | 'name'>): string => b.path ?? `ready:${b.name}`;

export function openBlock(block: Pick<BlockFound, 'path' | 'name'> | null, where: W.Where = 'current'): void {
  const place: W.Place = { type: 'blocks', ...(block ? { path: blockPath(block) } : {}) };
  setWorkspace((ws) => {
    const open = W.groups(ws.root).flatMap((g) => g.tabs.map((t) => ({ g, t }))).find(({ t }) => t.type === 'blocks');
    if (!open) return W.open(ws, place, where);
    return W.activate(W.updateTab(ws, open.t.id, { path: place.path }), open.g.id, open.t.id);
  });
}
