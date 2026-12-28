// Pop-out windows in the page (3.1 wave C, 9 Dec 2026; src/main/popout.ts opens them). A window opened with
// ?popout=<place> is a pop-out: it shows that one page with no side bars, keeps no layout of its own (the main
// window's tabs are never touched by it), and tells the main side what it shows as you move about in it, so it comes
// back on the same page after a restart.

import { readPopoutQuery, type PopoutPlace } from '../../../shared/popout';
import { isPrivatePath } from '../../../shared/private';
import type { TabState } from '../state/workspace';

/** This window's place when it is a pop-out; null in the main window. Read once: the address never changes. */
export const POPOUT: PopoutPlace | null = typeof window === 'undefined' ? null : readPopoutQuery(window.location.search);

/** Pages that can stand alone in their own window. */
export const canPopOut = (tab: Pick<TabState, 'type' | 'path'>): boolean => !['empty', 'settings', 'import', 'locked', 'secrets', 'private'].includes(tab.type) && !(tab.path && isPrivatePath(tab.path));

/** A tab's page in its own window (one already showing it comes forward). */
export function popOut(tab: Pick<TabState, 'type' | 'path'>): void {
  if (!canPopOut(tab)) return;
  void window.nv.popout.open({ type: tab.type, ...(tab.path ? { path: tab.path } : {}) }).catch(() => undefined);
}
