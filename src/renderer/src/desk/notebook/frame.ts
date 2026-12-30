// Which sheets are pages of a notebook: those have its sections over them and the pages of the open one down their side.

import { isProjectProps } from '../../../../shared/project-file';
import { notebookOf } from '../../../../shared/notebooks';
import { folderOfTab, typeOfTab } from '../../state/noteTypes';
import { getState } from '../../state/store';
import type { TabState } from '../../state/workspace';

export interface Frame {
  /** The notebook whose sections are shown, when there is one. */
  book: string | null;
  /** The section it is on; none on the list of all the notes. */
  section?: string;
  /** The page itself. */
  page?: string;
  /** It has ways about of its own and needs the room: the other pages stay behind their button. */
  whole?: boolean;
}

/** The list of every note, narrowed to those in no notebook. */
export const APART = 'apart';

export const LIST_WIDE = 279;
/** From this wide a sheet has the pages down its side; under it they are behind a button. */
export const LIST_FROM = 1040;

export function frameOf(tab: TabState, books: readonly string[], last: string | null): Frame | null {
  const { path } = tab;
  if (tab.type === 'note' || tab.type === 'canvas') {
    const book = path ? notebookOf(path, books) : null;
    if (!book || !path) return null;
    const whole = tab.mode === 'page' && isProjectProps(getState().byPath.get(path)?.props);
    return { book, section: path.slice(0, path.lastIndexOf('/')), page: path, whole };
  }
  if (tab.type === 'binder') {
    const book = path ? notebookOf(path, books) : last;
    return { book, section: path && book ? path : undefined };
  }
  return tab.type === 'type' && !folderOfTab(tab) && ['note', undefined].includes(typeOfTab(tab)) ? { book: last } : null;
}
