// The Design page's address: "design:" and the note it is made from, or nothing yet.

import { isPrivatePath } from '../../../../../shared/private';
import { setWorkspace } from '../../../state/layout';
import { open, type TabState, type Where } from '../../../state/workspace';

export const pageOf = (tab: Pick<TabState, 'type' | 'path'>): string | undefined => (tab.type === 'design' && tab.path?.startsWith('design:') && tab.path.slice(7)) || undefined;

/** Lays the Design page out, for a note when one is given. */
export function openDesign(path?: string, where: Where = path ? 'beside' : 'fresh'): void {
  const note = path && /\.md$/i.test(path) && !isPrivatePath(path) ? path : undefined;
  setWorkspace((ws) => open(ws, { type: 'design', ...(note ? { path: `design:${note}` } : {}) }, where));
}
