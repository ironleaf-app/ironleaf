// The bell in the foot beside the account chip: shows unified standalone & cloud notifications
// grouped by urgency (overdue & due-today tasks, upcoming ATO/super client deadlines, open @mentions
// in note comments, pending phone meeting write-ups, unread Team channels & cloud notifications,
// plus due reminders and host notices). Clicking any item jumps straight to it via openEntity.

import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import type { NoticesView, TaskNotice } from '../../../shared/notices';
import type { UnifiedNotification } from '../../../shared/notifications';
import { bellPanelPlace } from '../../../shared/bell-place';
import { Icon, type IconName } from '../components/Icon';
import { EmptyState } from '../components/EmptyState';
import { snoozeTimes } from '../../../shared/reminders';
import * as A from '../state/actions';
import { openEntity } from '../state/entityNav';
import { useWorkspace } from '../state/layout';
import { openModal, useModal } from '../state/modals';
import {
  clearNotifications,
  markNotificationRead,
  refreshNotifications,
  useNotifications,
} from '../state/notifications';
import { showError, toast, useApp } from '../state/store';

let view: NoticesView = { items: [], unread: 0 };
// A failed load keeps the last-known list and says so (9.2 uplift F100), never "Nothing waiting".
let failed = false;
let snap: NoticesView & { failed: boolean } = { ...view, failed: false };
const listeners = new Set<() => void>();
let started = false;
const tell = () => {
  snap = { ...view, failed };
  for (const fn of listeners) fn();
};
const set = (next: NoticesView | null | undefined) => {
  if (!next || !Array.isArray(next.items)) {
    if (!failed) {
      failed = true;
      tell();
    }
    return;
  }
  view = next;
  failed = false;
  tell();
};
const fail = () => {
  failed = true;
  tell();
};
const refresh = () => {
  void window.nv.notices.list().then(set, fail);
  refreshNotifications();
};
function subscribe(fn: () => void) {
  if (!started) {
    started = true;
    refresh();
    window.nv.on.noticesChanged(set);
    window.addEventListener('focus', refresh);
  }
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
/** Today's the former host app rows read the bell's own store (9 Nov 2026, t53-today-needs-you: one list, so
 *  Today and the bell agree), and read it fresh when Today opens. */
export function useNotices() {
  return useSyncExternalStore(subscribe, () => snap);
}
export const refreshNotices = () => refresh();

const ICONS: Record<string, IconName> = {
  'overdue-task': 'warning',
  'due-today-task': 'task',
  'client-deadline': 'calendar',
  'comment-mention': 'chat',
  'phone-writeup': 'mic',
  'team-channel': 'hash',
  'team-cloud': 'people',
  'team-task': 'check',
  'team-mention': 'people',
  finance: 'wallet',
  documents: 'idcard',
  reminder: 'clock',
  tidy: 'sparkle',
  names: 'pencil',
  done: 'check',
  failed: 'warning',
  approval: 'lock',
  'automation-approval': 'lock',
  question: 'help',
  plan: 'list',
  automation: 'bolt',
  'automation-result': 'bolt',
};

const tone = (item: { kind?: string; category?: string; urgency?: string }) => {
  const k = item.kind ?? item.category ?? '';
  if (item.urgency === 'urgent' || k === 'failed' || k === 'overdue-task') return 'failed';
  if (k === 'reminder' || k === 'finance' || k === 'documents' || k === 'due-today-task' || k === 'client-deadline') return 'reminder';
  if (['approval', 'automation-approval', 'question', 'plan', 'tidy', 'names', 'phone-writeup'].includes(k)) return 'waiting';
  return 'done';
};

/** "just now", "12 min ago", "3 h ago", else "19 Oct, 9:40 am". */
export function noticeWhen(at: number, now = Date.now()): string {
  const ago = now - at;
  if (ago < 60_000) return 'just now';
  if (ago < 3_600_000) return `${Math.floor(ago / 60_000)} min ago`;
  if (ago < 6 * 3_600_000) return `${Math.floor(ago / 3_600_000)} h ago`;
  const d = new Date(at);
  return `${d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }).replace(/\s?([ap])\.?m\.?$/i, ' $1m').toLowerCase()}`;
}

export function NoticeBell() {
  const legacy = useSyncExternalStore(subscribe, () => snap);
  const unified = useNotifications();
  const canEdit = useApp((s) => s.canEdit);
  const modal = useModal();
  const ws = useWorkspace();
  const [place, setPlace] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  // Auto-dismiss Notices whenever a modal/palette opens or the user navigates to another tab/group.
  useEffect(() => {
    if (modal) setPlace(null);
  }, [modal]);
  const activeKey = `${ws.activeGroup}:${ws.root.kind === 'group' ? ws.root.active : ''}`;
  useEffect(() => {
    setPlace(null);
  }, [activeKey]);
  useEffect(() => {
    if (!place) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent) {
        if (e.key === 'Escape') { e.stopPropagation(); setPlace(null); button.current?.focus(); }
        return;
      }
      if (!panel.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) setPlace(null);
    };
    window.addEventListener('keydown', close, true);
    document.addEventListener('pointerdown', close, true);
    return () => { window.removeEventListener('keydown', close, true); document.removeEventListener('pointerdown', close, true); };
  }, [place]);
  const toggle = () => {
    if (place) return setPlace(null);
    const r = button.current?.getBoundingClientRect();
    if (!r) return;
    refresh();
    const at = bellPanelPlace(r, { width: window.innerWidth, height: window.innerHeight });
    // 3.2: above the foot bell the panel rises from the bell itself: its right edge, not its left, stands
    // near the bell, so it never lies across the side bar's edge. (The panel is 360 wide, styles.css.)
    if (at.bottom !== undefined) at.left = Math.max(8, Math.min(at.left, r.right - 360));
    setPlace(at);
  };

  // Legacy notice click handler (preserved for host conversations, tidy, names, and reminders).
  const openLegacy = (item: TaskNotice) => {
    setPlace(null);
    if (item.sessionId) void window.nv.notices.open(item.id).finally(refresh);
    else if (item.kind === 'tidy') {
      A.openTidy();
      void window.nv.notices.read(item.id).then(set, () => toast('Couldn’t mark it read.'));
    } else if (item.kind === 'names' && !item.note) {
      openModal({ kind: 'names' });
      void window.nv.notices.read(item.id).then(set, () => toast('Couldn’t mark it read.'));
    } else {
      if (item.note) A.openAtLine(item.note, item.line ?? 0);
      void window.nv.notices.read(item.id).then(set, () => toast('Couldn’t mark it read.'));
    }
  };

  const openUnified = (item: UnifiedNotification, event: MouseEvent<HTMLButtonElement>) => {
    setPlace(null);
    if (item.sessionId || item.kind === 'tidy' || (item.kind === 'names' && !item.note)) {
      openLegacy({
        id: item.id,
        at: item.at,
        kind: item.kind ?? 'done',
        title: item.title,
        body: item.body,
        sessionId: item.sessionId ?? '',
        read: item.read,
        note: item.note,
        line: item.line,
        reminder: item.reminder,
        due: item.due,
      });
      void markNotificationRead(item.id);
      return;
    }
    if (item.category === 'team-channel' || (item.category === 'team-cloud' && item.channelId)) {
      A.openTeam(item.channelId ? `channels:${item.channelId}` : 'channels', A.whereOf(event));
      void markNotificationRead(item.id);
      return;
    }
    if (item.ref) {
      openEntity(item.ref, { event });
    } else if (item.note) {
      A.openAtLine(item.note, item.line ?? 0);
    }
    void markNotificationRead(item.id);
  };

  // A reminder ticked or snoozed from its notice (its notices are read once it is).
  const done = (item: Pick<UnifiedNotification, 'reminder'>) =>
    item.reminder &&
    void window.nv.reminders.done(item.reminder).then((words) => {
      toast(words);
      refresh();
    }, showError);
  const snooze = (item: Pick<UnifiedNotification, 'reminder'>, until: number) =>
    item.reminder &&
    void window.nv.reminders.snooze(item.reminder, until).then((words) => {
      toast(words);
      refresh();
    }, showError);

  const hasUnifiedApi = !!window.nv?.notifications;
  const groups = hasUnifiedApi ? unified.groups : [];
  const totalItems = hasUnifiedApi ? unified.items.length : legacy.items.length;
  const unreadCount = hasUnifiedApi ? unified.unread : legacy.unread;
  const loadFailed = hasUnifiedApi ? unified.failed && legacy.failed : legacy.failed;

  const markAllRead = () => {
    if (hasUnifiedApi) void markNotificationRead();
    void window.nv.notices.read().then(set);
  };
  const clearAll = () => {
    if (hasUnifiedApi) void clearNotifications();
    void window.nv.notices.clear().then(set);
  };

  const state = { unread: unreadCount };
  const label = state.unread ? `Notices, ${state.unread} new` : 'Notices';
  return (
    <>
      <button ref={button} type="button" className="places-bell" title={label} aria-label={label} aria-haspopup="dialog" aria-expanded={!!place} onClick={toggle}>
        <Icon name="bell" size={17} />
        {state.unread > 0 && <span className="places-bell-count" aria-hidden="true">{state.unread > 9 ? '9+' : state.unread}</span>}
      </button>
      {place &&
        createPortal(
          <div ref={panel} className="notices" role="dialog" aria-label="Notices" style={place.top !== undefined ? { left: place.left, top: place.top } : { left: place.left, bottom: place.bottom }}>
            <div className="notices-head">
              <span className="notices-title">Notices</span>
              {unreadCount > 0 && <button type="button" className="notices-link" onClick={markAllRead}>Mark all read</button>}
              {totalItems > 0 && <button type="button" className="notices-link" onClick={clearAll}>Clear</button>}
            </div>
            {hasUnifiedApi && groups.length > 0 ? (
              <div className="notices-list">
                {groups.map((group) => (
                  <section key={group.urgency} className="notices-group" aria-label={group.label}>
                    <div className="notices-group-head">
                      <span>{group.label}</span>
                      <span>{group.items.length}</span>
                    </div>
                    <ul className="notices-list">
                      {group.items.map((item) => (
                        <li key={item.id} className={item.reminder && !item.read ? 'has-actions' : undefined}>
                          <button
                            type="button"
                            className={`notice is-${tone(item)}${item.read ? ' is-read' : ''}`}
                            onClick={(event) => openUnified(item, event)}
                          >
                            <span className="notice-icon">
                              <Icon name={ICONS[item.kind ?? item.category] ?? ICONS[item.category] ?? 'bell'} size={14} />
                            </span>
                            <span className="notice-text">
                              <span className="notice-title">
                                {item.title}
                                {item.badge && <span className={`notices-badge is-${item.urgency}`}>{item.badge}</span>}
                              </span>
                              {item.body && <span className="notice-body">{item.body}</span>}
                              <span className="notice-when">
                                {noticeWhen(item.at)}
                                {item.sessionId ? '' : item.category === 'team-channel' ? ' · Open channel' : item.ref || item.note ? ' · Open' : ''}
                              </span>
                            </span>
                            {!item.read && <span className="notice-dot" aria-label="New" />}
                          </button>
                          {!item.read && !item.reminder && !item.sessionId && (
                            <div className="notice-actions">
                              <button type="button" className="notice-action" onClick={() => void markNotificationRead(item.id)}>
                                Mark read
                              </button>
                            </div>
                          )}
                          {item.note && item.sessionId && (
                            <div className="notice-actions">
                              <button type="button" className="notice-action" onClick={() => { setPlace(null); A.openAtLine(item.note!, item.line ?? 0); }}>
                                Open the note
                              </button>
                            </div>
                          )}
                          {item.reminder && !item.read && (
                            <div className="notice-actions">
                              <button type="button" className="notice-action" disabled={!canEdit} onClick={() => done(item)}>
                                <Icon name="check" size={13} /> Done
                              </button>
                              <span className="notice-actions-label">Snooze</span>
                              {snoozeTimes(Date.now()).map((t, i) => (
                                <button key={t.label} type="button" className="notice-action" disabled={!canEdit} title={t.label === 'Tomorrow, 9:00 am' ? 'Remind me again tomorrow at 9:00 am' : `Remind me again in ${t.label}`} onClick={() => snooze(item, snoozeTimes(Date.now())[i].at)}>
                                  {t.short}
                                </button>
                              ))}
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            ) : !hasUnifiedApi && legacy.items.length > 0 ? (
              <ul className="notices-list">
                {legacy.items.map((item) => (
                  <li key={item.id} className={item.reminder && !item.read ? 'has-actions' : undefined}>
                    <button type="button" className={`notice is-${tone(item)}${item.read ? ' is-read' : ''}`} onClick={() => openLegacy(item)}>
                      <span className="notice-icon"><Icon name={ICONS[item.kind] ?? 'check'} size={14} /></span>
                      <span className="notice-text">
                        <span className="notice-title">{item.title}</span>
                        <span className="notice-body">{item.body}</span>
                        <span className="notice-when">{noticeWhen(item.at)}{item.sessionId ? '' : item.kind === 'tidy' ? ' · Open the tidy' : item.kind === 'names' && !item.note ? ' · Choose' : item.note ? ' · Open the note' : ''}</span>
                      </span>
                      {!item.read && <span className="notice-dot" aria-label="New" />}
                    </button>
                    {item.note && item.sessionId && (
                      <div className="notice-actions">
                        <button type="button" className="notice-action" onClick={() => { setPlace(null); A.openAtLine(item.note!, item.line ?? 0); }}>
                          Open the note
                        </button>
                      </div>
                    )}
                    {item.reminder && !item.read && (
                      <div className="notice-actions">
                        <button type="button" className="notice-action" disabled={!canEdit} onClick={() => done(item)}>
                          <Icon name="check" size={13} /> Done
                        </button>
                        <span className="notice-actions-label">Snooze</span>
                        {snoozeTimes(Date.now()).map((t, i) => (
                          <button key={t.label} type="button" className="notice-action" disabled={!canEdit} title={t.label === 'Tomorrow, 9:00 am' ? 'Remind me again tomorrow at 9:00 am' : `Remind me again in ${t.label}`} onClick={() => snooze(item, snoozeTimes(Date.now())[i].at)}>
                            {t.short}
                          </button>
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            ) : loadFailed ? (
              <EmptyState size="panel" icon="bell" title="Couldn't open notices" line="What was waiting is still waiting. The list just wouldn't open." action={{ label: 'Try again', run: refresh }} />
            ) : (
              <EmptyState size="panel" icon="bell" title="Nothing waiting" line="Overdue tasks, upcoming client deadlines, mentions, reminders, and team updates show up here." />
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
