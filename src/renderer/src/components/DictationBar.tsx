// SPDX-License-Identifier: AGPL-3.0-or-later
// Dictation over the desk: a strip that shows it is listening and the last words heard, then offers to tidy what was
// said. Also the key held down to talk. Quick Capture draws its own (capture/Dictation.tsx).

import { useEffect, useRef, useState } from 'react';
import { TIDY_MODES } from '../../../shared/dictate';
import { isPrivatePath } from '../../../shared/private';
import { clockWords } from '../../../shared/recorder';
import { Btn, Tool } from '../desk/kit/parts';
import { Level } from '../desk/sheets/meeting/Live';
import { activeDictationTarget, cancelDictation, dictate, dictationElapsedMs, dictationLevelsNow, discardTidyDictation, dismissDictation, finishDictation, isDictating, keepTidyDictation, pauseDictation, resumeDictation, retryDictation, runTidyDictation, useDictation } from '../lib/dictation';
import { isEnterKey } from '../lib/enterKey';
import { useWorkspace } from '../state/layout';
import { getState, prefs } from '../state/store';
import { activeTab } from '../state/workspace';

/** What is being dictated, with its keys (Enter finishes, Escape calls it off) and its clock. Going to another page puts
 *  the offer to tidy away. */
export function useDictationStrip(page: string) {
  const s = useDictation();
  const doneOn = useRef<string | null>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    if (s.active || s.phase !== 'done') doneOn.current = null;
    else if (doneOn.current === null) doneOn.current = page;
    else if (doneOn.current !== page) dismissDictation();
  }, [page, s.active, s.phase]);
  useEffect(() => {
    if (!s.active || s.phase === 'paused') return;
    const t = window.setInterval(() => tick((n) => n + 1), 400);
    return () => window.clearInterval(t);
  }, [s.active, s.phase]);
  useEffect(() => {
    if (!s.active && s.phase !== 'done' && s.phase !== 'error') return;
    const onKey = (e: KeyboardEvent) => {
      const plainEnter = s.active && isEnterKey(e) && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey;
      if (e.key !== 'Escape' && !plainEnter) return;
      e.preventDefault();
      e.stopPropagation();
      if (plainEnter) finishDictation();
      else if (s.active) cancelDictation();
      else if (s.tidy.status !== 'idle') discardTidyDictation();
      else dismissDictation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [s.active, s.phase, s.tidy.status]);
  return s;
}

const SAYS: Record<string, string> = { starting: 'Opening the microphone', listening: 'Listening', hearing: 'Hearing you', writing: 'Writing it down', paused: 'Paused' };
/** The end of what was heard, by whole words. */
const lastWords = (text: string): string => text.trim().split(/\s+/).reduceRight((out, w) => (out.length + w.length > 40 ? out.padEnd(41) : `${w} ${out}`), '').trim();
const keepFocus = (e: React.MouseEvent) => e.preventDefault();

export function DictationBar() {
  const s = useDictationStrip(activeTab(useWorkspace())?.id ?? '');
  if (s.phase === 'idle') return null;
  if (s.active) {
    const paused = s.phase === 'paused';
    return (
      <div className="pp-float" role="region" aria-label="Dictation" onMouseDown={keepFocus}>
        <Level paused={paused} read={dictationLevelsNow} />
        <p aria-live="polite">{s.error || (s.preview ? lastWords(s.preview) : (SAYS[s.phase] ?? SAYS.listening))}</p>
        <span>{clockWords(dictationElapsedMs(s))}</span>
        <Btn kind="quiet" onClick={paused ? resumeDictation : pauseDictation}>{paused ? 'Go on' : 'Pause'}</Btn>
        <Btn kind="quiet" title="Escape" onClick={cancelDictation}>Call it off</Btn>
        <Btn kind="main" title="Enter" onClick={finishDictation}>Done</Btn>
      </div>
    );
  }
  if (s.phase !== 'done')
    return (
      <div className="pp-float" role="alert">
        <p>{s.error || 'Some of it couldn’t be written down. The sound is kept.'}</p>
        {s.failedCount > 0 && <Btn onClick={retryDictation}>Try again</Btn>}
        <Tool icon="close" name="Put this away" onClick={dismissDictation} />
      </div>
    );
  const t = s.tidy;
  if (t.status === 'ready')
    return (
      <div className="pp-float" data-tidy role="region" aria-label="What you said, tidied">
        <div className="pp-tidy">
          <div><small>As you said it</small><p>{t.original}</p></div>
          <div><small>Tidied</small><p className="d-pencil">{t.result}</p></div>
        </div>
        <div className="d-slip-acts">
          <Btn kind="quiet" onClick={discardTidyDictation}>Leave it as I said it</Btn>
          <Btn kind="main" onClick={keepTidyDictation}>Keep the tidy one</Btn>
        </div>
      </div>
    );
  return (
    <div className="pp-float" role="region" aria-label="Tidy what you said">
      <p>{t.status === 'working' ? 'Tidying what you said.' : t.status === 'error' ? t.error : 'Written down. Tidy it as'}</p>
      {t.status !== 'working' && TIDY_MODES.map((m) => <Btn key={m.id} kind="quiet" title={m.hint} onClick={() => void runTidyDictation(m.id)}>{m.label}</Btn>)}
      <Tool icon="close" name="Put this away" onClick={dismissDictation} />
    </div>
  );
}

function matchesPushToTalk(e: KeyboardEvent, key: string): boolean {
  if (!key) return false;
  if (key === 'Alt+Space') return e.code === 'Space' && e.altKey && !e.ctrlKey && !e.metaKey;
  return e.code === key && !e.ctrlKey && !e.metaKey && (key.startsWith('Alt') || !e.altKey);
}

/** Global push-to-talk listener: hold the chosen key to dictate into any note, task or text box, release to finish. */
export function PushToTalkListener() {
  useEffect(() => {
    let holdTimer: number | null = null;
    let pttActive = false;

    const onDown = (e: KeyboardEvent) => {
      const p = prefs();
      if (!p.dictation || !p.dictationPushToTalk || !getState().canEdit) return;
      if (e.repeat || pttActive || holdTimer !== null) return;
      if (!matchesPushToTalk(e, p.dictationPushToTalk)) return;
      if (isDictating()) return;
      const found = activeDictationTarget();
      if (!found) return;
      e.preventDefault();
      holdTimer = window.setTimeout(() => {
        holdTimer = null;
        pttActive = true;
        const priv = !!found.notePath && isPrivatePath(found.notePath);
        void dictate(found.target, undefined, undefined, priv ? { windowsOnly: true } : undefined);
      }, 180);
    };

    const onUp = (e: KeyboardEvent) => {
      const key = prefs().dictationPushToTalk;
      if (!key) return;
      const isRelease = key === 'Alt+Space' ? e.code === 'Space' || e.key === 'Alt' : e.code === key;
      if (!isRelease) return;
      if (holdTimer !== null) {
        window.clearTimeout(holdTimer);
        holdTimer = null;
      }
      if (pttActive) {
        pttActive = false;
        finishDictation();
      }
    };

    const onBlur = () => {
      if (holdTimer !== null) {
        window.clearTimeout(holdTimer);
        holdTimer = null;
      }
      if (pttActive) {
        pttActive = false;
        finishDictation();
      }
    };

    window.addEventListener('keydown', onDown, true);
    window.addEventListener('keyup', onUp, true);
    window.addEventListener('blur', onBlur);
    return () => {
      if (holdTimer !== null) window.clearTimeout(holdTimer);
      window.removeEventListener('keydown', onDown, true);
      window.removeEventListener('keyup', onUp, true);
      window.removeEventListener('blur', onBlur);
    };
  }, []);
  return null;
}
