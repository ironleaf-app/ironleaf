// How a team is run, on one page: who can do what, who is invited, seats, sign-in, rules and the record.

import { useEffect, useState, type ReactNode, type Ref } from 'react';
import type { InviteRole } from '../../../../../main/teams/view';
import { TEAMS_MIN_SEATS } from '../../../../../shared/account';
import { POLICY_PROVIDERS, ROLE_INFO, buildPeopleRows, fullDay, mergeTeamPolicy, policyDocToForm, relativeWhen, type TeamPolicyFormState, type TeamTableRow } from '../../../../../shared/biz-team-helpers';
import { personLabel } from '../../../../../shared/team-people';
import { plural } from '../../../../../shared/words';
import { confirm } from '../../../components/Dialogs';
import * as A from '../../../state/actions';
import { showError, toast } from '../../../state/store';
import type { TabState } from '../../../state/workspace';
import { Btn, Meter, Part, Pick, PickOne, Row, Rows, SheetPage, Switch, Tick, Tool } from '../../kit/parts';
import { Face } from './Face';
import { personMenu } from './People';
import { copy, seenAt, type Room } from './room';
import { SignIn } from './SignIn';
import { saveRules, type OpenSlip } from './Slips';
import { updateTeamsView } from '../../../components/teams/TeamEntry';

function Invited({ room, row }: { room: Room; row: TeamTableRow }) {
  const { teams } = window.nv;
  const again = () => void room.ask(async () => {
    await teams.revokeInvite(row.inviteId!);
    return (await teams.inviteAll(row.email, row.role as InviteRole)).view;
  }, `${row.email} has a fresh invitation.`);
  const withdraw = async () => {
    if (await confirm(`Take back the invitation for ${row.email}?`, { message: 'Its link and join code stop working straight away.', ok: 'Take it back', danger: true })) await room.ask(() => teams.revokeInvite(row.inviteId!), 'The invitation is taken back.');
  };
  return (
    <Row
      name={row.email}
      facts={<><span>{ROLE_INFO[row.role].label}</span><span>{row.statusText}</span></>}
      aside={row.inviteMessage && <Btn kind="quiet" onClick={() => copy(row.inviteMessage!, 'Message copied.')}>Copy the message</Btn>}
      menu={row.canWithdraw ? () => [
        { label: 'Send a fresh one', icon: 'refresh', run: () => void again() },
        { label: 'Take it back', icon: 'close', danger: true, run: () => void withdraw() },
      ] : undefined}
    />
  );
}

function Seats({ room }: { room: Room }) {
  const { team } = room;
  const [n, setN] = useState(team.seats);
  useEffect(() => setN(team.seats), [team.id, team.seats]);
  const least = Math.max(TEAMS_MIN_SEATS, team.seatsUsed);
  const set = (to: number) => setN(Math.min(1000, Math.max(least, Math.trunc(to) || least)));
  const change = async () => {
    const sure = await confirm(`Change to ${plural(n, 'seat')}?`, { message: `${team.name} has ${team.seats} now. The next invoice has the difference for the rest of the billing period.`, ok: 'Change the seats' });
    if (sure) await room.ask(() => window.nv.teams.seats(n), `${team.name} has ${plural(n, 'seat')} now.`);
  };
  return (
    <Part name="Seats" acts={team.isOwner && <Btn kind="quiet" onClick={() => A.openSettingsTab('account')}>Billing</Btn>}>
      <Meter done={team.seatsUsed} of={team.seats} say={`${team.seatsUsed} of ${team.seats} taken`} />
      <div className="tm-seats">
        <Tool icon="minus" name="One seat fewer" disabled={n <= least} onClick={() => set(n - 1)} />
        <input className="d-box tm-few" type="number" aria-label="Seats" min={least} max={1000} value={n || ''} onChange={(e) => setN(Number(e.target.value))} onBlur={() => set(n)} />
        <Tool icon="plus" name="One seat more" disabled={n >= 1000} onClick={() => set(n + 1)} />
        {n !== team.seats && n >= least && n <= 1000 && <Btn kind="main" disabled={room.busy} onClick={() => void change()}>{n > team.seats ? `Add ${plural(n - team.seats, 'seat')}` : `Give up ${plural(team.seats - n, 'seat')}`}</Btn>}
      </div>
    </Part>
  );
}

const Rule = ({ name, say, children }: { name: string; say: string; children: ReactNode }) => (
  <li className="tm-rule">
    <div><b>{name}</b><small>{say}</small></div>
    {children}
  </li>
);

function Rules({ room, slip }: { room: Room; slip: OpenSlip }) {
  const { policy } = room.view;
  const form = policyDocToForm(policy.document);
  const [busy, setBusy] = useState(false);
  const set = (part: Partial<TeamPolicyFormState>) => {
    setBusy(true);
    void saveRules(policy.document, mergeTeamPolicy(policy.document ?? {}, { ...form, ...part })).catch(showError).finally(() => setBusy(false));
  };
  const flip = (key: 'allowPersonalKeys' | 'mcpAllowed' | 'askBeforeChanges' | 'recordAiAccess', name: string, say: string) => (
    <Rule name={name} say={say}><Switch name={name} on={form[key]} disabled={busy} onChange={(on) => set({ [key]: on })} /></Rule>
  );
  return (
    <Part name="Rules" acts={<Btn kind="quiet" onClick={() => slip({ id: 'rules' })}>Edit as text</Btn>}>
      <p className="d-said">They hold on every computer signed in to {room.team.name}.{policy.updatedAt ? ` Changed ${fullDay(policy.updatedAt)}.` : ''}</p>
      <ul className="tm-rules-list">
        <Rule name="Which assistants people may use" say="Any, or only the ones you tick.">
          <PickOne name="Which assistants" of={[{ id: 'any', label: 'Any' }, { id: 'some', label: 'Only these' }]} value={form.restrictProviders ? 'some' : 'any'} onChange={(v) => !busy && set({ restrictProviders: v === 'some' })} />
        </Rule>
        {form.restrictProviders && (
          <li className="tm-allowed">
            {POLICY_PROVIDERS.map((p) => {
              const on = form.allowedProviders.includes(p.id);
              return <span key={p.id} className="tm-ticked"><Tick on={on} name={p.label} disabled={busy} onChange={() => set({ allowedProviders: POLICY_PROVIDERS.map((x) => x.id).filter((x) => (x === p.id ? !on : form.allowedProviders.includes(x))) })} />{p.label}</span>;
            })}
          </li>
        )}
        {flip('allowPersonalKeys', 'People may add their own assistant', 'Off: only what the team provides.')}
        {flip('mcpAllowed', 'Other programs may connect', 'Assistants and tools outside Ironleaf that ask to read these notes.')}
        {form.mcpAllowed && (
          <Rule name="What a connected program may do" say="Reading only, or suggesting changes too.">
            <PickOne name="What a connected program may do" of={[{ id: 'read', label: 'Read' }, { id: 'edit', label: 'Read and edit' }]} value={form.mcpMaxLevel} onChange={(v) => !busy && set({ mcpMaxLevel: v })} />
          </Rule>
        )}
        {flip('askBeforeChanges', 'Always ask before the assistant changes a note', 'Nobody can turn the question off.')}
        {flip('recordAiAccess', 'Keep a record of what assistants read', 'Which notes, and when. Never the words in them.')}
      </ul>
    </Part>
  );
}

function Record({ room }: { room: Room }) {
  const { audit, members } = room.view;
  const { computers } = room;
  const save = () => void window.nv.teams.audit().then((json) => {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'team-audit.json' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('The record is saved.');
  }).catch(showError);
  const latest = computers.toSorted((a, b) => seenAt(b) - seenAt(a));
  return (
    <Part name="Record and computers" acts={<Btn kind="quiet" onClick={save}>Save the record</Btn>}>
      {audit.on && (
        <p className="d-said">
          {plural(audit.waiting, 'entry', 'entries')} waiting to be sent from this computer, {audit.sent} sent.{' '}
          {audit.waiting > 0 && <button type="button" className="d-link" onClick={() => void window.nv.teams.uploadNow().then(updateTeamsView, showError)}>Send them now</button>}
        </p>
      )}
      {latest.length ? (
        <Rows name="Computers">
          {latest.map((c) => {
            const who = members.find((m) => m.accountId === c.accountId);
            return <Row key={c.id} name={c.name} facts={who ? personLabel(who) : 'Someone no longer in the team'} aside={relativeWhen(seenAt(c)) || 'Not seen yet'} />;
          })}
        </Rows>
      ) : <p className="d-said">No computers have signed in yet.</p>}
    </Part>
  );
}

export function Running({ tab, land, room, slip, back }: { tab: TabState; land?: Ref<HTMLDivElement>; room: Room; slip: OpenSlip; back(): void }) {
  const { view, team } = room;
  const rows = buildPeopleRows(view);
  const people = rows.filter((r) => r.kind === 'member');
  const invited = rows.filter((r) => r.kind === 'invite');
  return (
    <SheetPage
      tab={tab}
      scroll={land}
      room="wide"
      crumb={<button type="button" onClick={back}>{team.name}</button>}
      title="Running the team"
      lede={`${plural(people.length, 'person', 'people')} in ${team.name}${invited.length ? `, and ${plural(invited.length, 'invitation')} waiting` : ''}.`}
      acts={<Btn kind="main" onClick={() => slip({ id: 'invite' })}>Invite people</Btn>}
    >
      {room.failure && <p className="tm-wrong tm-line" role="alert">{room.failure}</p>}
      <div className="tm-running">
        <Part name="Who can do what" count={people.length}>
          <Rows name="Who can do what">
            {people.map((r) => (
              <Row
                key={r.key}
                lead={<Face who={r} among={view.members} />}
                name={r.me ? `${r.name} (you)` : r.name}
                facts={r.email}
                aside={r.canChangeRole ? <Pick name={`What ${r.name} can do`} menu={() => personMenu(room, r, slip).filter((i) => 'checked' in i)}>{ROLE_INFO[r.role].label}</Pick> : ROLE_INFO[r.role].label}
                menu={() => personMenu(room, r, slip)}
              />
            ))}
          </Rows>
        </Part>
        {invited.length > 0 && <Part name="Invited" count={invited.length}><Rows name="Invited">{invited.map((r) => <Invited key={r.key} room={room} row={r} />)}</Rows></Part>}
        <Seats room={room} />
        <Part name="Company sign-in"><SignIn key={team.id} teamId={team.id} /></Part>
        <Rules room={room} slip={slip} />
        <Record room={room} />
      </div>
    </SheetPage>
  );
}
