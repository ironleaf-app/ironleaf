// What a folder holds that has a page of its own. Projects, people and meetings are left out of the notes, but a folder
// of them is not empty: there they list like the rest.

import { useMemo } from 'react';
import { noteRow, notesPageKeepsType, type NoteListRow } from '../../../../../shared/notes-list';
import { typeOfNote } from '../../../../../shared/note-types';
import { getNoteTypes } from '../../../state/noteTypes';
import { useApp, usePrefs } from '../../../state/store';

const NONE: NoteListRow[] = [];

/** Those in a folder; on the page of every note none; with no folder given, all there are. */
export function useKeptApart(folder?: string): NoteListRow[] {
  const notes = useApp((s) => s.notes);
  const { templatesFolder } = usePrefs();
  return useMemo(() => {
    if (folder === '') return NONE;
    const types = getNoteTypes();
    return notes.filter((n) => folder === undefined || n.path.startsWith(`${folder}/`)).flatMap((n) => {
      const typeId = typeOfNote(n, types, templatesFolder);
      const row = noteRow({ path: n.path, title: n.title, label: n.label, mtime: n.mtime, typeId, props: n.props, headings: n.headings, tags: n.tags });
      return typeId === null || notesPageKeepsType(typeId, row.kind) ? [] : [row];
    });
  }, [notes, folder, templatesFolder]);
}
