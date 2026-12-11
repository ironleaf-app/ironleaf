// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { EMPTY_TEAMS_VIEW, type TeamsView } from '../../../../main/teams/view';
import { TEAMS_MIN_SEATS } from '../../../../shared/account';
import { extractInvite, isValidJoinCode, joinProgressSteps } from '../../../../shared/biz-team-helpers';
import { errorMessage } from '../../lib/errors';
import { forgetTodayData } from '../../lib/todayData';
import * as A from '../../state/actions';
import { useWorkspace } from '../../state/layout';
import { activeTab } from '../../state/workspace';
import { Icon } from '../Icon';
import { account, useAccount } from '../account/accountState';

let view: TeamsView | null = null;
let started = false;
const listeners = new Set<() => void>();

const myName = (value: TeamsView | null) => value?.members.find((m) => m.me)?.name ?? '';

export const updateTeamsView = (value: TeamsView) => {
  if (myName(value) !== myName(view)) forgetTodayData();
  view = value;
  for (const listener of listeners) listener();
};

/** The person's own name in their team ('' until the team has loaded, or with no team). */
export const useTeamName = () => myName(useTeams());

export function useTeams() {
  useEffect(() => {
    if (started) return;
    started = true;
    window.nv.teams.onChange(updateTeamsView);
    void window.nv.teams.view().then(updateTeamsView, (err) => {
      updateTeamsView({ ...(view ?? EMPTY_TEAMS_VIEW), error: errorMessage(err) });
    });
  }, []);
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => view,
  );
}

export function peopleInSpace(rel: string) {
  const file = rel.normalize('NFC').toLowerCase();
  return view?.peopleBySpace?.find(({ folder }) => !folder || file.startsWith(`${folder.normalize('NFC').toLowerCase()}/`))?.people ?? [];
}

export function TeamPlace({ rail }: { rail?: boolean }) {
  const team = useTeams()?.team;
  const current = activeTab(useWorkspace()).type === 'team';
  const open = (event: React.MouseEvent<HTMLButtonElement>) => {
    const where = event.ctrlKey || event.metaKey ? 'tab' : 'current';
    A.openTeam(undefined, where);
  };
  const label = team ? `Team: ${team.name}` : 'Team';
  return (
    <button
      className={`${rail ? 'rrow' : 'srow'}${current ? ' on' : ''}`}
      type="button"
      aria-label="Team"
      aria-current={current ? 'page' : undefined}
      title={label}
      onClick={open}
      onAuxClick={(event) => {
        if (event.button === 1) {
          event.preventDefault();
          A.openTeam(undefined, 'tab');
        }
      }}
    >
      <Icon name="people" size={rail ? 18 : 16} />
      <span className={rail ? 'tip' : 'clip'} aria-hidden={rail || undefined}>Team</span>
    </button>
  );
}

export function useTeamEditor(rel: string): boolean {
  const team = useTeams();
  const [permission, setPermission] = useState<{ rel: string; allowed: boolean }>();
  useEffect(() => {
    let active = true;
    void window.nv.teams.canEdit(rel).then((allowed) => {
      if (active) setPermission({ rel, allowed });
    }, () => {});
    return () => { active = false; };
  }, [rel, team]);
  return permission?.rel !== rel || permission.allowed;
}

export function JoinProgress({ view: current }: { view: TeamsView | null }) {
  const progress = useMemo(() => joinProgressSteps(current), [current]);

  useEffect(() => {
    if (!progress.active) return;
    const timer = window.setInterval(() => {
      void window.nv.teams.view().then(updateTeamsView, () => {});
    }, 8000);
    return () => window.clearInterval(timer);
  }, [progress.active]);

  if (!progress.active) return null;

  return (
    <section className="biz-team-progress" aria-label="Joining progress" aria-live="polite">
      <div className="biz-team-progress-head">
        <h2>Joining your team</h2>
        <p className="biz-team-muted">This page updates itself as each step finishes.</p>
      </div>
      <ol className="biz-team-progress-list">
        {progress.steps.map((step) => (
          <li key={step.id} className={`biz-team-progress-step is-${step.state}`}>
            <span className="biz-team-step-mark" aria-hidden="true">
              {step.state === 'done' ? <Icon name="check" size={14} /> : step.state === 'active' ? <Icon name="clock" size={14} /> : <span className="biz-team-step-dot" />}
            </span>
            <span>{step.label}</span>
            <span className="sr-only">
              {step.state === 'done' ? 'Done' : step.state === 'active' ? 'In progress' : 'Waiting'}
            </span>
          </li>
        ))}
      </ol>
      {progress.waitingForInviter && (
        <p className="biz-team-progress-note" role="status">
          This finishes when the person who invited you next opens Ironleaf.
        </p>
      )}
    </section>
  );
}

export function JoinTeamForm({
  view: current,
  onReady,
  hideSignIn,
  autoFocus,
}: {
  view: TeamsView | null;
  onReady?(): void;
  hideSignIn?: boolean;
  autoFocus?: boolean;
}) {
  const id = useId();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [pasted, setPasted] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const signedOut = !current || current.status === 'signed-out';

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  const parsed = useMemo(() => extractInvite(pasted), [pasted]);
  const effectiveCode = parsed.code || manualCode.trim();
  const codeReady = !parsed.needsCode || isValidJoinCode(manualCode);

  const nextStepNote = useMemo(() => {
    if (!pasted.trim()) return '';
    if (!parsed.hasLink) {
      return 'No invite link found yet. Paste the full invite link or the message your colleague sent you.';
    }
    if (parsed.needsCode && !isValidJoinCode(manualCode)) {
      return 'Invite link found. Enter the join code sent with it below, then choose Join a team.';
    }
    if (signedOut) {
      return 'Invite and join code found. Choose Join a team, then sign in with the email address that was invited.';
    }
    return parsed.pair
      ? 'Pairing link and code found. Choose Join a team and keep your other PC open until this PC connects.'
      : 'Invite and join code found. Choose Join a team and your team’s spaces will appear once the person who invited you is online.';
  }, [pasted, parsed, manualCode, signedOut]);

  const submit = () => {
    if (busy || !pasted.trim()) return;
    const linkToSend = parsed.hasLink ? parsed.link : pasted.trim();
    setBusy(true);
    setFailure('');
    void window.nv.teams.join(linkToSend, effectiveCode).then((value) => {
      updateTeamsView(value);
      if (!value.joinError) {
        setPasted('');
        setManualCode('');
        if (value.status === 'ready') onReady?.();
      }
    }, (err) => setFailure(errorMessage(err))).finally(() => setBusy(false));
  };

  return (
    <form
      className="biz-team-form"
      method="post"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <label htmlFor={`${id}-invite`}>
        <span>Invite link or message</span>
        <textarea
          ref={inputRef}
          id={`${id}-invite`}
          className="setting-input"
          name="invite-link"
          rows={3}
          autoComplete="off"
          spellCheck={false}
          required
          placeholder="Paste the invite link or the whole message from your colleague"
          value={pasted}
          onChange={(event) => {
            setPasted(event.target.value);
            if (failure) setFailure('');
          }}
        />
      </label>

      {parsed.hasLink && parsed.needsCode && (
        <label htmlFor={`${id}-code`}>
          <span>Join code</span>
          <input
            id={`${id}-code`}
            className="setting-input"
            name="join-code"
            autoComplete="off"
            spellCheck={false}
            placeholder="For example, 4K7M-9P2Q-W8XY"
            value={manualCode}
            onChange={(event) => setManualCode(event.target.value)}
          />
        </label>
      )}

      {nextStepNote && (
        <p className="biz-team-next-note" role="status">
          {nextStepNote}
        </p>
      )}

      <div className="biz-team-actions">
        <button className="button primary" type="submit" disabled={busy || !pasted.trim() || (parsed.hasLink && !codeReady)}>
          {busy ? 'Joining…' : 'Join a team'}
        </button>
        {signedOut && !hideSignIn && (
          <button className="button" type="button" onClick={() => void account.signIn()}>
            Sign in
          </button>
        )}
      </div>

      {current?.joinPending && signedOut && (
        <p className="biz-team-muted" role="status">
          Sign in with the email address that received the invite.
        </p>
      )}
      {(failure || current?.joinError) && (
        <p className="warn" role="alert">
          {failure || current?.joinError}
        </p>
      )}
    </form>
  );
}

export function StartTeamForm({
  hideSignIn,
  autoFocus,
}: {
  hideSignIn?: boolean;
  autoFocus?: boolean;
}) {
  const signedIn = useAccount()?.status === 'signed-in';
  const nameRef = useRef<HTMLInputElement>(null);
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (autoFocus) nameRef.current?.focus();
  }, [autoFocus]);

  return (
    <form
      className="biz-team-form"
      method="post"
      onSubmit={(event) => {
        event.preventDefault();
        if (busy) return;
        const data = new FormData(event.currentTarget);
        setBusy(true);
        setFeedback('');
        if (signedIn) {
          void window.nvAccount?.checkout({
            product: 'teams',
            teamName: String(data.get('team-name')),
            seats: Number(data.get('seats')),
          })
            .then((result) => setFeedback(result.error || 'Review your team plan in your browser.'))
            .catch((err) => setFeedback(errorMessage(err)))
            .finally(() => setBusy(false));
        } else {
          void account.signIn().finally(() => setBusy(false));
        }
      }}
    >
      <label>
        <span>Team name</span>
        <input
          ref={nameRef}
          className="setting-input"
          name="team-name"
          maxLength={100}
          placeholder="Your team or business name"
          required
        />
      </label>
      <label>
        <span>Seats</span>
        <input
          className="setting-input"
          name="seats"
          type="number"
          min={TEAMS_MIN_SEATS}
          max={1000}
          defaultValue={TEAMS_MIN_SEATS}
          required
        />
      </label>
      <p className="biz-team-seat-hint">One seat covers one person in your team, across all of their PCs.</p>
      <div className="biz-team-actions">
        <button className="button primary" type="submit" disabled={busy || (!signedIn && !!hideSignIn)}>
          {signedIn || hideSignIn ? 'Review plan' : 'Sign in to review plan'}
        </button>
      </div>
      {!signedIn && hideSignIn && (
        <p className="biz-team-muted">Sign in above before reviewing a team plan.</p>
      )}
      {feedback && <p role="status">{feedback}</p>}
    </form>
  );
}

export function FirstRunTeams({ openLibrary }: { openLibrary(): void }) {
  const current = useTeams();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [mode, setMode] = useState<'start' | 'join'>('join');
  const open = (action: 'start' | 'join') => {
    setMode(action);
    if (!dialog.current?.open) dialog.current?.showModal();
  };
  useEffect(() => {
    if (current?.joinPending) open('join');
  }, [current?.joinPending]);
  return (
    <section className="biz-team-welcome" aria-label="Teams">
      <p>Keep your own notes and work together in encrypted shared spaces.</p>
      <div className="biz-team-actions">
        <button className="button" type="button" onClick={() => open('start')}>Start a team</button>
        <button className="button" type="button" onClick={() => open('join')}>Join a team</button>
      </div>
      <dialog ref={dialog} className="biz-team-dialog" closedby="any" aria-labelledby={heading}>
        <div className="biz-team-dialog-head">
          <h2 id={heading}>{mode === 'join' ? 'Join a team' : 'Start a team'}</h2>
          <form method="dialog">
            <button className="iconbtn" type="submit" aria-label="Close">
              <Icon name="close" size={16} />
            </button>
          </form>
        </div>
        {mode === 'join'
          ? current?.team && !current.joinPending && !current.joinError
            ? <button className="button primary" type="button" onClick={openLibrary}>Open your team’s spaces</button>
            : <JoinTeamForm view={current} onReady={openLibrary} />
          : <StartTeamForm />}
      </dialog>
    </section>
  );
}
