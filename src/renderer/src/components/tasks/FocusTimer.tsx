// The focus timer, on a strip over the desk wherever you go: the task, the time left, who is at the door, and a way to
// pause or stop. A meeting about to begin, and whoever was let in, are said on a strip over it. When the time is up, what
// was spent is written on the task (state/focus.ts), and who came meanwhile is said until somebody has looked.

import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { atDoor, isShut, nearOf } from '../../../../shared/door';
import { clockText, focusLeft } from '../../../../shared/focus-timer';
import { clockAt, quote } from '../../../../shared/noticed/say';
import { Btn } from '../../desk/kit/parts';
import { POPOUT } from '../../lib/popout';
import * as A from '../../state/actions';
import { askDoor, comeBack, doneLooking, lookAhead, stillHere, stopFocus, togglePause, useDoor, useDoorAsked } from '../../state/focus';
import { useNotifications } from '../../state/notifications';
import { useApp } from '../../state/store';
import { cleanTaskWords } from '../plan/plan';

const DoorSlip = lazy(() => import('../../parts/day/DoorSlip').then((m) => ({ default: m.DoorSlip })));
const minuteOf = (ms: number) => { const d = new Date(ms); return d.getHours() * 60 + d.getMinutes(); };

export function FocusTimer() {
  const d = useDoor();
  const c = d.clock;
  const [asked] = useDoorAsked();
  const { items } = useNotifications();
  const [now, setNow] = useState(Date.now);
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  const vault = useApp((s) => s.vault?.path);
  useEffect(() => {
    if (vault && !POPOUT) void comeBack().catch(() => undefined);
  }, [vault]);
  const running = !!c;
  useEffect(() => {
    if (!running) return;
    const tick = () => setNow(Date.now());
    tick();
    const ids = [setInterval(tick, 1000), setInterval(stillHere, 60_000), setInterval(() => void lookAhead(), 600_000)];
    return () => ids.forEach(clearInterval);
  }, [running]);
  const paused = !!c && c.pausedAt !== null;
  const left = c ? focusLeft(c, now) : 0;
  useEffect(() => {
    if (c && !paused && left <= 0) void stopFocus(true);
  }, [c, paused, left]);
  const { from, to } = c ? { from: c.startedAt, to: Infinity } : d.over ?? { from: 0, to: -1 };
  const came = useMemo(() => atDoor(items, d, from, to), [items, d, from, to]);
  const slip = asked && <Suspense fallback={null}><DoorSlip came={came.knocked} onClose={() => askDoor(false)} /></Suspense>;
  const n = came.knocked.length;

  if (!c) {
    if (!d.over || (!n && !asked)) return null;
    return (
      <>
        {n > 0 && (
          <div className="pp-float" role="status">
            <p>{n} knocked while you worked on {quote(cleanTaskWords(d.over.words))}.</p>
            <Btn kind="quiet" onClick={doneLooking}>Later</Btn>
            <Btn onClick={() => askDoor(true)}>See who</Btn>
          </div>
        )}
        {slip}
      </>
    );
  }
  const words = cleanTaskWords(c.task.words);
  const near = nearOf(d, now);
  const meet = near && !seen.has(near.key) ? near : null;
  const guest = meet ? undefined : came.let.filter((x) => !seen.has(x.id)).at(-1);
  const put = (key: string) => setSeen((had) => new Set(had).add(key));
  return (
    <>
      <div className="pp-float" role="timer" aria-label={`Focus on ${words}`}>
        <p>Focus on <button type="button" title="Open it where it is written" onClick={() => A.openAtLine(c.task.path, c.task.line)}>{words}</button></p>
        <span>{clockText(left)}</span>
        <Btn kind="quiet" aria-haspopup="dialog" title="What arrives waits until you finish. Press to say who may come in" onClick={() => askDoor(true)}>{n ? `${n} knocked` : isShut(d, now) ? 'Door shut' : 'Door open'}</Btn>
        <Btn kind="quiet" onClick={togglePause}>{paused ? 'Go on' : 'Pause'}</Btn>
        <Btn title="The time spent is written on the task" onClick={() => void stopFocus()}>Stop</Btn>
      </div>
      {meet && (
        <div className="pp-float" role="status">
          <p>{quote(meet.name)} {meet.at > now ? 'begins' : 'began'} at {clockAt(minuteOf(meet.at))}.</p>
          <Btn kind="quiet" onClick={() => put(meet.key)}>I know</Btn>
          {meet.path && <Btn onClick={() => (put(meet.key), void A.openPath(meet.path!))}>Open its note</Btn>}
        </div>
      )}
      {guest && <Guest of={guest} onPut={() => put(guest.id)} />}
      {slip}
    </>
  );
}

const Guest = lazy(() => import('../../parts/day/DoorSlip').then((m) => ({ default: m.Guest })));
