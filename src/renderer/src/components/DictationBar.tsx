// SPDX-License-Identifier: AGPL-3.0-or-later
// Floating dictation bar at the foot of the window (and inside Quick Capture):
// shows live voice waveform, elapsed time, live words heard, Pause, Done, Cancel,
// network-drop Retry, and an optional post-dictation Tidy step (note / letter / list)
// with Original vs Tidied comparison and Keep / Discard.

import { useEffect, useRef, useState } from 'react';
import { TIDY_MODES } from '../../../shared/dictate';
import { clockWords } from '../../../shared/recorder';
import {
  activeDictationTarget,
  cancelDictation,
  dictate,
  dictationElapsedMs,
  dictationLevelsNow,
  discardTidyDictation,
  dismissDictation,
  finishDictation,
  isDictating,
  keepTidyDictation,
  pauseDictation,
  resumeDictation,
  retryDictation,
  runTidyDictation,
  useDictation,
} from '../lib/dictation';
import { isPrivatePath } from '../../../shared/private';
import { getState, prefs } from '../state/store';
import { activeTab } from '../state/workspace';
import { useWorkspace } from '../state/layout';
import { isEnterKey } from '../lib/enterKey';
import { Icon } from './Icon';
import '../styles/dictation.css';

const BAR_COUNT = 28;

/** Live voice wave that truly follows the microphone signal (static meter under prefers-reduced-motion). */
function LiveWave({ paused, active }: { paused: boolean; active: boolean }) {
  const refs = useRef<(HTMLSpanElement | null)[]>([]);
  useEffect(() => {
    if (!active || paused) {
      for (const el of refs.current) if (el) el.style.setProperty('--dv-h', '0.14');
      return;
    }
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    const tick = () => {
      const levels = dictationLevelsNow();
      const offset = Math.max(0, levels.length - BAR_COUNT);
      if (reduced) {
        const latest = levels[levels.length - 1] ?? 0;
        const h = Math.max(0.14, Math.min(1, latest));
        for (const el of refs.current) if (el) el.style.setProperty('--dv-h', String(h));
      } else {
        for (let i = 0; i < BAR_COUNT; i++) {
          const el = refs.current[i];
          if (!el) continue;
          const v = levels[offset + i] ?? 0;
          const h = Math.max(0.14, Math.min(1, v));
          el.style.setProperty('--dv-h', String(h));
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, paused]);

  return (
    <span className="dv-wave" aria-hidden="true">
      {Array.from({ length: BAR_COUNT }, (_, i) => (
        <span
          key={i}
          className="dv-wave-bar"
          ref={(el) => {
            refs.current[i] = el;
          }}
        />
      ))}
    </span>
  );
}

const PHASE_LABEL: Record<string, string> = {
  starting: 'Opening microphone…',
  listening: 'Listening',
  hearing: 'Hearing',
  writing: 'Writing…',
  paused: 'Paused',
  error: 'Line dropped',
};

/** The last few words heard: enough to see it is listening, on one line. */
const lastWords = (text: string): string => {
  const words = text.trim().split(/\s+/);
  let out = '';
  while (words.length) {
    const next = `${words.at(-1)}${out ? ` ${out}` : ''}`;
    if (next.length > 34) break;
    out = next;
    words.pop();
  }
  return out;
};

export function DictationBar({ compact = false }: { compact?: boolean }) {
  const s = useDictation();
  const ws = useWorkspace();
  const tabKey = compact ? 'capture' : (activeTab(ws)?.id ?? '');
  const doneTabRef = useRef<string | null>(null);
  const [, setTick] = useState(0);

  // Auto-dismiss post-dictation Tidy bar when the person switches to a different note/page.
  useEffect(() => {
    if (s.active || s.phase !== 'done') {
      doneTabRef.current = null;
      return;
    }
    if (doneTabRef.current === null) {
      doneTabRef.current = tabKey;
      return;
    }
    if (doneTabRef.current !== tabKey) {
      dismissDictation();
    }
  }, [tabKey, s.active, s.phase]);

  // Tick elapsed clock while active and not paused.
  useEffect(() => {
    if (!s.active || s.phase === 'paused') return;
    const t = window.setInterval(() => setTick((n) => n + 1), 400);
    return () => window.clearInterval(t);
  }, [s.active, s.phase]);

  // Keyboard while dictating: Escape cancels, Enter finishes (IME-safe).
  useEffect(() => {
    if (!s.active && s.phase !== 'done' && s.phase !== 'error') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (s.active) cancelDictation();
        else if (s.tidy.status !== 'idle') discardTidyDictation();
        else dismissDictation();
        return;
      }
      if (s.active && isEnterKey(e) && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        finishDictation();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [s.active, s.phase, s.tidy.status]);

  if (s.phase === 'idle') return null;

  const elapsed = dictationElapsedMs(s);
  const paused = s.phase === 'paused';

  // Post-dictation Tidy step (only when the person presses a mode, beside the original with Keep & Discard).
  if (!s.active && s.phase === 'done') {
    const t = s.tidy;
    return (
      <div className={`dv-dock${compact ? ' is-compact' : ''}`} role="region" aria-label="Tidy dictation">
        {t.status === 'ready' && (
          <div className="dv-tidy-sheet" role="group" aria-label="Compare original and tidied text">
            <div className="dv-tidy-cols">
              <div className="dv-tidy-col">
                <span className="dv-tidy-head">Original</span>
                <p className="dv-tidy-text is-orig">{t.original}</p>
              </div>
              <div className="dv-tidy-col is-new">
                <span className="dv-tidy-head is-accent">
                  <Icon name="sparkle" size={12} />
                  {TIDY_MODES.find((m) => m.id === t.mode)?.label ?? 'Tidied'}
                </span>
                <p className="dv-tidy-text">{t.result}</p>
              </div>
            </div>
            <div className="dv-tidy-foot">
              <button type="button" className="button small" onClick={discardTidyDictation}>
                Discard
              </button>
              <button type="button" className="button small primary" onClick={keepTidyDictation}>
                <Icon name="check" size={13} /> Keep tidied
              </button>
            </div>
          </div>
        )}
        <div className="dv-bar is-done">
          <span className="dv-done-mark" aria-hidden="true">
            <Icon name="check" size={14} />
          </span>
          <span className="dv-done-label">
            {t.status === 'working'
              ? 'Tidying what you dictated…'
              : t.status === 'error'
                ? t.error
                : 'Dictated. Tidy as:'}
          </span>
          <span className="dv-tidy-modes" role="group" aria-label="Tidy options">
            {TIDY_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`button small${t.mode === m.id && t.status !== 'idle' ? ' primary' : ''}`}
                disabled={t.status === 'working'}
                title={m.hint}
                onClick={() => void runTidyDictation(m.id)}
              >
                {m.label}
              </button>
            ))}
          </span>
          <button type="button" className="icon-button dv-close" aria-label="Dismiss" title="Dismiss (Esc)" onClick={dismissDictation}>
            <Icon name="close" size={13} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`dv-dock${compact ? ' is-compact' : ''}`} role="region" aria-label="Dictation">
      {(s.error || s.failedCount > 0) && (
        <div className="dv-alert" role="alert">
          <Icon name="warning" size={13} />
          <span className="dv-alert-words">
            {s.error || 'Some speech could not be written down. The sound is kept.'}
          </span>
          {s.failedCount > 0 && (
            <button type="button" className="button small" onClick={retryDictation}>
              <Icon name="refresh" size={12} /> Try again
            </button>
          )}
          {!s.active && (
            <button type="button" className="icon-button dv-close" aria-label="Dismiss" onClick={dismissDictation}>
              <Icon name="close" size={12} />
            </button>
          )}
        </div>
      )}
      {s.active && (
        <div className={`dv-bar${paused ? ' is-paused' : ''}${s.phase === 'hearing' ? ' is-hearing' : ''}`}>
          <span className="dv-live-dot" aria-hidden="true" />
          <LiveWave paused={paused} active={s.active} />
          <span className="dv-time" aria-label="Elapsed dictation time">
            {clockWords(elapsed)}
          </span>
          <span className="dv-heard" aria-live="polite">
            {s.preview ? (
              <span className="dv-heard-text">{lastWords(s.preview)}</span>
            ) : (
              <span className="dv-heard-phase">{PHASE_LABEL[s.phase] ?? 'Listening'}</span>
            )}
          </span>
          <span className="dv-acts">
            <button
              type="button"
              className="button small"
              onMouseDown={(e) => e.preventDefault()}
              onClick={paused ? resumeDictation : pauseDictation}
              title={paused ? 'Resume dictation' : 'Pause dictation'}
            >
              <Icon name={paused ? 'play' : 'pause'} size={12} />
              {paused ? 'Resume' : 'Pause'}
            </button>
            <button
              type="button"
              className="button small"
              onMouseDown={(e) => e.preventDefault()}
              onClick={cancelDictation}
              title="Cancel dictation (Esc)"
            >
              Cancel
              {!compact && <kbd className="dv-kbd">Esc</kbd>}
            </button>
            <button
              type="button"
              className="button small primary"
              onMouseDown={(e) => e.preventDefault()}
              onClick={finishDictation}
              title="Finish dictation (Enter)"
            >
              <Icon name="check" size={12} /> Done
              {!compact && <kbd className="dv-kbd is-on-primary">↵</kbd>}
            </button>
          </span>
        </div>
      )}
    </div>
  );
}

/** Matches the configured push-to-talk key (AltRight, ControlRight, F8, Alt+Space). */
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
