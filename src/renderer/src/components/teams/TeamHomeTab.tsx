// SPDX-License-Identifier: AGPL-3.0-or-later
// Team › Home tab: Spaces cards, Who has what board (tick + drag/reassign),
// This week (7-day breakdown) and Lately (day-grouped timeline with faces).

import { useMemo, useState } from 'react';
import type { TeamsMemberView, TeamsVaultView, TeamsView } from '../../../../main/teams/view';
import {
  ROLE_INFO,
  cleanTaskWords,
  defaultSpaceColour,
  defaultSpaceIcon,
  dueLabel,
  groupActivityByDay,
  inviterLabel,
  relativeWhen,
  shortClock,
  spaceSummary,
  teamTasksByPerson,
  teamWeekSchedule,
  type TeamTaskItem,
} from '../../../../shared/biz-team-helpers';
import { isoOf } from '../../../../shared/hub';
import { doneWords, type VaultTask } from '../../../../shared/tasks';
import { personLabel } from '../../../../shared/team-people';
import type { NoteMeta } from '../../../../shared/types';
import { plural } from '../../../../shared/words';
import * as A from '../../state/actions';
import { useLiveActivity } from '../../state/biz-live';
import { Icon, type IconName } from '../Icon';
import { openMenu, type MenuItem } from '../Menu';
import { PersonAvatar } from './TeamAvatar';

export function TeamHomeTab({
  view,
  busy,
  notes,
  openTasks,
  ticked,
  onlineIds,
  onToggleTask,
  onReassignTask,
  onJoinSpace,
  onRotateSpace,
  onVerifySpace,
  onEditSpaceStyle,
  onCreateSpace,
  onAssignTask,
  onSelectPerson,
  onPinNote,
}: {
  view: TeamsView;
  busy: boolean;
  notes: readonly NoteMeta[];
  openTasks: readonly TeamTaskItem[];
  ticked: ReadonlyMap<string, boolean>;
  onlineIds: ReadonlySet<string>;
  onToggleTask(task: VaultTask): void;
  onReassignTask(task: VaultTask, target: TeamsMemberView | null): void;
  onJoinSpace(id: string): void;
  onRotateSpace(id: string): void;
  onVerifySpace(space: TeamsVaultView): void;
  onEditSpaceStyle(space: TeamsVaultView): void;
  onCreateSpace(): void;
  onAssignTask(opts?: { assigneeId?: string; spaceFolder?: string }): void;
  onSelectPerson(accountId: string): void;
  onPinNote(notePath: string): void;
}) {
  const team = view.team!;
  const { changes, unread } = useLiveActivity();
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [dropColKey, setDropColKey] = useState<string | null>(null);
  const [spaceFilter, setSpaceFilter] = useState<string>('all');
  const [expandedCols, setExpandedCols] = useState<Set<string>>(() => new Set());
  const [showAllLately, setShowAllLately] = useState(false);

  const today = useMemo(() => new Date(), []);
  const todayIso = useMemo(() => isoOf(today), [today]);

  const teamChanges = useMemo(
    () => changes.filter((change) => change.teamId === team.id),
    [changes, team.id],
  );
  const unreadSet = useMemo(() => new Set(unread), [unread]);

  const visibleTasks = useMemo(
    () => (spaceFilter === 'all' ? openTasks : openTasks.filter((item) => item.spaceId === spaceFilter)),
    [openTasks, spaceFilter],
  );

  const personColumns = useMemo(
    () => teamTasksByPerson(visibleTasks, view.members),
    [visibleTasks, view.members],
  );

  const weekDays = useMemo(
    () => teamWeekSchedule(visibleTasks, today),
    [visibleTasks, today],
  );

  const timelineDaysAll = useMemo(
    () => groupActivityByDay(teamChanges, notes, view.vaults, unreadSet, today, 24),
    [teamChanges, notes, view.vaults, unreadSet, today],
  );
  const totalLatelyCount = useMemo(
    () => timelineDaysAll.reduce((sum, g) => sum + g.items.length, 0),
    [timelineDaysAll],
  );
  const timelineDays = useMemo(() => {
    if (showAllLately || totalLatelyCount <= 7) return timelineDaysAll;
    let remaining = 7;
    const out: typeof timelineDaysAll = [];
    for (const group of timelineDaysAll) {
      if (remaining <= 0) break;
      const slice = group.items.slice(0, remaining);
      remaining -= slice.length;
      if (slice.length) out.push({ ...group, items: slice });
    }
    return out;
  }, [timelineDaysAll, showAllLately, totalLatelyCount]);

  const visibleMembers = view.members.slice(0, 6);
  const overflowMembers = Math.max(0, view.members.length - visibleMembers.length);
  const firstMounted = view.vaults.find((space) => space.folder || space.here);
  const inviter = inviterLabel(view);
  const waitingSpaces = view.vaults.filter((space) => !space.hasKey);
  const lateTotal = openTasks.filter((item) => item.late).length;

  const openSpaceMenu = (anchor: HTMLElement, space: TeamsVaultView) => {
    const items: MenuItem[] = [];
    if (space.folder) {
      items.push({ label: 'New note in space', icon: 'filePlus', run: () => void A.newNote(space.folder) });
      items.push({ label: 'Give a task in this space', icon: 'task', run: () => onAssignTask({ spaceFolder: space.folder }) });
    }
    if (team.canAdmin && space.here) {
      items.push({ label: 'Customise icon and colour…', icon: 'palette', run: () => onEditSpaceStyle(space) });
    }
    items.push({ separator: true });
    items.push({
      label: 'Check by hand…',
      icon: 'lock',
      run: () => onVerifySpace(space),
    });
    if (space.rotationNeeded && team.canAdmin && space.hasKey) {
      items.push({
        label: 'Update space key now',
        icon: 'history',
        run: () => onRotateSpace(space.id),
      });
    }
    openMenu(anchor, items);
  };

  const openTaskMenu = (anchor: HTMLElement, item: TeamTaskItem) => {
    const items: MenuItem[] = [
      { label: 'Open in note', icon: 'doc', run: () => A.openAtLine(item.task.path, item.task.line) },
      { separator: true },
      { heading: 'Give to someone else' },
      ...view.members.map((member) => ({
        label: `${personLabel(member)}${member.me ? ' (you)' : ''}`,
        checked: item.assignee?.accountId === member.accountId,
        run: () => onReassignTask(item.task, member),
      })),
    ];
    if (item.assignee) {
      items.push({ separator: true });
      items.push({
        label: 'Leave unassigned',
        icon: 'close',
        run: () => onReassignTask(item.task, null),
      });
    }
    openMenu(anchor, items);
  };

  const openNoteRowMenu = (anchor: HTMLElement, notePath: string) => {
    const items: MenuItem[] = [
      { label: 'Open note', icon: 'doc', run: () => void A.openPath(notePath) },
    ];
    if (team.isOwner) {
      items.push({
        label: view.pinnedNotice?.path === notePath ? 'Pinned as notice' : 'Pin as team notice',
        icon: 'pin',
        disabled: view.pinnedNotice?.path === notePath,
        run: () => onPinNote(notePath),
      });
    }
    openMenu(anchor, items);
  };

  const handleDropOnColumn = (colKey: string, target: TeamsMemberView | null) => {
    const key = draggingKey;
    setDraggingKey(null);
    setDropColKey(null);
    if (!key) return;
    const found = openTasks.find((item) => item.task.key === key);
    if (!found) return;
    const currentKey = found.assignee?.accountId ?? 'unassigned';
    if (currentKey === colKey) return;
    onReassignTask(found.task, target);
  };

  return (
    <div className="biz-team-home-stack">
      {!view.keyProtected && (
        <div className="biz-team-inline-banner is-warn" role="alert">
          <Icon name="lock" size={16} />
          <div className="biz-team-inline-banner-copy">
            <strong>System keyring needed on this PC</strong>
            <span>Shared space keys stay sealed in your operating system keyring. Set up a keyring to open encrypted spaces here.</span>
          </div>
        </div>
      )}

      {waitingSpaces.length > 0 && view.keyProtected && (
        <div className="biz-team-inline-banner" role="status">
          <Icon name="clock" size={16} />
          <div className="biz-team-inline-banner-copy">
            <strong>Waiting for {plural(waitingSpaces.length, 'space key')}</strong>
            <span>
              {view.joining
                ? `${inviter} will share keys automatically when they next open Ironleaf, or you can check a code by hand.`
                : 'A team admin’s PC will share keys automatically when it is next online, or you can verify by hand.'}
            </span>
          </div>
          <button type="button" className="button" onClick={() => onVerifySpace(waitingSpaces[0]!)}>
            Check by hand…
          </button>
        </div>
      )}

      {/* ── 1. SPACES ─────────────────────────────────────────────────────────────────────────── */}
      <section className="biz-team-section" id="team-sec-spaces" aria-labelledby="team-spaces-heading">
        <div className="biz-team-section-head">
          <div className="biz-team-section-title">
            <span className="biz-team-section-dot is-ok" aria-hidden="true" />
            <h2 id="team-spaces-heading">Spaces</h2>
            {view.vaults.length > 0 && <span className="biz-team-section-count">{view.vaults.length}</span>}
          </div>
          <div className="biz-team-section-actions">
            {team.canAdmin && (
              <button
                type="button"
                className="button"
                disabled={busy || !view.here.notesOpen || !view.keyProtected}
                onClick={onCreateSpace}
              >
                <Icon name="plus" size={14} />
                <span>New space</span>
              </button>
            )}
          </div>
        </div>

        {view.vaults.length > 0 ? (
          <div className="biz-team-spaces-grid">
            {view.vaults.map((space) => {
              const summary = spaceSummary(space, notes, teamChanges, openTasks);
              const title = space.name ?? 'Encrypted space';
              const iconName = (space.icon ?? defaultSpaceIcon(space.name)) as IconName;
              const colour = space.colour ?? defaultSpaceColour(space.name ?? space.id);
              const waitingReason = !space.hasKey
                ? !view.keyProtected
                  ? 'Waiting for a system keyring on this PC.'
                  : view.joining
                    ? `Waiting for ${inviter} to open Ironleaf and approve this PC.`
                    : 'Waiting for a team admin’s PC to share this space’s key.'
                : '';

              return (
                <article key={space.id} className="biz-team-space-card">
                  <div className="biz-team-space-top">
                    <span className="biz-team-space-badge" data-space-colour={colour} aria-hidden="true">
                      <Icon name={iconName} size={18} />
                    </span>
                    <div className="biz-team-space-title-wrap">
                      <h3 className="biz-team-space-name">{title}</h3>
                      <div className="biz-team-space-counts">
                        <span>
                          {space.here
                            ? summary.noteCount === 0
                              ? 'No notes yet'
                              : plural(summary.noteCount, 'note')
                            : space.hasKey
                              ? 'Ready to add'
                              : 'Waiting for access'}
                        </span>
                        {space.here && summary.openTaskCount > 0 && (
                          <span className="biz-team-space-pill">{plural(summary.openTaskCount, 'open task')}</span>
                        )}
                        {space.here && summary.lateTaskCount > 0 && (
                          <span className="biz-team-space-pill is-late">{plural(summary.lateTaskCount, 'late task')}</span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="iconbtn"
                      aria-haspopup="menu"
                      aria-label={`More actions for ${title}`}
                      onClick={(event) => openSpaceMenu(event.currentTarget, space)}
                    >
                      <Icon name="more" size={16} />
                    </button>
                  </div>

                  {waitingReason ? (
                    <div className="biz-team-space-wait">
                      <p>{waitingReason}</p>
                      <button type="button" className="button" onClick={() => onVerifySpace(space)}>
                        Check by hand…
                      </button>
                    </div>
                  ) : space.here ? (
                    <div className="biz-team-space-notes">
                      {summary.latestNotes.length > 0 ? (
                        <ul className="biz-team-space-note-list" aria-label={`Latest notes in ${title}`}>
                          {summary.latestNotes.map((note) => (
                            <li key={note.path} className="biz-team-space-note-row">
                              <button
                                type="button"
                                className="biz-team-space-note-btn"
                                onClick={() => void A.openPath(note.path)}
                                onContextMenu={(event) => {
                                  event.preventDefault();
                                  openNoteRowMenu(event.currentTarget, note.path);
                                }}
                              >
                                <span className="biz-team-space-note-title">{note.title}</span>
                                <span className="biz-team-space-note-meta">
                                  {note.who && <span>{note.who}</span>}
                                  {note.mtime > 0 && <span>{relativeWhen(note.mtime)}</span>}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <div className="biz-team-space-empty">
                          <p>No notes in {title} yet.</p>
                          {space.folder && (
                            <button type="button" className="text-button" onClick={() => void A.newNote(space.folder)}>
                              New note
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="biz-team-space-empty">
                      <p>Add this space to your library to read and edit its notes on this PC.</p>
                    </div>
                  )}

                  <div className="biz-team-space-foot">
                    <ul className="biz-team-faces-row" aria-label={`People in ${title}`}>
                      {visibleMembers.map((member) => {
                        const label = personLabel(member);
                        return (
                          <li key={member.accountId}>
                            <PersonAvatar
                              name={member.name}
                              email={member.email}
                              accountId={member.accountId}
                              members={view.members}
                              size="sm"
                              online={onlineIds.has(member.accountId)}
                              decorative={false}
                            />
                            <span className="sr-only">{label}</span>
                          </li>
                        );
                      })}
                      {overflowMembers > 0 && (
                        <li className="biz-team-avatar-more" title={`${plural(overflowMembers, 'more person', 'more people')}`}>
                          +{overflowMembers}
                        </li>
                      )}
                    </ul>

                    <div className="biz-team-space-action">
                      {space.folder ? (
                        <button type="button" className="button" onClick={() => A.openPlace('notes', space.folder)}>
                          Open
                        </button>
                      ) : space.here ? (
                        <button type="button" className="button" onClick={() => A.openPlace('notes')}>
                          Open
                        </button>
                      ) : space.hasKey ? (
                        <button
                          type="button"
                          className="button primary"
                          disabled={busy || !view.here.notesOpen}
                          onClick={() => onJoinSpace(space.id)}
                        >
                          Add to library
                        </button>
                      ) : null}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="biz-team-empty-card">
            <span className="biz-team-empty-icon" aria-hidden="true">
              <Icon name="folderPlus" size={20} />
            </span>
            <div className="biz-team-empty-copy">
              <h3>No shared spaces yet</h3>
              <p>
                {team.canAdmin
                  ? 'Create a space for each part of your business, like Front counter, Workshop or Handbook.'
                  : 'Ask an owner or admin to create a shared space so you can start working together.'}
              </p>
            </div>
            {team.canAdmin && (
              <button
                type="button"
                className="button primary"
                disabled={busy || !view.here.notesOpen || !view.keyProtected}
                onClick={onCreateSpace}
              >
                Create a space
              </button>
            )}
          </div>
        )}
      </section>

      {/* ── 2. WHO HAS WHAT ───────────────────────────────────────────────────────────────────── */}
      <section className="biz-team-section" id="team-sec-board" aria-labelledby="team-board-heading">
        <div className="biz-team-section-head">
          <div className="biz-team-section-title">
            <span className={`biz-team-section-dot${lateTotal > 0 ? ' is-late' : ' is-due'}`} aria-hidden="true" />
            <h2 id="team-board-heading">Who has what</h2>
            {visibleTasks.length > 0 && <span className="biz-team-section-count">{visibleTasks.length}</span>}
          </div>

          <div className="biz-team-section-actions">
            {view.vaults.filter((v) => v.here).length > 1 && (
              <div className="biz-team-filter-pills" role="group" aria-label="Filter tasks by space">
                <button
                  type="button"
                  className={`biz-team-filter-pill${spaceFilter === 'all' ? ' is-on' : ''}`}
                  aria-pressed={spaceFilter === 'all'}
                  onClick={() => setSpaceFilter('all')}
                >
                  All spaces
                </button>
                {view.vaults.filter((v) => v.here).map((space) => (
                  <button
                    key={space.id}
                    type="button"
                    className={`biz-team-filter-pill${spaceFilter === space.id ? ' is-on' : ''}`}
                    aria-pressed={spaceFilter === space.id}
                    onClick={() => setSpaceFilter(space.id)}
                  >
                    {space.name ?? 'Space'}
                  </button>
                ))}
              </div>
            )}
            <button type="button" className="button" onClick={() => onAssignTask()}>
              <Icon name="plus" size={14} />
              <span>Give a task</span>
            </button>
          </div>
        </div>

        <div className="biz-team-board" role="region" aria-label="Team tasks by person">
          {personColumns.map((col) => {
            const isDropTarget = dropColKey === col.key;
            const roleWord = col.member ? ROLE_INFO[col.member.role].label : 'Open';
            return (
              <section
                key={col.key}
                className={`biz-team-board-col${isDropTarget ? ' is-drop-target' : ''}`}
                aria-label={`${col.label}: ${plural(col.tasks.length, 'open task')}`}
                onDragOver={(event) => {
                  if (!draggingKey) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                  if (dropColKey !== col.key) setDropColKey(col.key);
                }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null) && dropColKey === col.key) {
                    setDropColKey(null);
                  }
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  handleDropOnColumn(col.key, col.member);
                }}
              >
                <header className="biz-team-board-col-head">
                  {col.member ? (
                    <button
                      type="button"
                      className="biz-team-board-person"
                      onClick={() => onSelectPerson(col.member!.accountId)}
                    >
                      <PersonAvatar
                        name={col.member.name}
                        email={col.member.email}
                        accountId={col.member.accountId}
                        members={view.members}
                        size="sm"
                        online={onlineIds.has(col.member.accountId)}
                      />
                      <span className="biz-team-board-person-copy">
                        <strong>
                          {col.label}
                          {col.member.me && <span className="biz-team-you-tag">you</span>}
                        </strong>
                        <span>{roleWord}</span>
                      </span>
                    </button>
                  ) : (
                    <div className="biz-team-board-person is-static">
                      <span className="biz-team-unassigned-mark" aria-hidden="true">
                        <Icon name="task" size={15} />
                      </span>
                      <span className="biz-team-board-person-copy">
                        <strong>Unassigned</strong>
                        <span>Needs an owner</span>
                      </span>
                    </div>
                  )}

                  <div className="biz-team-board-col-right">
                    {col.lateCount > 0 && (
                      <span className="biz-team-col-late" title={plural(col.lateCount, 'late task')}>
                        {col.lateCount} late
                      </span>
                    )}
                    <span className="biz-team-col-count" aria-label={plural(col.tasks.length, 'task')}>
                      {col.tasks.length}
                    </span>
                    {col.member && firstMounted?.folder && (
                      <button
                        type="button"
                        className="iconbtn biz-team-col-add"
                        aria-label={`Give a task to ${col.label}`}
                        title={`Give a task to ${col.label}`}
                        onClick={() => onAssignTask({ assigneeId: col.member!.accountId })}
                      >
                        <Icon name="plus" size={14} />
                      </button>
                    )}
                  </div>
                </header>

                {col.tasks.length > 0 ? (
                  <>
                  <ul className="biz-team-board-list">
                    {(expandedCols.has(col.key) ? col.tasks : col.tasks.slice(0, 5)).map((item) => {
                      const isDone = ticked.get(item.task.key) ?? item.task.done;
                      const words = cleanTaskWords(doneWords(item.task.words), item.assignee);
                      const due = item.task.due ? dueLabel(item.task.due, todayIso) : null;
                      const isDragging = draggingKey === item.task.key;

                      return (
                        <li
                          key={item.task.key}
                          draggable={!isDone}
                          className={`biz-team-board-card${isDone ? ' is-done' : ''}${item.late && !isDone ? ' is-late' : ''}${isDragging ? ' is-dragging' : ''}`}
                          onDragStart={(event) => {
                            setDraggingKey(item.task.key);
                            event.dataTransfer.effectAllowed = 'move';
                            event.dataTransfer.setData('text/plain', words);
                          }}
                          onDragEnd={() => {
                            setDraggingKey(null);
                            setDropColKey(null);
                          }}
                        >
                          <input
                            type="checkbox"
                            className="biz-team-task-check"
                            checked={isDone}
                            aria-label={`Mark “${words}” as ${isDone ? 'not done' : 'done'}`}
                            onChange={() => onToggleTask(item.task)}
                          />
                          <button
                            type="button"
                            className="biz-team-board-card-body"
                            onClick={() => A.openAtLine(item.task.path, item.task.line)}
                          >
                            <span className="biz-team-board-card-words">{words}</span>
                            <span className="biz-team-board-card-meta">
                              <span>{item.spaceName}</span>
                              <span>{item.task.title}</span>
                              {due && (
                                <span className={`biz-team-due-tag is-${due.tone}`}>{due.text}</span>
                              )}
                            </span>
                          </button>
                          <button
                            type="button"
                            className="iconbtn biz-team-board-card-more"
                            aria-haspopup="menu"
                            aria-label={`Actions for “${words}”`}
                            title="Move to another person or open"
                            onClick={(event) => openTaskMenu(event.currentTarget, item)}
                          >
                            <Icon name="more" size={14} />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  {col.tasks.length > 5 && (
                    <button
                      type="button"
                      className="biz-team-more-btn"
                      onClick={() =>
                        setExpandedCols((prev) => {
                          const next = new Set(prev);
                          if (next.has(col.key)) next.delete(col.key);
                          else next.add(col.key);
                          return next;
                        })
                      }
                    >
                      <span>{expandedCols.has(col.key) ? 'Show fewer' : `Show all ${col.tasks.length}`}</span>
                      <Icon name={expandedCols.has(col.key) ? 'chevronUp' : 'chevronDown'} size={13} />
                    </button>
                  )}
                  </>
                ) : (
                  <div className="biz-team-board-empty">
                    <p>Nothing assigned right now.</p>
                    {col.member && firstMounted?.folder && (
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => onAssignTask({ assigneeId: col.member!.accountId })}
                      >
                        Give {col.member.me ? 'yourself' : col.label} a task
                      </button>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </section>

      {/* ── 3. THIS WEEK + LATELY ─────────────────────────────────────────────────────────────── */}
      <div className="biz-team-lower-grid">
        <section className="biz-team-card-panel" id="team-sec-week" aria-labelledby="team-week-heading">
          <div className="biz-team-section-head">
            <div className="biz-team-section-title">
              <span className="biz-team-section-dot is-meet" aria-hidden="true" />
              <h2 id="team-week-heading">This week</h2>
              {weekDays.reduce((sum, d) => sum + d.tasks.length, 0) > 0 && (
                <span className="biz-team-section-count">
                  {weekDays.reduce((sum, d) => sum + d.tasks.length, 0)}
                </span>
              )}
            </div>
            {lateTotal > 0 && (
              <span className="biz-team-week-late-note">{plural(lateTotal, 'late task')} before today</span>
            )}
          </div>

          <ol className="biz-team-week-list">
            {weekDays.map((day) => (
              <li key={day.iso} className={`biz-team-week-day${day.isToday ? ' is-today' : ''}${day.tasks.length === 0 ? ' is-clear' : ''}`}>
                <div className="biz-team-week-date">
                  <span className="biz-team-week-wd">{day.weekday}</span>
                  <span className="biz-team-week-num">{day.dayNum}</span>
                </div>
                <div className="biz-team-week-body">
                  <div className="biz-team-week-day-head">
                    <span className="biz-team-week-day-label">{day.heading}</span>
                    {day.tasks.length === 0 && <span className="biz-team-week-quiet">Nothing due</span>}
                  </div>
                  {day.tasks.length > 0 && (
                    <ul className="biz-team-week-tasks">
                      {day.tasks.map((item) => {
                        const isDone = ticked.get(item.task.key) ?? item.task.done;
                        const words = cleanTaskWords(doneWords(item.task.words), item.assignee);
                        return (
                          <li key={item.task.key} className={`biz-team-week-task${isDone ? ' is-done' : ''}`}>
                            <input
                              type="checkbox"
                              className="biz-team-task-check"
                              checked={isDone}
                              aria-label={`Mark “${words}” as ${isDone ? 'not done' : 'done'}`}
                              onChange={() => onToggleTask(item.task)}
                            />
                            <button
                              type="button"
                              className="biz-team-week-task-btn"
                              onClick={() => A.openAtLine(item.task.path, item.task.line)}
                            >
                              <span className="biz-team-week-task-words">{words}</span>
                              <span className="biz-team-week-task-space">{item.spaceName}</span>
                            </button>
                            {item.assignee && (
                              <button
                                type="button"
                                className="biz-team-week-who"
                                title={personLabel(item.assignee)}
                                aria-label={`Assigned to ${personLabel(item.assignee)}`}
                                onClick={() => onSelectPerson(item.assignee!.accountId)}
                              >
                                <PersonAvatar
                                  name={item.assignee.name}
                                  email={item.assignee.email}
                                  accountId={item.assignee.accountId}
                                  members={view.members}
                                  size="xs"
                                />
                              </button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="biz-team-card-panel" id="team-sec-lately" aria-labelledby="team-lately-heading">
          <div className="biz-team-section-head">
            <div className="biz-team-section-title">
              <span className="biz-team-section-dot is-note" aria-hidden="true" />
              <h2 id="team-lately-heading">Lately</h2>
            </div>
          </div>

          {timelineDays.length > 0 ? (
            <div className="biz-team-timeline">
              {timelineDays.map((group) => (
                <div key={group.dayIso} className="biz-team-timeline-group">
                  <h3 className="biz-team-timeline-day">{group.heading}</h3>
                  <ol className="biz-team-timeline-list">
                    {group.items.map((item) => {
                      const exactTime = item.at
                        ? new Date(item.at).toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' })
                        : '';
                      const clock = item.at ? shortClock(item.at) : '';
                      const matchedMember = item.who
                        ? view.members.find((m) => personLabel(m).toLowerCase() === item.who.toLowerCase())
                        : undefined;
                      return (
                        <li key={item.key} className={`biz-team-timeline-row${item.unread ? ' is-unread' : ''}`}>
                          <div className="biz-team-timeline-avatar">
                            {item.who ? (
                              <PersonAvatar
                                name={matchedMember?.name ?? item.who}
                                email={matchedMember?.email}
                                accountId={matchedMember?.accountId}
                                members={view.members}
                                size="xs"
                              />
                            ) : (
                              <span className="biz-team-timeline-icon" aria-hidden="true">
                                <Icon name="doc" size={13} />
                              </span>
                            )}
                          </div>
                          <div className="biz-team-timeline-main">
                            {item.deleted ? (
                              <span className="biz-team-lately-deleted">
                                {item.title} <span className="biz-team-muted">Deleted</span>
                              </span>
                            ) : (
                              <button
                                type="button"
                                className="biz-team-lately-note"
                                onClick={() => void A.openPath(item.path)}
                                onContextMenu={(event) => {
                                  event.preventDefault();
                                  openNoteRowMenu(event.currentTarget, item.path);
                                }}
                              >
                                <span>{item.title}</span>
                                {item.unread && (
                                  <span className="biz-team-unread-tag">
                                    <span className="biz-team-unread-dot" aria-hidden="true" />
                                    Unread
                                  </span>
                                )}
                              </button>
                            )}
                            <span className="biz-team-lately-meta">
                              {item.who && <span>{item.who}</span>}
                              <span>{item.spaceName}</span>
                            </span>
                          </div>
                          <time className="biz-team-timeline-time" title={exactTime}>
                            {clock}
                          </time>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              ))}
              {totalLatelyCount > 7 && (
                <button
                  type="button"
                  className="biz-team-more-btn"
                  onClick={() => setShowAllLately((v) => !v)}
                >
                  <span>{showAllLately ? 'Show fewer' : `Show all ${totalLatelyCount}`}</span>
                  <Icon name={showAllLately ? 'chevronUp' : 'chevronDown'} size={13} />
                </button>
              )}
            </div>
          ) : (
            <div className="biz-team-empty-inline">
              <p>Changes to notes in your team’s spaces will appear here by day.</p>
              {firstMounted?.folder ? (
                <button type="button" className="button" onClick={() => A.openPlace('notes', firstMounted.folder)}>
                  Open {firstMounted.name ?? 'space'}
                </button>
              ) : team.canAdmin ? (
                <button type="button" className="button" disabled={busy || !view.here.notesOpen || !view.keyProtected} onClick={onCreateSpace}>
                  Create a space
                </button>
              ) : null}
            </div>
          )}

          {view.notes.length > 0 && (
            <ul className="biz-team-notices" aria-label="Team sync updates">
              {view.notes.map((note, idx) => (
                <li key={idx}>{note}</li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
