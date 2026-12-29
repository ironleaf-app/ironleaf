// SPDX-License-Identifier: AGPL-3.0-or-later
// A small paper in the corner that asks, once in a long while, for a star on GitHub. It never takes the keys, never
// shows to anyone who pays or is in a team, and never comes back once answered.

import { useEffect, useState } from 'react';
import { isoDay } from '../../../shared/days';
import { isBusy } from '../../../shared/recorder';
import {
  markDismissed,
  markSnoozed,
  markStarred,
  parseStarState,
  recordActiveDay,
  shouldShowStarPrompt,
  STAR_REPO_URL,
  STAR_SETTLE_DELAY_MS,
  STAR_STORAGE_KEY,
  type StarPromptState,
} from '../../../shared/star-prompt';
import { useShut } from '../state/focus';
import { useModal } from '../state/modals';
import { useRecorder } from '../state/recorder';
import { toast, useApp } from '../state/store';
import { useAccount } from './account/accountState';
import { Btn } from '../desk/kit/parts';

function readStorage(): StarPromptState {
  try {
    return parseStarState(localStorage.getItem(STAR_STORAGE_KEY));
  } catch {
    return { activeDays: [], snoozeCount: 0 };
  }
}

function writeStorage(next: StarPromptState): void {
  try {
    localStorage.setItem(STAR_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* private/restricted storage */
  }
}

export function CommunityStarToast({ popout }: { popout: boolean }) {
  const account = useAccount();
  const noteCount = useApp((s) => s.notes.length);
  const vaultReady = useApp((s) => !!s.vault);
  const recorder = useRecorder();
  const modal = useModal();
  const shut = useShut();
  const [state, setState] = useState<StarPromptState>(() => readStorage());
  const [settled, setSettled] = useState(false);

  // Quietly record one local active calendar day once a vault is open.
  useEffect(() => {
    if (!vaultReady || popout) return;
    const today = isoDay(new Date());
    setState((prev) => {
      const next = recordActiveDay(prev, today);
      if (next !== prev) writeStorage(next);
      return next;
    });
  }, [vaultReady, popout]);

  // Wait 45s after vault load so startup stays serene and uninterrupted.
  useEffect(() => {
    if (!vaultReady || popout || settled) return;
    const timer = window.setTimeout(() => setSettled(true), STAR_SETTLE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [vaultReady, popout, settled]);

  const automated = typeof navigator !== 'undefined' && navigator.webdriver === true;
  const visible =
    settled &&
    vaultReady &&
    shouldShowStarPrompt(state, {
      now: Date.now(),
      noteCount,
      account,
      recording: isBusy(recorder.live),
      hasModal: !!modal || shut,
      popout,
      automated,
    });

  if (!visible) return null;
  const keep = (next: StarPromptState) => (writeStorage(next), setState(next));
  return (
    <aside className="sl-star" aria-label="A star for Ironleaf">
      <p><b>Enjoying Ironleaf?</b> It is free and open. A star on GitHub helps other people find it.</p>
      <footer>
        <Btn kind="quiet" onClick={() => keep(markDismissed(state, Date.now()))}>Don’t ask again</Btn>
        <Btn kind="quiet" onClick={() => keep(markSnoozed(state, Date.now()))}>Later</Btn>
        <Btn
          onClick={() => {
            keep(markStarred(state, Date.now()));
            window.open(STAR_REPO_URL, '_blank', 'noopener,noreferrer');
            toast('Thank you. That helps.');
          }}
        >
          Give it a star
        </Btn>
      </footer>
    </aside>
  );
}
