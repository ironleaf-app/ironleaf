// A team's page: its week, its conversation and its people, with how it is run one step away in the menu. Without a
// team it is the way into one (team/Join.tsx). The shared spaces have two pages of their own (team/Spaces.tsx).

import { useEffect, useRef, useState, type Ref } from 'react';
import type { TeamsView } from '../../../../main/teams/view';
import { cleanTeamError, isExpiredSignInError, isOfflineError, teamDaySummary } from '../../../../shared/biz-team-helpers';
import { personLabel } from '../../../../shared/team-people';
import { joinNames } from '../../../../shared/words';
import { openMenu, type MenuItem } from '../../components/Menu';
import { useTeams } from '../../components/teams/TeamEntry';
import { landFocus } from '../../lib/pageLanding';
import * as A from '../../state/actions';
import { setWorkspace } from '../../state/layout';
import { toast } from '../../state/store';
import * as W from '../../state/workspace';
import type { TabState } from '../../state/workspace';
import { Btn, Pick, PickOne, Row, Rows, SheetPage, Tick, Wait } from '../kit/parts';
import { Joining, NoTeam } from './team/Join';
import { leave, menuFor, People, whereabouts } from './team/People';
import { copy, useAsk, useRoom, weekAgo, type Room } from './team/room';
import { Running } from './team/Running';
import { TeamSlip, type AskFor, type OpenSlip } from './team/Slips';
import { Space, Spaces } from './team/Spaces';
import { Talk } from './team/Talking';
import { Spaces as TeamSpaces, Week } from './team/Week';
import { keep, kept } from './view/book';

export function TeamSheet({ tab, focused }: { tab: TabState; focused: boolean }) {
  if (tab.type === 'shared-spaces') return <Spaces tab={tab} />;
  if (tab.type === 'shared-space') return <Space key={tab.path} tab={tab} />;
  return <Team tab={tab} focused={focused} />;
}

/** One page gives way to another in this sheet (you joined, you left, you are running it): the keys go on to its title. */
const landHere = (page: HTMLDivElement) => landFocus(page.closest<HTMLElement>('.d-sheet-body') ?? page);

function Team({ tab, focused }: { tab: TabState; focused: boolean }) {
  const land = focused ? landHere : undefined;
  const view = useTeams();
  const { failure, ask } = useAsk();
  useEffect(() => void ask(() => window.nv.teams.view()), [ask]);
  // What the page was opened for goes off the tab once it is heard: the same notice pressed again is heard again, and
  // someone who has just joined isn't asked to join.
  const [want, setWant] = useState(tab.path);
  useEffect(() => {
    if (!tab.path) return;
    setWant(tab.path);
    setWorkspace((ws) => W.updateTab(ws, tab.id, { path: undefined }));
  }, [tab.path, tab.id]);
  const heard = () => setWant(undefined);
  if (!view) return <SheetPage tab={tab} title="Team"><Wait /></SheetPage>;
  const raw = failure || view.error || '';
  const expired = !!view.authExpired || isExpiredSignInError(raw);
  const offline = !expired && (!!view.offline || isOfflineError(raw));
  if (expired || !view.team) return <NoTeam tab={tab} land={land} view={view} want={want} heard={heard} expired={expired} offline={offline} wrong={cleanTeamError(raw)} />;
  return <InTeam key={view.team.id} tab={tab} focused={focused} land={land} view={view} want={want} heard={heard} wrong={cleanTeamError(raw)} />;
}

const SPACE = 'nv-team-space';
const PUT_AWAY = 'nv.team.gettingStarted.closed';
const putAway = (): string[] => {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(PUT_AWAY) ?? '[]');
    return Array.isArray(all) ? all.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

/** A new team's first three things, ticked as they are done, then gone. */
function Starting({ room, slip }: { room: Room; slip: OpenSlip }) {
  const { view, team, open } = room;
  const [closed, setClosed] = useState(() => putAway().includes(team.id));
  const steps = [
    { name: 'Invite someone', done: view.invites.length > 0 || view.members.length > 1, run: () => slip({ id: 'invite' }) },
    { name: 'Make a shared space', done: view.vaults.length > 0, run: () => slip({ id: 'space' }) },
    { name: 'Give someone a task', done: view.assignedTask === true || open.some((t) => t.assignee), run: () => slip({ id: 'task' }) },
  ];
  if (closed || !team.canAdmin || steps.every((s) => s.done)) return null;
  return (
    <div className="tm-line">
      <Rows className="tm-tries" name="To get going">
        {steps.map((s) => <Row key={s.name} name={s.name} done={s.done} tick={<Tick on={s.done} disabled name={s.name} />} onOpen={s.done ? undefined : s.run} />)}
      </Rows>
      <Btn kind="quiet" className="d-rows-more" onClick={() => {
        localStorage.setItem(PUT_AWAY, JSON.stringify([...new Set([...putAway(), team.id])]));
        setClosed(true);
      }}>Put this away</Btn>
    </div>
  );
}

function InTeam({ tab, focused, land, view, want, heard, wrong }: { tab: TabState; focused: boolean; land?: Ref<HTMLDivElement>; view: TeamsView; want?: string; heard(): void; wrong: string }) {
  const room = useRoom(view);
  const { team } = room;
  const { teams } = window.nv;
  const [part, setPart] = useState<'week' | 'talk' | 'people'>('week');
  const [running, setRunning] = useState(false);
  const [person, setPerson] = useState<string | null>(null);
  const [channel, setChannel] = useState<string | null>(null);
  const drafts = useRef(new Map<string, string>()).current;
  const [asked, setAsked] = useState<AskFor | null>(null);
  const spaces = view.vaults.filter((v) => v.here && v.folder);
  const [only, setOnly] = useState(() => kept(SPACE, ''));
  const space = spaces.length > 1 ? spaces.find((v) => v.id === only) : undefined;
  const within = (id: string) => (setOnly(id), keep(SPACE, id));
  /** In the team, but none of its notes can be opened here yet. */
  const nearly = !!view.joining && !spaces.length;

  useEffect(() => {
    if (!want) return;
    const [to, which] = want.split(/:(.*)/);
    if (to === 'channels') {
      setPart('talk');
      setChannel(which || null);
    } else setAsked({ id: to as 'join' | 'start' | 'space' });
    heard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want]);

  const slip: OpenSlip = (what) => {
    if (what.id !== 'task' || spaces.length) return setAsked(what);
    toast(team.canAdmin ? 'Make a space first. The team’s tasks are kept in one.' : 'The team’s tasks are kept in a shared space, and none is on this computer yet.');
    if (team.canAdmin) setAsked({ id: 'space' });
  };
  const newNote = (el: HTMLElement) => (spaces.length === 1 ? void A.newNote(spaces[0]!.folder) : openMenu(el, spaces.map((v) => ({ label: v.name ?? v.folder!, run: () => void A.newNote(v.folder) }))));
  const link = view.invites.map((i) => i.website ?? i.link).find(Boolean);
  const menu = (): MenuItem[] => [
    ...(view.teams.length > 1 ? [{ heading: 'Your teams' }, ...view.teams.map((t) => ({ label: t.name, checked: t.id === team.id, run: () => void room.ask(() => teams.view(t.id)) })), { separator: true as const }] : []),
    ...(team.canAdmin ? [
      { label: 'Running the team', icon: 'settings' as const, run: () => setRunning(true) },
      { label: 'Invite people', icon: 'people' as const, run: () => slip({ id: 'invite' }) },
      { label: 'New shared space', icon: 'folder' as const, disabled: !view.here.notesOpen || !view.keyProtected, run: () => slip({ id: 'space' }) },
    ] : []),
    ...(team.isOwner && spaces.length ? [{ label: 'Pin a note for the team', icon: 'pin' as const, run: () => slip({ id: 'pin' }) }] : []),
    ...(link ? [{ label: 'Copy the team’s link', icon: 'copy' as const, run: () => copy(link, 'Link copied.') }] : []),
    ...(view.vaults.some((v) => v.hasKey) ? [{ label: 'Add another of your computers', icon: 'computer' as const, run: () => slip({ id: 'computer' }) }] : []),
    { separator: true },
    { label: 'All your shared spaces', run: () => A.openSharedSpaces() },
    { label: 'Join another team', run: () => slip({ id: 'join' }) },
    { label: 'Start another team', run: () => slip({ id: 'start' }) },
    { separator: true },
    { label: 'Leave the team', danger: true, disabled: team.isOwner, hint: team.isOwner ? 'Hand it to someone else first' : undefined, run: () => void leave(room) },
  ];
  const about = (id: string) => {
    setPerson(id);
    setPart('people');
  };
  const slipNow = asked && <TeamSlip ask={asked} room={room} onClose={() => setAsked(null)} />;
  if (running && team.canAdmin) return <><Running tab={tab} land={land} room={room} slip={slip} back={() => setRunning(false)} />{slipNow}</>;

  const others = view.members.filter((m) => !m.me && room.here.has(m.accountId)).map(personLabel);
  const failure = room.failure || wrong;
  return (
    <SheetPage
      tab={tab}
      scroll={land}
      room="wide"
      className={part === 'talk' ? 'tm-fit' : undefined}
      title={team.name}
      lede={part === 'talk' || nearly ? undefined : [others.length ? `${joinNames(others)} ${others.length > 1 ? 'are' : 'is'} here now.` : '', teamDaySummary({ openTasks: room.open, changedThisWeek: room.changed.filter((c) => !c.deleted && c.at >= weekAgo()).length, spaceCount: view.vaults.length, members: view.members, numbers: false })].filter(Boolean).join(' ') || undefined}
      acts={part === 'talk' || nearly ? undefined : <>{(spaces.length > 0 || team.canAdmin) && <Btn kind="main" onClick={() => slip({ id: 'task' })}>Give someone a task</Btn>}{spaces.length > 0 && <Btn onClick={(e) => newNote(e.currentTarget)}>New shared note</Btn>}</>}
      menu={menu}
    >
      <div className="d-bar">
        <PickOne<'week' | 'talk' | 'people'> name="Part of the team’s page" of={[{ id: 'week', label: 'This week' }, { id: 'talk', label: 'Conversation', count: room.waiting || undefined }, { id: 'people', label: 'People', count: view.members.length }]} value={part} onChange={setPart} />
        {part === 'week' && spaces.length > 1 && <><span className="d-gap" /><Pick name="Space" menu={() => [{ label: 'Every space', checked: !space, run: () => within('') }, ...spaces.map((v) => ({ label: v.name ?? 'Shared space', checked: v === space, run: () => within(v.id) }))]}>{space ? space.name ?? 'Shared space' : 'Every space'}</Pick></>}
      </div>
      {failure && <p className="tm-wrong tm-line" role="alert">{failure} <button type="button" className="d-link" disabled={room.busy} onClick={() => void room.ask(() => teams.view())}>Try again</button></p>}
      {part === 'week' && !view.keyProtected && <p className="tm-wrong tm-line">This computer has nowhere safe to keep the team’s keys, so its shared spaces can’t be opened here. Turn on the system’s keyring, then open Ironleaf again.</p>}
      <Joining view={view} />
      {part === 'week' && nearly && <TeamSpaces room={room} slip={slip} />}
      {part === 'week' && !nearly && <><Starting room={room} slip={slip} /><Week room={room} focused={focused} space={space} slip={slip} openPerson={about} whereabouts={(m) => whereabouts(room, m)} menuOf={(m) => [{ label: `About ${personLabel(m)}`, icon: 'person', run: () => about(m.accountId) }, ...menuFor(room, m, slip)]} /></>}
      {part === 'talk' && <Talk room={room} chosen={channel} onChoose={setChannel} drafts={drafts} />}
      {part === 'people' && <People room={room} chosen={person} onChoose={setPerson} slip={slip} />}
      {slipNow}
    </SheetPage>
  );
}
