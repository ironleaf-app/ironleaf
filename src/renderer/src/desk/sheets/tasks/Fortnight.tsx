// The fortnight ahead over the tasks: a brick for each, the late in a pile before today, what falls past it and what has no
// day after. A task is dropped on a day, or moved along from the keyboard, and pressing a day shows just that one.

import { useEffect, useMemo, useState } from 'react';
import { addDays, daysApart, type DayMark } from '../../../../../shared/hub';
import { FORTNIGHT, type TaskAt } from '../../../../../shared/task-days';
import { useApp } from '../../../state/store';
import { type DayLoad, Days, type DayThing } from '../../kit/figures';
import { waitingOn } from '../../../../../shared/task-deps';
import type { Job, JobsApi } from '../../work/jobs';
import { type Along, jobColumn, spotOf } from './along';
import { nameOf } from './bits';
import { carriesTask, carry, letGo } from './carry';
import { inOrderOf } from './List';

export function Fortnight({ jobs, done, api, along, at, onAt, low }: { jobs: readonly Job[]; /** How many were finished today. */ done: number; api: JobsApi; along: Along; at: TaskAt; onAt(next: TaskAt): void; low?: boolean }) {
  const { today } = api;
  const revision = useApp((s) => s.revision);
  const [marks, setMarks] = useState<Record<string, DayMark>>({});
  const last = addDays(today, FORTNIGHT - 1);
  useEffect(() => {
    let live = true;
    window.nv.hub.marks(today, last).then((m) => live && setMarks(m), () => undefined);
    return () => void (live = false);
  }, [today, last, revision]);
  const { of, before, after } = useMemo(() => {
    const by = new Map<string, Job[]>();
    for (const j of inOrderOf(inOrderOf(jobs, { by: 'when' }), { by: 'pressing' })) {
      const to = along.to(j);
      const col = !to ? jobColumn(j, today) : daysApart(today, to) < FORTNIGHT ? to : 'far';
      by.set(col, [...(by.get(col) ?? []), j]);
    }
    const things = (col: string): DayThing[] => (by.get(col) ?? []).map((j) => ({ id: spotOf(j), name: nameOf(j), waits: waitingOn(j.t.text).length > 0 }));
    const heap = (id: string, label: string, late = false) => ({ id, label, late, things: things(id), n: by.get(id)?.length ?? 0 });
    const of: DayLoad[] = Array.from({ length: FORTNIGHT }, (_, i) => addDays(today, i)).map((iso) => ({ iso, open: by.get(iso)?.length ?? 0, things: things(iso), meets: marks[iso]?.meetings, ...(iso === today && { done }) }));
    const late = heap('late', 'Late', true);
    return { of, before: late.n ? [late] : [], after: [heap('far', 'Further off'), heap('none', 'No day')] };
  }, [jobs, along, today, marks, done]);
  const find = (id: string) => jobs.find((j) => spotOf(j) === id);
  return (
    <Days
      name="The next fortnight"
      of={of}
      before={before}
      after={after}
      today={today}
      low={low}
      value={at === 'today' ? today : at}
      onPick={(id) => onAt(id === at || (id === today && at === 'today') ? '' : id === today ? 'today' : id)}
      takes={(id, e) => api.canEdit && id !== 'late' && carriesTask(e)}
      onDrop={(id, e) => {
        const these = letGo(e, jobs).map((j) => j.t);
        if (!these.length) return;
        if (id === 'far') void api.chooseDay(these);
        else api.setDue(these, id === 'none' ? null : id, id === 'none' ? null : undefined);
      }}
      onLift={api.canEdit ? (id, e) => ((j) => (j && !j.t.reminder ? carry(e, [j]) : e.preventDefault()))(find(id)) : undefined}
      onStep={api.canEdit ? (id, by) => ((j) => j && along.step(j, by))(find(id)) : undefined}
    />
  );
}
