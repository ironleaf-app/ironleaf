// The apps notes come from, as the person knows them, each going to the import that handles it.

import type { FileKind } from '../../../shared/pairing/types';
import * as A from '../state/actions';

export type ImportAppId = 'vault' | FileKind | 'apple' | 'onenote';
export interface ImportApp {
  id: ImportAppId;
  name: string;
  what: string;
}

export const IMPORT_APPS: ImportApp[] = [
  { id: 'vault', name: 'Markdown vault', what: 'A notes folder, links and all' },
  { id: 'notion', name: 'Notion', what: 'A workspace export (.zip)' },
  { id: 'evernote', name: 'Evernote', what: 'Notebook exports (.enex)' },
  { id: 'logseq', name: 'Logseq', what: 'Your graph folder' },
  { id: 'apple', name: 'Apple Notes', what: 'An exported folder' },
  { id: 'onenote', name: 'OneNote', what: 'Exported pages' },
  { id: 'keep', name: 'Google Keep', what: 'A Takeout export' },
  { id: 'roam', name: 'Roam', what: 'A graph export (.json)' },
  { id: 'readwise', name: 'Readwise', what: 'Highlights (.csv)' },
];

/** Which app the Import page opens on, when another page sent the person there for one. Read once. */
let hint: ImportAppId | null = null;
export function takeImportHint(): ImportAppId | null {
  const was = hint;
  hint = null;
  return was;
}
export function bringFrom(id: ImportAppId): void {
  hint = id;
  A.openImport();
}
