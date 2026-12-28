// One strip (one product, 9 Nov 2026): Vault's tabs for the one above. The view reports its tabs — opening,
// closing, titles and the active tab — and takes back an activate or a close by id. Pure, so the App reports
// only what changed and the window (never frameless) reports nothing.
import type * as W from './workspace';

/** What a tab is, in the seam's own words (the openInView target that would land on it): a place, a Notes
 *  folder, or a note's path. The one above matches what was opened against what is open, so one place opens
 *  one tab and the side bar's highlight follows the showing tab. */
export interface VaultTabTarget {
  place?: string;
  folder?: string;
  note?: string;
}

// A Notes tab filtered to a folder carries it after a ? (type:note?folder=Projects); the type stays note.
// (The same reading as noteTypes.ts folderOfTab, without the import: this module stays pure and leaf.)
const TYPE_TAB_PREFIX = 'type:';
function folderOfTypeTab(tab: Pick<W.TabState, 'type' | 'path'>): string | null {
  if (tab.type !== 'type' || !tab.path?.startsWith(`${TYPE_TAB_PREFIX}note?`)) return null;
  const m = /[?&]folder=([^&]*)/.exec(tab.path);
  if (!m) return null;
  try { return decodeURIComponent(m[1]).slice(0, 200); } catch { return null; }
}
function isNotesTab(tab: Pick<W.TabState, 'type' | 'path'>): boolean {
  if (tab.type !== 'type' || !tab.path?.startsWith(TYPE_TAB_PREFIX)) return false;
  return tab.path.slice(TYPE_TAB_PREFIX.length).split('?')[0] === 'note';
}

/** What a tab is, in the seam's words: a place tab is its place, a Notes tab its folder (or every note),
 *  a file tab its note. Anything the seam cannot open (a pack's page, a view, the graph centred somewhere
 *  already answered by its place) keeps no target and never matches. */
export function tabTarget(tab: Pick<W.TabState, 'type' | 'path'>): VaultTabTarget | undefined {
  switch (tab.type) {
    case 'today':
    case 'projects':
    case 'tasks':
    case 'team':
    case 'inbox':
    case 'meetings':
    case 'graph':
      return { place: tab.type };
    case 'people':
      // The People page is the place; a person's page is their file.
      if (!tab.path || tab.path === 'people:') return { place: 'people' };
      return undefined;
    case 'type': {
      if (!isNotesTab(tab)) return undefined;
      const folder = folderOfTypeTab(tab);
      return folder ? { place: 'notes', folder } : { place: 'notes' };
    }
    case 'notebook': {
      // A notebook tab's path names its folder (notebook:<folder>); it is Notes in that folder.
      const folder = (tab.path ?? '').startsWith('notebook:') ? (tab.path ?? '').slice('notebook:'.length) : '';
      return folder ? { place: 'notes', folder } : { place: 'notes' };
    }
    case 'note':
    case 'canvas':
    case 'drawing':
    case 'media':
    case 'view':
    case 'loose':
    case 'project-file':
      return tab.path ? { note: tab.path } : undefined;
    default:
      return undefined;
  }
}


/** Whether two targets say the same tab. */
export function tabTargetEqual(a: VaultTabTarget | undefined, b: VaultTabTarget | undefined): boolean {
  if (!a || !b) return a === b;
  return (a.place ?? '') === (b.place ?? '') && (a.folder ?? '') === (b.folder ?? '') && (a.note ?? '') === (b.note ?? '');
}

