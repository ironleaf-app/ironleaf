// Tasks put in their new shape: what each note would become, seen first, then a copy made that way beside the notes. The
// open notes are never touched, and every changed note's original is kept in the copy.
import { useEffect, useState } from 'react';
import type { TidyReport } from '../../../shared/vault-tidy';
import { Wait } from '../desk/kit/parts';
import { Ask } from '../desk/sheets/places/Ask';
import { showError, useApp } from '../state/store';

/** What each note would become, then a copy made that way: the notes themselves are never touched. */
export function VaultTidyDialog({ onClose }: { onClose(): void }) {
  const canEdit = useApp((s) => s.canEdit);
  const [plan, setPlan] = useState<{ report: TidyReport; words: string } | null>(null);
  const [done, setDone] = useState<{ folder: string; words: string } | null>(null);
  useEffect(() => {
    window.nv.vaultTidy.preview().then(setPlan, (err) => (showError(err), onClose()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const some = !plan || !!plan.report.changed;
  return (
    <Ask
      title={done ? 'The copy is ready' : some ? 'Put tasks in their new shape?' : 'Your tasks are in the new shape'}
      say={done ? `It is at ${done.folder}, with every changed note’s original beside it.` : some ? 'Each project gets one list, with what came up in its meetings on it. A copy is made that way, and your notes stay as they are.' : 'There is nothing to change.'}
      ok={some && !done ? 'Make the copy' : undefined}
      onGo={plan && canEdit ? async () => setDone(await window.nv.vaultTidy.tidyCopy()) : undefined}
      onClose={onClose}
    >
      {!plan ? <Wait lines={4} name="Reading your notes" /> : (done || some) && <p className="pl-names sl-lines">{(done ?? plan).words}</p>}
    </Ask>
  );
}
