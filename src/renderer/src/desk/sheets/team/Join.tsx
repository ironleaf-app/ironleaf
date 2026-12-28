// Getting into a team: the invitation someone sent, a team of your own, and what is still to come before its notes
// can be opened here. Also what the page says when the team can't be reached.

import { useEffect, useMemo, useState, type Ref } from 'react';
import type { TeamsView } from '../../../../../main/teams/view';
import { TEAMS_MIN_SEATS } from '../../../../../shared/account';
import { extractInvite, isValidJoinCode, joinProgressSteps } from '../../../../../shared/biz-team-helpers';
import { account, useAccount } from '../../../components/account/accountState';
import { updateTeamsView } from '../../../components/teams/TeamEntry';
import { errorMessage } from '../../../lib/errors';
import * as A from '../../../state/actions';
import type { TabState } from '../../../state/workspace';
import { Btn, Field, Part, Row, Rows, SheetPage, Tick } from '../../kit/parts';
import { useAsk } from './room';

/** What stands between a new member and the team's notes. Looks again by itself until there is nothing left. */
export function Joining({ view }: { view: TeamsView }) {
  const { active, waitingForInviter, steps } = joinProgressSteps(view);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => void window.nv.teams.view().then(updateTeamsView, () => undefined), 8000);
    return () => clearInterval(timer);
  }, [active]);
  if (!active) return null;
  return (
    <section className="tm-joining" aria-label="Joining the team" aria-live="polite">
      <Rows name="Joining the team">
        {steps.map((s) => <Row key={s.id} name={s.label} done={s.state === 'done'} tick={<Tick on={s.state === 'done'} disabled name={s.label} />} aside={s.state === 'active' ? 'Now' : undefined} />)}
      </Rows>
      {waitingForInviter && <p className="d-said">It finishes when the person who invited you next opens Ironleaf. You don’t have to wait here.</p>}
    </section>
  );
}

export function JoinForm({ view, onReady, autoFocus = true }: { view: TeamsView; onReady?(): void; autoFocus?: boolean }) {
  const [pasted, setPasted] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const invite = useMemo(() => extractInvite(pasted), [pasted]);
  const out = view.status === 'signed-out';
  const ready = !!pasted.trim() && !(invite.hasLink && invite.needsCode && !isValidJoinCode(typed));
  const next = !pasted.trim() ? ''
    : !invite.hasLink ? 'There is no invitation link in this yet.'
      : invite.needsCode ? 'The link is there. The join code came with it.'
        : out ? 'That is all of it. You sign in next, with the address that was invited.'
          : invite.pair ? 'That is all of it. Leave your other computer on until this one is connected.'
            : 'That is all of it.';
  const join = async () => {
    setBusy(true);
    setFailure('');
    try {
      const now = await window.nv.teams.join(invite.hasLink ? invite.link : pasted.trim(), invite.code || typed.trim());
      updateTeamsView(now);
      if (now.joinError) return;
      setPasted('');
      setTyped('');
      if (now.status === 'ready') onReady?.();
    } catch (err) {
      setFailure(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="tm-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && ready) void join();
      }}
    >
      <Field name="Your invitation" help={next}>
        <textarea className="d-box" autoFocus={autoFocus} autoComplete="off" spellCheck={false} placeholder="Paste the link, or the whole message" value={pasted} onChange={(e) => setPasted(e.target.value)} />
      </Field>
      {invite.hasLink && invite.needsCode && <Field name="Join code"><input className="d-box tm-mono" autoComplete="off" spellCheck={false} placeholder="4K7M-9P2Q-W8XY" value={typed} onChange={(e) => setTyped(e.target.value)} /></Field>}
      {(failure || view.joinError) && <p className="tm-wrong" role="alert">{failure || view.joinError}</p>}
      <Btn kind="main" type="submit" disabled={busy || !ready}>{busy ? 'Joining' : 'Join the team'}</Btn>
    </form>
  );
}

/** Starting a team ends on the plan's page in the web browser, where it is paid for. */
export function StartForm({ autoFocus }: { autoFocus?: boolean }) {
  const signedIn = useAccount()?.status === 'signed-in';
  const [name, setName] = useState('');
  const [seats, setSeats] = useState(TEAMS_MIN_SEATS);
  const [said, setSaid] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    setSaid('');
    try {
      if (!signedIn) return void (await account.signIn());
      const r = await window.nvAccount?.checkout({ product: 'teams', teamName: name.trim(), seats });
      setSaid(r?.error || 'The plan is open in your web browser.');
    } catch (err) {
      setSaid(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="tm-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) void go();
      }}
    >
      <Field name="Its name"><input className="d-box" autoFocus={autoFocus} required maxLength={100} placeholder="Your business, or the job" value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field name="Seats" help="One for each person, on all of their computers.">
        <input className="d-box tm-few" type="number" required min={TEAMS_MIN_SEATS} max={1000} value={seats || ''} onChange={(e) => setSeats(Number(e.target.value))} />
      </Field>
      {said && <p className="d-said" role="status">{said}</p>}
      <Btn type="submit" disabled={busy || !name.trim()}>{signedIn ? 'See the plan' : 'Sign in to see the plan'}</Btn>
    </form>
  );
}

/** The page when there is no team to show: why, and what to do about it. */
export function NoTeam({ tab, land, view, want, heard, expired, offline, wrong }: { tab: TabState; land?: Ref<HTMLDivElement>; view: TeamsView; want?: string; heard(): void; expired: boolean; offline: boolean; wrong: string }) {
  const { busy, ask } = useAsk();
  useEffect(() => {
    if (want === 'join' || want === 'start') heard();
  }, [want, heard]);
  const here = view.vaults.filter((v) => v.here && v.folder);
  const out = view.status === 'signed-out';
  const pending = !!view.joinPending && out;
  const again = <Btn kind={offline ? 'main' : 'quiet'} disabled={busy} onClick={() => void ask(() => window.nv.teams.view())}>Try again</Btn>;
  const [title, lede] = expired
    ? ['Sign in again', 'Your sign-in has run out. What is on this computer is still here and still opens.']
    : offline
      ? ['The team can’t be reached', 'This computer is offline, or the service is. What is on this computer still opens, and catches up later.']
      : pending ? ['Sign in to join the team', 'Use the address that was invited. It carries on from there by itself.']
      : ['Work with other people', 'A team shares folders of notes, their tasks and a conversation. Your own notes stay on this computer: only what you put in a shared folder goes to the team, and it is locked before it leaves.'];
  return (
    <SheetPage
      tab={tab}
      scroll={land}
      title={title}
      lede={lede}
      acts={expired || (out && !offline) ? <Btn kind="main" onClick={() => void account.signIn()}>Sign in</Btn> : offline ? <>{again}<Btn onClick={() => A.openPlace('notes')}>Open your notes</Btn></> : undefined}
    >
      {!view.keyProtected && <p className="tm-wrong tm-line">This computer has nowhere safe to keep a team’s keys, so shared folders can’t be opened here. Turn on the system’s keyring, then open Ironleaf again.</p>}
      {wrong && !expired && !offline && <p className="tm-wrong tm-line" role="alert">{wrong} {again}</p>}
      <Joining view={view} />
      {here.length > 0 && (
        <Part name="On this computer">
          <Rows name="Shared folders on this computer">{here.map((v) => <Row key={v.id} name={v.name ?? v.folder} onOpen={() => A.openPlace('notes', v.folder)} />)}</Rows>
        </Part>
      )}
      {!expired && !offline && (
        <div className="d-spread">
          <div><Part name={pending ? 'Use another invitation' : 'Join a team'}><JoinForm view={view} autoFocus={!pending && want !== 'start'} /></Part></div>
          {!pending && <div><Part name="Start a team"><StartForm autoFocus={want === 'start'} /></Part></div>}
        </div>
      )}
    </SheetPage>
  );
}
