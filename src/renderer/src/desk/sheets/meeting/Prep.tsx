// Before a meeting: what is still open with the people coming, from the last time and from anywhere else.

import type { PrepItem, PrepPack } from '../../../../../shared/work-meetings';
import type { MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { usePartOn } from '../../../state/modules';
import { useWork, workCall, workDid } from '../../../state/workModules';
import { Part, Row, Rows, Wait } from '../../kit/parts';
import { bare, daysOff, shortDay } from './say';

/** Everything open for a meeting, each thing once, late ones first. */
export function openItems(pack: PrepPack): PrepItem[] {
  const seen = new Set<string>();
  return [...pack.people.flatMap((p) => p.theirs), ...(pack.last?.open ?? []), ...pack.earlier, ...(pack.project?.items ?? [])]
    .filter((x) => !seen.has(x.what.toLowerCase()) && seen.add(x.what.toLowerCase()))
    .sort((a, b) => Number(!!b.overdue) - Number(!!a.overdue) || (a.due ?? '9').localeCompare(b.due ?? '9'));
}

const dueWords = (due: string, today: string) => {
  const late = -daysOff(due, today);
  return late > 0 ? `${late} ${late === 1 ? 'day' : 'days'} late` : shortDay(due, today);
};

export function PrepRows({ path, pack, today, limit = 8 }: { path: string; pack: PrepPack; today: string; limit?: number }) {
  const menu = (x: PrepItem) => (): MenuItem[] => [
    { label: 'Put it on the agenda', icon: 'plus', run: () => void workDid(workCall('meetings', 'add-item', path, 'agenda', x.what), 'It is on the agenda.') },
    { label: 'Open where it is written', icon: 'file', run: () => A.openPath(x.path, { where: 'current' }) },
  ];
  const items = openItems(pack);
  return (
    <Rows name="Open with these people">
      {items.slice(0, limit).map((x) => (
        <Row key={`${x.path}:${x.what}`} name={x.what} facts={<>{x.who && <span>{x.who}</span>}<span>from {bare(x.from)}</span></>} aside={x.due && dueWords(x.due, today)} late={x.overdue} onOpen={(e) => A.openPath(x.path, { where: A.whereOf(e) })} menu={menu(x)} />
      ))}
      {(pack.last?.notReached ?? []).map((words) => (
        <Row key={words} name={words} facts={<span>not reached last time</span>} menu={() => [{ label: 'Put it on the agenda', icon: 'plus', run: () => void workDid(workCall('meetings', 'add-item', path, 'agenda', words), 'It is on the agenda.') }]} />
      ))}
    </Rows>
  );
}

export function Prep({ path, today }: { path: string; today: string }) {
  const on = usePartOn('meetings', 'prep');
  const { data, error } = useWork<PrepPack>('meetings', 'prep', [path], on);
  if (!on || error || (data && !openItems(data).length && !data.last?.notReached.length)) return null;
  return (
    <div className="pp-prep">
      <Part name="Before you meet">{data ? <PrepRows path={path} pack={data} today={today} /> : <Wait lines={2} />}</Part>
    </div>
  );
}
