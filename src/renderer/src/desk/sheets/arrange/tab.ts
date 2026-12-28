// The Arrange page's address: "arrange:" and the note being taken apart, or nothing yet.

import { isPrivatePath } from '../../../../../shared/private';
import { setWorkspace } from '../../../state/layout';
import { open, type TabState, type Where } from '../../../state/workspace';

export const pageOf = (tab: Pick<TabState, 'type' | 'path'>): string | undefined => (tab.type === 'arrange' && tab.path?.startsWith('arrange:') && tab.path.slice(8)) || undefined;

/** What the column beside the parts was last used for. */
export const SIDE = 'nv-arrange-side';

/** Takes a note apart on a page of its own, where its parts can be moved about. `side`: what the column opens on. */
export function openArrange(path?: string, where: Where = path ? 'beside' : 'fresh', side?: 'add' | 'into' | 'look'): void {
  if (side) localStorage.setItem(SIDE, side);
  const note = path && /\.md$/i.test(path) && !isPrivatePath(path) ? path : undefined;
  setWorkspace((ws) => open(ws, { type: 'arrange', ...(note ? { path: `arrange:${note}` } : {}) }, where));
}
