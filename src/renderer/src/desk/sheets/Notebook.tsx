// A research notebook: a folder's notes and files read as sources, and questions answered only from the ticked ones.

import type { NotebookState } from '../../../../main/notebook';
import { folderOfNotebookTab, NOTEBOOK_FOLDER } from '../../../../shared/notebook';
import { plural } from '../../../../shared/words';
import { openMenu, type MenuItem } from '../../components/Menu';
import { ViewHeader } from '../../views/ViewHeader';
import { Btn } from '../kit/parts';
import type { SheetProps } from '../sheet';
import { NotebookColumns } from './notebook/Columns';
import type { Thread } from './notebook/thread';

function Top({ nb, thread }: { nb: NotebookState; thread: Thread }) {
  const read = nb.sources.filter((s) => s.ticked && !s.missing).length;
  const earlier = (): MenuItem[] => [
    ...thread.saved.map((c) => ({ label: c.title, hint: plural(c.turns, 'question', 'questions'), checked: c.id === thread.id, run: () => void thread.open(c.id) })),
    { separator: true },
    { label: 'Throw this page away', icon: 'trash', danger: true, disabled: !thread.id, run: () => void thread.drop() },
  ];
  const toSources = (e: React.MouseEvent) => {
    const sources = e.currentTarget.closest('.cv-notebook')!.querySelector<HTMLElement>('.cv-sources')!;
    sources.scrollIntoView({ block: 'start' });
    sources.querySelector<HTMLElement>('.d-tick, button')?.focus({ preventScroll: true });
  };
  return (
    <header className="d-page-top">
      <div>
        <h1 className="d-title" tabIndex={-1}>{nb.name}</h1>
        <p className="d-lede">
          {nb.sources.length ? <>Answers come only from the <button type="button" className="d-link" onClick={toSources}>{read === 1 ? 'one source' : read ? `${read} sources` : 'sources'}</button> {read ? 'you’ve ticked' : 'you tick'}.</> : 'Give it something to read, then ask.'}
          {nb.capped ? ` The first ${nb.capped} are read.` : ''}
        </p>
      </div>
      <div className="d-page-acts">
        {thread.saved.length > 0 && <Btn kind="quiet" disabled={thread.busy} onClick={(e) => openMenu(e.currentTarget, earlier())}>Earlier questions</Btn>}
        {thread.turns.length > 0 && <Btn disabled={thread.busy} onClick={thread.clean}>Clean page</Btn>}
      </div>
    </header>
  );
}

export function NotebookSheet(p: SheetProps) {
  const folder = folderOfNotebookTab(p.tab.path) ?? '';
  return (
    <>
      <ViewHeader tab={{ ...p.tab, path: folder ? `${folder}/${NOTEBOOK_FOLDER}` : NOTEBOOK_FOLDER }} title="Research notebook" />
      <NotebookColumns key={folder} folder={folder} top={(nb, thread) => <Top nb={nb} thread={thread} />} />
    </>
  );
}
