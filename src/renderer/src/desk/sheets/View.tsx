// A saved view: the notes a folder or a tag gives, laid out as its file says. The file (Views/<name>.view.json, or a
// .base from another notes app) holds only how to look at them. What is changed here is written into the notes.

import { useCallback, useEffect, useMemo } from 'react';
import type { PropValue } from '../../../../shared/frontmatter';
import { isBasePath, readViewFile, writeViewFile } from '../../../../shared/base-file';
import { formRefFor } from '../../../../shared/view-forms';
import { isKanban, suggestDisplay, viewName, type ViewDef } from '../../../../shared/views';
import { HereNow } from './note/Here';
import type { MenuItem } from '../../components/Menu';
import { linkTarget } from '../../lib/links';
import { docs } from '../../state/docs';
import { importCsv } from '../../state/importCsv';
import { setWorkspace } from '../../state/layout';
import { fileMenu } from '../../state/menus';
import { chooseSource, copyAsBase, exportViewCsv, newNoteInView } from '../../state/savedViews';
import { showError, toast, useApp, useReading } from '../../state/store';
import * as W from '../../state/workspace';
import { openFormDialog } from '../../views/saved/FormDialog';
import { Btn, None, PickOne, Wait } from '../kit/parts';
import type { SheetProps } from '../sheet';
import { NotesPage } from './view/NotesPage';
import { howMany } from './view/say';
import { useNotes } from './view/useNotes';
import { useViewFile } from './view/useViewFile';

const copied = (words: string, say: string) => void navigator.clipboard.writeText(words).then(() => toast(say), showError);

export function ViewSheet({ tab }: SheetProps) {
  const path = tab.path!;
  const canEdit = useApp((s) => s.canEdit);
  const { text, setText, failed } = useViewFile(path);
  const { def, problem, where, views, index, notes: unused } = useMemo(() => readViewFile(path, text ?? '', tab.section?.startsWith('index:') ? Number(tab.section.slice(6)) : tab.section?.slice(5)), [path, text, tab.section]);
  /** How it looks, written to its file; without a licence it changes here and is not kept. */
  const change = useCallback((patch: Partial<ViewDef>) => {
    const next = writeViewFile(path, text ?? '', { ...def, ...patch }, index);
    if (canEdit) docs.update(path, next, 'view');
    else setText(next);
  }, [def, canEdit, path, text, index]);
  const notes = useNotes(def, where);
  const { rows, source } = notes;
  const reading = useReading();
  const add = useCallback((values: Record<string, PropValue>) => void newNoteInView(def, values).catch(showError), [def]);

  // A view made before its notes had anything to show takes the usual columns once they do. A .base from elsewhere is
  // never written to just by opening it.
  useEffect(() => {
    if (text === null || problem || isBasePath(path) || def.columns.length || def.cardProps.length || def.groupBy || def.dateProp) return;
    const s = suggestDisplay(source);
    if (s.columns.length) change({ columns: s.columns, groupBy: s.groupBy, dateProp: s.dateProp, cardProps: s.cardProps, ...(s.cover ? { cover: s.cover } : {}) });
  }, [source, def, text, problem, path, change]);

  const name = viewName(path);
  const kanban = isKanban(def);
  const [one, more] = kanban ? ['card', 'cards'] : ['note', 'notes'];
  const from = def.source.kind === 'folder' && def.source.value ? `in ${def.source.value.replaceAll('/', ' / ')}` : def.source.kind === 'tag' ? `tagged ${def.source.value}` : where.length ? 'this file asks for' : 'in all';
  const other = () => void chooseSource().then((s) => s && change({ source: s }));
  const menu = (): MenuItem[] => [
    { label: 'Show other notes', icon: 'views', disabled: kanban, run: other },
    { label: 'Put it in a note', icon: 'link', disabled: !!problem, hint: 'Copies it', run: () => copied(`![[${linkTarget(path)}${views.length > 1 ? `#${views[index]}` : ''}]]`, 'Copied. Paste it into a note and the view shows there.') },
    { separator: true },
    { label: 'Fill in its form', icon: 'text', disabled: !canEdit, run: () => openFormDialog({ viewPath: path }) },
    { label: 'Copy a link to its form', icon: 'link', run: () => copied(formRefFor(path), 'Copied. It opens the form from any note.') },
    { separator: true },
    { label: 'Save a copy as .base', icon: 'file', disabled: kanban || /\.base$/i.test(path), hint: 'For other notes apps', run: () => void copyAsBase(path, def) },
    { label: 'Save as a spreadsheet', icon: 'download', disabled: !rows.length, run: () => void exportViewCsv(name, def, rows) },
    { label: 'Bring in a spreadsheet', icon: 'table', disabled: !canEdit, run: () => void importCsv() },
    { separator: true },
    { label: 'The view’s own file', icon: 'file', submenu: fileMenu(path) },
  ];

  return (
    <NotesPage
      tab={tab}
      title={name}
      lede={failed || text === null || reading ? ' ' : `${source.length ? howMany(source.length, true) : 'No'} ${source.length === 1 ? one : more} ${from}${rows.length < source.length ? `, ${howMany(rows.length)} of them shown` : ''}.`}
      words={[one, more] as [string, string]}
      def={def}
      notes={notes}
      change={change}
      add={add}
      menu={menu}
      acts={<HereNow path={path} />}
      names={views.length > 1 && <PickOne name="The views in this file" value={String(index)} onChange={(i) => setWorkspace((ws) => W.setTabSection(ws, tab.id, `index:${i}`))} of={views.map((label, i) => ({ id: String(i), label }))} />}
      instead={
        failed ? <None title="This view can’t be opened">{failed}</None>
        : text === null || reading ? <Wait lines={9} name="Opening the view" />
        : !source.length && !kanban ? (
          <None title="Nothing here yet" act={<>{canEdit && <Btn kind="main" onClick={() => add({})}>Write the first</Btn>}{canEdit && <Btn onClick={other}>Show other notes</Btn>}</>}>
            {def.source.kind === 'tag' ? `Tag a note ${def.source.value}, or write one here, and it shows straight away.` : 'Write a note here and it shows straight away, with a column for each of its properties.'}
          </None>
        ) : undefined
      }
    >
      {problem && <p className="d-said rc-loose" role="status">{problem}</p>}
      {!problem && unused.length > 0 && (
        <details className="d-said rc-loose">
          <summary>{unused.length === 1 ? 'One thing in this file isn’t' : `${howMany(unused.length, true)} things in this file aren’t`} used here. The file keeps {unused.length === 1 ? 'it' : 'them'}.</summary>
          <ul>{unused.map((n, i) => <li key={i}>{n}</li>)}</ul>
        </details>
      )}
    </NotesPage>
  );
}
