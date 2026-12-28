// The notes as a table: where each is and when it changed, and the facts most of them have, changed where they stand.

import { useCallback, useMemo, useState } from 'react';
import type { NoteListRow } from '../../../../../shared/notes-list';
import { columnLabel, defaultView, FIELD_FOLDER, FIELD_MODIFIED, FIELD_TAGS, FIELD_TITLE, primarySortPatch, sortsOf, type ViewDef, type ViewNote, type ViewRow } from '../../../../../shared/views';
import { plural } from '../../../../../shared/words';
import type { MenuItem } from '../../../components/Menu';
import { keep, kept } from '../view/book';
import { Grid } from '../view/Grid';
import { useNoteBook } from '../view/notes';
import { wayWords } from '../view/totals';
import { useNotes } from '../view/useNotes';

const FACTS = 4;

export function Table({ rows, chosen, onChoose, near }: { rows: readonly NoteListRow[]; chosen: ReadonlySet<string>; onChoose(next: ReadonlySet<string>): void; near(path: string): void }) {
  const [asked, setAsked] = useState<string[] | null>(() => kept<string[] | null>('nv-notes-cols', null));
  const [def, setDef] = useState<ViewDef>(() => ({ ...defaultView(), sort: { prop: FIELD_MODIFIED, dir: 'desc' } }));
  const only = useMemo(() => {
    const these = new Set(rows.map((r) => r.path));
    return (all: ViewNote[]) => all.filter((n) => these.has(n.path));
  }, [rows]);
  const notes = useNotes(def, undefined, only);
  const book = useNoteBook(def, notes, useCallback((r: ViewRow) => near(r.path), [near]));
  const { props } = notes;
  const tagged = rows.some((r) => r.tags?.length);
  // The facts most of them have: one only a note or two has would be a column of blanks.
  const cols = useMemo(() => {
    if (asked) return asked;
    const often = props.filter((p) => p.count >= Math.max(2, rows.length * 0.12) && !/^tags?$/i.test(p.key)).sort((a, b) => b.count - a.count).slice(0, FACTS);
    return [FIELD_FOLDER, ...often.map((p) => p.key), ...(tagged ? [FIELD_TAGS] : []), FIELD_MODIFIED];
  }, [asked, props, rows.length, tagged]);
  const put = (next: string[]) => (setAsked(next), keep('nv-notes-cols', next));
  const sort = sortsOf(def)[0];
  const by = (prop: string, dir: 'asc' | 'desc') => setDef({ ...def, ...primarySortPatch(def, { prop, dir }) });
  const groups = useMemo(() => [{ key: 'all', label: '', rows: notes.rows }], [notes.rows]);
  const menu = (col: string): MenuItem[] => [
    ...(['asc', 'desc'] as const).map((dir): MenuItem => ({ label: wayWords(book.kind(col), dir).replace(/^./, (c) => c.toLocaleUpperCase('en-AU')), icon: 'sort', checked: sort?.prop === col && sort.dir === dir, run: () => by(col, dir) })),
    ...(col === FIELD_TITLE ? [] : [{ separator: true } as const, { label: 'Take it off the table', icon: 'close', run: () => put(cols.filter((c) => c !== col)) } as const]),
  ];
  const add = (): MenuItem[] => {
    const off = [FIELD_FOLDER, FIELD_TAGS, FIELD_MODIFIED, ...props.map((p) => p.key)].filter((c) => !cols.includes(c));
    return [
      ...off.slice(0, 30).map((c): MenuItem => ({ label: columnLabel(def, c), icon: 'plus', run: () => put([...cols, c]) })),
      ...(asked ? [{ separator: true } as const, { label: 'The usual columns', icon: 'undo', run: () => (setAsked(null), keep('nv-notes-cols', null)) } as const] : []),
    ];
  };
  return (
    <Grid
      book={book}
      name="Notes"
      groups={groups}
      cols={cols}
      sort={sort && { col: sort.prop, dir: sort.dir }}
      heads={{ sort: (col) => by(col, sort?.prop === col && sort.dir === 'asc' ? 'desc' : 'asc'), more: { menu, add, order: put } }}
      total={(col) => (col === FIELD_TITLE ? plural(notes.rows.length, 'note') : '')}
      widths="nv-notes"
      picked={chosen}
      onPick={onChoose}
    />
  );
}
