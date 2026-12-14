// SPDX-License-Identifier: AGPL-3.0-or-later
// The first start's practice path (4.0): "I run an accounting or bookkeeping practice". One click sets up the client
// practice kit (the accounting setup, with the made-up starter firm unless the tick is taken off) and opens a new
// client page with its name ready to type.

import { useState } from 'react';
import { STARTER_FIRM } from '../../../../shared/setups/starter-firm';
import { Icon } from '../../components/Icon';
import { startPractice } from '../../state/clients';
import { useApp } from '../../state/store';
import '../../styles/clients.css';

export function PracticePath({ onStarted }: { onStarted?(): void }) {
  const canEdit = useApp((s) => s.canEdit);
  const [examples, setExamples] = useState(true);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    const made = await startPractice(examples);
    setBusy(false);
    if (made) onStarted?.();
  };
  return (
    <div className="fr-practice" data-path="practice">
      <span className="fr-path-icon" aria-hidden="true">
        <Icon name="briefcase" size={18} />
      </span>
      <div className="fr-practice-words">
        <h3 className="fr-path-title">I run an accounting or bookkeeping practice</h3>
        <p className="fr-path-words">A page for each client with their entities, BAS cycle, ATO deadlines and the documents you’re waiting on. Never their tax file number.</p>
      </div>
      <label className="cl-start-tick">
        <input type="checkbox" checked={examples} onChange={(e) => setExamples(e.currentTarget.checked)} />
        Add {STARTER_FIRM}, a made-up practice with 5 example clients
      </label>
      <button type="button" className="button primary" disabled={!canEdit || busy} aria-busy={busy} onClick={() => void go()}>
        {busy ? 'Setting up…' : 'Set up my practice'}
      </button>
    </div>
  );
}
