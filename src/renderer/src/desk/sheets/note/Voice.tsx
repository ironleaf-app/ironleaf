// A voice note while it is recorded, at the foot of its note where the recording will play from: how long, how loud,
// a mark at the moment you are at, and what to do with it.

import { useEffect, useState } from 'react';
import { markWords } from '../../../../../shared/voice-note';
import { openMenu } from '../../../components/Menu';
import { discardVoice, markNow, pauseVoice, setAutoMark, stopVoice, useVoice, voiceLevelsNow, voiceSeconds } from '../../../state/voiceNote';
import { Btn, Tool } from '../../kit/parts';
import { Level } from '../meeting/Live';

export function VoiceStrip({ path }: { path: string }) {
  const v = useVoice();
  const paused = v?.pausedAt != null;
  const here = v?.path === path;
  const [, tick] = useState(0);
  useEffect(() => {
    if (!here || paused) return;
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [here, paused]);
  if (!v || !here) return null;
  return (
    <div className="pp-strip" data-live role="group" aria-label="Voice note, recording">
      <b className="pp-strip-at">{markWords(voiceSeconds(v)).slice(1, -1)}</b>
      <Level paused={paused || v.saving} read={voiceLevelsNow} />
      {v.saving ? (
        <span role="status">Keeping it beside the note</span>
      ) : (
        <>
          <Btn kind="quiet" title="Put the time where you are writing (Ctrl+Alt+M)" onClick={markNow}>Mark this moment</Btn>
          <Btn kind="quiet" onClick={pauseVoice}>{paused ? 'Carry on' : 'Pause'}</Btn>
          <Btn onClick={() => void stopVoice()}>Stop and keep it</Btn>
          <Tool icon="more" name="More" onClick={(e) => openMenu(e.currentTarget, [{ label: 'Mark each new line', checked: v.autoMark, run: () => setAutoMark(!v.autoMark) }, { separator: true }, { label: 'Throw it away', icon: 'trash', danger: true, run: discardVoice }])} />
        </>
      )}
    </div>
  );
}
