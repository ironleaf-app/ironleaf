// What a team opens its page for: what is due and whose it is, what changed, and where its notes are.

import { useMemo, useState, type ReactNode } from 'react';
import type { TeamsMemberView, TeamsVaultView } from '../../../../../main/teams/view';
import { cleanTaskWords, groupActivityByDay, inviterLabel, relativeWhen, shortClock, spaceSummary, teamTasksByPerson, teamWeekSchedule, type TeamTaskItem } from '../../../../../shared/biz-team-helpers';
import { weekdayDate } from '../../../../../shared/due-words';
import { addDays, dueDayWords, isoOf } from '../../../../../shared/hub';
import { doneWords } from '../../../../../shared/tasks';
import { personLabel } from '../../../../../shared/team-people';
import { plural } from '../../../../../shared/words';
import type { MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { Btn, Part, Pick, PickOne, Row, Rows, Tick } from '../../kit/parts';
import { Face } from './Face';
import type { Room } from './room';
import type { OpenSlip } from './Slips';

const SOME = 6;

/** `where` and `who` say the space and the person, `dated` says the day is already in the heading above. */
export function TaskRow({ item, room, where, who, dated, drag }: { item: TeamTaskItem; room: Room; where?: boolean; who?: boolean; dated?: boolean; drag?(): void }) {
  const { task, assignee } = item;
  const { members } = room.view;
  const today = isoOf(new Date());
  const words = doneWords(cleanTaskWords(task.words, assignee));
  const done = room.ticked.has(task.key);
  const menu = (): MenuItem[] => [
    { label: 'Open where it is written', icon: 'doc', run: () => A.openAtLine(task.path, task.line) },
    { separator: true },
    { heading: 'Give it to' },
    ...members.map((m) => ({ label: m.me ? `${personLabel(m)} (you)` : personLabel(m), checked: assignee?.accountId === m.accountId, run: () => room.give(task, m) })),
    { label: 'Nobody yet', checked: !assignee, run: () => room.give(task, null) },
  ];
  return (
    <Row
      name={words}
      done={done}
      tick={<Tick on={done} name={`${words}, done`} disabled={done} onChange={() => room.tick(task)} />}
      aside={task.due && !dated ? dueDayWords(task.due, today) : undefined}
      late={!!task.due && task.due < today}
      facts={(who || where) && <>{who && <span>{assignee ? personLabel(assignee) : 'Nobody yet'}</span>}{where && <span>{item.spaceName}</span>}</>}
      onOpen={() => A.openAtLine(task.path, task.line)}
      menu={menu}
      drag={drag && ((e) => {
        e.dataTransfer.setData('text/plain', words);
        drag();
      })}
    />
  );
}

function Some<T>({ of, first = SOME, children }: { of: readonly T[]; first?: number; children(shown: readonly T[]): ReactNode }) {
  const [all, setAll] = useState(false);
  const more = of.length - first;
  return (
    <>
      {children(all ? of : of.slice(0, first))}
      {more > 0 && <Btn kind="quiet" className="d-rows-more" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `${more} more`}</Btn>}
    </>
  );
}

interface Group {
  id: string;
  name: string;
  /** Whose they are: tasks can be dropped here. */
  person?: TeamsMemberView | null;
  dated?: boolean;
  items: readonly TeamTaskItem[];
}

function byPerson(tasks: readonly TeamTaskItem[], members: readonly TeamsMemberView[]): Group[] {
  return teamTasksByPerson(tasks, members).filter((c) => c.tasks.length).map((c) => ({ id: c.key, name: c.member ? c.label : 'Nobody yet', person: c.member, items: c.tasks }));
}

function byDay(tasks: readonly TeamTaskItem[]): Group[] {
  const end = addDays(isoOf(new Date()), 6);
  return [
    { id: 'late', name: 'Late', items: tasks.filter((t) => t.late) },
    ...teamWeekSchedule(tasks).map((d) => ({ id: d.iso, name: d.heading, dated: true, items: d.tasks })),
    { id: 'later', name: 'Later', items: tasks.filter((t) => t.task.due && t.task.due > end) },
    { id: 'none', name: 'No day set', items: tasks.filter((t) => !t.task.due) },
  ].filter((g) => g.items.length);
}

function WhoHasWhat({ room, openPerson, slip }: { room: Room; openPerson(id: string): void; slip: OpenSlip }) {
  const { members, vaults } = room.view;
  const [by, setBy] = useState<'person' | 'day'>('person');
  const [only, setOnly] = useState<string | null>(null);
  const [held, setHeld] = useState<TeamTaskItem | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const spaces = vaults.filter((v) => v.here);
  const chosen = spaces.find((v) => v.id === only);
  const tasks = chosen ? room.open.filter((t) => t.spaceId === only) : room.open;
  const groups = by === 'person' ? byPerson(tasks, members) : byDay(tasks);
  const idle = members.filter((m) => !tasks.some((t) => t.assignee?.accountId === m.accountId));
  const target = (id: string, person: TeamsMemberView | null) => ({
    'data-over': (held && over === id) || undefined,
    onDragOver: (e: React.DragEvent) => {
      if (!held) return;
      e.preventDefault();
      setOver(id);
    },
    onDrop: (e: React.DragEvent) => {
      if (!held) return;
      e.preventDefault();
      room.give(held.task, person);
      setHeld(null);
    },
  });
  return (
    <Part
      name="Who has what"
      acts={
        room.open.length > 0 && <span className="tm-acts">
          {spaces.length > 1 && <Pick name="Space" menu={() => [{ label: 'Every space', checked: !chosen, run: () => setOnly(null) }, ...spaces.map((v) => ({ label: v.name ?? 'Shared space', checked: v.id === only, run: () => setOnly(v.id) }))]}>{chosen?.name ?? 'Every space'}</Pick>}
          <PickOne<'person' | 'day'> name="Sorted by" of={[{ id: 'person', label: 'By person' }, { id: 'day', label: 'By day' }]} value={by} onChange={setBy} />
        </span>
      }
    >
      {groups.length ? (
        <div className="tm-who" onDragEnd={() => setHeld(null)}>
          {groups.map((g) => (
            <section key={g.id} aria-label={g.name} {...(g.person !== undefined && target(g.id, g.person))}>
              <h3 className="tm-whose" data-tone={g.id === 'late' ? 'late' : undefined}>
                {g.person && <Face who={g.person} among={members} here={room.here.has(g.person.accountId)} />}
                {g.person ? <button type="button" className="tm-named" onClick={() => openPerson(g.person!.accountId)}>{g.name}</button> : g.name}
                <small className="d-count">{g.items.length}</small>
              </h3>
              <Some of={g.items}>
                {(shown) => <Rows name={g.name}>{shown.map((t) => <TaskRow key={t.task.key} item={t} room={room} where={spaces.length > 1 && !chosen} who={by === 'day'} dated={g.dated} drag={by === 'person' ? () => setHeld(t) : undefined} />)}</Rows>}
              </Some>
            </section>
          ))}
        </div>
      ) : (
        <p className="d-said">{spaces.length ? 'No open tasks in the team’s notes.' : 'Tasks written in the team’s notes gather here, under the person each one is for.'}</p>
      )}
      {by === 'person' && groups.length > 0 && idle.length > 0 && (
        <p className="d-said tm-idle">
          Nothing on:
          {idle.map((m) => (
            <button key={m.accountId} type="button" className="tm-named" title={`Give ${personLabel(m)} a task`} onClick={() => slip({ id: 'task', to: m.accountId })} {...target(m.accountId, m)}>
              <Face who={m} among={members} here={room.here.has(m.accountId)} /> {personLabel(m)}
            </button>
          ))}
        </p>
      )}
    </Part>
  );
}

function whenWords(at: number) {
  const now = new Date();
  const day = isoOf(new Date(at));
  if (day === isoOf(now)) return shortClock(at);
  return day === addDays(isoOf(now), -1) ? `Yesterday, ${shortClock(at)}` : weekdayDate(new Date(at), now);
}

function Changed({ room }: { room: Room }) {
  const { view, team, notes, changes, unread } = room;
  const days = useMemo(() => groupActivityByDay(changes, notes, view.vaults, unread), [changes, notes, view.vaults, unread]);
  const all = days.flatMap((d) => d.items);
  const spaces = view.vaults.filter((v) => v.here).length;
  return (
    <Part name="What changed">
      {all.length ? (
        <Some of={all} first={8}>
          {(shown) => (
            <Rows name="What changed">
              {shown.map((c) => (
                <Row
                  key={c.key}
                  name={c.title}
                  lead={c.who ? <Face who={{ name: c.who }} among={view.members} /> : undefined}
                  facts={[c.who && (c.deleted ? `${c.who} removed it` : c.who), !c.who && c.deleted && 'Removed', spaces > 1 && c.spaceName, c.unread && 'New to you'].filter(Boolean).map((f) => <span key={String(f)} className={f === 'New to you' ? 'tm-new' : undefined}>{f}</span>)}
                  aside={whenWords(c.at)}
                  onOpen={c.deleted ? undefined : (e) => A.openPath(c.path, { where: A.whereOf(e) })}
                  menu={c.deleted || !team.isOwner ? undefined : () => [
                    { label: 'Pin it for the team', icon: 'pin', disabled: view.pinnedNotice?.path === c.path, run: () => void room.ask(() => window.nv.teams.setNotice(c.path), 'Pinned for the team.') },
                  ]}
                />
              ))}
            </Rows>
          )}
        </Some>
      ) : (
        <p className="d-said">Notes the team writes show here, with who wrote them.</p>
      )}
    </Part>
  );
}

/** Why a space can't be opened on this computer yet. */
const waitWords = (room: Room) =>
  !room.view.keyProtected ? 'This computer has nowhere safe to keep its key.'
    : room.view.joining ? `Opens when ${inviterLabel(room.view)} is next on.`
      : 'Opens when an admin’s computer is next on.';

export function Spaces({ room, slip }: { room: Room; slip: OpenSlip }) {
  const { view, team } = room;
  const { teams } = window.nv;
  const menu = (v: TeamsVaultView): MenuItem[] => [
    ...(v.folder ? [
      { label: 'New note here', icon: 'filePlus' as const, run: () => void A.newNote(v.folder) },
      { label: 'Give someone a task here', icon: 'task' as const, run: () => slip({ id: 'task', space: v.folder }) },
      { separator: true as const },
    ] : []),
    { label: 'Check its key by hand', icon: 'lock', run: () => slip({ id: 'check', space: v }) },
    ...(v.rotationNeeded && team.canAdmin && v.hasKey ? [{ label: 'Change its key now', icon: 'history' as const, run: () => void room.ask(() => teams.rotate(v.id), 'The space has a new key.') }] : []),
  ];
  return (
    <Part name="Spaces" acts={team.canAdmin && <Btn kind="quiet" disabled={room.busy || !view.here.notesOpen || !view.keyProtected} onClick={() => slip({ id: 'space' })}>New space</Btn>}>
      {view.vaults.length ? (
        <Rows name="Spaces">
          {view.vaults.map((v) => {
            const name = v.name ?? 'A locked space';
            const s = spaceSummary(v, room.notes, room.changes, room.open);
            const last = s.latestNotes[0];
            const facts = !v.here ? undefined : [s.noteCount ? plural(s.noteCount, 'note') : 'No notes yet', s.openTaskCount > 0 && plural(s.openTaskCount, 'open task')].filter(Boolean).map((f) => <span key={String(f)}>{f}</span>);
            return (
              <Row
                key={v.id}
                name={name}
                say={!v.hasKey ? waitWords(room) : !v.here ? 'Not on this computer yet.' : last && `${last.title}${last.who ? `, by ${last.who}` : ''}`}
                facts={facts}
                aside={!v.hasKey ? <Btn kind="quiet" onClick={() => slip({ id: 'check', space: v })}>Check by hand</Btn>
                  : !v.here ? <Btn disabled={room.busy || !view.here.notesOpen} onClick={() => void room.ask(() => teams.joinVault(v.id), `${name} is on this computer now.`)}>Add to this computer</Btn>
                    : s.lastChanged ? relativeWhen(s.lastChanged) : undefined}
                onOpen={v.here ? () => A.openPlace('notes', v.folder) : undefined}
                menu={() => menu(v)}
              />
            );
          })}
        </Rows>
      ) : (
        <p className="d-said">{team.canAdmin ? 'A space is a folder of notes everyone in the team can open. Your own notes stay yours.' : 'The team has no shared notes yet. An admin can make the first space.'}</p>
      )}
    </Part>
  );
}

export function Week({ room, openPerson, slip }: { room: Room; openPerson(id: string): void; slip: OpenSlip }) {
  const { view, team } = room;
  const pinned = view.pinnedNotice;
  return (
    <>
      {pinned && (
        <div className="tm-pinned">
          <Row
            name={pinned.title}
            say={pinned.excerpt}
            aside={relativeWhen(pinned.mtime)}
            onOpen={(e) => A.openPath(pinned.path, { where: A.whereOf(e) })}
            menu={team.isOwner ? () => [
              { label: 'Pin another note', icon: 'pin', run: () => slip({ id: 'pin' }) },
              { label: 'Unpin it', icon: 'close', run: () => void room.ask(() => window.nv.teams.setNotice(null), 'Unpinned.') },
            ] : undefined}
          />
        </div>
      )}
      <WhoHasWhat room={room} openPerson={openPerson} slip={slip} />
      <div className="d-spread tm-under" data-lead>
        <div><Changed room={room} /></div>
        <div><Spaces room={room} slip={slip} /></div>
      </div>
    </>
  );
}
