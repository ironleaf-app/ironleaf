// SPDX-License-Identifier: AGPL-3.0-or-later
// The Team place: a full room in Ironleaf for joining, starting, and running a team.

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { InviteRole, TeamsMemberView, TeamsVaultView } from '../../../main/teams/view';
import {
  buildPeopleRows,
  cleanTeamError,
  isExpiredSignInError,
  isOfflineError,
  pathInSpace,
  reassignTaskLine,
  relativeWhen,
  teamDaySummary,
  teamOpenTasks,
} from '../../../shared/biz-team-helpers';
import { addDays, isoOf } from '../../../shared/hub';
import { doneWords, type VaultTask } from '../../../shared/tasks';
import { personLabel } from '../../../shared/team-people';
import type { TeamPresenceMember } from '../../../shared/team-channels';
import { plural } from '../../../shared/words';
import { confirm } from '../components/Dialogs';
import { LoadingRows } from '../components/EmptyState';
import { Icon } from '../components/Icon';
import { openMenu, openRoomMenu, type MenuItem } from '../components/Menu';
import { PageHead, PageTabs } from '../components/PageHead';
import { account } from '../components/account/accountState';
import { PersonAvatar } from '../components/teams/TeamAvatar';
import {
  AssignTaskDialog,
  CreateSpaceDialog,
  EditSpaceStyleDialog,
  PairDeviceDialog,
  PinNoticeDialog,
  TeamModalDialog,
  VerifySpaceDialog,
} from '../components/teams/TeamDialogs';
import { JoinProgress, JoinTeamForm, StartTeamForm, updateTeamsView, useTeams } from '../components/teams/TeamEntry';
import { TeamHomeTab } from '../components/teams/TeamHomeTab';
import { TeamInviteDialog } from '../components/teams/TeamInviteDialog';
import { TeamPeopleTab, type TeamDeviceInfo } from '../components/teams/TeamPeopleTab';
import { TeamSettingsTab } from '../components/teams/TeamSettingsTab';
import { TeamChannels } from './team/TeamChannels';
import { errorMessage } from '../lib/errors';
import * as A from '../state/actions';
import { useLiveActivity } from '../state/biz-live';
import { showError, toast, useApp } from '../state/store';
import type * as W from '../state/workspace';
import { ViewHeader } from './ViewHeader';

type TeamTabId = 'home' | 'channels' | 'people' | 'settings';

const DISMISSED_KEY = 'nv.team.gettingStarted.closed';

function readClosedTeams(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? '[]') as unknown;
    return Array.isArray(raw) ? raw.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function saveClosedTeam(teamId: string): string[] {
  const next = [...new Set([...readClosedTeams(), teamId])];
  try {
    localStorage.setItem(DISMISSED_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

function todayHeading(now: Date): string {
  return now.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' });
}

function TeamBenefits() {
  return (
    <div className="biz-team-benefits" aria-label="What a team gives you">
      <article className="biz-team-benefit-card">
        <span className="biz-team-benefit-icon" aria-hidden="true">
          <Icon name="lock" size={18} />
        </span>
        <h3>Encrypted shared spaces</h3>
        <p>Keep client notes, workshop checklists and handbooks in spaces only your team’s PCs can unlock, right beside your own private notes.</p>
      </article>
      <article className="biz-team-benefit-card">
        <span className="biz-team-benefit-icon" aria-hidden="true">
          <Icon name="pencil" size={18} />
        </span>
        <h3>Write together live</h3>
        <p>See who is in a note, watch edits land in real time with named cursors, and keep working offline with automatic sync when you reconnect.</p>
      </article>
      <article className="biz-team-benefit-card">
        <span className="biz-team-benefit-icon" aria-hidden="true">
          <Icon name="task" size={18} />
        </span>
        <h3>Clear ownership of tasks</h3>
        <p>See who has what across every space, spot late jobs early, tick off work, and hand tasks between people without leaving your notes.</p>
      </article>
    </div>
  );
}

export function TeamPage({ tab }: { tab: W.TabState }) {
  const view = useTeams();
  const team = view?.team ?? null;
  const api = window.nv.teams;
  const notes = useApp((s) => s.notes);
  const revision = useApp((s) => s.revision);
  const { changes } = useLiveActivity();

  const [section, setSection] = useState<TeamTabId>('home');
  const [channelUnread, setChannelUnread] = useState(0);
  const [initialChannelId, setInitialChannelId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');

  const [inviteOpen, setInviteOpen] = useState(false);
  const [createSpaceOpen, setCreateSpaceOpen] = useState(false);
  const [editingSpaceStyle, setEditingSpaceStyle] = useState<TeamsVaultView | null>(null);
  const [pinNoticeOpen, setPinNoticeOpen] = useState(false);
  const [verifySpace, setVerifySpace] = useState<TeamsVaultView | null>(null);
  const [pairOpen, setPairOpen] = useState(false);
  const [assignTaskState, setAssignTaskState] = useState<{ open: boolean; assigneeId?: string; spaceFolder?: string }>({ open: false });
  const [anotherMode, setAnotherMode] = useState<'join' | 'start' | null>(null);
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [taskReloadKey, setTaskReloadKey] = useState(0);
  const [closedGettingStarted, setClosedGettingStarted] = useState<string[]>(() => readClosedTeams());

  const [allTasks, setAllTasks] = useState<VaultTask[]>([]);
  const [ticked, setTicked] = useState<Map<string, boolean>>(() => new Map());
  const [devices, setDevices] = useState<TeamDeviceInfo[]>([]);
  const [livePresence, setLivePresence] = useState<TeamPresenceMember[]>([]);

  const loadTasks = useCallback(() => {
    void window.nv.tasks.view().then(
      (data) => {
        setAllTasks(data.tasks);
        setTicked(new Map());
      },
      () => {},
    );
  }, []);

  useEffect(() => {
    void api.view().then((next) => {
      setFailure('');
      updateTeamsView(next);
    }, (err) => setFailure(errorMessage(err)));
  }, [api]);

  useEffect(() => {
    if (team) loadTasks();
  }, [revision, taskReloadKey, team?.id, loadTasks]);

  useEffect(() => {
    if (!team?.canAdmin) {
      setDevices([]);
      return;
    }
    void api.devices().then(setDevices, () => setDevices([]));
  }, [api, team?.id, team?.canAdmin]);

  useEffect(() => {
    if (!team) return;
    if (tab.path === 'join') setAnotherMode('join');
    else if (tab.path === 'start') setAnotherMode('start');
    else if (tab.path === 'channels') setSection('channels');
    else if (tab.path?.startsWith('channels:')) {
      setInitialChannelId(tab.path.slice('channels:'.length) || null);
      setSection('channels');
    }
  }, [team?.id, tab.path]);

  useEffect(() => {
    if (!team) {
      setLivePresence([]);
      return;
    }
    const chApi = window.nv.teamChannels;
    void chApi?.list(team.id).then(
      (list) => setChannelUnread(list.reduce((sum, ch) => sum + (ch.unread || 0), 0)),
      () => undefined,
    );
    void chApi?.presence?.(team.id).then(
      (members) => {
        if (Array.isArray(members)) setLivePresence(members);
      },
      () => undefined,
    );
    const offPresence = chApi?.onPresence?.((ev) => {
      if (ev.teamId === team.id) setLivePresence(ev.members);
    });
    const offEvent = chApi?.onEvent?.((ev) => {
      if (ev.teamId === team.id && ev.kind === 'message' && ev.action === 'created') {
        void chApi?.list(team.id).then(
          (list) => setChannelUnread(list.reduce((sum, ch) => sum + (ch.unread || 0), 0)),
          () => undefined,
        );
      }
    });
    return () => {
      offPresence?.();
      offEvent?.();
    };
  }, [team?.id]);

  useEffect(() => {
    if (team && !team.canAdmin && section === 'settings') {
      setSection('home');
    }
  }, [team, section]);

  const act = useCallback(async <T,>(work: () => Promise<T>, done?: string): Promise<T | undefined> => {
    setBusy(true);
    setFailure('');
    try {
      const result = await work();
      if (done) toast(done);
      return result;
    } catch (err) {
      setFailure(errorMessage(err));
      return undefined;
    } finally {
      setBusy(false);
    }
  }, []);

  const peopleCount = useMemo(() => (view && team ? buildPeopleRows(view).length : 0), [view, team]);

  const copyableTeamLink = useMemo(() => {
    if (!view) return null;
    for (const inv of view.invites) {
      if (inv.website) return inv.website;
      if (inv.link) return inv.link;
    }
    return null;
  }, [view]);

  const today = useMemo(() => new Date(), []);
  const todayIso = useMemo(() => isoOf(today), [today]);

  const openTasks = useMemo(
    () => (view && team ? teamOpenTasks(allTasks, view.vaults, view.members, todayIso) : []),
    [allTasks, view, team, todayIso],
  );

  // People currently here: live WebSocket presence (Online / In a meeting / Away), live note rooms, or seen within 15 minutes.
  const presenceByAccount = useMemo(() => {
    const map = new Map<string, TeamPresenceMember>();
    for (const p of livePresence) map.set(p.accountId, p);
    return map;
  }, [livePresence]);

  const onlineIds = useMemo(() => {
    const set = new Set<string>();
    if (!view || !team) return set;
    const onlineNames = new Set((view.onlinePeers ?? []).map((n) => n.trim().toLowerCase()));
    const recentCutoff = Date.now() - 15 * 60_000;
    const recentDeviceAccounts = new Set<string>();
    for (const dev of devices) {
      const seenAt = typeof dev.lastSeen === 'number' ? dev.lastSeen : dev.lastSeen ? Date.parse(dev.lastSeen) : NaN;
      if (Number.isFinite(seenAt) && seenAt >= recentCutoff) {
        recentDeviceAccounts.add(dev.accountId);
      }
    }
    for (const p of livePresence) {
      if (p.status !== 'away') set.add(p.accountId);
    }
    for (const member of view.members) {
      if (member.me || recentDeviceAccounts.has(member.accountId) || onlineNames.has(personLabel(member).toLowerCase())) {
        set.add(member.accountId);
      }
    }
    return set;
  }, [view, team, devices, livePresence]);

  const notesChangedThisWeek = useMemo(() => {
    if (!view || !team) return 0;
    const mounted = view.vaults.filter((v) => v.here);
    if (!mounted.length) return 0;
    const weekAgo = Date.parse(`${addDays(todayIso, -6)}T00:00:00`);
    const paths = new Set<string>();
    for (const note of notes) {
      if (note.mtime >= weekAgo && mounted.some((space) => pathInSpace(note.path, space.folder ?? ''))) {
        paths.add(note.path.toLowerCase());
      }
    }
    for (const ch of changes) {
      if (ch.teamId === team.id && !ch.deleted && ch.at >= weekAgo) {
        paths.add(ch.path.toLowerCase());
      }
    }
    return paths.size;
  }, [view, team, notes, changes, todayIso]);

  const toggleTask = useCallback((task: VaultTask) => {
    const nextDone = !(ticked.get(task.key) ?? task.done);
    setTicked((prev) => new Map(prev).set(task.key, nextDone));
    void window.nv.tasks.tick(task.path, task.line, task.text, nextDone).then(
      (result) => {
        toast(nextDone ? `Done: ${doneWords(task.words)}` : `Reopened: ${doneWords(task.words)}`, {
          label: 'Undo',
          run: () => {
            const restoredText = result.line.replace(/^\s*(?:[-*+]|\d{1,9}[.)])\s+\[[^\]]\]\s+/, '');
            void window.nv.tasks.tick(task.path, task.line, restoredText, !nextDone).then(loadTasks, showError);
          },
        });
      },
      (err) => {
        setTicked((prev) => {
          const next = new Map(prev);
          next.delete(task.key);
          return next;
        });
        showError(err);
      },
    );
  }, [ticked, loadTasks]);

  const reassignTask = useCallback((task: VaultTask, target: TeamsMemberView | null) => {
    if (!view) return;
    void window.nv.notes.read(task.path).then(async (content) => {
      if (typeof content !== 'string') return;
      const eol = content.includes('\r\n') ? '\r\n' : '\n';
      const lines = content.split(/\r?\n/);
      const existingLine = lines[task.line];
      if (existingLine === undefined) return;
      const updatedLine = reassignTaskLine(existingLine, target, view.members);
      if (updatedLine === existingLine) return;
      lines[task.line] = updatedLine;
      const nextContent = lines.join(eol);
      await window.nv.notes.write(task.path, nextContent);
      loadTasks();
      const targetName = target ? personLabel(target) : 'Unassigned';
      toast(`Moved task to ${targetName}.`, {
        label: 'Undo',
        run: () => {
          void window.nv.notes.write(task.path, content).then(() => {
            loadTasks();
            toast('Task moved back.');
          }, showError);
        },
      });
    }, showError);
  }, [view, loadTasks]);

  const resendInvite = useCallback((inviteId: string, email: string, role: InviteRole) => {
    void act(async () => {
      await api.revokeInvite(inviteId);
      const out = await api.inviteAll(email, role);
      updateTeamsView(out.view);
      return out.view;
    }, `Sent a fresh invite to ${email}.`);
  }, [act, api]);

  if (!view) {
    return (
      <>
        <ViewHeader tab={tab} title="Team" />
        <div className="vscroll">
          <div className="vpage wide biz-team-page">
            <PageHead icon="people" title="Team" lead="Opening Team…" />
            <LoadingRows rows={4} className="is-page" label="Opening Team" />
          </div>
        </div>
      </>
    );
  }

  const rawError = failure || view.error || '';
  const authExpired = !!view.authExpired || isExpiredSignInError(rawError);
  const isOffline = !authExpired && (!!view.offline || isOfflineError(rawError));
  const cleanError = cleanTeamError(rawError);

  // ── 1. Expired sign-in (one clear message, one Sign in button, once) ──────────────────────────────
  if (authExpired) {
    const mountedSpaces = view.vaults.filter((v) => v.here && v.folder);
    return (
      <>
        <ViewHeader tab={tab} title="Team" />
        <div className="vscroll">
          <div className="vpage wide biz-team-page is-nonready">
            <section className="biz-team-hero is-state" aria-labelledby="team-expired-h">
              <div className="biz-team-hero-copy">
                <p className="biz-team-hero-date">{todayHeading(today)}</p>
                <h1 id="team-expired-h" className="nv-page-title biz-team-hero-title">Your sign-in has run out.</h1>
                <p className="biz-team-hero-sentence">
                  Sign in again to sync your team’s shared spaces, see who is here, and manage tasks together.
                </p>
                <div className="biz-team-hero-actions">
                  <button
                    type="button"
                    className="button biz-team-hero-btn"
                    disabled={busy}
                    onClick={() => void account.signIn()}
                  >
                    Sign in
                  </button>
                </div>
              </div>
              <div className="biz-team-state-aside">
                <span className="biz-team-state-aside-icon" aria-hidden="true">
                  <Icon name="lock" size={20} />
                </span>
                <div>
                  <strong>Your local notes are safe</strong>
                  <p>Everything already synced on this PC stays right where it is until you sign back in.</p>
                </div>
              </div>
            </section>

            {mountedSpaces.length > 0 && (
              <section className="biz-team-section" aria-label="Spaces on this PC">
                <div className="biz-team-section-head">
                  <div className="biz-team-section-title">
                    <span className="biz-team-section-dot is-ok" aria-hidden="true" />
                    <h2>Spaces already on this PC</h2>
                  </div>
                </div>
                <div className="biz-team-local-spaces">
                  {mountedSpaces.map((space) => (
                    <button
                      key={space.id}
                      type="button"
                      className="biz-team-local-space-btn"
                      onClick={() => A.openPlace('notes', space.folder)}
                    >
                      <Icon name="folder" size={16} />
                      <span>{space.name ?? space.folder}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            <TeamBenefits />
          </div>
        </div>
      </>
    );
  }

  // ── 2. Not in a team (Signed out / Offline / No team / Joining) ──────────────────────────────────
  if (!team) {
    const signedOut = view.status === 'signed-out';

    if (isOffline) {
      return (
        <>
          <ViewHeader tab={tab} title="Team" />
          <div className="vscroll">
            <div className="vpage wide biz-team-page is-nonready">
              <section className="biz-team-hero is-state" aria-labelledby="team-offline-h">
                <div className="biz-team-hero-copy">
                  <p className="biz-team-hero-date">{todayHeading(today)}</p>
                  <h1 id="team-offline-h" className="nv-page-title biz-team-hero-title">You’re offline right now</h1>
                  <p className="biz-team-hero-sentence">
                    Could not reach the team service. Notes already on this PC stay open to read and edit, and will sync once your connection returns.
                  </p>
                  <div className="biz-team-hero-actions">
                    <button
                      type="button"
                      className="button biz-team-hero-btn"
                      disabled={busy}
                      onClick={() => void act(() => api.view().then((next) => { updateTeamsView(next); return next; }))}
                    >
                      Try again
                    </button>
                    <button
                      type="button"
                      className="button biz-team-hero-ghost"
                      onClick={() => A.openPlace('notes')}
                    >
                      Open local notes
                    </button>
                  </div>
                </div>
              </section>

              <TeamBenefits />
            </div>
          </div>
        </>
      );
    }

    if (signedOut) {
      return (
        <>
          <ViewHeader tab={tab} title="Team" />
          <div className="vscroll">
            <div className="vpage wide biz-team-page is-nonready">
              <section className="biz-team-hero is-state" aria-labelledby="team-signed-out-h">
                <div className="biz-team-hero-copy">
                  <p className="biz-team-hero-date">Ironleaf Teams</p>
                  <h1 id="team-signed-out-h" className="nv-page-title biz-team-hero-title">Work together in encrypted shared spaces</h1>
                  <p className="biz-team-hero-sentence">
                    Sign in with your Ironleaf account to join your colleagues or start a team beside your own notes.
                  </p>
                  <div className="biz-team-hero-actions">
                    <button
                      type="button"
                      className="button biz-team-hero-btn"
                      onClick={() => void account.signIn()}
                    >
                      Sign in
                    </button>
                  </div>
                </div>
                <div className="biz-team-state-aside">
                  <span className="biz-team-state-aside-icon" aria-hidden="true">
                    <Icon name="people" size={20} />
                  </span>
                  <div>
                    <strong>Already have an invite?</strong>
                    <p>Sign in with the email address your colleague invited, or paste the invite link below first.</p>
                  </div>
                </div>
              </section>

              {!view.keyProtected && (
                <div className="biz-team-inline-banner is-warn" role="alert">
                  <Icon name="lock" size={16} />
                  <div className="biz-team-inline-banner-copy">
                    <strong>System keyring needed on this PC</strong>
                    <span>This PC needs a system keyring to protect shared space keys.</span>
                  </div>
                </div>
              )}

              {cleanError && (
                <div className="biz-team-alert" role="alert">
                  <span>{cleanError}</span>
                  <button
                    type="button"
                    className="button"
                    disabled={busy}
                    onClick={() => void act(() => api.view().then((next) => { updateTeamsView(next); return next; }))}
                  >
                    Try again
                  </button>
                </div>
              )}

              <JoinProgress view={view} />

              <TeamBenefits />

              <section className="biz-team-entry-grid" aria-label="Join or start a team">
                <article className="biz-team-entry-card" aria-labelledby="team-join-heading">
                  <div className="biz-team-entry-head">
                    <h2 id="team-join-heading">Have an invite link?</h2>
                    <p className="biz-team-muted">
                      Paste the invite link or whole message a colleague sent you. You will sign in with the invited email address next.
                    </p>
                  </div>
                  <JoinTeamForm view={view} hideSignIn autoFocus={tab.path === 'join'} />
                </article>
                <article className="biz-team-entry-card" aria-labelledby="team-how-heading">
                  <div className="biz-team-entry-head">
                    <h2 id="team-how-heading">How getting started works</h2>
                    <p className="biz-team-muted">
                      Your personal notes stay on this PC. Only spaces you share go to the team.
                    </p>
                  </div>
                  <ol className="biz-team-signedout-steps">
                    <li>Sign in with your Ironleaf account using the button above.</li>
                    <li>Accept a colleague’s invite, or start a new team for your workplace.</li>
                    <li>Choose which shared spaces live on this PC. Everything is end-to-end encrypted.</li>
                  </ol>
                </article>
              </section>
            </div>
          </div>
        </>
      );
    }

    // Signed in, no team yet (or joining)
    return (
      <>
        <ViewHeader tab={tab} title="Team" />
        <div className="vscroll">
          <div className="vpage wide biz-team-page is-nonready">
            <section className="biz-team-hero is-state" aria-labelledby="team-start-join-h">
              <div className="biz-team-hero-copy">
                <p className="biz-team-hero-date">Ironleaf Teams</p>
                <h1 id="team-start-join-h" className="nv-page-title biz-team-hero-title">Join a team or start one</h1>
                <p className="biz-team-hero-sentence">
                  Share encrypted spaces, edit notes together live, and keep team tasks clear right beside your own notes.
                </p>
              </div>
              <div className="biz-team-state-aside">
                <span className="biz-team-state-aside-icon" aria-hidden="true">
                  <Icon name="lock" size={20} />
                </span>
                <div>
                  <strong>Private by default</strong>
                  <p>Your personal notes stay private on this PC. Only spaces you choose to share go to the team.</p>
                </div>
              </div>
            </section>

            {!view.keyProtected && (
              <div className="biz-team-inline-banner is-warn" role="alert">
                <Icon name="lock" size={16} />
                <div className="biz-team-inline-banner-copy">
                  <strong>System keyring needed on this PC</strong>
                  <span>This PC needs a system keyring to protect shared space keys.</span>
                </div>
              </div>
            )}

            {cleanError && (
              <div className="biz-team-alert" role="alert">
                <span>{cleanError}</span>
                <button
                  type="button"
                  className="button"
                  disabled={busy}
                  onClick={() => void act(() => api.view().then((next) => { updateTeamsView(next); return next; }))}
                >
                  Try again
                </button>
              </div>
            )}

            <JoinProgress view={view} />

            <div className="biz-team-entry-grid">
              <section className="biz-team-entry-card" aria-labelledby="team-join-heading">
                <div className="biz-team-entry-head">
                  <h2 id="team-join-heading">Join a team</h2>
                  <p className="biz-team-muted">
                    Paste the invite link or whole message a colleague sent you. Sign in with the email address they invited.
                  </p>
                </div>
                <JoinTeamForm view={view} hideSignIn autoFocus={tab.path === 'join'} />
              </section>

              <section className="biz-team-entry-card" aria-labelledby="team-start-heading">
                <div className="biz-team-entry-head">
                  <h2 id="team-start-heading">Start a team</h2>
                  <p className="biz-team-muted">
                    Choose a name and enough seats for the people you want to invite. You can review the plan before paying.
                  </p>
                </div>
                <StartTeamForm hideSignIn autoFocus={tab.path === 'start'} />
              </section>
            </div>

            <TeamBenefits />
          </div>
        </div>
      </>
    );
  }

  // ── 3. In a team ──────────────────────────────────────────────────────────────────────────────────
  const memberCount = view.members.length;
  const spaceCount = view.vaults.length;
  const lateCount = openTasks.filter((t) => t.late).length;
  const dueWeekCount = openTasks.filter((t) => t.dueThisWeek).length;
  const hereNowCount = onlineIds.size;

  const daySentence = teamDaySummary({
    openTasks,
    changedThisWeek: notesChangedThisWeek,
    spaceCount,
    members: view.members,
  });

  const stepInviteDone = view.invites.length > 0 || memberCount > 1;
  const stepSpaceDone = spaceCount > 0;
  const stepTaskDone = view.assignedTask === true || openTasks.some((t) => t.assignee !== null);
  const allStartedDone = stepInviteDone && stepSpaceDone && stepTaskDone;
  const showGettingStarted = !allStartedDone && !closedGettingStarted.includes(team.id);

  const meMember = view.members.find((m) => m.me);
  const mountedSpaces = view.vaults.filter((v) => v.here && v.folder);
  const hasMountedSpace = mountedSpaces.length > 0;

  const handleGiveTask = (opts?: { assigneeId?: string; spaceFolder?: string }) => {
    if (hasMountedSpace) {
      setAssignTaskState({ open: true, assigneeId: opts?.assigneeId, spaceFolder: opts?.spaceFolder });
    } else if (team.canAdmin) {
      toast('Create or add a shared space first to assign a team task.');
      setCreateSpaceOpen(true);
    } else {
      A.openTasks();
    }
  };

  const handleNewSharedNote = (anchor: HTMLElement) => {
    if (mountedSpaces.length === 0) {
      if (team.canAdmin) setCreateSpaceOpen(true);
      else toast('Add a shared space first to create a shared note.');
      return;
    }
    if (mountedSpaces.length === 1) {
      void A.newNote(mountedSpaces[0]!.folder);
      return;
    }
    openMenu(
      anchor,
      mountedSpaces.map((space) => ({
        label: space.name ?? space.folder ?? 'Shared space',
        icon: 'filePlus' as const,
        run: () => void A.newNote(space.folder),
      })),
    );
  };

  const openMoreMenu = (anchor: HTMLElement) => {
    const items: MenuItem[] = [];
    if (view.teams.length > 1) {
      items.push({ heading: 'Switch team' });
      for (const item of view.teams) {
        items.push({
          label: item.name,
          checked: item.id === team.id,
          run: () => void act(() => api.view(item.id).then((next) => { updateTeamsView(next); return next; })),
        });
      }
      items.push({ separator: true });
    }
    if (team.isOwner && hasMountedSpace) {
      items.push({
        label: view.pinnedNotice ? 'Change pinned notice…' : 'Pin a notice…',
        icon: 'pin',
        run: () => setPinNoticeOpen(true),
      });
    }
    if (copyableTeamLink) {
      items.push({
        label: 'Copy team link',
        icon: 'copy',
        run: () => void navigator.clipboard.writeText(copyableTeamLink).then(() => toast('Team link copied.')),
      });
    }
    items.push(
      { label: 'Join another team', icon: 'link', run: () => setAnotherMode('join') },
      { label: 'Start another team', icon: 'plus', run: () => setAnotherMode('start') },
    );
    if (meMember && !team.isOwner) {
      items.push({ separator: true });
      items.push({
        label: 'Leave team',
        icon: 'close',
        danger: true,
        run: () => {
          void confirm(`Leave ${team.name}?`, {
            message: 'Your access to this team’s shared spaces ends immediately. Notes already on this PC stay here as local copies.',
            ok: 'Leave team',
            danger: true,
          }).then((ok) => {
            if (ok) void act(() => api.remove(meMember.accountId).then((next) => { updateTeamsView(next); return next; }), 'You left the team.');
          });
        },
      });
    } else if (team.isOwner) {
      items.push({ separator: true });
      items.push({
        label: 'Leave team',
        icon: 'close',
        disabled: true,
        hint: 'Hand the team to someone else first',
      });
    }
    openRoomMenu(anchor, items);
  };

  const jumpToSection = (targetTab: TeamTabId, elementId?: string) => {
    setSection(targetTab);
    if (elementId) {
      requestAnimationFrame(() => {
        document.getElementById(elementId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  };

  const openPersonInTab = (accountId: string) => {
    setSelectedPersonId(accountId);
    setSection('people');
  };

  const tabs: (readonly [TeamTabId, string, (number | null)?])[] = [
    ['home', 'Home'],
    ['channels', 'Channels', channelUnread > 0 ? channelUnread : null],
    ['people', 'People', peopleCount],
    ...(team.canAdmin ? ([['settings', 'Settings']] as const) : []),
  ];

  const handlePinNoteDirect = (notePath: string) => {
    void act(() => api.setNotice(notePath).then((next) => { updateTeamsView(next); return next; }), 'Notice pinned to Team home.');
  };

  return (
    <>
      <ViewHeader tab={tab} title={team.name} />
      <div className="vscroll">
        <div className="vpage wide biz-team-page">
          {/* ── Hero band (same family as Today's hero band) ─────────────────────────────────── */}
          <header className="biz-team-hero" aria-label={team.name}>
            <div className="biz-team-hero-copy">
              <div className="biz-team-hero-top">
                <span className="biz-team-hero-date">{todayHeading(today)}</span>
                <span className="biz-team-hero-meta">
                  {plural(memberCount, 'person', 'people')}, {plural(spaceCount, 'space')}
                </span>
              </div>

              <div className="biz-team-hero-title-row">
                <h1 className="nv-page-title biz-team-hero-title">{team.name}</h1>
                <ul className="biz-team-hero-faces" aria-label="People in this team">
                  {view.members.slice(0, 8).map((member) => {
                    const label = personLabel(member);
                    const live = presenceByAccount.get(member.accountId);
                    const statusText = live?.inMeeting
                      ? 'in a meeting'
                      : live?.status === 'away'
                        ? 'away'
                        : onlineIds.has(member.accountId)
                          ? 'here now'
                          : '';
                    const isHere = onlineIds.has(member.accountId);
                    return (
                      <li key={member.accountId}>
                        <button
                          type="button"
                          className="biz-team-hero-face-btn"
                          title={statusText ? `${label}, ${statusText}` : label}
                          aria-label={statusText ? `${label}, ${statusText}. Open details` : `${label}. Open details`}
                          onClick={() => openPersonInTab(member.accountId)}
                        >
                          <PersonAvatar
                            name={member.name}
                            email={member.email}
                            accountId={member.accountId}
                            members={view.members}
                            size="sm"
                            online={isHere}
                            onDark
                          />
                        </button>
                      </li>
                    );
                  })}
                  {view.members.length > 8 && (
                    <li>
                      <button
                        type="button"
                        className="biz-team-hero-face-more"
                        onClick={() => setSection('people')}
                      >
                        +{view.members.length - 8}
                      </button>
                    </li>
                  )}
                </ul>
              </div>

              <p className="biz-team-hero-sentence">{daySentence}</p>

              <div className="biz-team-hero-actions">
                <button
                  type="button"
                  className="button biz-team-hero-btn"
                  disabled={busy}
                  onClick={() => handleGiveTask()}
                >
                  <Icon name="task" size={14} />
                  <span>Give someone a task</span>
                </button>
                <button
                  type="button"
                  className="button biz-team-hero-btn"
                  disabled={busy}
                  aria-haspopup={mountedSpaces.length > 1 ? 'menu' : undefined}
                  onClick={(event) => handleNewSharedNote(event.currentTarget)}
                >
                  <Icon name="filePlus" size={14} />
                  <span>New shared note</span>
                </button>
                {team.canAdmin && (
                  <button
                    type="button"
                    className="button primary biz-team-hero-primary"
                    disabled={busy}
                    onClick={() => setInviteOpen(true)}
                  >
                    <Icon name="people" size={14} />
                    <span>Invite people</span>
                  </button>
                )}
                <button
                  type="button"
                  className="iconbtn biz-team-hero-more"
                  aria-haspopup="menu"
                  aria-label="More team actions"
                  disabled={busy}
                  onClick={(event) => openMoreMenu(event.currentTarget)}
                >
                  <Icon name="more" size={16} />
                </button>
              </div>
            </div>

            <div className="biz-team-pulse" role="group" aria-label="Team overview numbers">
              <button
                type="button"
                className={`biz-team-pulse-tile${lateCount > 0 ? ' is-late' : ' is-zero'}`}
                onClick={() => jumpToSection('home', 'team-sec-board')}
              >
                <span className="biz-team-pulse-n">{lateCount}</span>
                <span className="biz-team-pulse-label">Late</span>
              </button>
              <button
                type="button"
                className={`biz-team-pulse-tile${dueWeekCount > 0 ? ' is-due' : ' is-zero'}`}
                onClick={() => jumpToSection('home', 'team-sec-week')}
              >
                <span className="biz-team-pulse-n">{dueWeekCount}</span>
                <span className="biz-team-pulse-label">Due this week</span>
              </button>
              <button
                type="button"
                className={`biz-team-pulse-tile${notesChangedThisWeek > 0 ? ' is-meet' : ' is-zero'}`}
                onClick={() => jumpToSection('home', 'team-sec-lately')}
              >
                <span className="biz-team-pulse-n">{notesChangedThisWeek}</span>
                <span className="biz-team-pulse-label">Changed this week</span>
              </button>
              <button
                type="button"
                className={`biz-team-pulse-tile${hereNowCount > 0 ? ' is-ok' : ' is-zero'}`}
                onClick={() => jumpToSection('people')}
              >
                <span className="biz-team-pulse-n">{hereNowCount}</span>
                <span className="biz-team-pulse-label">People here</span>
              </button>
            </div>
          </header>

          {cleanError && (
            <div className="biz-team-alert" role="alert">
              <span>{cleanError}</span>
              <button
                type="button"
                className="button"
                disabled={busy}
                onClick={() => void act(() => api.view().then((next) => { updateTeamsView(next); return next; }))}
              >
                Try again
              </button>
            </div>
          )}

          {showGettingStarted && (
            <div className="biz-team-started" role="region" aria-label="Getting started">
              <span className="biz-team-started-label">Getting started</span>
              <div className="biz-team-started-steps">
                <button
                  type="button"
                  className={`biz-team-started-step${stepInviteDone ? ' is-done' : ''}`}
                  aria-pressed={stepInviteDone}
                  onClick={() => (team.canAdmin ? setInviteOpen(true) : setSection('people'))}
                >
                  <span className="biz-team-started-mark" aria-hidden="true">
                    {stepInviteDone ? <Icon name="check" size={13} /> : <span className="biz-team-step-dot" />}
                  </span>
                  <span>Invite people</span>
                </button>
                <button
                  type="button"
                  className={`biz-team-started-step${stepSpaceDone ? ' is-done' : ''}`}
                  aria-pressed={stepSpaceDone}
                  onClick={() => {
                    if (team.canAdmin && !stepSpaceDone) setCreateSpaceOpen(true);
                    else setSection('home');
                  }}
                >
                  <span className="biz-team-started-mark" aria-hidden="true">
                    {stepSpaceDone ? <Icon name="check" size={13} /> : <span className="biz-team-step-dot" />}
                  </span>
                  <span>Share a space</span>
                </button>
                <button
                  type="button"
                  className={`biz-team-started-step${stepTaskDone ? ' is-done' : ''}`}
                  aria-pressed={stepTaskDone}
                  onClick={() => handleGiveTask()}
                >
                  <span className="biz-team-started-mark" aria-hidden="true">
                    {stepTaskDone ? <Icon name="check" size={13} /> : <span className="biz-team-step-dot" />}
                  </span>
                  <span>Give someone a task</span>
                </button>
              </div>
              <button
                type="button"
                className="iconbtn biz-team-started-close"
                aria-label="Hide getting started"
                title="Hide getting started"
                onClick={() => setClosedGettingStarted(saveClosedTeam(team.id))}
              >
                <Icon name="close" size={14} />
              </button>
            </div>
          )}

          <JoinProgress view={view} />

          <PageTabs<TeamTabId> tabs={tabs} value={section} onChange={setSection} label="Team sections" />

          <div role="tabpanel" aria-label={section === 'home' ? 'Home' : section === 'channels' ? 'Channels' : section === 'people' ? 'People' : 'Settings'}>
            {section === 'channels' && (
              <TeamChannels
                teamId={team.id}
                members={view.members}
                initialChannelId={initialChannelId}
                onUnreadChange={setChannelUnread}
              />
            )}
            {section === 'home' && (
              <>
                {view.pinnedNotice && (
                  <section className="biz-team-notice-bar" aria-label="Pinned team notice">
                    <span className="biz-team-notice-pin" aria-hidden="true">
                      <Icon name="pin" size={15} />
                    </span>
                    <button
                      type="button"
                      className="biz-team-notice-body"
                      onClick={() => void A.openPath(view.pinnedNotice!.path)}
                    >
                      <span className="biz-team-notice-title">{view.pinnedNotice.title}</span>
                      {view.pinnedNotice.excerpt && (
                        <span className="biz-team-notice-excerpt">{view.pinnedNotice.excerpt}</span>
                      )}
                    </button>
                    <span className="biz-team-notice-when">
                      {relativeWhen(view.pinnedNotice.mtime)}
                    </span>
                    <div className="biz-team-notice-actions">
                      <button
                        type="button"
                        className="button"
                        onClick={() => void A.openPath(view.pinnedNotice!.path)}
                      >
                        Open
                      </button>
                      {team.isOwner && (
                        <button
                          type="button"
                          className="iconbtn"
                          aria-label="Change or unpin notice"
                          title="Change or unpin notice"
                          onClick={() => setPinNoticeOpen(true)}
                        >
                          <Icon name="more" size={15} />
                        </button>
                      )}
                    </div>
                  </section>
                )}
                <TeamHomeTab
                view={view}
                busy={busy}
                notes={notes}
                openTasks={openTasks}
                ticked={ticked}
                onlineIds={onlineIds}
                onToggleTask={toggleTask}
                onReassignTask={reassignTask}
                onJoinSpace={(id) => void act(() => api.joinVault(id).then((next) => { updateTeamsView(next); return next; }), 'Space added to this library.')}
                onRotateSpace={(id) => void act(() => api.rotate(id).then((next) => { updateTeamsView(next); return next; }), 'Space key updated.')}
                onVerifySpace={setVerifySpace}
                onEditSpaceStyle={setEditingSpaceStyle}
                onCreateSpace={() => setCreateSpaceOpen(true)}
                onAssignTask={handleGiveTask}
                onSelectPerson={openPersonInTab}
                onPinNote={handlePinNoteDirect}
              />
              </>
            )}

            {section === 'people' && (
              <TeamPeopleTab
                view={view}
                busy={busy}
                openTasks={openTasks}
                ticked={ticked}
                onlineIds={onlineIds}
                devices={devices}
                selectedAccountId={selectedPersonId}
                onSelectAccount={setSelectedPersonId}
                onToggleTask={toggleTask}
                onSetRole={(accountId, role: InviteRole) =>
                  void act(() => api.setRole(accountId, role).then((next) => { updateTeamsView(next); return next; }), 'Role updated.')
                }
                onRemoveMember={(accountId, leaving) =>
                  void act(
                    () => api.remove(accountId).then((next) => { updateTeamsView(next); return next; }),
                    leaving ? 'You left the team.' : 'Member removed.',
                  )
                }
                onWithdrawInvite={(inviteId) =>
                  void act(() => api.revokeInvite(inviteId).then((next) => { updateTeamsView(next); return next; }), 'Invite withdrawn.')
                }
                onResendInvite={resendInvite}
                onInviteOpen={() => setInviteOpen(true)}
                onPairDevice={() => setPairOpen(true)}
                onAssignTask={handleGiveTask}
              />
            )}

            {section === 'settings' && team.canAdmin && (
              <TeamSettingsTab view={view} busy={busy} onAct={act} />
            )}
          </div>

          <TeamInviteDialog open={inviteOpen} view={view} onClose={() => setInviteOpen(false)} />
          <CreateSpaceDialog
            open={createSpaceOpen}
            canCreate={view.here.notesOpen && view.keyProtected}
            onClose={() => setCreateSpaceOpen(false)}
          />
          <EditSpaceStyleDialog
            space={editingSpaceStyle}
            onClose={() => setEditingSpaceStyle(null)}
          />
          <PinNoticeDialog
            open={pinNoticeOpen}
            view={view}
            notes={notes}
            onClose={() => setPinNoticeOpen(false)}
          />
          <VerifySpaceDialog
            space={verifySpace}
            deviceCode={view.deviceCode}
            keyProtected={view.keyProtected}
            onClose={() => setVerifySpace(null)}
          />
          <PairDeviceDialog open={pairOpen} onClose={() => setPairOpen(false)} />
          <AssignTaskDialog
            open={assignTaskState.open}
            view={view}
            initialAssigneeId={assignTaskState.assigneeId}
            initialSpaceFolder={assignTaskState.spaceFolder}
            onDone={() => setTaskReloadKey((n) => n + 1)}
            onClose={() => setAssignTaskState({ open: false })}
          />
          <TeamModalDialog
            open={anotherMode !== null}
            title={anotherMode === 'join' ? 'Join another team' : 'Start another team'}
            onClose={() => setAnotherMode(null)}
          >
            {anotherMode === 'join' ? (
              <JoinTeamForm view={view} onReady={() => setAnotherMode(null)} autoFocus />
            ) : anotherMode === 'start' ? (
              <StartTeamForm autoFocus />
            ) : null}
          </TeamModalDialog>
        </div>
      </div>
    </>
  );
}
