// A meeting being recorded while its note is out of sight: a strip over the desk that says which, and stops it. One left
// unfinished, or still being written up, says so here too.

import { useEffect } from 'react';
import { clockWords, isBusy } from '../../../shared/recorder';
import { Btn } from '../desk/kit/parts';
import { Level } from '../desk/sheets/meeting/Live';
import { usePencilledRecordings } from '../desk/sheets/meeting/pencil';
import { bare } from '../desk/sheets/meeting/say';
import { many } from '../desk/sheets/today/say';
import * as A from '../state/actions';
import { watchPhoneRecordings } from '../state/phone-recordings';
import { discardJob, finishJob, hasPanel, loadJobs, pauseRecording, resumeRecording, stopRecording, useElapsed, useRecorder } from '../state/recorder';
import { showError, useApp } from '../state/store';

export function RecordingPill() {
  const { live, jobs } = useRecorder();
  const vault = useApp((s) => s.vault?.path);
  const at = useElapsed(live);
  usePencilledRecordings(jobs);
  useEffect(() => {
    if (vault) void loadJobs().then(() => watchPhoneRecordings());
  }, [vault]);
  const go = (what: Promise<void>) => void what.catch(showError);
  const name = (note: string) => <button type="button" title="Open its note" onClick={() => A.openPath(note, { where: 'current' })}>{bare(A.displayName(note))}</button>;

  if (isBusy(live)) {
    if (!live.note || live.phase === 'starting' || hasPanel(live.note)) return null;
    const paused = live.phase === 'paused';
    return (
      <div className="pp-float" role="status" aria-label={paused ? 'Recording paused' : 'Recording'}>
        <Level paused={paused} />
        <p>{name(live.note)}</p>
        <span>{paused ? 'Paused' : clockWords(at)}</span>
        <Btn kind="quiet" onClick={paused ? resumeRecording : pauseRecording}>{paused ? 'Go on' : 'Pause'}</Btn>
        <Btn kind="danger-main" onClick={() => go(stopRecording())}>Stop</Btn>
      </div>
    );
  }
  const waiting = jobs.filter((j) => (j.working || j.interrupted) && !hasPanel(j.note));
  const job = waiting.find((j) => j.interrupted) ?? waiting[0];
  if (!job) return null;
  const alike = waiting.filter((j) => !!j.interrupted === !!job.interrupted);
  const more = alike.length > 1 && ` and ${many(alike.length - 1)} more`;
  return (
    <div className="pp-float" role="status">
      <p>{job.working ? <>Writing up {name(job.note)}{more}</> : <>{name(job.note)}{more} stopped part way. What was recorded is safe.</>}</p>
      {job.interrupted && <Btn kind="quiet" title="The recording goes to Recently deleted" onClick={() => go(discardJob(job.id))}>Throw it away</Btn>}
      {job.interrupted && <Btn kind="main" onClick={() => go(finishJob(job.id))}>Finish it</Btn>}
    </div>
  );
}
