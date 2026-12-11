// SPDX-License-Identifier: AGPL-3.0-or-later
// Team › People tab: search, seats meter, rich person rows (face, role + what it lets them do,
// spaces, tasks, last here), waiting invites with copy and send again, and an open person detail panel.

import { useEffect, useMemo, useState } from 'react';
import type { InviteRole, Role, TeamsView } from '../../../../main/teams/view';
import {
  ROLE_INFO,
  buildPeopleRows,
  cleanTaskWords,
  defaultSpaceColour,
  defaultSpaceIcon,
  dueLabel,
  fullDay,
  relativeWhen,
  type TeamTableRow,
  type TeamTaskItem,
} from '../../../../shared/biz-team-helpers';
import { isoOf } from '../../../../shared/hub';
import { doneWords, type VaultTask } from '../../../../shared/tasks';
import { plural } from '../../../../shared/words';
import * as A from '../../state/actions';
import { useLiveActivity } from '../../state/biz-live';
import { toast } from '../../state/store';
import { confirm } from '../Dialogs';
import { Icon, type IconName } from '../Icon';
import { openMenu, type MenuItem } from '../Menu';
import { PersonAvatar } from './TeamAvatar';

type PeopleFilter = 'all' | 'admins' | 'members' | 'viewers' | 'invited';

export interface TeamDeviceInfo {
  accountId: string;
  id: string;
  name: string;
  lastSeen: string | number | null;
}

function parseDeviceSeen(lastSeen: string | number | null | undefined): number | null {
  if (typeof lastSeen === 'number' && Number.isFinite(lastSeen) && lastSeen > 0) return lastSeen;
  if (typeof lastSeen === 'string' && lastSeen.trim()) {
    const parsed = Date.parse(lastSeen);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export function TeamPeopleTab({
  view,
  busy,
  openTasks,
  ticked,
  onlineIds,
  devices,
  selectedAccountId,
  onSelectAccount,
  onToggleTask,
  onSetRole,
  onRemoveMember,
  onWithdrawInvite,
  onResendInvite,
  onInviteOpen,
  onPairDevice,
  onAssignTask,
}: {
  view: TeamsView;
  busy: boolean;
  openTasks: readonly TeamTaskItem[];
  ticked: ReadonlyMap<string, boolean>;
  onlineIds: ReadonlySet<string>;
  devices: readonly TeamDeviceInfo[];
  selectedAccountId: string | null;
  onSelectAccount(accountId: string | null): void;
  onToggleTask(task: VaultTask): void;
  onSetRole(accountId: string, role: InviteRole): void;
  onRemoveMember(accountId: string, leaving: boolean): void;
  onWithdrawInvite(inviteId: string): void;
  onResendInvite(inviteId: string, email: string, role: InviteRole): void;
  onInviteOpen(): void;
  onPairDevice(): void;
  onAssignTask(opts?: { assigneeId?: string }): void;
}) {
  const team = view.team!;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<PeopleFilter>('all');
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);
  const [showAllDetailTasks, setShowAllDetailTasks] = useState(false);
  const { changes } = useLiveActivity();

  useEffect(() => {
    setShowAllDetailTasks(false);
  }, [selectedAccountId]);

  const todayIso = useMemo(() => isoOf(new Date()), []);
  const rows = useMemo(() => buildPeopleRows(view), [view]);
  const memberRows = useMemo(() => rows.filter((r) => r.kind === 'member'), [rows]);
  const inviteRows = useMemo(() => rows.filter((r) => r.kind === 'invite'), [rows]);

  // Default selection to the first member if none is chosen (for the wide side-by-side detail pane).
  useEffect(() => {
    if (!selectedAccountId && memberRows.length > 0) {
      onSelectAccount(memberRows[0]!.accountId ?? null);
    } else if (selectedAccountId && !memberRows.some((r) => r.accountId === selectedAccountId)) {
      onSelectAccount(memberRows[0]?.accountId ?? null);
    }
  }, [selectedAccountId, memberRows, onSelectAccount]);

  const devicesByAccount = useMemo(() => {
    const map = new Map<string, TeamDeviceInfo[]>();
    for (const d of devices) {
      const list = map.get(d.accountId) ?? [];
      list.push(d);
      map.set(d.accountId, list);
    }
    return map;
  }, [devices]);

  const tasksByAccount = useMemo(() => {
    const map = new Map<string, TeamTaskItem[]>();
    for (const item of openTasks) {
      if (!item.assignee) continue;
      const list = map.get(item.assignee.accountId) ?? [];
      list.push(item);
      map.set(item.assignee.accountId, list);
    }
    return map;
  }, [openTasks]);

  const lastHereInfo = (row: TeamTableRow): { text: string; online: boolean } => {
    if (row.waiting) return { text: 'Waiting for first sign-in', online: false };
    if (row.accountId && onlineIds.has(row.accountId)) return { text: 'Here now', online: true };
    const devList = row.accountId ? devicesByAccount.get(row.accountId) ?? [] : [];
    let latest = 0;
    for (const dev of devList) {
      const parsed = parseDeviceSeen(dev.lastSeen);
      if (parsed && parsed > latest) latest = parsed;
    }
    // Fall back to latest live change by this person's name if device list is unavailable (e.g. non-admin).
    const nameLower = row.name.trim().toLowerCase();
    for (const ch of changes) {
      if (ch.teamId === team.id && ch.who.trim().toLowerCase() === nameLower && ch.at > latest) {
        latest = ch.at;
      }
    }
    if (latest > 0) return { text: relativeWhen(latest), online: false };
    return { text: row.me ? 'Here now' : 'In the team', online: row.me };
  };

  const counts = useMemo(() => ({
    all: rows.length,
    admins: memberRows.filter((r) => r.role === 'owner' || r.role === 'admin').length,
    members: memberRows.filter((r) => r.role === 'member').length,
    viewers: memberRows.filter((r) => r.role === 'viewer').length,
    invited: inviteRows.length,
  }), [rows, memberRows, inviteRows]);

  const matchesQuery = (row: TeamTableRow) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    const roleMeta = ROLE_INFO[row.role];
    return row.name.toLowerCase().includes(q)
      || row.email.toLowerCase().includes(q)
      || roleMeta.label.toLowerCase().includes(q)
      || roleMeta.summary.toLowerCase().includes(q)
      || row.statusText.toLowerCase().includes(q)
      || view.vaults.some((v) => (v.name ?? '').toLowerCase().includes(q));
  };

  const filteredMembers = useMemo(() => {
    if (filter === 'invited') return [];
    return memberRows.filter((row) => {
      if (filter === 'admins' && row.role !== 'owner' && row.role !== 'admin') return false;
      if (filter === 'members' && row.role !== 'member') return false;
      if (filter === 'viewers' && row.role !== 'viewer') return false;
      return matchesQuery(row);
    });
  }, [memberRows, filter, query, view.vaults]);

  const filteredInvites = useMemo(() => {
    if (filter !== 'all' && filter !== 'invited') return [];
    return inviteRows.filter(matchesQuery);
  }, [inviteRows, filter, query, view.vaults]);

  const selectedRow = useMemo(
    () => memberRows.find((r) => r.accountId === selectedAccountId) ?? null,
    [memberRows, selectedAccountId],
  );

  const seatPct = team.seats > 0 ? Math.min(100, Math.round((team.seatsUsed / team.seats) * 100)) : 0;
  const seatsFull = team.seatsUsed >= team.seats;
  const seatsLeft = Math.max(0, team.seats - team.seatsUsed);
  const spaceNames = view.vaults.map((v) => v.name ?? 'Shared space');

  const rowActions = (row: TeamTableRow): MenuItem[] => {
    const items: MenuItem[] = [];
    if (row.accountId && view.vaults.some((v) => v.here && v.folder)) {
      items.push({
        label: `Give ${row.me ? 'yourself' : row.name} a task`,
        icon: 'task',
        run: () => onAssignTask({ assigneeId: row.accountId }),
      });
    }
    if (row.inviteMessage) {
      items.push({
        label: 'Copy invite message',
        icon: 'copy',
        run: () => {
          void navigator.clipboard.writeText(row.inviteMessage!).then(() => {
            toast(`Invite message copied for ${row.email}.`);
          });
        },
      });
    }
    if (row.canPairDevice) {
      items.push({
        label: 'Add another of your PCs',
        icon: 'computer',
        run: onPairDevice,
      });
    }
    if (row.canRemove && row.accountId) {
      if (items.length) items.push({ separator: true });
      items.push({
        label: 'Remove from team',
        icon: 'trash',
        danger: true,
        run: () => {
          void confirm(`Remove ${row.name}?`, {
            message: 'Their access to shared spaces ends immediately. Notes already on their PCs stay there as local copies.',
            ok: 'Remove',
            danger: true,
          }).then((ok) => {
            if (ok) onRemoveMember(row.accountId!, false);
          });
        },
      });
    }
    if (row.canLeave && row.accountId) {
      if (items.length) items.push({ separator: true });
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
            if (ok) onRemoveMember(row.accountId!, true);
          });
        },
      });
    }
    return items;
  };

  const allFilterButtons: { id: PeopleFilter; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'admins', label: 'Admins', count: counts.admins },
    { id: 'members', label: 'Members', count: counts.members },
    { id: 'viewers', label: 'Viewers', count: counts.viewers },
    { id: 'invited', label: 'Invited', count: counts.invited },
  ];
  const filterButtons = allFilterButtons.filter((item) => item.id === 'all' || item.count > 0);

  const selectedTasks = selectedRow?.accountId ? tasksByAccount.get(selectedRow.accountId) ?? [] : [];
  const selectedDevices = selectedRow?.accountId ? devicesByAccount.get(selectedRow.accountId) ?? [] : [];
  const selectedChanges = useMemo(() => {
    if (!selectedRow) return [];
    const target = selectedRow.name.trim().toLowerCase();
    return changes
      .filter((c) => c.teamId === team.id && !c.deleted && c.who.trim().toLowerCase() === target)
      .slice(0, 6);
  }, [changes, selectedRow, team.id]);

  return (
    <section className="biz-team-people-layout" aria-label="People in this team">
      <div className="biz-team-people-toolbar">
        <label className="biz-team-search">
          <Icon name="search" size={15} />
          <input
            type="search"
            className="setting-input"
            aria-label="Find a person"
            placeholder="Find a person by name, email or role"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>

        <div className="biz-team-filter-pills" role="group" aria-label="Filter people by role">
          {filterButtons.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`biz-team-filter-pill${filter === item.id ? ' is-on' : ''}`}
              aria-pressed={filter === item.id}
              onClick={() => setFilter(item.id)}
            >
              <span>{item.label}</span>
              <span className="biz-team-filter-count">{item.count}</span>
            </button>
          ))}
        </div>

        <div className="biz-team-seats-meter" aria-label={`${team.seatsUsed} of ${team.seats} seats used`}>
          <div className="biz-team-seats-meter-top">
            <span className="biz-team-seats-meter-text">
              <strong>{team.seatsUsed}</strong> of {team.seats} seats used
            </span>
            <span className={`biz-team-seats-meter-left${seatsFull ? ' is-full' : ''}`}>
              {seatsFull ? 'Full' : `${plural(seatsLeft, 'seat')} left`}
            </span>
          </div>
          <div className="biz-team-meter-track" role="progressbar" aria-valuenow={team.seatsUsed} aria-valuemin={0} aria-valuemax={team.seats}>
            <div className={`biz-team-meter-fill${seatsFull ? ' is-full' : ''}`} style={{ width: `${seatPct}%` }} />
          </div>
        </div>
      </div>

      <div className="biz-team-people-split">
        <div className="biz-team-people-list-col">
          {filteredMembers.length > 0 ? (
            <ul className="biz-team-people-cards" aria-label="Team members">
              {filteredMembers.map((row) => {
                const roleInfo = ROLE_INFO[row.role];
                const personTasks = row.accountId ? tasksByAccount.get(row.accountId) ?? [] : [];
                const lateTasks = personTasks.filter((t) => t.late).length;
                const here = lastHereInfo(row);
                const selected = row.accountId === selectedAccountId;
                const actions = rowActions(row);

                return (
                  <li key={row.key} className={`biz-team-person-card${selected ? ' is-selected' : ''}`}>
                    <button
                      type="button"
                      className="biz-team-person-card-btn"
                      aria-current={selected ? 'true' : undefined}
                      onClick={() => onSelectAccount(row.accountId ?? null)}
                    >
                      <PersonAvatar
                        name={row.name}
                        email={row.email}
                        accountId={row.accountId}
                        members={view.members}
                        size="md"
                        online={here.online}
                      />

                      <div className="biz-team-person-card-main">
                        <div className="biz-team-person-card-top">
                          <span className="biz-team-person-name">
                            <span>{row.name}</span>
                            {row.me && <span className="biz-team-you-tag">you</span>}
                            <span className="biz-team-person-email">{row.email}</span>
                          </span>
                          <span className={`biz-team-presence-label${here.online ? ' is-online' : ''}`}>
                            {here.online && <span className="biz-team-presence-dot" aria-hidden="true" />}
                            {here.text}
                          </span>
                        </div>

                        <p className="biz-team-person-role-line">
                          <strong>{roleInfo.label}</strong>
                          <span>{roleInfo.summary}</span>
                        </p>

                        <div className="biz-team-person-facts">
                          <span className="biz-team-person-fact">
                            <Icon name="folder" size={13} />
                            <span>
                              {spaceNames.length === 0
                                ? 'No spaces yet'
                                : spaceNames.length <= 3
                                  ? spaceNames.join(', ')
                                  : plural(spaceNames.length, 'space')}
                            </span>
                          </span>
                          <span className={`biz-team-person-fact${lateTasks > 0 ? ' is-late' : ''}`}>
                            <Icon name="task" size={13} />
                            <span>
                              {personTasks.length === 0
                                ? 'No open tasks'
                                : lateTasks > 0
                                  ? `${plural(personTasks.length, 'open task')}, ${lateTasks} late`
                                  : plural(personTasks.length, 'open task')}
                            </span>
                          </span>
                        </div>
                      </div>
                    </button>

                    {actions.length > 0 && (
                      <div className="biz-team-person-card-actions">
                        <button
                          type="button"
                          className="iconbtn"
                          disabled={busy}
                          aria-haspopup="menu"
                          aria-label={`Actions for ${row.name}`}
                          onClick={(event) => openMenu(event.currentTarget, actions)}
                        >
                          <Icon name="more" size={16} />
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : filter !== 'invited' ? (
            <div className="biz-team-empty-card">
              <p className="biz-team-muted">
                {query.trim() ? `No people match “${query.trim()}”.` : 'No people in this group.'}
              </p>
            </div>
          ) : null}

          {filteredInvites.length > 0 && (
            <section className="biz-team-invites-block" aria-labelledby="team-invites-waiting">
              <div className="biz-team-section-head">
                <div className="biz-team-section-title">
                  <span className="biz-team-section-dot is-due" aria-hidden="true" />
                  <h3 id="team-invites-waiting">Invites waiting</h3>
                  <span className="biz-team-section-count">{filteredInvites.length}</span>
                </div>
              </div>

              <ul className="biz-team-invite-cards">
                {filteredInvites.map((inv) => {
                  const roleInfo = ROLE_INFO[inv.role];
                  const inviteRole = inv.role as InviteRole;
                  return (
                    <li key={inv.key} className="biz-team-invite-card">
                      <PersonAvatar email={inv.email} size="sm" />
                      <div className="biz-team-invite-copy">
                        <strong>{inv.email}</strong>
                        <span className="biz-team-muted">
                          {roleInfo.label} ({roleInfo.summary.toLowerCase()})
                        </span>
                        <span className="biz-team-invite-status">{inv.statusText}</span>
                      </div>
                      <div className="biz-team-invite-actions">
                        {inv.inviteMessage && (
                          <button
                            type="button"
                            className="button"
                            onClick={() => {
                              void navigator.clipboard.writeText(inv.inviteMessage!).then(() => {
                                setCopiedInviteId(inv.inviteId ?? inv.key);
                                toast(`Invite message copied for ${inv.email}.`);
                              });
                            }}
                          >
                            {copiedInviteId === (inv.inviteId ?? inv.key) ? 'Copied' : 'Copy message'}
                          </button>
                        )}
                        {inv.canWithdraw && inv.inviteId && (
                          <>
                            <button
                              type="button"
                              className="button"
                              disabled={busy}
                              onClick={() => onResendInvite(inv.inviteId!, inv.email, inviteRole)}
                            >
                              Send again
                            </button>
                            <button
                              type="button"
                              className="iconbtn"
                              disabled={busy}
                              aria-label={`Withdraw invite for ${inv.email}`}
                              title="Withdraw invite"
                              onClick={() => {
                                void confirm(`Withdraw invite for ${inv.email}?`, {
                                  message: 'The invite link and join code will stop working immediately.',
                                  ok: 'Withdraw',
                                  danger: true,
                                }).then((ok) => {
                                  if (ok) onWithdrawInvite(inv.inviteId!);
                                });
                              }}
                            >
                              <Icon name="close" size={15} />
                            </button>
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {inviteRows.length === 0 && team.canAdmin && filter === 'all' && !query.trim() && (
            <div className="biz-team-invites-quiet">
              <span>No invites waiting.</span>
              <button type="button" className="text-button" onClick={onInviteOpen}>
                Invite someone
              </button>
            </div>
          )}
        </div>

        {/* ── Opened person detail pane ─────────────────────────────────────────────────────── */}
        {selectedRow && (
          <aside className="biz-team-person-detail" aria-label={`Details for ${selectedRow.name}`}>
            <header className="biz-team-detail-head">
              <PersonAvatar
                name={selectedRow.name}
                email={selectedRow.email}
                accountId={selectedRow.accountId}
                members={view.members}
                size="lg"
                online={lastHereInfo(selectedRow).online}
              />
              <div className="biz-team-detail-title">
                <h3>
                  {selectedRow.name}
                  {selectedRow.me && <span className="biz-team-you-tag">you</span>}
                </h3>
                <p className="biz-team-muted">{selectedRow.email}</p>
                <p className={`biz-team-presence-label${lastHereInfo(selectedRow).online ? ' is-online' : ''}`}>
                  {lastHereInfo(selectedRow).online && <span className="biz-team-presence-dot" aria-hidden="true" />}
                  {lastHereInfo(selectedRow).text}
                </p>
              </div>
            </header>

            <div className="biz-team-detail-actions">
              {selectedRow.accountId && view.vaults.some((v) => v.here && v.folder) && (
                <button
                  type="button"
                  className="button primary"
                  onClick={() => onAssignTask({ assigneeId: selectedRow.accountId })}
                >
                  <Icon name="plus" size={14} />
                  <span>Give a task</span>
                </button>
              )}
              {selectedRow.canPairDevice && (
                <button type="button" className="button" onClick={onPairDevice}>
                  <Icon name="computer" size={14} />
                  <span>Add another PC</span>
                </button>
              )}
              {selectedRow.canRemove && selectedRow.accountId && (
                <button
                  type="button"
                  className="button"
                  disabled={busy}
                  onClick={() => {
                    void confirm(`Remove ${selectedRow.name}?`, {
                      message: 'Their access to shared spaces ends immediately. Notes already on their PCs stay there as local copies.',
                      ok: 'Remove',
                      danger: true,
                    }).then((ok) => {
                      if (ok) onRemoveMember(selectedRow.accountId!, false);
                    });
                  }}
                >
                  Remove
                </button>
              )}
              {selectedRow.canLeave && selectedRow.accountId && (
                <button
                  type="button"
                  className="button"
                  disabled={busy}
                  onClick={() => {
                    void confirm(`Leave ${team.name}?`, {
                      message: 'Your access to this team’s shared spaces ends immediately. Notes already on this PC stay here as local copies.',
                      ok: 'Leave team',
                      danger: true,
                    }).then((ok) => {
                      if (ok) onRemoveMember(selectedRow.accountId!, true);
                    });
                  }}
                >
                  Leave team
                </button>
              )}
            </div>

            <div className="biz-team-detail-block">
              <div className="biz-team-detail-block-head">
                <h4>Role</h4>
                {selectedRow.canChangeRole && selectedRow.accountId ? (
                  <select
                    className="setting-input biz-team-role-select"
                    aria-label={`Role for ${selectedRow.name}`}
                    disabled={busy}
                    value={selectedRow.role}
                    onChange={(event) => onSetRole(selectedRow.accountId!, event.target.value as InviteRole)}
                  >
                    <option value="member">Member</option>
                    <option value="admin">Admin</option>
                    <option value="viewer">Viewer</option>
                  </select>
                ) : (
                  <span className="biz-team-detail-role-pill">{ROLE_INFO[selectedRow.role as Role].label}</span>
                )}
              </div>
              <p className="biz-team-muted">{ROLE_INFO[selectedRow.role as Role].summary}.</p>
            </div>

            <div className="biz-team-detail-block">
              <div className="biz-team-detail-block-head">
                <h4>Tasks</h4>
                {selectedTasks.length > 0 && <span className="biz-team-section-count">{selectedTasks.length}</span>}
              </div>
              {selectedTasks.length > 0 ? (
                <>
                <ul className="biz-team-detail-tasks">
                  {(showAllDetailTasks ? selectedTasks : selectedTasks.slice(0, 3)).map((item) => {
                    const isDone = ticked.get(item.task.key) ?? item.task.done;
                    const words = cleanTaskWords(doneWords(item.task.words), item.assignee);
                    const due = item.task.due ? dueLabel(item.task.due, todayIso) : null;
                    return (
                      <li key={item.task.key} className={`biz-team-detail-task${isDone ? ' is-done' : ''}`}>
                        <input
                          type="checkbox"
                          className="biz-team-task-check"
                          checked={isDone}
                          aria-label={`Mark “${words}” as ${isDone ? 'not done' : 'done'}`}
                          onChange={() => onToggleTask(item.task)}
                        />
                        <button
                          type="button"
                          className="biz-team-detail-task-btn"
                          onClick={() => A.openAtLine(item.task.path, item.task.line)}
                        >
                          <span className="biz-team-detail-task-words">{words}</span>
                          <span className="biz-team-detail-task-meta">
                            <span>{item.spaceName}</span>
                            {due && <span className={`biz-team-due-tag is-${due.tone}`}>{due.text}</span>}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {selectedTasks.length > 3 && (
                  <button
                    type="button"
                    className="biz-team-more-btn"
                    onClick={() => setShowAllDetailTasks((v) => !v)}
                  >
                    <span>{showAllDetailTasks ? 'Show fewer' : `Show all ${selectedTasks.length}`}</span>
                    <Icon name={showAllDetailTasks ? 'chevronUp' : 'chevronDown'} size={13} />
                  </button>
                )}
                </>
              ) : (
                <p className="biz-team-muted">No open tasks assigned in shared spaces.</p>
              )}
            </div>

            <div className="biz-team-detail-block">
              <div className="biz-team-detail-block-head">
                <h4>Spaces they can open</h4>
                {view.vaults.length > 0 && <span className="biz-team-section-count">{view.vaults.length}</span>}
              </div>
              {view.vaults.length > 0 ? (
                <ul className="biz-team-detail-spaces">
                  {view.vaults.map((space) => {
                    const iconName = (space.icon ?? defaultSpaceIcon(space.name)) as IconName;
                    const colour = space.colour ?? defaultSpaceColour(space.name ?? space.id);
                    return (
                      <li key={space.id}>
                        <button
                          type="button"
                          className="biz-team-detail-space-btn"
                          disabled={!space.folder && !space.here}
                          onClick={() => A.openPlace('notes', space.folder)}
                        >
                          <span className="biz-team-space-badge is-sm" data-space-colour={colour} aria-hidden="true">
                            <Icon name={iconName} size={14} />
                          </span>
                          <span>{space.name ?? 'Encrypted space'}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="biz-team-muted">No spaces yet.</p>
              )}
            </div>

            {selectedDevices.length > 0 && (
              <div className="biz-team-detail-block">
                <div className="biz-team-detail-block-head">
                  <h4>PCs</h4>
                  <span className="biz-team-section-count">{selectedDevices.length}</span>
                </div>
                <ul className="biz-team-detail-devices">
                  {selectedDevices.map((device) => {
                    const seenAt = parseDeviceSeen(device.lastSeen);
                    return (
                      <li key={device.id}>
                        <Icon name="computer" size={14} />
                        <span className="biz-team-detail-device-name">{device.name}</span>
                        <span className="biz-team-muted">
                          {seenAt ? fullDay(seenAt) : 'Not seen yet'}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {selectedChanges.length > 0 && (
              <div className="biz-team-detail-block">
                <div className="biz-team-detail-block-head">
                  <h4>Recent edits</h4>
                </div>
                <ul className="biz-team-detail-edits">
                  {selectedChanges.map((ch) => (
                    <li key={`${ch.vaultId ?? ''}:${ch.seq}`}>
                      <button type="button" className="biz-team-lately-note" onClick={() => void A.openPath(ch.path)}>
                        <span>{A.titleOf(ch.path)}</span>
                      </button>
                      <span className="biz-team-muted">{relativeWhen(ch.at)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </aside>
        )}
      </div>
    </section>
  );
}
