import { useState } from 'react';
import type { CatalogueReview, ChatChanges } from '../../../shared/types';
import { errorMessage } from '../lib/errors';
import { openPath } from '../state/actions';

export default function ReviewChange({ review, canEdit }: { review: CatalogueReview; canEdit: boolean }) {
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [changes, setChanges] = useState<ChatChanges>();
  const [status, setStatus] = useState('');
  const [problem, setProblem] = useState('');

  async function apply() {
    setBusy(true);
    setProblem('');
    try {
      const result = await window.nv.ai.applyCatalogueReview(review.id);
      setChanges(result.changes);
      setStatus(result.text);
      setSaved(true);
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function undo() {
    if (!changes) return;
    setBusy(true);
    setProblem('');
    try {
      const r = await window.nv.ai.undo(changes.turnId);
      if (r.ok) {
        setStatus(r.words);
        setChanges(undefined);
      } else setProblem(r.words);
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const path = changes?.paths[0];
  return (
    <div className="chat-catalogue-review">
      <details open={!saved}>
        <summary>{review.title}</summary>
        <dl>
          {review.fields.map(({ label, values }) => (
            <div key={label}>
              <dt>{label}</dt>
              {values.map((value, i) => <dd key={i}>{value}</dd>)}
            </div>
          ))}
        </dl>
      </details>
      <div className="chat-actions-row">
        {!saved && <button className="btn primary" type="button" disabled={busy || !canEdit} onClick={() => void apply()}>Apply change</button>}
        {path && <button className="btn" type="button" onClick={() => openPath(path, { where: 'tab', reuse: true })}>Open {path.endsWith('.canvas') ? 'dashboard' : 'view'}</button>}
        {changes && <button className="btn" type="button" disabled={busy || !canEdit} onClick={() => void undo()}>Undo</button>}
      </div>
      {status && <p role="status">{status}</p>}
      {problem && <p role="alert">{problem}</p>}
    </div>
  );
}
