// "Before it goes": what is worth a look on the left, the page as its reader will have it on the right. Nothing here has to
// be answered: it can be shared straight away.

import { useMemo, useState } from 'react';
import { readPage, type Said } from '../../../../shared/before/read';
import { plural } from '../../../../shared/words';
import { openMenu } from '../../components/Menu';
import { Btn, Pick, Slip, Wait } from '../../desk/kit/parts';
import { useBack } from '../../state/docs';
import { shareMenuItems } from '../../state/share';
import { Finds, useKnows } from './Finds';
import { Look } from './Look';
import { useNote } from './on';
import { closeBefore } from './open';
import { makeOneFor } from '../readers/open';
import { useShorter, type Shorter } from './Short';
import { Reader, saysAny } from '../theirs/Reader';
import { sendLater, useTheirs } from '../theirs/state';
import { openAtLine } from '../../state/actions';

export default function Before({ path }: { path: string }) {
  const on = useNote(path);
  const [who, setWho] = useState<string | null | undefined>(undefined);
  const knows = useKnows(on, who);
  const theirs = useTheirs(knows?.reader);
  const back = useBack(path);
  const [near, setNear] = useState<Said | null>(null);
  const page = useMemo(() => on && readPage(on.text), [on]);
  const [short, setShort] = useState<Shorter | null>(null);
  const cut = useShorter(on, short);
  // The line pointed at, wherever it stands now.
  const mark = near && (page?.says.find((s) => s.key === near.key) ?? null);
  const people = knows?.known ?? [];
  return (
    <Slip wide name="Before it goes" onClose={closeBefore} className="x-bf-slip">
      <div className="x-bf-two">
        <div className="x-bf-list d-scroll">
          <header>
            <h2>Before it goes</h2>
            {knows && page && (
              <p>{plural(page.words, 'word')}, for <Pick name="Who it is for" menu={() => [{ label: 'nobody I have said', checked: !knows.reader, run: () => setWho(null) }, ...people.slice(0, 200).map((n) => ({ label: n, checked: n === knows.reader, run: () => setWho(n) }))]}>{knows.reader ?? 'whoever reads it'}</Pick></p>
            )}
          </header>
          {on && knows && saysAny(theirs) && <Reader of={theirs} onThen={(at) => void sendLater(path, theirs.who, at)} onOpen={(at) => (closeBefore(), openAtLine(at.path, at.line))} />}
          {on && knows && theirs !== undefined ? <Finds on={on} knows={knows} near={setNear} short={short} setShort={setShort} /> : <Wait lines={5} />}
        </div>
        {on && page ? <Look text={cut ? cut.now.shorter : page.text} path={path} title={on.title} near={cut ? null : mark} /> : <div className="x-bf-page" />}
      </div>
      <div className="d-slip-acts x-bf-foot">
        <span className="d-gap">{back && <span className="x-bf-back">What is on the back of it stays with you.</span>}</span>
        {on?.canEdit && !short && <Btn kind="quiet" onClick={() => (closeBefore(), makeOneFor(path))}>Make one for somebody else</Btn>}
        <Btn kind="quiet" onClick={closeBefore}>Close</Btn>
        {!short && <Btn kind="main" disabled={!on} onClick={(e) => openMenu(e.currentTarget, shareMenuItems(path))}>Share it</Btn>}
      </div>
    </Slip>
  );
}
