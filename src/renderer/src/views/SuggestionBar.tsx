// What the assistant has pencilled into this note, said once above it. The changes themselves stand in the words, each to
// keep or rub out where it is.

import { keysFor } from '../editor/keysFor';
import { Btn } from '../desk/kit/parts';
import { discardAllSuggestions, keepAllSuggestions, moveSuggestion, useSuggestions, useSuggestionsUnknown } from '../state/suggestions';

export function SuggestionBar({ path, reading, canEdit, onReview }: { path: string; reading: boolean; canEdit: boolean; onReview(): void }) {
  const entry = useSuggestions(path);
  const unknown = useSuggestionsUnknown(path);
  if (!entry) return null;
  const n = entry.hunks.length;
  const stale = entry.hunks.filter((h) => h.stale).length;
  const next = keysFor('suggestion-next');
  return (
    <div className="n-bar nv-protected" data-pencil role="region" aria-label="Suggested changes">
      <p>
        {n === 1 ? 'One change is' : `${n} changes are`} waiting in pencil.
        {stale > 0 && <span> {stale === n ? (n === 1 ? 'It is out of date.' : 'All are out of date.') : `${stale} out of date.`}</span>}
        {unknown && <span> The assistant couldn’t be told what still waits.</span>}
      </p>
      {reading ? (
        <Btn kind="quiet" title="See each change in the note" onClick={onReview}>Look through them</Btn>
      ) : (
        <Btn kind="quiet" title={`Go to the next change${next ? ` (${next})` : ''}`} onClick={() => moveSuggestion(path, 1)}>Next</Btn>
      )}
      <Btn kind="quiet" title="The note stays as it is" onClick={() => discardAllSuggestions(path)}>Rub {n === 1 ? 'it' : 'all'} out</Btn>
      {canEdit && n > stale && <Btn kind="main" title="Keep every change that is still in date" onClick={() => keepAllSuggestions(path)}>Keep {n === 1 ? 'it' : 'all'}</Btn>}
    </div>
  );
}
