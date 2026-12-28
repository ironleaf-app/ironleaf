// Every note of one kind: every book, every idea, every place. How they are laid out comes from the kind and is kept
// with it (shared/note-types.ts).

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CLIENT_TYPE } from '../../../../shared/client-practice';
import type { PropValue } from '../../../../shared/frontmatter';
import { notesOfType, setTypeDisplay, typeView, type NoteType } from '../../../../shared/note-types';
import type { ViewDef, ViewLayout, ViewNote, ViewRow } from '../../../../shared/views';
import type { MenuItem } from '../../components/Menu';
import { roomOf } from '../../lib/openRules';
import * as A from '../../state/actions';
import { openModule } from '../../state/modules';
import { changeTypes, newNoteOfType, typeOfTab, typesProblem, useAllNoteTypes } from '../../state/noteTypes';
import { exportViewCsv } from '../../state/savedViews';
import { showError, useApp, usePrefs, useReading } from '../../state/store';
import { setGlance, setWhole } from '../glance';
import { Btn, None, SheetPage, Wait } from '../kit/parts';
import type { SheetProps } from '../sheet';
import { Clients } from './Clients';
import { NotesPage } from './view/NotesPage';
import { howMany } from './view/say';
import { useNotes } from './view/useNotes';

export function KindSheet(p: SheetProps) {
  const id = typeOfTab(p.tab)!;
  const type = useAllNoteTypes().find((t) => t.id === id);
  // The Clients pack has a page of its own for its kind.
  if (id === CLIENT_TYPE) return <Clients {...p} />;
  if (!type) return <SheetPage tab={p.tab} title="A kind of note"><None title="This kind isn’t here any more">It was taken away in Settings. Its notes are as they were, and show as notes.</None></SheetPage>;
  return <Kind {...p} type={type} />;
}

/** Laid out over days or in columns they take the whole desk; as a list, the one under the pointer shows beside them. */
const WIDE: readonly ViewLayout[] = ['board', 'calendar', 'timeline', 'map'];

function Kind({ tab, focused, type }: SheetProps & { type: NoteType }) {
  const { id } = type;
  const types = useAllNoteTypes();
  const canEdit = useApp((s) => s.canEdit);
  const { templatesFolder } = usePrefs();
  // Without a licence a change of look stays while the page is open.
  const [local, setLocal] = useState<ViewDef | null>(null);
  const def = useMemo(() => local ?? typeView(type), [local, type]);
  const change = useCallback((patch: Partial<ViewDef>) => {
    const next = { ...def, ...patch, source: { kind: 'all' as const } };
    if (canEdit) void changeTypes((c, ctx) => setTypeDisplay(c, ctx, id, next)).catch(showError);
    else setLocal(next);
  }, [def, canEdit, id]);
  const only = useCallback((all: ViewNote[]) => notesOfType(all, id, types, templatesFolder), [id, types, templatesFolder]);
  const found = useNotes(def, undefined, only);
  // Every one of them says its kind the same, so it is no column.
  const notes = useMemo(() => ({ ...found, props: found.props.filter((x) => x.key.toLowerCase() !== 'type') }), [found.props, found.rows, found.source, found.write]);
  const add = useCallback((values: Record<string, PropValue>) => void newNoteOfType(id, { values, where: 'tab', template: def.template }), [id, def.template]);
  const near = useCallback((r: ViewRow) => setGlance(tab.id, { path: r.path }), [tab.id]);
  const { rows, source } = notes;
  const wide = WIDE.includes(def.layout) && rows.length > 0;
  useEffect(() => (setWhole(tab.id, wide), () => setWhole(tab.id, false)), [tab.id, wide]);
  useEffect(() => {
    if (focused && rows[0]) near(rows[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when it is opened, not each time a note changes
  }, [tab.id, !!rows.length]);
  const reading = useReading();
  const words: [string, string] = [type.name.toLowerCase(), type.plural.toLowerCase()];
  const room = roomOf(id);
  const problem = typesProblem();
  const menu = (): MenuItem[] => [
    ...(room ? [{ label: `Open in ${room.name}`, icon: 'forward' as const, run: () => openModule(room.module, room.part) }] : []),
    ...(type.folder && id !== 'note' ? [{ label: 'Show their folder', icon: 'reveal' as const, hint: type.folder, run: () => A.revealInExplorer(type.folder) }] : []),
    { label: 'Save as a spreadsheet', icon: 'download', disabled: !rows.length, run: () => void exportViewCsv(type.plural, def, rows) },
  ];
  return (
    <NotesPage
      tab={tab}
      title={type.plural}
      lede={source.length > 0 && `${howMany(source.length, true)} ${source.length === 1 ? words[0] : words[1]}${rows.length < source.length ? `, ${howMany(rows.length)} of them shown` : ''}. `}
      hint={type.hint && `${type.hint.replace(/[.!?\s]+$/, '')}.`}
      words={words}
      def={def}
      notes={notes}
      change={change}
      add={add}
      menu={menu}
      near={near}
      type={id}
      instead={reading ? <Wait lines={9} name="Reading the notes" /> : !source.length ? <None title={type.empty.title} act={canEdit && <Btn kind="main" onClick={() => add({})}>New {words[0]}</Btn>}>{type.empty.line}</None> : undefined}
    >
      {problem && <p className="d-said rc-loose" role="status">{problem}</p>}
    </NotesPage>
  );
}
