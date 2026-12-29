// The week, read out in this PC's own voice: the line being read, which opens the note it stands on, and a way to pause, go
// back a bit, go faster or stop. Where the PC has no voice, the words can still be kept.

import { useEffect, useState } from 'react';
import { weekPage, type WeekPart, type WeekSaid } from '../../../../shared/noticed/day/week';
import { Btn, Word } from '../../desk/kit/parts';
import { isReading, onReadingChange } from '../../lib/ironleafAi';
import * as A from '../../state/actions';
import { backALine, cycleAudioSpeed, pauseAudioBriefing, readLines, resumeAudioBriefing, stopReading, useAudioPlayer } from '../../state/notebook';
import { keepPage, linkOf } from './keep';
import { stopWeek } from './week';

const KEY = 'the week, read out';
const PARTS: Record<WeekPart, string> = { open: 'Your week', late: 'Late', waiting: 'Waiting', coming: 'Coming', decided: 'Decided', finished: 'Done', close: 'Your week' };

export function ReadWeek({ of }: { of: WeekSaid }) {
  const p = useAudioPlayer();
  const [mute, setMute] = useState(false);
  const mine = p.path === KEY;
  useEffect(() => {
    setMute(false);
    void readLines(KEY, of.lines.map((l) => l.words)).then((ok) => setMute(!ok));
    return stopReading;
  }, [of]);
  // A note read aloud after it takes the voice.
  useEffect(() => onReadingChange(() => isReading() && stopWeek()), []);
  const line = of.lines[mine ? p.activeTurnIndex : 0];
  const over = mine && !p.playing && !p.paused && p.progress >= 1;
  const keep = () => void keepPage(weekPage(of, linkOf)).then((did) => did && (over || mute) && stopWeek());
  const open = () => line.from && void (line.from.line === undefined ? A.openPath(line.from.path) : A.openAtLine(line.from.path, line.from.line));
  if (mute)
    return (
      <div className="pp-float" role="alert">
        <p>This PC has no voice to read with. The words can be kept as a note.</p>
        <Btn kind="quiet" onClick={stopWeek}>Leave it</Btn>
        <Btn onClick={keep}>Keep it as a note</Btn>
      </div>
    );
  return (
    <div className="pp-float dy-read" data-tidy role="region" aria-label="Your week, read out">
      <small>{PARTS[line.part]}</small>
      <p>{line.from ? <Word plain title="Open the note it is from" onClick={open}>{line.words}</Word> : line.words}</p>
      <div className="d-slip-acts">
        <Btn onClick={over ? () => void readLines(KEY, of.lines.map((l) => l.words)) : p.playing ? pauseAudioBriefing : resumeAudioBriefing}>{over ? 'Read it again' : p.playing ? 'Pause' : 'Go on'}</Btn>
        <Btn kind="quiet" onClick={backALine}>Back a bit</Btn>
        <Btn kind="quiet" title={p.speed === 1 ? 'Read it faster' : `It reads at ${p.speed} times the usual now`} onClick={() => cycleAudioSpeed()}>{p.speed === 2 ? 'Usual speed' : 'Faster'}</Btn>
        <span className="d-gap" />
        <Btn kind="quiet" onClick={keep}>Keep it as a note</Btn>
        <Btn onClick={stopWeek}>{over ? 'Close' : 'Stop'}</Btn>
      </div>
    </div>
  );
}
