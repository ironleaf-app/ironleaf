// Before a meeting: what is still open with the people coming, from the last time and from anywhere else.

import { plainDay } from '../../../../../shared/hub';
import { firstOnAgenda } from '../../../../../shared/meets/stopped';
import { AGENDA_HEADING } from '../../../../../shared/meetings';
import { quote } from '../../../../../shared/noticed/say';
import { addToSection, type PrepItem, type PrepPack, type StoppedAt } from '../../../../../shared/work-meetings';
import type { MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { docs } from '../../../state/docs';
import { usePartOn } from '../../../state/modules';
import { useWork, workCall, workDid } from '../../../state/workModules';
import { showError, useApp } from '../../../state/store';
import { Btn, Part, Row, Rows, Wait } from '../../kit/parts';
import { put } from './note';
import { bare, daysOff, midDay, shortDay } from './say';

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

/** Its agenda begins where the last one stopped. */
const startThere = (path: string, at: StoppedAt) =>
  docs.readThrough(path).then((text) => put(path, firstOnAgenda(text, at.words, (t, line) => addToSection(t, AGENDA_HEADING, 'Agenda', line, [/^notes?$/i, /^decisions/i, /^actions/i])), `This one begins with ${quote(at.words)}.`)).catch(showError);

/** The exact line the last one of the run ended on, and a press that begins this one there. */
export function StoppedRow({ path, at, today }: { path: string; at: StoppedAt; today: string }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Row
      name={`You stopped at “${at.words}”`}
      say={at.after && `The last thing written was “${at.after}”`}
      facts={<><span>{bare(at.title)}</span><span>{midDay(plainDay(at.date, today))}</span>{at.first && <span>first on this agenda</span>}</>}
      title="Open the last one at that line"
      data={{ 'data-whole': '' }}
      onOpen={(e) => A.openAtLine(at.path, at.line, A.whereOf(e))}
      always
      acts={canEdit && !at.first && <Btn onClick={() => void startThere(path, at)}>Start there</Btn>}
    />
  );
}

export function PrepRows({ path, pack, today, limit = 8 }: { path: string; pack: PrepPack; today: string; limit?: number }) {
  const menu = (x: PrepItem) => (): MenuItem[] => [
    { label: 'Put it on the agenda', icon: 'plus', run: () => void workDid(workCall('meetings', 'add-item', path, 'agenda', x.what), 'It is on the agenda.') },
    { label: 'Open where it is written', icon: 'file', run: () => A.openPath(x.path, { where: 'current' }) },
  ];
  const items = openItems(pack);
  const at = pack.last?.stopped;
  return (
    <Rows name="Open with these people">
      {at && <StoppedRow path={path} at={at} today={today} />}
      {items.slice(0, limit).map((x) => (
        <Row key={`${x.path}:${x.what}`} name={x.what} facts={<>{x.who && <span>{x.who}</span>}<span>from {bare(x.from)}</span></>} aside={x.due && dueWords(x.due, today)} late={x.overdue} onOpen={(e) => A.openPath(x.path, { where: A.whereOf(e) })} menu={menu(x)} />
      ))}
      {(pack.last?.notReached ?? []).filter((words) => words !== at?.words).map((words) => (
        <Row key={words} name={words} facts={<span>not reached last time</span>} menu={() => [{ label: 'Put it on the agenda', icon: 'plus', run: () => void workDid(workCall('meetings', 'add-item', path, 'agenda', words), 'It is on the agenda.') }]} />
      ))}
    </Rows>
  );
}

/** Something to say before a meeting: what is open with these people, or where the last one stopped. */
export const isPrep = (pack: PrepPack): boolean => openItems(pack).length > 0 || !!pack.last?.notReached.length || !!pack.last?.stopped;

export function Prep({ path, today }: { path: string; today: string }) {
  const on = usePartOn('meetings', 'prep');
  const { data, error } = useWork<PrepPack>('meetings', 'prep', [path], on);
  // Where the last one stopped is said whether or not meetings are made ready.
  const { data: at } = useWork<StoppedAt | null>('meetings', 'stopped', [path], !on);
  if (!on ? !at : error || (data && !isPrep(data))) return null;
  return (
    <div className="pp-prep">
      <Part name="Before you meet">{at && !on ? <Rows name="Before you meet"><StoppedRow path={path} at={at} today={today} /></Rows> : data ? <PrepRows path={path} pack={data} today={today} /> : <Wait lines={2} />}</Part>
    </div>
  );
}
