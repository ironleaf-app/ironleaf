// Which note a page is about, so the map can open on it: a note is about itself, a person's page about their note, a
// row of a table about the note that holds the table. Null when the page is about no one note.

import { splitBillRow } from './bills-table';
import { personRecordIdOfTab } from './people';
import { splitRowPath } from './system-tables';

export interface MapCentreCtx {
  /** The project file a folder holds (its namesake, else its only project), or null. */
  projectInFolder(folder: string): string | null;
}

/** A path inside the folder of notes: no drive, no leading slash, no scheme. */
const isInside = (p: string): boolean => /^[^/\\:.][^\\:]*\.[A-Za-z0-9]{2,8}$/.test(p) && !p.includes('://');

/** The note, or the person whose note the caller looks up. */
export function mapCentreOf(
  tab: { type: string; path?: string },
  ctx: MapCentreCtx,
): string | { person: string } | null {
  if (tab.type === 'graph' || !tab.path) return null;
  const path = tab.path;
  if (tab.type === 'people' && path.startsWith('person:')) return { person: personRecordIdOfTab(path) };
  if (tab.type === 'notebook' && path.startsWith('notebook:')) return ctx.projectInFolder(path.slice(9));
  if (tab.type === 'meetings' || tab.type === 'module') {
    const part = path.split('#')[1] ?? '';
    const payload = part.includes(':') ? part.slice(part.indexOf(':') + 1) : '';
    let decoded = '';
    try {
      decoded = decodeURIComponent(payload);
    } catch {
      decoded = payload;
    }
    if (!decoded) return null;
    const row = splitRowPath(decoded) ?? splitBillRow(decoded);
    if (row) return row.table;
    return isInside(decoded) ? decoded : null;
  }
  if (tab.type === 'note' || tab.type === 'canvas' || tab.type === 'view' || tab.type === 'media' || tab.type === 'drawing') {
    return isInside(path) ? path : null;
  }
  return null;
}
