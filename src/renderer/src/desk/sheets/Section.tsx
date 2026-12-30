// A section of a notebook with no page in it yet. Its tabs and its (empty) list of pages are round it already
// (desk/notebook/), so all that is left to say is how to start one.

import { useEffect } from 'react';
import { notebookAt, useNotebook, useNotebookAt } from '../../state/notebooks';
import { useApp } from '../../state/store';
import type { SheetProps } from '../sheet';
import { Btn, None, SheetPage } from '../kit/parts';
import { goNotebook, goSection, newPage, newSection, openNotebooks } from '../notebook/acts';
import { prompt } from '../../components/Dialogs';

export function SectionSheet({ tab, focused }: SheetProps) {
  const canEdit = useApp((s) => s.canEdit);
  const book = useNotebook(useNotebookAt(tab.path));
  const section = book?.sections.find((s) => s.folder === tab.path) ?? null;
  // Pages have come to it since, or it was only the way to the notebooks.
  useEffect(() => {
    if (!focused) return;
    if (!tab.path || !notebookAt(tab.path)) openNotebooks('instead');
    else if (section?.count) goSection(section, 'instead');
    else if (book && !section && book.sections.length) goNotebook(book.folder, 'instead');
  }, [focused, tab.path, book, section]);
  if (!book) return <SheetPage tab={tab} title="Notebooks">{null}</SheetPage>;
  return (
    <SheetPage tab={tab} title={section && !section.loose ? section.name : book.name} crumb={<></>}>
      {section ? (
        <None title="Nothing in this section yet." act={<><Btn kind="main" disabled={!canEdit} onClick={() => void newPage(section)}>New page</Btn><Btn disabled={!canEdit} onClick={() => void newPage(section, { free: true })}>New free page</Btn></>}>
          A page is written from top to bottom. On a free page you click anywhere and type.
        </None>
      ) : (
        <None title="No sections in this notebook yet." act={<Btn kind="main" disabled={!canEdit} onClick={() => void prompt('New section', { placeholder: 'What is it called?', ok: 'Make it' }).then((name) => name && newSection(book, name))}>New section</Btn>}>
          Sections are the coloured tabs along the top, and each holds its own pages.
        </None>
      )}
    </SheetPage>
  );
}
