// "Make one for…": who is going to read it, and it is made. The page itself isn't touched.

import { useDeferredValue, useEffect, useState } from 'react';
import type { ReaderKnown } from '../../../../shared/readers/types';
import { firstName } from '../../../../shared/letters';
import { Btn, Row, Rows, Find, Slip, Wait } from '../../desk/kit/parts';
import * as A from '../../state/actions';
import { useAi } from '../../state/ai';
import { showError, useApp } from '../../state/store';
import { closeOneFor } from './open';
import { makeFor } from './state';

/** Rows drawn before anything is typed; the rest are found by name. */
const FIRST = 8;

export default function MakeSlip({ path }: { path: string }) {
  // Used here, and one chosen that can answer. Without it the page is still made, with every line as it stands.
  const chosen = useApp((s) => s.settings?.ai.ready !== false);
  const ai = useAi() && chosen;
  const [known, setKnown] = useState<ReaderKnown[] | null>(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    void window.nv.readers.who(path).then(setKnown, (e) => (showError(e), closeOneFor()));
    return () => void window.nv.readers.stop().catch(() => undefined);
  }, [path]);
  const find = useDeferredValue(q.trim().toLowerCase());
  const make = async (who: string) => {
    setBusy(who);
    if (await makeFor(path, who, ai)) closeOneFor();
    else setBusy(null);
  };
  const open = (p: string) => (closeOneFor(), A.openPath(p, { where: 'beside' }));
  const found = (known ?? []).filter((k) => !find || `${k.name} ${k.is ?? ''}`.toLowerCase().includes(find)).slice(0, FIRST);
  const typed = q.trim() && !known?.some((k) => k.name.toLowerCase() === find) ? q.trim() : null;
  return (
    <Slip name="Make one for somebody" onClose={closeOneFor}>
      <div className="d-slip-in x-one">
        <h2>Make one for…</h2>
        <p>{ai ? 'Your AI chooses the lines they need and says them plainly, in a page of its own. A line whose figures or names it would change goes in as you wrote it.' : 'With no AI set up, every line goes over as it stands, in a page of its own, for you to cut.'} “{A.titleOf(path)}” isn’t touched, and what is on its back stays there.</p>
        {busy ? (
          <p role="status" className="x-one-busy">{ai ? `Choosing what ${firstName(busy)} needs…` : 'Making it…'}</p>
        ) : (
          <>
            <Find value={q} onChange={setQ} placeholder="A name, or who they are" autoFocus />
            {known ? (
              <Rows name="Whom it is for">
                {found.map((k) => (
                  <Row key={k.name} name={k.name} say={k.made ? 'Made already: open it' : k.is && k.is[0].toLocaleUpperCase() + k.is.slice(1)} onOpen={() => (k.made ? open(k.made) : void make(k.name))} menu={k.made ? () => [{ label: 'Make another', icon: 'plus', run: () => void make(k.name) }] : undefined} />
                ))}
                {typed && <Row key="typed" name={`For ${typed}`} say="As you put it" onOpen={() => void make(typed)} />}
                {!typed && !found.length && <li className="x-one-none">Type who will read it: “the neighbours”, say.</li>}
              </Rows>
            ) : <Wait lines={4} />}
          </>
        )}
      </div>
      <div className="d-slip-acts">
        <span className="d-gap" />
        {busy && ai ? <Btn onClick={() => void window.nv.readers.stop()}>Stop</Btn> : <Btn kind="quiet" onClick={closeOneFor}>Close</Btn>}
      </div>
    </Slip>
  );
}
