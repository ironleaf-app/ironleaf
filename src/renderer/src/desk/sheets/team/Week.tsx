// What a team opens its page for: how it stands in numbers, who has what, where its notes are and which of them changed.

import { useState } from 'react';
import type { TeamsMemberView, TeamsVaultView } from '../../../../../main/teams/view';
import { inviterLabel, pathInSpace, relativeWhen, shortClock, spaceSummary, type TeamTaskItem } from '../../../../../shared/biz-team-helpers';
import { weekdayDate } from '../../../../../shared/due-words';
import { addDays, isoOf } from '../../../../../shared/hub';
import type { ChangedNote } from '../../../../../shared/team-week';
import { joinNames, plural } from '../../../../../shared/words';
import type { MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { type Sum, Tally } from '../../kit/figures';
import { Btn, Keys, type Order, Part, PickOne, Row, Rows } from '../../kit/parts';
import { useUndoKey } from '../../work/jobs';
import { keep, kept } from '../view/book';
import { Face } from './Face';
import { weekAgo, type Room } from './room';
import type { OpenSlip } from './Slips';
import { Loads, NOBODY, TEAM_KEYS, TeamTasks, type TasksBy } from './Tasks';

/** What the page is narrowed to: a number pressed, or none. */
type At = 'late' | 'week' | 'nobody' | 'changed' | 'here' | '';
const HEADS: Record<Exclude<At, 'changed'>, string> = { '': 'Tasks', late: 'Late', week: 'Due this week', nobody: 'With nobody yet', here: 'With those here now' };
const BY = 'nv-team-by';
/** More than this many people, and those with nothing on are a press away. */
const MANY = 12;

function whenWords(at: number) {
  const now = new Date();
  const day = isoOf(new Date(at));
  if (day === isoOf(now)) return shortClock(at);
  return day === addDays(isoOf(now), -1) ? `Yesterday, ${shortClock(at)}` : weekdayDate(new Date(at), now);
}

/** The notes that changed, each once, with everybody who changed it. */
function Changed({ room, of, first, name }: { room: Room; of: readonly ChangedNote[]; first?: number; name: string }) {
  const { view, team } = room;
  const [all, setAll] = useState(false);
  const spaces = view.vaults.filter((v) => v.here).length;
  const shown = all || !first || of.length <= first + 1 ? of : of.slice(0, first);
  return (
    <Part name={name} count={first ? undefined : of.length}>
      {of.length ? (
        <Rows name={name}>
          {shown.map((c) => (
            <Row
              key={c.key}
              name={c.title}
              lead={c.who.length ? <Face who={{ name: c.who[0] }} among={view.members} /> : <i className="tk-nobody" />}
              facts={<>{c.deleted ? <span>{c.who[0] ? `${c.who[0]} removed it` : 'Removed'}</span> : c.who.length > 0 && <span>{joinNames(c.who)}</span>}{c.times > 1 && <span>{c.times} changes</span>}{spaces > 1 && <span>{c.spaceName}</span>}{c.unread && <span className="tm-new">New to you</span>}</>}
              aside={whenWords(c.at)}
              onOpen={c.deleted ? undefined : (e) => A.openPath(c.path, { where: A.whereOf(e) })}
              menu={c.deleted || !team.isOwner ? undefined : () => [
                { label: 'Pin it for the team', icon: 'pin', disabled: view.pinnedNotice?.path === c.path, run: () => void room.ask(() => window.nv.teams.setNotice(c.path), 'Pinned for the team.') },
              ]}
            />
          ))}
        </Rows>
      ) : (
        <p className="d-said">Notes the team writes show here, with who wrote them.</p>
      )}
      {shown.length < of.length && <Btn kind="quiet" className="d-rows-more" onClick={() => setAll(true)}>All {of.length}</Btn>}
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
            const facts = !v.here ? undefined : <><span>{s.noteCount ? plural(s.noteCount, 'note') : 'No notes yet'}</span>{s.openTaskCount > 0 && <span>{plural(s.openTaskCount, 'open task')}</span>}{s.lateTaskCount > 0 && <span className="d-late">{s.lateTaskCount} late</span>}</>;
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

export function Week({ room, focused, space, openPerson, slip, whereabouts, menuOf }: { room: Room; focused: boolean; /** The one space the week is of. */ space?: TeamsVaultView; openPerson(id: string): void; slip: OpenSlip; whereabouts(m: TeamsMemberView): string; menuOf(m: TeamsMemberView): MenuItem[] }) {
  const { view, team } = room;
  const { members } = view;
  const [at, setAt] = useState<At>('');
  const [whose, setWhose] = useState('');
  const [by, setBy] = useState<TasksBy>(() => kept<TasksBy>(BY, 'person'));
  const [order, setOrder] = useState<Order | undefined>(undefined);
  const [everybody, setEverybody] = useState(false);
  const open = space ? room.open.filter((t) => t.spaceId === space.id) : room.open;
  const changed = space ? room.changed.filter((c) => pathInSpace(c.path, space.folder ?? '')) : room.changed;
  const lately = changed.filter((c) => !c.deleted && c.at >= weekAgo());
  const isHere = (m: TeamsMemberView) => room.here.has(m.accountId);
  const present = members.filter(isHere);
  const parts: Record<Exclude<At, 'changed'>, readonly TeamTaskItem[]> = {
    '': open,
    late: open.filter((t) => t.late),
    week: open.filter((t) => t.dueThisWeek),
    nobody: open.filter((t) => !t.assignee),
    here: open.filter((t) => t.assignee && isHere(t.assignee)),
  };
  const sums: Sum<At>[] = [
    ...(parts.late.length ? [{ id: 'late' as const, n: parts.late.length, label: 'late', tone: 'late' as const }] : []),
    ...(open.length ? [{ id: 'week' as const, n: parts.week.length, label: 'due this week' }] : []),
    ...(parts.nobody.length ? [{ id: 'nobody' as const, n: parts.nobody.length, label: 'with nobody' }] : []),
    ...(lately.length ? [{ id: 'changed' as const, n: lately.length, label: lately.length === 1 ? 'note changed' : 'notes changed' }] : []),
    ...(present.length > 1 ? [{ id: 'here' as const, n: present.length, label: 'here now', draw: <span className="tm-faces">{present.slice(0, 5).map((m) => <Face key={m.accountId} who={m} among={members} />)}</span> }] : []),
  ];
  // What was pressed may be gone: ticked, given away, or somebody left.
  const now = sums.some((s) => s.id === at) ? at : '';
  const items = now === 'changed' ? [] : parts[now];
  const listed = whose ? items.filter((t) => (t.assignee?.accountId ?? NOBODY) === whose) : items;
  const busy = (m: TeamsMemberView) => open.some((t) => t.assignee?.accountId === m.accountId);
  const idle = members.length > MANY && now !== 'here' ? members.filter((m) => !busy(m)) : [];
  const pinned = view.pinnedNotice;
  const undoKey = useUndoKey(focused);
  return (
    <>
      {sums.length > 1 && <Tally name="The team in numbers" of={sums} value={now} onChange={(id) => setAt(id === now ? '' : id)} />}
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
      {now === 'changed' ? <Changed room={room} of={lately} name="Changed this week" /> : (
        <div className="tm-week" onKeyDown={undoKey}>
          <Part name="Who has what">
            <Loads room={room} items={open} only={now === 'here' ? isHere : undefined} idle={idle.length > 0 && !everybody} value={whose} onPick={(id) => setWhose(id === whose ? '' : id)} whereabouts={whereabouts} menuOf={menuOf} />
            {idle.length > 0 && <Btn kind="quiet" className="d-rows-more" onClick={() => setEverybody(!everybody)}>{everybody ? 'Only who has something on' : `${idle.length} with nothing on`}</Btn>}
          </Part>
          <Part name={HEADS[now]} count={listed.length || undefined} acts={open.length > 0 && <PickOne<TasksBy | ''> name="In groups" of={[{ id: 'person', label: 'By person' }, { id: 'day', label: 'By day' }]} value={order ? '' : by} onChange={(v) => v && (setBy(v), keep(BY, v), setOrder(undefined))} />}>
            {open.length ? (
              <TeamTasks room={room} items={listed} by={by} whose={whose || undefined} folder={space?.folder} openPerson={openPerson} order={order} onOrder={setOrder} narrowed={now === 'late' || now === 'week'} />
            ) : (
              <p className="d-said">{view.vaults.some((v) => v.here) ? 'No open tasks in the team’s notes.' : 'Tasks written in the team’s notes gather here, under the person each one is for.'}</p>
            )}
          </Part>
          <Spaces room={room} slip={slip} />
          <Changed room={room} of={changed} first={6} name="What changed" />
          {listed.length > 0 && <Keys of={TEAM_KEYS} />}
        </div>
      )}
    </>
  );
}
