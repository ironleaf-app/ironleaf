// What there is to do for each client, in the one list of tasks, with a line under each to write another on their page.

import { useMemo } from 'react';
import { saidName } from '../../../../../shared/client-year';
import * as A from '../../../state/actions';
import { Keys, type Order } from '../../kit/parts';
import { whereWords } from '../../work/JobRows';
import type { Job, JobsApi } from '../../work/jobs';
import { useAlong } from '../tasks/along';
import { Place } from '../tasks/bits';
import { inOrderOf, TaskList, type TaskGroup } from '../tasks/List';
import { Picked } from '../tasks/Picked';
import { usePile } from '../tasks/pile';
import { addFor, type Known } from './data';

const KEYS: [string, string][] = [['↑ ↓', 'move'], ['Enter', 'open'], ['X', 'done'], ['T', 'today'], ['S', 'tomorrow'], ['M', 'Monday'], ['D', 'another day'], ['F2', 'change the words'], ['Ctrl click', 'choose several']];

export function ClientTasks({ of, api, order, onOrder, glance, finds }: { of: readonly { k: Known; jobs: Job[] }[]; api: JobsApi; order?: Order; onOrder(next: Order): void; glance: string; finds: boolean }) {
  const along = useAlong(api);
  const groups = useMemo<TaskGroup[]>(
    () =>
      of.map(({ k: { client }, jobs }) => ({
        id: client.path,
        label: client.name,
        onOpen: (e) => A.openPath(client.path, { where: A.whereOf(e) }),
        jobs,
        under: { say: `Something else for ${saidName(client.name)}`, write: (words, due) => addFor(client, words, due) },
      })),
    [of],
  );
  const flat = useMemo(() => ((all) => (order ? inOrderOf(all, order) : all))(groups.flatMap((g) => g.jobs)), [groups, order]);
  const { chosen, choose, setChosen, pile } = usePile(flat);
  // Under a client's name a task on their own page needs no place; in one list the client is what tells them apart.
  const whose = useMemo(() => new Map(of.flatMap(({ k, jobs }) => jobs.map((j) => [j.t.key, k.client] as const))), [of]);
  const place = (j: Job) => {
    const client = whose.get(j.t.key);
    if (order && client) return <button type="button" className="g-press tk-place" title="Open their page" onClick={(e) => (e.stopPropagation(), A.openPath(client.path, { where: A.whereOf(e) }))}>{client.name}</button>;
    return j.t.path !== client?.path && <Place job={j} />;
  };
  const where = (j: Job) => {
    const client = whose.get(j.t.key);
    return order && client ? client.name : j.t.path === client?.path ? '' : whereWords(j);
  };
  const elsewhere = flat.some((j) => j.t.path !== whose.get(j.t.key)?.path);
  return (
    <div className="tk-page" onKeyDown={(e) => e.key === 'Escape' && pile.length > 0 && !(e.target as HTMLElement).closest('input') && setChosen()}>
      <TaskList groups={groups} order={order} onOrder={onOrder} api={api} along={along} picked={chosen} onPick={choose} glance={glance} without={order || elsewhere ? undefined : 'place'} draw={{ place }} where={where} heads={{ place: order ? 'Client' : 'Where' }} />
      {pile.length > 0 && <Picked pile={pile} of={flat} api={api} onPick={setChosen} />}
      <Keys of={finds ? [['/', 'find'], ...KEYS] : KEYS} />
    </div>
  );
}
