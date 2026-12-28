// The people of a team: who is here, what each has on, and beside the list whoever is chosen.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { TeamsMemberView } from '../../../../../main/teams/view';
import { ROLE_INFO, buildPeopleRows, relativeWhen, type TeamTableRow } from '../../../../../shared/biz-team-helpers';
import { isoDay } from '../../../../../shared/days';
import { joinNames, plural } from '../../../../../shared/words';
import { confirm } from '../../../components/Dialogs';
import type { MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { openPersonPage } from '../../../state/openRef';
import { useApp } from '../../../state/store';
import { Bricks } from '../../kit/figures';
import { Btn, Find, None, type Order, Part, Pick, Row, Rows } from '../../kit/parts';
import { firstName, useCard } from '../people/data';
import { knownOf } from '../people/known';
import { Meets } from '../people/Near';
import { Face } from './Face';
import { copy, seenAt, type Room } from './room';
import type { OpenSlip } from './Slips';
import { TeamTasks } from './Tasks';

const ROLES = ['admin', 'member', 'viewer'] as const;

export async function leave(room: Room) {
  const me = room.view.members.find((m) => m.me);
  const sure = me && (await confirm(`Leave ${room.team.name}?`, { message: 'You lose the team’s shared spaces straight away. Notes already on this computer stay here as your own copies.', ok: 'Leave the team', danger: true }));
  if (sure) await room.ask(() => window.nv.teams.remove(me.accountId), 'You left the team.');
}

const remove = async (room: Room, row: TeamTableRow) => {
  if (await confirm(`Remove ${row.name}?`, { message: 'They lose the shared spaces straight away. Notes already on their computers stay there as copies.', ok: 'Remove', danger: true })) await room.ask(() => window.nv.teams.remove(row.accountId!), `${row.name} is no longer in the team.`);
};

/** What can be done about a person, wherever their name is. */
export const personMenu = (room: Room, row: TeamTableRow, slip: OpenSlip): MenuItem[] => {
  const { teams } = window.nv;
  const items: MenuItem[] = [];
  if (row.accountId && room.view.vaults.some((v) => v.here && v.folder)) items.push({ label: row.me ? 'Give yourself a task' : 'Give them a task', icon: 'task', run: () => slip({ id: 'task', to: row.accountId }) });
  if (row.canChangeRole) items.push({ heading: 'What they can do' }, ...ROLES.map((r) => ({ label: ROLE_INFO[r].label, hint: ROLE_INFO[r].summary, checked: row.role === r, run: () => void room.ask(() => teams.setRole(row.accountId!, r), `${row.name}: ${ROLE_INFO[r].label.toLowerCase()} now.`) })));
  if (row.inviteMessage) items.push({ label: 'Copy their invitation', icon: 'copy', run: () => copy(row.inviteMessage!, 'Invitation copied.') });
  if (row.canPairDevice) items.push({ label: 'Add another of your computers', icon: 'computer', run: () => slip({ id: 'computer' }) });
  if (row.canRemove) items.push({ separator: true }, { label: 'Remove from the team', icon: 'trash', danger: true, run: () => void remove(room, row) });
  if (row.canLeave) items.push({ separator: true }, { label: 'Leave the team', icon: 'close', danger: true, run: () => void leave(room) });
  return items;
};

export const menuFor = (room: Room, m: TeamsMemberView, slip: OpenSlip): MenuItem[] => ((row) => (row ? personMenu(room, row, slip) : []))(buildPeopleRows(room.view).find((r) => r.accountId === m.accountId));

/** Where someone is: here, in a meeting, away, or when they last were. */
export function whereabouts(room: Room, m: Pick<TeamsMemberView, 'accountId' | 'name' | 'waiting'>): string {
  const p = room.present.find((x) => x.accountId === m.accountId);
  if (m.waiting) return 'Hasn’t signed in yet';
  if (p?.inMeeting) return 'In a meeting';
  if (p?.status === 'away') return 'Away';
  if (room.here.has(m.accountId)) return 'Here now';
  const last = Math.max(0, ...room.computers.filter((c) => c.accountId === m.accountId).map(seenAt), ...room.changes.filter((c) => c.who.trim() === m.name.trim()).map((c) => c.at));
  return last ? relativeWhen(last) : '';
}

/** What your own notes know of them: how often you meet, with the way to their page. */
function Between({ path }: { path: string }) {
  const notes = useApp((s) => s.byPath);
  const today = isoDay(new Date());
  const card = useCard(path).data?.card;
  const k = useMemo(() => (card ? knownOf(card, today, notes) : null), [card, today, notes]);
  if (!k) return null;
  const met = k.rhythm.days.length > 0 || !!k.c.nextMeeting || !!k.quiet;
  return (
    <Part name="How often you meet" acts={<Btn kind="quiet" onClick={(e) => openPersonPage(k.c.id, A.whereOf(e))}>Everything about {firstName(k.c)}</Btn>}>
      {met ? <Meets k={k} today={today} /> : <p className="d-said">No meeting with {firstName(k.c)} in your notes yet.</p>}
    </Part>
  );
}

function Person({ room, row, picked, slip }: { room: Room; row: TeamTableRow; picked: boolean; slip: OpenSlip }) {
  const { view } = room;
  const el = useRef<HTMLElement>(null);
  const [order, setOrder] = useState<Order>({ by: 'when' });
  // On a narrow sheet they are under the list: go to them, or pressing a name would seem to do nothing.
  useEffect(() => {
    if (!picked || !el.current || el.current.getBoundingClientRect().top < innerHeight * 0.6) return;
    el.current.focus({ preventScroll: true });
    el.current.scrollIntoView({ block: 'start' });
  }, [picked]);
  const id = row.accountId!;
  const has = room.open.filter((t) => t.assignee?.accountId === id);
  const wrote = room.changes.filter((c) => !c.deleted && c.who.trim() === row.name).slice(0, 6);
  const computers = room.computers.filter((c) => c.accountId === id);
  const spaces = view.vaults.map((v) => v.name ?? 'a locked space');
  const page = row.me ? undefined : room.notes.find((n) => n.props?.type === 'person' && n.title.toLocaleLowerCase('en-AU') === row.name.toLocaleLowerCase('en-AU'));
  return (
    <aside ref={el} className="tm-person" tabIndex={-1} aria-label={row.name}>
      <header>
        <Face who={row} among={view.members} here={room.here.has(id)} big />
        <div>
          <h2 className="d-sub">{row.name}</h2>
          <p className="d-facts"><span>{row.email}</span><span>{whereabouts(room, { accountId: id, name: row.name, waiting: row.waiting })}</span></p>
        </div>
      </header>
      <p className="d-said">
        {row.canChangeRole ? <Pick name="What they can do" menu={() => personMenu(room, row, slip).filter((i) => 'checked' in i)}>{ROLE_INFO[row.role].label}</Pick> : <b>{ROLE_INFO[row.role].label}</b>}
        {` ${ROLE_INFO[row.role].summary.toLowerCase()}${spaces.length ? `. Can open ${joinNames(spaces)}` : ''}.`}
      </p>
      <Part name="Has to do" count={has.length || undefined} acts={view.vaults.some((v) => v.here && v.folder) && <Btn kind="quiet" onClick={() => slip({ id: 'task', to: id })}>{row.me ? 'Add a task' : 'Give a task'}</Btn>}>
        {has.length ? <TeamTasks room={room} items={has} by="day" whose={id} order={order} onOrder={setOrder} narrowed /> : <p className="d-said">Nothing open.</p>}
      </Part>
      {page && <Between path={page.path} />}
      {wrote.length > 0 && (
        <Part name="Wrote lately">
          <Rows name="Wrote lately">{wrote.map((c) => <Row key={c.seq} name={room.notes.find((n) => n.path === c.path)?.title ?? c.path.split('/').pop()!.replace(/\.md$/, '')} aside={relativeWhen(c.at)} onOpen={(e) => A.openPath(c.path, { where: A.whereOf(e) })} />)}</Rows>
        </Part>
      )}
      {computers.length > 0 && (
        <Part name="Computers">
          <Rows name="Computers">{computers.map((c) => <Row key={c.id} name={c.name} aside={relativeWhen(seenAt(c)) || 'Not seen yet'} />)}</Rows>
        </Part>
      )}
    </aside>
  );
}

export function People({ room, chosen, onChoose, slip }: { room: Room; chosen: string | null; onChoose(id: string): void; slip: OpenSlip }) {
  const { view, team, here } = room;
  const [find, setFind] = useState('');
  const rows = buildPeopleRows(view).filter((r) => r.kind === 'member');
  const q = find.trim().toLowerCase();
  const shown = rows.filter((r) => !q || [r.name, r.email, ROLE_INFO[r.role].label].some((s) => s.toLowerCase().includes(q)));
  const person = rows.find((r) => r.accountId === chosen) ?? shown[0];
  return (
    <div className="tm-people">
      <div>
        {rows.length > 7 && <div className="d-bar"><Find value={find} onChange={setFind} placeholder="Find a person" /></div>}
        {shown.length ? (
          <Rows name="People">
            {shown.map((r) => {
              const has = room.open.filter((t) => t.assignee?.accountId === r.accountId);
              const late = has.filter((t) => t.late).length;
              return (
                <Row
                  key={r.key}
                  lead={<Face who={r} among={view.members} here={here.has(r.accountId!)} />}
                  name={r.me ? `${r.name} (you)` : r.name}
                  facts={<><span>{ROLE_INFO[r.role].label}</span>{has.length > 0 && <Bricks late={late} open={has.length - late} most={12} />}<span>{has.length ? plural(has.length, 'open task') : 'Nothing on'}</span>{late > 0 && <span className="d-late">{late} late</span>}</>}
                  aside={whereabouts(room, { accountId: r.accountId!, name: r.name, waiting: r.waiting })}
                  on={r === person}
                  onOpen={() => onChoose(r.accountId!)}
                  menu={() => personMenu(room, r, slip)}
                />
              );
            })}
          </Rows>
        ) : <None title="Nobody by that name" />}
        {team.canAdmin && <Btn kind="quiet" className="d-rows-more" onClick={() => slip({ id: 'invite' })}>Invite someone</Btn>}
      </div>
      {person && <Person key={person.key} room={room} row={person} picked={person.accountId === chosen} slip={slip} />}
    </div>
  );
}
