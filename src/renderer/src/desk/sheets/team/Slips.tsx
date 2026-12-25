// The slips of paper a team page puts over itself: each asks one thing.

import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import type { InviteResult, InviteRole, TeamsVaultView } from '../../../../../main/teams/view';
import { ROLE_INFO, formatInviteMessage, inviteFailureWithFix, parseInviteAddresses, pathInSpace } from '../../../../../shared/biz-team-helpers';
import { addDays, isoOf } from '../../../../../shared/hub';
import { personLabel } from '../../../../../shared/team-people';
import { plural } from '../../../../../shared/words';
import { updateTeamsView } from '../../../components/teams/TeamEntry';
import { errorMessage } from '../../../lib/errors';
import { showError, toast } from '../../../state/store';
import { Btn, Field, Find, PickOne, Row, Rows, Slip } from '../../kit/parts';
import { copy, save, wayBack, type Room } from './room';
import { JoinForm, StartForm } from './Join';

export type AskFor =
  | { id: 'task'; to?: string; space?: string }
  | { id: 'space' }
  | { id: 'check'; space: TeamsVaultView }
  | { id: 'invite' }
  | { id: 'pin' }
  | { id: 'computer' }
  | { id: 'rules' }
  | { id: 'join' }
  | { id: 'start' };
export type OpenSlip = (what: AskFor) => void;

/** One question. `send` closes it when the answer has gone; what went wrong is said under it. */
function Ask({ title, say, ok, busyWords, ready = true, send, onClose, children, wide }: { title: string; say?: ReactNode; ok: string; busyWords: string; ready?: boolean; send(): Promise<unknown>; onClose(): void; children: ReactNode; wide?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy || !ready) return;
    setBusy(true);
    setWrong('');
    send().catch((err) => setWrong(errorMessage(err))).finally(() => setBusy(false));
  };
  return (
    <Slip onClose={onClose} name={title} wide={wide}>
      <form className="d-slip-in" onSubmit={submit}>
        <h2>{title}</h2>
        {say && <p className="d-slip-say">{say}</p>}
        {children}
        {wrong && <p className="tm-wrong" role="alert">{wrong}</p>}
        <div className="d-slip-acts">
          <Btn kind="quiet" onClick={onClose}>Cancel</Btn>
          <Btn kind="main" type="submit" disabled={busy || !ready}>{busy ? busyWords : ok}</Btn>
        </div>
      </form>
    </Slip>
  );
}

function GiveTask({ room, to, space, onClose }: { room: Room; to?: string; space?: string; onClose(): void }) {
  const { members, vaults } = room.view;
  const spaces = vaults.filter((v) => v.here && v.folder);
  const [who, setWho] = useState(to ?? (members.find((m) => !m.me) ?? members[0])?.accountId ?? '');
  const [folder, setFolder] = useState(space ?? spaces[0]?.folder ?? '');
  const [words, setWords] = useState('');
  const [due, setDue] = useState('');
  const today = isoOf(new Date());
  const days = [['Today', today], ['Tomorrow', addDays(today, 1)], ['In a week', addDays(today, 7)]] as const;
  const send = async () => {
    const person = members.find((m) => m.accountId === who)!;
    const path = `${folder}/Team tasks.md`;
    const line = `- [ ] ${words.trim()} @${personLabel(person)}${due ? ` 📅 ${due}` : ''} <!-- team-owner:${person.accountId} -->\n`;
    const was = await window.nv.notes.open(path).catch(() => null);
    if (was) await save(path, `${was.text}${was.text && !was.text.endsWith('\n') ? '\n' : ''}${line}`, was.version);
    else await window.nv.notes.create(path, `# Team tasks\n\n${line}`);
    room.load();
    void window.nv.teams.view().then(updateTeamsView, () => undefined);
    onClose();
    toast(`Given to ${personLabel(person)}.`, was ? await wayBack(path, was.text, room.load) : { label: 'Undo', run: () => void window.nv.files.trash(path).then(room.load, showError) });
  };
  return (
    <Ask title="Give someone a task" ok="Give it" busyWords="Giving it" ready={!!words.trim() && !!who && !!folder} send={send} onClose={onClose}>
      <Field name="What needs doing"><input className="d-box" autoFocus value={words} onChange={(e) => setWords(e.target.value)} /></Field>
      <Field name="Who">
        <select className="d-box" value={who} onChange={(e) => setWho(e.target.value)}>{members.map((m) => <option key={m.accountId} value={m.accountId}>{m.me ? `${personLabel(m)} (you)` : personLabel(m)}</option>)}</select>
      </Field>
      <div className="tm-when">
        <Field name="By when"><input className="d-box" type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
        <PickOne name="By when, quickly" of={days.map(([label, id]) => ({ id, label }))} value={due} onChange={setDue} />
      </div>
      {spaces.length > 1 && (
        <Field name="Kept in">
          <select className="d-box" value={folder} onChange={(e) => setFolder(e.target.value)}>{spaces.map((v) => <option key={v.id} value={v.folder}>{v.name ?? v.folder}</option>)}</select>
        </Field>
      )}
    </Ask>
  );
}

function NewSpace({ onClose }: { onClose(): void }) {
  const [name, setName] = useState('');
  return (
    <Ask
      title="New shared space"
      say="A folder of notes everyone in the team can open. It is locked with its own key before it leaves this computer."
      ok="Make it"
      busyWords="Making it"
      ready={!!name.trim()}
      send={() => window.nv.teams.createVault(name.trim()).then((v) => {
        updateTeamsView(v);
        onClose();
        toast(`“${name.trim()}” is ready.`);
      })}
      onClose={onClose}
    >
      <Field name="Its name"><input className="d-box" autoFocus maxLength={100} placeholder="Roasting, or Shop floor" value={name} onChange={(e) => setName(e.target.value)} /></Field>
    </Ask>
  );
}

function CheckKey({ room, space, onClose }: { room: Room; space: TeamsVaultView; onClose(): void }) {
  const [code, setCode] = useState('');
  const own = space.hasKey ? space.code : room.view.deviceCode;
  return (
    <Ask
      title={`Check ${space.name ?? 'the space'} by hand`}
      say="Call someone who already has the space and read your codes to each other. If they match what each of you sees, nobody is in between."
      ok="Check it"
      busyWords="Checking"
      ready={!!code.trim() && room.view.keyProtected}
      send={() => window.nv.teams.verify(space.id, code.trim()).then((v) => {
        updateTeamsView(v);
        onClose();
        toast('The codes match.');
      })}
      onClose={onClose}
    >
      {own && <div className="tm-code"><span>{own}</span><Btn kind="quiet" onClick={() => copy(own, 'Code copied.')}>Copy your code</Btn></div>}
      <Field name="Their code"><input className="d-box tm-mono" autoFocus autoComplete="off" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)} /></Field>
    </Ask>
  );
}

function PinNote({ room, onClose }: { room: Room; onClose(): void }) {
  const [find, setFind] = useState('');
  const mine = room.view.vaults.filter((v) => v.here);
  const q = find.trim().toLowerCase();
  const found = useMemo(
    () => room.notes.filter((n) => mine.some((v) => pathInSpace(n.path, v.folder ?? '')) && (!q || n.path.toLowerCase().includes(q))).sort((a, b) => b.mtime - a.mtime).slice(0, 40),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [room.notes, room.view.vaults, q],
  );
  const pin = (path: string) => void room.ask(() => window.nv.teams.setNotice(path), 'Pinned for the team.').then((ok) => ok && onClose());
  return (
    <Slip onClose={onClose} name="Pin a note for the team">
      <div className="d-slip-in">
        <h2>Pin a note for the team</h2>
        <p className="d-slip-say">It stays at the top of everyone’s team page.</p>
        <Find value={find} onChange={setFind} placeholder="Find a shared note" autoFocus />
        <div className="tm-pins">
          {found.length ? <Rows name="Shared notes">{found.map((n) => <Row key={n.path} name={n.label || n.title} on={room.view.pinnedNotice?.path === n.path} onOpen={() => pin(n.path)} />)}</Rows> : <p className="d-said">No shared note has that name.</p>}
        </div>
        {room.failure && <p className="tm-wrong" role="alert">{room.failure}</p>}
        <div className="d-slip-acts"><Btn kind="quiet" onClick={onClose}>Cancel</Btn></div>
      </div>
    </Slip>
  );
}

function OwnComputer({ onClose }: { onClose(): void }) {
  const [pair, setPair] = useState<{ link: string; code: string } | null>(null);
  const [wrong, setWrong] = useState('');
  return (
    <Slip onClose={onClose} name="Add another of your computers">
      <div className="d-slip-in">
        <h2>Add another of your computers</h2>
        <p className="d-slip-say">Open the link on the other computer and sign in there with the same account. It works for 15 minutes. Leave this computer on until the team’s spaces show up there.</p>
        {pair && <div className="tm-code"><span>{pair.code}</span><Btn onClick={() => copy(pair.link, 'Link copied.')}>Copy the link</Btn></div>}
        {wrong && <p className="tm-wrong" role="alert">{wrong}</p>}
        <div className="d-slip-acts">
          <Btn kind="quiet" onClick={onClose}>Close</Btn>
          {!pair && <Btn kind="main" onClick={() => void window.nv.teams.offerPair().then(setPair, (err) => setWrong(errorMessage(err)))}>Make a link</Btn>}
        </div>
      </div>
    </Slip>
  );
}

function Invite({ room, onClose }: { room: Room; onClose(): void }) {
  const { view, team } = room;
  const [raw, setRaw] = useState('');
  const [role, setRole] = useState<InviteRole>('member');
  const [sent, setSent] = useState<InviteResult[] | null>(null);
  const parsed = useMemo(() => parseInviteAddresses(raw, view.members, view.invites), [raw, view.members, view.invites]);
  const good = parsed.filter((p) => p.ok);
  const left = Math.max(0, team.seats - team.seatsUsed);
  /** The whole invitation, ready to paste into a message. */
  const message = (to: string) => {
    const i = view.invites.find((x) => x.email.trim().toLowerCase() === to.trim().toLowerCase());
    return formatInviteMessage({ teamName: team.name, email: to, link: i?.link, website: i?.website, code: i?.code });
  };
  if (sent) {
    const went = sent.filter((s) => s.success);
    return (
      <Slip onClose={onClose} name="Invitations">
        <div className="d-slip-in">
          <h2>{went.length ? `${plural(went.length, 'invitation')} ready to send` : 'Nobody was invited'}</h2>
          {went.length > 0 && <p className="d-slip-say">Send each person their own message. It holds their link, their join code and what to do.</p>}
          <ul className="tm-sent">
            {sent.map((s) => (
              <li key={s.address}>
                <b>{s.address}</b>
                {s.success ? <Btn onClick={() => copy(message(s.address), `Message for ${s.address} copied.`)}>Copy the message</Btn> : <span className="tm-wrong">{inviteFailureWithFix(s.problem)}</span>}
              </li>
            ))}
          </ul>
          <div className="d-slip-acts">
            <Btn kind="quiet" onClick={() => setSent(null)}>Invite someone else</Btn>
            {went.length > 1 && <Btn kind="quiet" onClick={() => copy(went.map((s) => message(s.address)).join('\n\n---\n\n'), 'All the messages copied.')}>Copy them all</Btn>}
            <Btn kind="main" onClick={onClose}>Done</Btn>
          </div>
        </div>
      </Slip>
    );
  }
  return (
    <Ask
      title={`Invite people to ${team.name}`}
      say={left ? `${plural(left, 'seat')} left of ${team.seats}.` : `All ${team.seats} seats are taken. Add seats under Running the team first.`}
      ok={good.length > 1 ? `Invite ${good.length} people` : 'Invite'}
      busyWords="Inviting"
      ready={good.length > 0 && good.length <= left}
      send={async () => {
        const out = await window.nv.teams.inviteAll(good.map((p) => p.email).join('\n'), role);
        updateTeamsView(out.view);
        setSent(out.results);
        setRaw('');
      }}
      onClose={onClose}
    >
      <Field name="Their email addresses" help="One on each line, or with commas between."><textarea className="d-box" autoFocus spellCheck={false} value={raw} onChange={(e) => setRaw(e.target.value)} /></Field>
      {parsed.filter((p) => !p.ok).map((p, i) => <p key={i} className="tm-wrong">{p.label}: {p.reason}</p>)}
      {left > 0 && good.length > left && <p className="tm-wrong">That is {good.length - left} more than the seats left.</p>}
      <Field name="What they can do">
        <select className="d-box" value={role} onChange={(e) => setRole(e.target.value as InviteRole)}>
          {(['member', 'viewer', 'admin'] as const).map((r) => <option key={r} value={r}>{`${ROLE_INFO[r].label}: ${ROLE_INFO[r].summary.toLowerCase()}`}</option>)}
        </select>
      </Field>
    </Ask>
  );
}

/** The team's rules as the file they are, for what the page has no switch for. */
function RulesAsText({ room, onClose }: { room: Room; onClose(): void }) {
  const [text, setText] = useState(() => JSON.stringify(room.view.policy.document ?? {}, null, 2));
  const send = async () => {
    let rules: unknown;
    try {
      rules = JSON.parse(text);
    } catch {
      throw new Error('This isn’t valid JSON yet. Look for a missing comma or quote mark.');
    }
    if (!rules || typeof rules !== 'object' || Array.isArray(rules)) throw new Error('The rules are one JSON object, between curly brackets.');
    await saveRules(room.view.policy.document, rules);
    onClose();
  };
  return (
    <Ask wide title="The team’s rules, as text" say="For anything the page has no switch for. What Ironleaf doesn’t know is kept as it is." ok="Save the rules" busyWords="Saving" send={send} onClose={onClose}>
      <textarea className="d-box tm-mono tm-rules" aria-label="The team’s rules" autoFocus spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} />
    </Ask>
  );
}

export async function saveRules(was: unknown, rules: unknown) {
  updateTeamsView(await window.nv.teams.policy(rules));
  toast('The team’s rules are changed.', { label: 'Undo', run: () => void window.nv.teams.policy(was ?? {}).then(updateTeamsView, showError) });
}

export function TeamSlip({ ask, room, onClose }: { ask: AskFor; room: Room; onClose(): void }) {
  switch (ask.id) {
    case 'task': return <GiveTask room={room} to={ask.to} space={ask.space} onClose={onClose} />;
    case 'space': return <NewSpace onClose={onClose} />;
    case 'check': return <CheckKey room={room} space={ask.space} onClose={onClose} />;
    case 'invite': return <Invite room={room} onClose={onClose} />;
    case 'pin': return <PinNote room={room} onClose={onClose} />;
    case 'computer': return <OwnComputer onClose={onClose} />;
    case 'rules': return <RulesAsText room={room} onClose={onClose} />;
    default: return (
      <Slip onClose={onClose} name={ask.id === 'join' ? 'Join another team' : 'Start another team'}>
        <div className="d-slip-in">
          <h2>{ask.id === 'join' ? 'Join another team' : 'Start another team'}</h2>
          {ask.id === 'join' ? <JoinForm view={room.view} onReady={onClose} /> : <StartForm autoFocus />}
        </div>
      </Slip>
    );
  }
}
