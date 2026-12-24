// What has come in: reminders due, an assistant waiting on an answer, a recording written up. A short slip hung from the
// band, newest first in each group; pressing one opens what it is about.

import type { MouseEvent } from 'react';
import type { UnifiedNotification } from '../../../shared/notifications';
import { snoozeTimes } from '../../../shared/reminders';
import { Btn, None, Slip, Tick } from './kit/parts';
import { openEntity } from '../state/entityNav';
import * as A from '../state/actions';
import { openModal } from '../state/modals';
import { clearNotifications, markNotificationRead, refreshNotifications, useNotifications } from '../state/notifications';
import { openMenu } from '../components/Menu';
import { showError, toast, useApp } from '../state/store';
import { noticeWhen } from '../lib/noticeWhen';
import { factWords } from './words';

function openNotice(n: UnifiedNotification): void {
  if (n.sessionId) void window.nv.notices.open(n.id).catch(showError);
  else if (n.kind === 'late-tasks') A.openTasks();
  else if (n.kind === 'tidy') A.openTidy();
  else if (n.kind === 'names' && !n.note) openModal({ kind: 'names' });
  else if (n.category === 'team-channel' || n.channelId) A.openTeam(n.channelId ? `channels:${n.channelId}` : 'channels');
  else if (n.ref) openEntity(n.ref);
  else if (n.note) A.openAtLine(n.note, n.line ?? 0);
  void markNotificationRead(n.id);
}

export function Notices({ onClose }: { onClose(): void }) {
  const { groups, items, unread } = useNotifications();
  const canEdit = useApp((s) => s.canEdit);
  const again = () => void refreshNotifications();
  const tick = (n: UnifiedNotification) =>
    void window.nv.reminders.done(n.reminder!).then((words) => {
      // One that comes round again has moved on to its next time, so there is nothing to put back.
      toast(words, words.startsWith('Done. Next') ? undefined : { label: 'Undo', run: () => void window.nv.reminders.untick(n.reminder!).then(again, showError) });
      again();
    }, showError);
  /** Said again later. The time is worked out as it is chosen, not when the list was opened. */
  const later = (e: MouseEvent<HTMLElement>, n: UnifiedNotification) =>
    openMenu(
      e.currentTarget,
      snoozeTimes(Date.now()).map((t, i) => ({
        label: /^\d/.test(t.label) ? `In ${t.label}` : t.label,
        run: () => {
          const until = snoozeTimes(Date.now())[i].at;
          void window.nv.reminders.snooze(n.reminder!, until).then((words) => {
            toast(words, { label: 'Undo', run: () => void window.nv.reminders.unsnooze(n.reminder!, until).then(again, showError) });
            again();
          }, showError);
        },
      })),
    );
  return (
    <Slip name="Notices" onClose={onClose} className="d-notices">
      <div className="d-notices-top">
        <h2 className="d-sub">Notices</h2>
        <span className="d-head-gap" />
        {unread > 0 && <Btn kind="quiet" onClick={() => void markNotificationRead()}>Mark all read</Btn>}
        {items.length > 0 && <Btn kind="quiet" onClick={() => void clearNotifications()}>Clear</Btn>}
      </div>
      <div className="d-notices-list d-scroll">
        {groups.map((g) => (
          <section key={g.urgency} aria-label={g.label}>
            <h3>{g.label}</h3>
            {g.items.map((n) => (
              <div key={n.id} className="d-row" data-read={n.read || undefined}>
                {n.reminder && <Tick on={false} name={`Done: ${n.title}`} onChange={() => tick(n)} />}
                <button type="button" className="d-row-main" onClick={() => { onClose(); openNotice(n); }}>
                  <b>{n.title}</b>
                  {n.body && <p>{factWords(n.body.replace(/^\d{4}-\d{2}-\d{2} (?=\p{L})/u, ''))}</p>}
                </button>
                {n.reminder && canEdit && <Btn kind="quiet" aria-haspopup="menu" aria-label={`Remind me later: ${n.title}`} onClick={(e) => later(e, n)}>Later</Btn>}
                <span className="d-aside">{noticeWhen(n.at)}</span>
              </div>
            ))}
          </section>
        ))}
        {!items.length && <None title="Nothing waiting">Reminders, answers and finished recordings turn up here.</None>}
      </div>
    </Slip>
  );
}
