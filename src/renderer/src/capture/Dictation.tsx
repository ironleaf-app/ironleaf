// Speaking onto the slip: that it hears you and what it heard last, then the offer to tidy what was said. Enter
// finishes, Escape calls it off.

import { useEffect, useRef, useState } from 'react';
import { TIDY_MODES } from '../../../shared/dictate';
import { clockWords } from '../../../shared/recorder';
import { Btn, Tool } from '../desk/kit/parts';
import { cancelDictation, dictationElapsedMs, dictationLevelsNow, discardTidyDictation, dismissDictation, finishDictation, keepTidyDictation, pauseDictation, resumeDictation, retryDictation, runTidyDictation, useDictation } from '../lib/dictation';
import { isEnterKey } from '../lib/enterKey';

const SAYS: Record<string, string> = { starting: 'Opening the microphone', hearing: 'Hearing you', writing: 'Writing it down', paused: 'Paused' };
/** The end of what was heard, by whole words. */
const lastWords = (text: string) => {
  let out = '';
  for (const w of text.trim().split(/\s+/).reverse()) {
    if (out.length + w.length > 40) break;
    out = `${w} ${out}`;
  }
  return out.trim();
};

export function CaptureDictation() {
  const s = useDictation();
  const level = useRef<HTMLSpanElement>(null);
  const [, tick] = useState(0);
  const paused = s.phase === 'paused';
  useEffect(() => {
    if (!s.active || paused) return;
    const t = setInterval(() => {
      level.current?.style.setProperty('--loud', String(Math.min(1, dictationLevelsNow().at(-1) ?? 0)));
      tick((n) => n + 1);
    }, 120);
    return () => clearInterval(t);
  }, [s.active, paused]);
  useEffect(() => {
    if (s.phase === 'idle') return;
    const onKey = (e: KeyboardEvent) => {
      const done = s.active && isEnterKey(e) && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey;
      if (e.key !== 'Escape' && !done) return;
      e.preventDefault();
      e.stopPropagation();
      if (done) finishDictation();
      else if (s.active) cancelDictation();
      else if (s.tidy.status !== 'idle') discardTidyDictation();
      else dismissDictation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [s.active, s.phase, s.tidy.status]);

  if (s.phase === 'idle') return null;
  if (s.active)
    return (
      <div className="sl-voice" role="region" aria-label="Speaking" onMouseDown={(e) => e.preventDefault()}>
        <span ref={level} data-still={paused || undefined} aria-hidden="true" />
        <p aria-live="polite">{s.error || (s.preview ? lastWords(s.preview) : (SAYS[s.phase] ?? 'Listening'))}</p>
        <time>{clockWords(dictationElapsedMs(s))}</time>
        <Btn kind="quiet" onClick={paused ? resumeDictation : pauseDictation}>{paused ? 'Go on' : 'Pause'}</Btn>
        <Btn kind="quiet" title="Escape" onClick={cancelDictation}>Call it off</Btn>
        <Btn title="Enter" onClick={finishDictation}>Done</Btn>
      </div>
    );
  const t = s.tidy;
  if (t.status === 'ready')
    return (
      <div className="sl-voice" data-both role="region" aria-label="What you said, tidied">
        <div><small>As you said it</small><p>{t.original}</p></div>
        <div><small>Tidied</small><p>{t.result}</p></div>
        <span className="d-gap" />
        <Btn kind="quiet" onClick={discardTidyDictation}>Leave it as I said it</Btn>
        <Btn onClick={keepTidyDictation}>Keep the tidy one</Btn>
      </div>
    );
  return (
    <div className="sl-voice" role={s.error ? 'alert' : 'region'} aria-label="What you said">
      <p>{s.phase !== 'done' || s.error ? s.error || 'Some of it couldn’t be written down. The sound is kept.' : t.status === 'working' ? 'Tidying what you said' : t.status === 'error' ? t.error : 'Written down. Tidy it as'}</p>
      {s.failedCount > 0 && <Btn onClick={retryDictation}>Try again</Btn>}
      {s.phase === 'done' && t.status !== 'working' && TIDY_MODES.map((m) => <Btn key={m.id} kind="quiet" title={m.hint} onClick={() => void runTidyDictation(m.id)}>{m.label}</Btn>)}
      <Tool icon="close" name="Put this away" onClick={dismissDictation} />
    </div>
  );
}
