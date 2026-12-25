// The team's tasks. `Loads` draws who has how much, a brick for each task; `TeamTasks` lists them, by person or by day.
// One goes to somebody else by dropping it on them, by its face, or with Alt and an arrow.

import { useMemo, type ReactNode } from 'react';
import type { TeamsMemberView } from '../../../../../main/teams/view';
import { cleanTaskWords, teamWeekSchedule, type TeamTaskItem } from '../../../../../shared/biz-team-helpers';
import { addDays, dueDayWords } from '../../../../../shared/hub';
import { doneWords } from '../../../../../shared/tasks';
import { personLabel } from '../../../../../shared/team-people';
import { partOfLoad, teamLoad } from '../../../../../shared/team-week';
import { openMenu, type MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { type Sharer, Shares } from '../../kit/figures';
import type { Order } from '../../kit/parts';
import { noteWords } from '../../work/JobRows';
import type { Job } from '../../work/jobs';
import { spotOf, useAlong, useMoving } from '../tasks/along';
import { carriesTask, carry, letGo } from '../tasks/carry';
import { type Fact, inOrderOf, type TaskGroup, TaskList } from '../tasks/List';
import { Picked } from '../tasks/Picked';
import { usePile } from '../tasks/pile';
import { Face } from './Face';
import type { Room } from './room';

/** The line, and the group, of what nobody has yet. */
export const NOBODY = 'nobody';
export const shownName = (m: TeamsMemberView): string => (m.me ? `${personLabel(m)} (you)` : personLabel(m));
const firstOf = (m: TeamsMemberView): string => personLabel(m).split(/\s+/)[0];

const jobsOf = (room: Room, items: readonly TeamTaskItem[]): Job[] => items.map((t) => room.jobs.get(t.task.key)).filter((j): j is Job => !!j);
/** A task's words without whose it is. */
const calledIn = (items: readonly TeamTaskItem[]) => {
  const by = new Map(items.map((t) => [t.task.key, t]));
  return (j: Job) => doneWords(cleanTaskWords(j.t.words, by.get(j.t.key)?.assignee ?? null));
};

export interface LoadsProps {
  room: Room;
  items: readonly TeamTaskItem[];
  /** Just these people's lines. */
  only?: (m: TeamsMemberView) => boolean;
  /** Those with nothing on are left out. */
  idle?: boolean;
  value: string;
  onPick(id: string): void;
  whereabouts(m: TeamsMemberView): string;
  menuOf(m: TeamsMemberView): MenuItem[];
}
/** A line for each person, and for what nobody has yet. */
export function Loads({ room, items, only, idle, value, onPick, whereabouts, menuOf }: LoadsProps) {
  const { api, view } = room;
  const { members } = view;
  const { today } = api;
  const called = calledIn(items);
  const bySpot = new Map(jobsOf(room, items).map((j) => [spotOf(j), j]));
  const personOf = (id: string) => members.find((m) => m.accountId === id) ?? null;
  const order = useMemo(() => [...members.map((m) => m.accountId), NOBODY], [members]);
  const at = (j: Job) => room.open.find((t) => t.task.key === j.t.key)?.assignee?.accountId ?? NOBODY;
  const hands = useMoving<string>(api, (j, to) => to !== at(j) && (room.give([j], personOf(to)), true));
  // One on its way with Alt held stands on the line it would go to.
  const standing = items.map((t) => {
    const j = room.jobs.get(t.task.key);
    const to = j && hands.to(j);
    return to === undefined ? t : { ...t, assignee: personOf(to) };
  });
  const lines: Sharer[] = teamLoad(standing, members)
    .filter((l) => !only || (l.member && only(l.member))).filter((l) => !idle || l.tasks.length)
    .map((l) => ({
      id: l.id || NOBODY,
      name: l.member ? shownName(l.member) : 'Nobody yet',
      face: l.member ? <Face who={l.member} among={members} here={room.here.has(l.id)} /> : <i className="tk-nobody" />,
      under: l.member ? whereabouts(l.member) : 'For anybody to take',
      things: l.tasks.flatMap((t) => ((j) => (j ? [{ id: spotOf(j), name: called(j), part: partOfLoad(t), when: t.task.due ? dueDayWords(t.task.due, today) : 'No day' }] : []))(room.jobs.get(t.task.key))),
    }));
  return (
    <Shares
      name="Who has what"
      of={lines}
      value={value}
      onPick={onPick}
      onMenu={(id, e) => ((m) => m && openMenu(e, menuOf(m)))(personOf(id))}
      takes={(_, e) => api.canEdit && carriesTask(e)}
      onDrop={(id, e) => room.give(letGo(e, [...room.jobs.values()]), personOf(id))}
      onLift={api.canEdit ? (id, e) => ((j) => (j ? carry(e, [j]) : e.preventDefault()))(bySpot.get(id)) : undefined}
      onStep={api.canEdit ? (id, by) => {
        const j = bySpot.get(id);
        const to = j && order[order.indexOf(hands.to(j) ?? at(j)) + by];
        if (j && to) hands.move(j, to);
      } : undefined}
    />
  );
}

export type TasksBy = 'person' | 'day';
export interface TeamTasksProps {
  room: Room;
  items: readonly TeamTaskItem[];
  by: TasksBy;
  /** Just this person's, or what nobody has ('nobody'). */
  whose?: string;
  /** The space a new one is written in. */
  folder?: string;
  openPerson?(id: string): void;
  /** In one list, in this order; not given, in groups. */
  order?: Order;
  onOrder(next: Order): void;
  /** Nothing is offered to be written: what is listed is a part of what there is. */
  narrowed?: boolean;
}
/** What the keys do in the list, and to a brick of `Loads`. */
export const TEAM_KEYS: [string, string][] = [['↑ ↓', 'move'], ['Enter', 'open'], ['X', 'done'], ['T', 'today'], ['S', 'tomorrow'], ['M', 'Monday'], ['D', 'another day'], ['Alt ← →', 'a day earlier or later'], ['F2', 'change the words'], ['Ctrl click', 'choose several'], ['Alt ↑ ↓', 'a brick to the next person']];

export function TeamTasks({ room, items, by, whose, folder, openPerson, order, onOrder, narrowed }: TeamTasksProps) {
  const { api, view } = room;
  const { members, vaults } = view;
  const { today } = api;
  const along = useAlong(api);
  const spaces = vaults.filter((v) => v.here && v.folder);
  const kept = folder ?? spaces[0]?.folder;
  const under = (say: string, to: TeamsMemberView | null, due?: string | null) =>
    kept && !narrowed ? { say, facts: due === undefined ? undefined : { due }, write: (words: string, day: string | null) => room.write({ words, due: day, to, folder: kept }) } : undefined;
  const person = whose && whose !== NOBODY ? members.find((m) => m.accountId === whose) ?? null : null;

  const groups = useMemo((): TaskGroup[] => {
    if (by === 'person' || whose) {
      const loads = teamLoad(items, members);
      const own = whose ? [loads.find((l) => (l.id || NOBODY) === whose) ?? { id: '', member: null, tasks: [] }] : loads.filter((l) => l.tasks.length);
      if (by === 'person') return own.map(({ id, member: m, tasks }) => ({
        id: id || NOBODY,
        label: m ? shownName(m) : 'Nobody yet',
        mark: m ? <Face who={m} among={members} here={room.here.has(id)} /> : <i className="tk-nobody" />,
        onOpen: m && openPerson ? () => openPerson(id) : undefined,
        onTake: (these) => room.give(these, m),
        jobs: jobsOf(room, tasks),
        under: under(m ? (m.me ? 'Add something of your own' : `Add something for ${firstOf(m)}`) : 'Add something for anybody', m),
      }));
    }
    const end = addDays(today, 6);
    const day = (id: string, label: string, list: readonly TeamTaskItem[], due?: string | null): TaskGroup => ({
      id,
      label,
      jobs: jobsOf(room, list),
      ...(due !== undefined && { onTake: (these: Job[]) => api.setDue(these.map((j) => j.t), due), under: under(`Add something for ${due === null ? (person ? firstOf(person) : 'anybody') : id === today ? 'today' : label === 'Tomorrow' ? 'tomorrow' : label}`, person, due) }),
    });
    return [
      day('late', 'Late', items.filter((t) => t.late)),
      ...teamWeekSchedule(items, new Date(`${today}T12:00:00`)).map((d) => day(d.iso, d.heading, d.tasks, d.iso)),
      day('later', 'Later', items.filter((t) => t.task.due && t.task.due > end)),
      day('none', 'No day', items.filter((t) => !t.task.due), null),
    ].filter((g) => g.jobs.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, by, whose, members, today, room.jobs, room.here, kept, narrowed]);

  const flat = useMemo(() => ((all) => (order ? inOrderOf(all, order) : all))(groups.flatMap((g) => g.jobs)), [groups, order]);
  const { chosen, choose, setChosen, pile } = usePile(flat);
  const itemOf = useMemo(() => new Map(items.map((t) => [t.task.key, t])), [items]);
  const draw: Partial<Record<Fact, (j: Job) => ReactNode>> = {
    who: (j) => <Holder job={j} item={itemOf.get(j.t.key)} room={room} />,
    place: (j) => ((space) => <Written job={j} space={spaces.length > 1 && !folder ? space : undefined} />)(itemOf.get(j.t.key)?.spaceName),
  };
  return (
    <div className="tm-tasks" onKeyDown={(e) => e.key === 'Escape' && pile.length > 0 && !(e.target as HTMLElement).closest('input') && setChosen()}>
      <TaskList groups={groups} order={order} onOrder={onOrder} api={api} along={along} without={whose || (by === 'person' && !order) ? 'who' : undefined} picked={chosen} onPick={choose} draw={draw} heads={{ place: 'Where' }} called={calledIn(items)} />
      {pile.length > 0 && <Picked pile={pile} of={flat} api={api} onPick={setChosen} />}
    </div>
  );
}

/** Whose it is: pressed, it is given to somebody else. */
function Holder({ job, item, room }: { job: Job; item?: TeamTaskItem; room: Room }) {
  const m = item?.assignee;
  const said = m ? `${m.me ? 'You have' : `${personLabel(m)} has`} it` : 'Nobody has it yet';
  const face = m ? <Face who={m} among={room.view.members} here={room.here.has(m.accountId)} /> : <i className="tk-nobody" />;
  if (!room.api.canEdit) return <span className="tk-whose" title={said}>{face}</span>;
  return <button type="button" className="g-press tk-whose" title={`${said}. Give it to someone else`} aria-label={`${said}. Give it to someone else`} aria-haspopup="menu" onClick={(e) => (e.stopPropagation(), openMenu(e.currentTarget, room.api.whoMenu([job])))}>{face}</button>;
}

/** The note it is written in, and the space that is in when there is more than one. */
function Written({ job, space }: { job: Job; space?: string }) {
  const { t } = job;
  return <button type="button" className="g-press tk-place" title="Open the note" onClick={(e) => (e.stopPropagation(), A.openAtLine(t.path, t.line, A.whereOf(e)))}>{t.projectName ?? noteWords(job)}{space && <small>{space}</small>}</button>;
}
