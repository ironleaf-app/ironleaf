// The jobs that come round and the appliances, as lists with every fact changed where it stands.

import type { Appliance, Job } from '../../../../../../shared/house';
import { APPLIANCE_STATUSES, UPKEEP_EVERY } from '../../../../../../shared/personal-modules';
import { plural } from '../../../../../../shared/words';
import * as A from '../../../../state/actions';
import { usePartOn } from '../../../../state/modules';
import { useApp } from '../../../../state/store';
import { Life, LifeDays, lifeOver, type Stands, State } from '../../../kit/figures';
import { Tick } from '../../../kit/parts';
import { Ledger } from '../ledger';
import type { Kind } from '../narrow';
import { InPlace, keepFiles, money, setField, shortDay } from '../ph';
import { When } from '../pw/parts';
import { applianceMenu, comesRound, doneToday, isGone, jobMenu, openAppliance, openJob, roomsOf, type HouseView } from './house';

export const JOBS = (m: HouseView): Kind<Job>[] => [
  { id: 'late', label: 'late', tone: 'late', is: (j) => j.state === 'Overdue' },
  { id: 'soon', label: `due within ${plural(m.jobDays, 'day')}`, tone: 'soon', is: (j) => j.state === 'Due soon' },
  { id: 'later', label: 'later on', is: (j) => j.state === 'Later' },
  { id: 'none', label: 'with no day yet', is: (j) => j.state === 'No date' },
  { id: 'rest', label: 'paused or done for good', is: (j) => !comesRound(j) },
];
const jobTone = (j: Job) => (!comesRound(j) ? 'none' : j.state === 'Overdue' ? 'bad' : j.state === 'Due soon' ? 'warn' : 'ok');

/** Each job from the last time it was done to the next time it is due, all over the same days. */
export function JobTable({ m, of, name = 'Jobs' }: { m: HouseView; of: readonly Job[]; name?: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const set = (j: Job, field: string) => (v: string) => setField('house', 'upkeep', j.path, field, v);
  const turns = of.filter((j) => j.lastDone && j.nextDue);
  const over = lifeOver(turns.map((j) => ({ from: j.lastDone, to: j.nextDue })), m.today, 200, 400);
  return (
    <Ledger
      name={name}
      first="Job"
      of={of}
      id={(j) => j.path}
      title={(j) => j.name}
      say={(j) => [j.appliance || j.room, j.cost ? `about ${money(j.cost, m.currency)}` : '']}
      tick={(j) => (comesRound(j) ? <Tick on={false} name={`${j.name}, done today`} disabled={!canEdit} onChange={() => doneToday(j)} /> : undefined)}
      past={(j) => !comesRound(j)}
      near={(j) => j.path}
      open={(j, e) => openJob(j.path, A.whereOf(e))}
      menu={(j) => [
        ...jobMenu(j, m, canEdit),
        { separator: true },
        { label: 'Open its note', icon: 'notes', run: () => A.openPath(j.path, { where: 'tab' }) },
        { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(j.path) },
      ]}
      cols={[
        { name: 'How often', from: 'm', w: 'minmax(96px, max-content)', by: (j) => UPKEEP_EVERY.findIndex((e) => e === j.every), cell: (j) => <InPlace name="How often" value={j.every} of={UPKEEP_EVERY} save={set(j, 'every')} /> },
        ...(turns.length ? [{ name: 'From one time to the next', head: <LifeDays today={m.today} over={over} />, from: 'l' as const, under: false as const, w: 'minmax(180px, 2fr)', cell: (j: Job) => j.lastDone && j.nextDue && <Life from={j.lastDone} to={j.nextDue} today={m.today} over={over} tone={jobTone(j)} name={`Last done ${shortDay(j.lastDone, m.today)}, next due ${shortDay(j.nextDue, m.today)}`} /> }] : []),
        { name: 'Last done', from: 'm', under: 'last done', w: 'minmax(100px, max-content)', by: (j) => j.lastDone, cell: (j) => <InPlace name="Last done" as="day" value={j.lastDone ?? ''} shown={shortDay(j.lastDone, m.today)} save={set(j, 'last_done')} /> },
        { name: 'Next due', w: 'minmax(110px, max-content)', by: (j) => (comesRound(j) ? j.nextDue : null), cell: (j) => (comesRound(j) ? <InPlace name="Next due" as="day" value={j.nextDue ?? ''} shown={<When iso={j.nextDue} today={m.today} />} save={set(j, 'next_due')} /> : j.state) },
        { name: 'Who', from: 'l', w: 'minmax(96px, max-content)', by: (j) => j.who, cell: (j) => <InPlace name="Who does it" value={j.who} of={['', ...m.people]} own save={set(j, 'who')} /> },
      ]}
    />
  );
}

export const APPLIANCES = (warranties: boolean): Kind<Appliance>[] => [
  { id: 'repair', label: 'to be repaired', tone: 'late', is: (a) => a.status === 'Needs repair' },
  ...(warranties ? [
    { id: 'ends', label: 'with a warranty ending', tone: 'soon' as const, is: (a: Appliance) => !isGone(a) && a.warrantyState === 'Warranty ends soon' },
    { id: 'under', label: 'under warranty', is: (a: Appliance) => !isGone(a) && (a.warrantyDays ?? -1) >= 0 },
    { id: 'over', label: 'out of warranty', is: (a: Appliance) => !isGone(a) && (a.warrantyDays ?? 0) < 0 },
  ] : []),
  { id: 'bare', label: 'with no manual kept', is: (a) => !isGone(a) && !a.manuals.length },
  { id: 'gone', label: 'replaced or sold', is: isGone },
];
export const applianceIs = (a: Appliance): Stands => (a.status === 'In use' ? 'ok' : a.status === 'Needs repair' ? 'bad' : a.status === 'In storage' ? 'hold' : 'none');
export const lasts = (a: Appliance, m: HouseView) => (isGone(a) ? 'none' : (a.warrantyDays ?? 0) < 0 ? 'none' : a.warrantyState === 'Warranty ends soon' && a.warrantyDays! <= m.remindDays ? 'warn' : 'ok');

export function ApplianceTable({ m, of, name = 'Appliances', here }: { m: HouseView; of: readonly Appliance[]; name?: string; here?: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const warranties = usePartOn('house', 'warranties');
  const set = (a: Appliance, field: string) => (v: string) => setField('house', 'appliance', a.path, field, v);
  const dated = warranties ? of.filter((a) => a.warranty) : [];
  const over = lifeOver(dated.map((a) => ({ from: a.purchased, to: a.warranty })), m.today, 1100, 1100);
  return (
    <Ledger
      name={name}
      first="Appliance"
      of={of}
      id={(a) => a.path}
      title={(a) => a.name}
      say={(a) => {
        const make = [a.make, a.model].filter(Boolean).join(' ');
        return [make !== a.name && make, a.kind !== 'Other' && !a.name.toLowerCase().includes(a.kind.toLowerCase()) && a.kind];
      }}
      past={isGone}
      near={(a) => a.path}
      open={(a, e) => openAppliance(a.path, A.whereOf(e))}
      menu={(a) => applianceMenu(a, m, canEdit)}
      cols={[
        ...(here ? [] : [{ name: 'Room', from: 'm' as const, by: (a: Appliance) => a.room, cell: (a: Appliance) => <InPlace name="Room" value={a.room} of={roomsOf(m).map((r) => r.name).filter(Boolean)} own save={set(a, 'room')} /> }]),
        { name: 'It is', w: 'minmax(112px, max-content)', by: (a) => a.status, cell: (a) => <InPlace name="It is" value={a.status} shown={<State of={applianceIs(a)}>{a.status}</State>} of={APPLIANCE_STATUSES} save={set(a, 'status')} /> },
        ...(dated.length ? [{ name: 'Its warranty', head: <LifeDays today={m.today} over={over} />, from: 'l' as const, under: false as const, w: 'minmax(180px, 2fr)', cell: (a: Appliance) => a.warranty && <Life from={a.purchased} to={a.warranty} today={m.today} over={over} tone={lasts(a, m)} name={[a.purchased && `Bought ${shortDay(a.purchased, m.today)}`, `warranty to ${shortDay(a.warranty, m.today)}`].filter(Boolean).join(', ')} /> }] : []),
        ...(warranties ? [{ name: 'Warranty', w: 'minmax(108px, max-content)', by: (a: Appliance) => a.warranty, cell: (a: Appliance) => <InPlace name="Warranty ends" as="day" value={a.warranty ?? ''} shown={a.warranty && `${(a.warrantyDays ?? 0) < 0 ? 'Ended ' : ''}${shortDay(a.warranty, m.today)}`} save={set(a, 'warranty')} /> }] : []),
        { name: 'Manual', from: 'l', w: 'minmax(88px, max-content)', by: (a) => a.manuals.length, under: (a) => a.manuals.length > 0 && `${plural(a.manuals.length, 'paper')} kept`, cell: (a) => (a.manuals.length ? `${plural(a.manuals.length, 'paper')} kept` : canEdit && !isGone(a) && <button type="button" className="ph-set" onClick={() => void keepFiles('house', a.path, a.name, 'documents')}><i>Add it</i></button>) },
      ]}
    />
  );
}
