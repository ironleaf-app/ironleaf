// The focus timer, on a strip over the desk wherever you go: the task, the time left, and a way to pause or stop. When the
// time is up, what was spent is written on the task (state/focus.ts).

import { useEffect, useState } from 'react';
import { clockText, focusLeft } from '../../../../shared/focus-timer';
import { Btn } from '../../desk/kit/parts';
import * as A from '../../state/actions';
import { stopFocus, togglePause, useFocus } from '../../state/focus';
import { cleanTaskWords } from '../plan/plan';

export function FocusTimer() {
  const c = useFocus();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!c) return;
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [c]);
  const paused = !!c && c.pausedAt !== null;
  const left = c ? focusLeft(c, now) : 0;
  useEffect(() => {
    if (c && !paused && left <= 0) void stopFocus(true);
  }, [c, paused, left]);
  if (!c) return null;
  const words = cleanTaskWords(c.task.words);
  return (
    <div className="pp-float" role="timer" aria-label={`Focus on ${words}`}>
      <p>Focus on <button type="button" title="Open it where it is written" onClick={() => A.openAtLine(c.task.path, c.task.line)}>{words}</button></p>
      <span>{clockText(left)}</span>
      <Btn kind="quiet" onClick={togglePause}>{paused ? 'Go on' : 'Pause'}</Btn>
      <Btn title="The time spent is written on the task" onClick={() => void stopFocus()}>Stop</Btn>
    </div>
  );
}
