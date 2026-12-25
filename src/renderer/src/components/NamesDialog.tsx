// Names Windows can't keep: a dot or a space at the end, a name it has for itself. The slip shows each new name before
// anything changes, and one Undo puts them all back.

import { useEffect, useState } from 'react';
import { Btn, Wait } from '../desk/kit/parts';
import { Ask } from '../desk/sheets/places/Ask';
import { many } from '../desk/sheets/today/say';
import { showError, toast } from '../state/store';

const nameOf = (path: string) => path.split('/').pop()!;

export function NamesDialog({ onClose }: { onClose(): void }) {
  const [plan, setPlan] = useState<{ pairs: [string, string][]; notes: string[] } | null>(null);
  useEffect(() => {
    window.nv.names.preview().then(setPlan, (err) => (showError(err), onClose()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const n = plan?.pairs.length ?? 0;
  const rename = async () => {
    const words = await window.nv.names.repair();
    onClose();
    toast(words, { label: 'Undo', run: () => void window.nv.names.undo().then(toast, showError) }, 12_000);
  };
  const leave = () => void window.nv.names.leave().then((words) => (onClose(), toast(words)), showError);
  return (
    <Ask
      title={!plan || n ? `${n ? many(n, true) : 'Some'} ${n === 1 ? 'name' : 'names'} Windows can’t open` : 'Every name opens on Windows'}
      say={!plan || n ? 'Only the names change. Every word is kept, and links, boards and records follow.' : undefined}
      ok={!plan || n ? 'Rename them' : undefined}
      onGo={n ? rename : undefined}
      no={!plan || n ? 'Not now' : undefined}
      more={n > 0 && <Btn kind="quiet" onClick={leave}>Leave them as they are</Btn>}
      onClose={onClose}
    >
      {!plan ? <Wait lines={3} name="Reading the names" /> : (
        <>
          {n > 0 && <ul className="pl-names">{plan.pairs.map(([from, to]) => <li key={from}>{nameOf(to)}<small>Now {from.replaceAll('/', ' / ')}</small></li>)}</ul>}
          {plan.notes.map((line) => <p key={line} className="d-said">{line}</p>)}
        </>
      )}
    </Ask>
  );
}
