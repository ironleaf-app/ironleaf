// Above a page made for one reader, once the page it came from has changed: how many lines, and each of them old and new
// with one press to take it.

import { Fragment, useState, useSyncExternalStore } from 'react';
import { pieceChanged, plainLine } from '../../../../shared/line-said';
import type { PageChange } from '../../../../shared/readers/changed';
import { inWords } from '../../../../shared/noticed/say';
import { nameInLine } from '../../../../shared/notes-list';
import { Btn, Word } from '../../desk/kit/parts';
import { useReading } from '../../desk/kit/reading';
import * as A from '../../state/actions';
import { useApp } from '../../state/store';
import type { NotePart, NotePlace } from '../types';
import { again, hearAgain, leaveChange, takeChange, turns } from './state';

/** A line with the piece that differs from the other one marked. */
function Marked({ line, piece, as }: { line: string; piece?: string; as: 'del' | 'ins' }) {
  const at = piece ? line.indexOf(piece) : -1;
  if (at < 0) return <>{line}</>;
  const As = as;
  return <>{line.slice(0, at)}<As>{piece}</As>{line.slice(at + piece!.length)}</>;
}
/** A line as it reads; of a table, only the rows the other one doesn't have. */
const said = (l: string, other?: string): string => {
  if (!/^\s*\|/.test(l)) return plainLine(l);
  const rows = (t: string) => t.split(/(?<=\|)\s+(?=\|)/).filter((r) => !/^\|(?:\s*:?-{2,}:?\s*\|)+$/.test(r)).map(plainLine);
  const had = other ? rows(other) : [];
  return rows(l).filter((r) => !had.includes(r)).join('; ');
};

function One({ c, path, text, canEdit }: { c: PageChange; path: string; text: string; canEdit: boolean }) {
  const [was, now] = [said(c.was, c.now), said(c.now, c.was)];
  const piece = c.is === 'changed' ? pieceChanged(was, now) : null;
  const plain = c.next && c.next.replace(/\n/g, ' ') !== c.now ? c.next : null;
  return (
    <li>
      <dl>
        {was && <><dt>{c.is === 'gone' ? 'Taken out' : 'It said'}</dt><dd><Marked line={was} piece={piece?.out} as="del" /></dd></>}
        {c.now && <><dt>{c.is === 'new' || !was ? 'Added' : 'Now'}</dt><dd><Marked line={now || 'That row is gone'} piece={piece?.in} as="ins" /></dd></>}
        {c.is === 'changed' && (plain || c.next === null) && <Fragment><dt>Here</dt><dd>{plain ? said(plain) : `${said(c.mine ?? '')} You put this one another way, so change it as you see fit.`}</dd></Fragment>}
      </dl>
      {canEdit && (
        <div>
          {c.next !== null && <Btn onClick={() => void takeChange(path, c)}>{c.is === 'gone' ? 'Take it out here' : c.is === 'new' ? 'Add it here' : 'Take it'}</Btn>}
          <Btn kind="quiet" onClick={() => void leaveChange(path, c, text).then(again)}>{c.next === null ? 'I have seen it' : 'Leave it'}</Btn>
        </div>
      )}
    </li>
  );
}

function MovedAbove({ path, text, canEdit, isPrivate }: NotePlace) {
  const revision = useApp((s) => s.revision);
  const turn = useSyncExternalStore(hearAgain, turns);
  // Only a page that says it came from another is asked about.
  const mine = !isPrivate && /^from_page:/m.test(text.slice(0, 2000));
  const got = useReading(mine ? path : null, [revision, text, turn], () => window.nv.readers.moved(path, text), 400);
  const [open, setOpen] = useState(false);
  if (!got) return null;
  const n = got.changes.length;
  return (
    <div className="n-bar x-said x-moved">
      <p role="status">The page this came from has changed: {inWords(n)} {n === 1 ? 'line' : 'lines'}.</p>
      <Btn aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Put them away' : n === 1 ? 'See it' : 'See them'}</Btn>
      {open && (
        <div className="d-scroll">
          <ul>{got.changes.map((c) => <One key={c.key} c={c} path={path} text={text} canEdit={canEdit} />)}</ul>
          <p>From <Word onClick={() => A.openPath(got.path, { where: 'beside' })}>{nameInLine(got.title)}</Word>.</p>
        </div>
      )}
    </div>
  );
}
export const readersNote: NotePart = {
  Says: MovedAbove,
};
