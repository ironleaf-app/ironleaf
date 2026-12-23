// SPDX-License-Identifier: AGPL-3.0-or-later
// Non-intrusive Community corner card asking happy free-edition users for a GitHub star.
// Never blocks the editor, never steals focus, never appears for paid/Supporter/Team/managed users,
// and permanently stays quiet once starred or dismissed.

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
import { useModal } from '../state/modals';
import { useRecorder } from '../state/recorder';
import { toast, useApp } from '../state/store';
import { useAccount } from './account/accountState';
import { Icon } from './Icon';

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

export function CommunityStarToast({ frameless = false, popout = false }: { frameless?: boolean; popout?: boolean }) {
  const account = useAccount();
  const noteCount = useApp((s) => s.notes.length);
  const vaultReady = useApp((s) => !!s.vault);
  const recorder = useRecorder();
  const modal = useModal();
  const [state, setState] = useState<StarPromptState>(() => readStorage());
  const [settled, setSettled] = useState(false);

  // Quietly record one local active calendar day once a vault is open.
  useEffect(() => {
    if (!vaultReady || frameless || popout) return;
    const today = isoDay(new Date());
    setState((prev) => {
      const next = recordActiveDay(prev, today);
      if (next !== prev) writeStorage(next);
      return next;
    });
  }, [vaultReady, frameless, popout]);

  // Wait 45s after vault load so startup stays serene and uninterrupted.
  useEffect(() => {
    if (!vaultReady || frameless || popout || settled) return;
    const timer = window.setTimeout(() => setSettled(true), STAR_SETTLE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [vaultReady, frameless, popout, settled]);

  const automated = typeof navigator !== 'undefined' && navigator.webdriver === true;
  const visible =
    settled &&
    vaultReady &&
    shouldShowStarPrompt(state, {
      now: Date.now(),
      noteCount,
      account,
      recording: isBusy(recorder.live),
      hasModal: !!modal,
      popout,
      frameless,
      automated,
    });

  if (!visible) return null;

  const onStar = () => {
    const next = markStarred(state, Date.now());
    writeStorage(next);
    setState(next);
    window.open(STAR_REPO_URL, '_blank', 'noopener,noreferrer');
    toast('Thank you for supporting Ironleaf on GitHub.');
  };

  const onLater = () => {
    const next = markSnoozed(state, Date.now());
    writeStorage(next);
    setState(next);
  };

  const onDismiss = () => {
    const next = markDismissed(state, Date.now());
    writeStorage(next);
    setState(next);
  };

  return (
    <aside className="star-prompt" role="region" aria-label="Support Ironleaf on GitHub">
      <div className="star-prompt-head">
        <span className="star-prompt-mark" aria-hidden="true">
          <Icon name="star" size={15} />
        </span>
        <div className="star-prompt-copy">
          <p className="star-prompt-title">Like this? Help us with a star!</p>
          <p className="star-prompt-body">Ironleaf is free and open source. A GitHub star helps more people find it.</p>
        </div>
        <button type="button" className="star-prompt-close" title="Don't ask again" aria-label="Don't ask again" onClick={onDismiss}>
          <Icon name="close" size={13} />
        </button>
      </div>
      <div className="star-prompt-actions">
        <button type="button" className="button primary star-prompt-btn" onClick={onStar}>
          <Icon name="star" size={13} />
          <span>Star on GitHub</span>
        </button>
        <button type="button" className="button star-prompt-later" onClick={onLater}>
          Later
        </button>
      </div>
    </aside>
  );
}
