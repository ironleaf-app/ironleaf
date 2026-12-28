// What was agreed in meetings and is still open: who has it, and each thing ticked where it stands. Beside the list a few
// of them; on its own all of them, under the meetings they come from.

import { useMemo } from 'react';
import * as A from '../../../state/actions';
import { Part } from '../../kit/parts';
import { Jobs } from '../../work/JobRows';
import type { Job, JobsApi } from '../../work/jobs';
import { shortDay } from '../meeting/say';
import { loadOf } from '../projects/Band';
import type { Meeting } from './data';
import { Beside, Only, useWhose } from './whose';

const useOwners = (jobs: readonly Job[], me: string) => useWhose(jobs, useMemo(() => loadOf(jobs, me), [jobs, me]), (j) => loadOf([j], me)[0].id, 'Who has them');

export function AgreedBeside({ jobs, api, me }: { jobs: readonly Job[]; api: JobsApi; me: string }) {
  const { at, theirs, figure } = useOwners(jobs, me);
  return (
    <Part name="Agreed, and still open" count={jobs.length}>
      {figure}
      <Jobs key={at ?? ''} jobs={theirs} api={api} name={at ? `What ${at} has` : 'Agreed, and still open'} limit={6} />
    </Part>
  );
}

export function AgreedAll({ jobs, api, me, meetings, today, glance }: { jobs: readonly Job[]; api: JobsApi; me: string; meetings: readonly Meeting[]; today: string; glance: string }) {
  const { at, theirs, figure, all } = useOwners(jobs, me);
  const from = meetings.filter((m) => m.note).map((m) => ({ m, jobs: theirs.filter((j) => j.t.path === m.note!.path) })).filter((x) => x.jobs.length);
  return (
    <Beside side={figure && <Part name="Who has them">{figure}</Part>}>
      {at && <Only all={all}>Only what {at === me ? 'you have' : `${at} has`}.</Only>}
      {from.map(({ m, jobs }) => (
        <Part key={m.key} name={<button type="button" className="pp-from" onClick={(e) => A.openPath(m.note!.path, { where: A.whereOf(e) })}>{m.name}</button>} count={shortDay(m.day, today)}>
          <Jobs jobs={jobs} api={api} name={`Agreed in ${m.name}`} where={false} glance={glance} />
        </Part>
      ))}
    </Beside>
  );
}
