// Big files coming in, on a slip at the corner of the desk while any are: how far each has got, and pause, carry on or
// cancel. A file from this computer carries on by itself after a restart.

import { Btn, Meter } from '../desk/kit/parts';
import { showError } from '../state/store';
import { importWords, useImports } from '../state/vaultFiles';

export function ImportsStrip() {
  const { list } = useImports();
  if (!list.length) return null;
  const stop = (id: string, away: boolean) => void window.nv.vfiles.importStop(id, away).catch(showError);
  return (
    <aside className="tm-coming" aria-label="Files coming in" aria-live="polite">
      <h2 className="d-sub">{list.length === 1 ? 'A big file is coming in' : `${list.length} big files are coming in`}</h2>
      <ul>
        {list.map((s) => (
          <li key={s.id}>
            <b title={s.rel ?? s.name}>{s.name}</b>
            <Meter done={s.received} of={s.size} say={importWords(s)} />
            <span className="tm-coming-acts">
              {s.state === 'running' && <Btn kind="quiet" onClick={() => stop(s.id, false)}>Pause</Btn>}
              {(s.state === 'paused' || s.state === 'failed') && s.from === 'path' && <Btn kind="quiet" onClick={() => void window.nv.vfiles.importResume(s.id).catch(showError)}>Carry on</Btn>}
              <Btn kind="quiet" title="Stop, and take away what has come in so far" onClick={() => stop(s.id, true)}>Cancel</Btn>
            </span>
          </li>
        ))}
      </ul>
    </aside>
  );
}
