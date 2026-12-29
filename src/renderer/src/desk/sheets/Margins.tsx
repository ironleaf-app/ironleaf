// Margins: everything written beside a line, gathered from every note, by the note it is in. One pressed opens its note
// at that line; all of them, or one note's, can be written out as a note of their own.

import { useMemo, useState } from 'react';
import { byPage, marginNote, type MarginPage } from '../../../../shared/margins';
import { linkFor } from '../../../../shared/relation-links';
import { shortDay, todayDay } from '../../../../shared/timeline';
import { plural } from '../../../../shared/words';
import * as A from '../../state/actions';
import { usePanel } from '../../state/comments';
import { goToMargin } from '../../parts/margins/margins';
import { getState, showError, useApp } from '../../state/store';
import { Btn, Find, None, Part, SheetPage, Wait } from '../kit/parts';
import { useReading } from '../kit/reading';
import type { SheetProps } from '../sheet';
import { plainLine } from '../words';

const FIRST = 40;

async function asNote(pages: readonly MarginPage[]): Promise<void> {
  const { notes } = getState();
  const title = pages.length === 1 ? `Margins of ${pages[0].title}` : `Margins, ${shortDay(todayDay())}`;
  const words = marginNote(pages, (p) => linkFor({ path: p.path, title: p.title }, notes), plainLine);
  await A.newNote(A.newNoteFolder(), 'tab', `# ${title}\n\n${words}\n`, title);
}

export function MarginsSheet({ tab }: SheetProps) {
  const revision = useApp((s) => s.revision);
  const byPath = useApp((s) => s.byPath);
  const canEdit = useApp((s) => s.canEdit);
  const { version } = usePanel();
  const got = useReading('margins', [revision, version], () => window.nv.comments.margins(), 500);
  const [find, setFind] = useState('');
  const [whole, setWhole] = useState(false);
  const pages = useMemo(() => {
    const words = find.trim().toLowerCase();
    const titleOf = (path: string) => byPath.get(path)?.title ?? A.titleOf(path);
    return byPage((got ?? []).filter((m) => !words || `${m.words} ${m.about} ${titleOf(m.path)}`.toLowerCase().includes(words)), titleOf);
  }, [got, find, byPath]);
  const n = pages.reduce((sum, p) => sum + p.all.length, 0);
  const write = (of: readonly MarginPage[]) => void asNote(of).catch(showError);
  let left = whole ? Infinity : FIRST;
  return (
    <SheetPage
      tab={tab}
      title="Margins"
      lede="What you wrote beside a line, from every note. It is kept apart from the words, so no export, printed page or link has it."
      acts={canEdit && n > 0 && <Btn onClick={() => write(pages)}>{find.trim() ? 'Write these out as a note' : 'Write them out as a note'}</Btn>}
    >
      {!got ? <Wait /> : !got.length ? (
        <None title="Nothing is written in a margin yet">In a note, put the cursor on a line and choose “Write in the margin” from its menu, or press Ctrl+Alt+N.</None>
      ) : (
        <>
          <div className="d-bar"><Find value={find} onChange={setFind} placeholder="Find in the margins" /></div>
          {!n && <None title="Nothing here matches" />}
          {pages.map((p) => {
            const shown = p.all.slice(0, Math.max(0, left));
            left -= p.all.length;
            return shown.length > 0 && (
              <Part key={p.path} name={<button type="button" className="d-name" onClick={() => A.openPath(p.path, { where: 'tab' })}>{p.title}</button>} count={p.all.length} acts={canEdit && <Btn kind="quiet" onClick={() => write([p])}>Write out</Btn>}>
                <ul className="h-margins">
                  {shown.map((m) => (
                    <li key={m.id}>
                      <button type="button" onClick={(e) => goToMargin(m, A.whereOf(e))}>
                        <span>{plainLine(m.about)}</span>
                        <b>{m.words}</b>
                      </button>
                    </li>
                  ))}
                </ul>
              </Part>
            );
          })}
          {!whole && n > FIRST && <Btn onClick={() => setWhole(true)}>All {plural(n, 'margin')}</Btn>}
        </>
      )}
    </SheetPage>
  );
}
