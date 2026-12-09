// The focus timer's pill (3.1, 9 Dec 2026; state/focus.ts): small and floating at the foot of the window, wherever
// the person goes, with the task's words, the time left, Pause and Stop. When the time is up the time spent is
// written to the task's line ("[spent:: 25m]") and it says so.

import { useEffect, useState } from 'react';
import { clockText, focusLeft } from '../../../../shared/focus-timer';
import { stopFocus, togglePause, useFocus } from '../../state/focus';
import * as A from '../../state/actions';
import { Icon } from '../Icon';

export function FocusTimer() {
  const c = useFocus();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!c) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [c]);
  const left = c ? focusLeft(c, now) : 0;
  useEffect(() => {
    if (c && c.pausedAt === null && left <= 0) void stopFocus(true);
  }, [c, left]);
  if (!c) return null;
  const done = 1 - left / (c.minutes * 60_000);
  const paused = c.pausedAt !== null;
  return (
    <div className={`ft-pill${paused ? ' is-paused' : ''}`} role="timer" aria-label={`Focus on ${c.task.words}: ${clockText(left)} left`} style={{ '--ft-done': String(Math.min(1, Math.max(0, done))) } as React.CSSProperties}>
      <span className="ft-ring" aria-hidden="true" />
      <button type="button" className="ft-what" title={`Open the note with “${c.task.words}”`} onClick={() => A.openAtLine(c.task.path, c.task.line)}>
        <span className="ft-label">Focus</span>
        <span className="ft-words">{c.task.words}</span>
      </button>
      <span className="ft-time">{clockText(left)}</span>
      <button type="button" className="ft-btn" aria-label={paused ? 'Carry on' : 'Pause'} title={paused ? 'Carry on' : 'Pause'} onClick={togglePause}>
        <Icon name={paused ? 'play' : 'pause'} size={14} />
      </button>
      <button type="button" className="ft-btn" aria-label="Stop and write the time" title="Stop and write the time spent on the task" onClick={() => void stopFocus()}>
        <Icon name="stop" size={14} />
      </button>
    </div>
  );
}
