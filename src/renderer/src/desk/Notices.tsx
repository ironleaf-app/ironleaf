// What has come in: tasks late or for today, reminders, an assistant waiting on an answer, a recording written up. A slip
// hung from the band, with how many of each kind there are, then each in its group. Pressing one opens what it is about; a
// task or a reminder is ticked or put off where it stands.

import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { countSorts, sortOf, toneOf } from '../../../shared/notice-kinds';
import { taskNoticeId, type UnifiedNotification } from '../../../shared/notifications';
import { snoozeTimes } from '../../../shared/reminders';
import { plural } from '../../../shared/words';
import { Icon, type IconName } from '../components/Icon';
import { openMenu, type MenuItem } from '../components/Menu';
import { noticeWhen } from '../lib/noticeWhen';
import * as A from '../state/actions';
import { openEntity } from '../state/entityNav';
import { useWorkspace } from '../state/layout';
import { openModal } from '../state/modals';
import { clearNotifications, putBackNotifications, readNotifications, refreshNotifications, useNotifications } from '../state/notifications';
import { closeToast, holdToast, showError, toast, useApp } from '../state/store';
import * as W from '../state/workspace';
import { Tally } from './kit/figures';
import { keysFree } from './kit/keys';
import { Btn, Keys, None, Row, Slip, Tick, Tool } from './kit/parts';
import { writtenIn } from './sheets/today/Tasks';
import { jobFacts, jobKey } from './work/JobRows';
import { clock, useJobs, whenWords, type Job } from './work/jobs';
import { factWords, wholeDays } from './words';
import { focusLine } from './lineFocus';

/** A meeting's file has its day in its name; the notice says when it is. */
const plain = (s: string) => wholeDays(factWords(s.replace(/\b\d{4}-\d{2}-\d{2} (?=\p{L})/gu, '')));

/** What it is about, as it is said. */
export const noticeName = (n: Pick<UnifiedNotification, 'title'>) => plain(n.title);

/** Whether it is about a day, which its last words say. */
const dated = (n: UnifiedNotification) => n.category === 'client-deadline' || n.ref?.kind === 'task';
/** What it says, and when: the day it is about if it has one, else when it came. */
export function wordsOf(n: UnifiedNotification): { say: string; when: string } {
  if (n.when) return { say: plain(n.body), when: n.when };
  if (!dated(n)) return { say: plain(n.body), when: n.kind === 'late-tasks' ? '' : noticeWhen(n.at) };
  const parts = n.body.split(' · ');
  const when = parts.pop()!;
  return { say: plain(parts.join(' · ')), when };
}

export function openNotice(n: UnifiedNotification, e?: MouseEvent): void {
  if (n.sessionId) void window.nv.notices.open(n.id).catch(showError);
  else if (n.kind === 'late-tasks') A.openTasks();
  else if (n.kind === 'tidy') A.openTidy();
  else if (n.kind === 'names' && !n.note) openModal({ kind: 'names' });
  else if (n.category === 'team-channel' || n.channelId) A.openTeam(n.channelId ? `channels:${n.channelId}` : 'channels');
  else if (n.ref) openEntity(n.ref, { event: e });
  else if (n.note) A.openAtLine(n.note, n.line ?? 0);
  void readNotifications([n]);
}

/** How many are still to be read, as the top of the window says it, then how many have been: "24, 1 read". */
const howMany = (of: readonly UnifiedNotification[]): string => {
  const fresh = of.filter((n) => !n.read).length;
  return [fresh || '', of.length - fresh ? `${of.length - fresh} read` : ''].filter(Boolean).join(', ');
};
const clear = (of: readonly UnifiedNotification[]) => {
  void clearNotifications(of);
  toast(`${plural(of.length, 'notice')} cleared.`, { label: 'Undo', run: () => void putBackNotifications(of) });
};
const markRead = (of: readonly UnifiedNotification[]) => {
  const fresh = of.filter((n) => !n.read);
  void readNotifications(fresh);
  toast(`${plural(fresh.length, 'notice')} marked read.`, { label: 'Undo', run: () => void putBackNotifications(fresh) });
};
/** A reminder ticked or put off has been dealt with, so its notice goes too. */
const dealt = (n: UnifiedNotification, words: string, undo?: () => Promise<unknown>) => {
  void clearNotifications([n]);
  toast(words, undo && { label: 'Undo', run: () => void undo().then(() => putBackNotifications([n]), showError) });
};
const tick = (n: UnifiedNotification) =>
  // One that comes round again has moved on to its next time, so there is nothing to put back.
  void window.nv.reminders.done(n.reminder!).then((words) => dealt(n, words, words.startsWith('Done. Next') ? undefined : () => window.nv.reminders.untick(n.reminder!)), showError);
/** The time is worked out as it is chosen, not when the list was opened. */
const later = (n: UnifiedNotification): MenuItem[] =>
  snoozeTimes(Date.now()).map((t, i) => ({
    label: /^\d/.test(t.label) ? `In ${t.label}` : t.label,
    icon: 'clock',
    run: () => {
      const until = snoozeTimes(Date.now())[i].at;
      void window.nv.reminders.snooze(n.reminder!, until).then((words) => dealt(n, words, () => window.nv.reminders.unsnooze(n.reminder!, until)), showError);
    },
  }));

/** What was just done, with its Undo, at the foot of the notices in place of the window's own message. */
function Said({ after }: { after(): void }) {
  const t = useApp((s) => s.toast);
  if (!t) return null;
  return (
    <p className="d-notices-said" role="status" onPointerEnter={() => holdToast(true)} onPointerLeave={() => holdToast(false)}>
      <span>{t.words}</span>
      {t.also && <Btn kind="quiet" onClick={() => (closeToast(), t.also!.run())}>{t.also.label}</Btn>}
      {t.action && <Btn kind="quiet" onClick={() => (t.action!.run(), closeToast(), after())}>{t.action.label}</Btn>}
    </p>
  );
}

const STEP: Record<string, number> = { ArrowDown: 1, ArrowUp: -1, Home: -Infinity, End: Infinity };

export function Notices({ onClose }: { onClose(): void }) {
  const { groups, items, failed } = useNotifications();
  const api = useJobs();
  const [asked, setAsked] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const next = useRef<string | null>(null);

  // A task is the same one every list of tasks has. Ticked or given another day, it leaves before its notice does.
  const jobs = new Map((api.jobs ?? []).filter((j) => j.t.due).map((j) => [taskNoticeId(j.t), j]));
  const met = useRef(new Set<string>());
  for (const id of jobs.keys()) met.current.add(id);
  const left = items.filter((n) => jobs.has(n.id) || !met.current.has(n.id) || !api.jobs);

  const sorts = countSorts(left);
  const only = sorts.some((s) => s.id === asked) ? asked : '';
  // The tasks of a group stand among its other notices, but in the order of their own days and times.
  const when = (n: UnifiedNotification) => `${n.read} ${jobs.get(n.id)?.t.due} ${jobs.get(n.id)?.t.time ?? 'after'}`;
  const inOrder = (of: UnifiedNotification[]) => {
    const tasks = of.filter((n) => jobs.has(n.id)).sort((a, b) => when(a).localeCompare(when(b)));
    return of.map((n) => (jobs.has(n.id) ? tasks.shift()! : n));
  };
  const shown = groups.map((g) => ({ ...g, items: inOrder(g.items.filter((n) => left.includes(n) && (!only || sortOf(n).id === only))) })).filter((g) => g.items.length);
  const all = shown.flatMap((g) => g.items);
  const unread = all.filter((n) => !n.read);

  const toList = () => box.current?.focus({ preventScroll: true });
  useEffect(toList, []);
  // After one goes, the one below it has the keys.
  useEffect(() => {
    if (!keysFree(box.current) || (!next.current && document.activeElement !== document.body)) return;
    const row = box.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(next.current ?? '')}"] .d-row-main`);
    next.current = null;
    (row ?? box.current)?.focus();
  }, [all.length]);
  // Anything opened from here, a person or a day as well, is what they want to see now.
  const { id, type, path } = W.activeTab(useWorkspace());
  const here = `${id} ${type} ${path ?? ''}`;
  const from = useRef(here);
  useEffect(() => {
    if (from.current !== here) onClose();
  }, [here]);

  const press = (n: UnifiedNotification, e?: MouseEvent) => (onClose(), openNotice(n, e));
  const take = (n: UnifiedNotification, act: () => void) => {
    const at = all.indexOf(n);
    next.current = (all[at + 1] ?? all[at - 1])?.id ?? '-';
    act();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    // The line answers from here as it does from any page.
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') return e.preventDefault(), onClose(), void setTimeout(() => focusLine(undefined, true));
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const rows = [...box.current!.querySelectorAll<HTMLElement>('.d-row')];
    const at = rows.findIndex((r) => r.contains(document.activeElement));
    const step = STEP[e.key];
    const n = all[at];
    const job = n && jobs.get(n.id);
    if (step) {
      const to = rows[Math.max(0, Math.min(rows.length - 1, at + step))];
      to?.querySelector<HTMLElement>('.d-row-main')?.focus();
      to?.scrollIntoView({ block: 'nearest' });
    } else if (n && e.key === 'Delete') take(n, () => clear([n]));
    else if (n?.reminder && api.canEdit && e.key.toLowerCase() === 'x') take(n, () => tick(n));
    else {
      const did = job && jobKey(e, job, api, () => undefined);
      if (did && did !== 'day') take(n, () => undefined);
      return;
    }
    e.preventDefault();
  };

  const menu = (n: UnifiedNotification, job?: Job): MenuItem[] => [
    { label: 'Open', hint: 'Enter', icon: 'forward', run: () => press(n) },
    ...(n.note ? [{ label: 'Open beside', icon: 'splitRight' as const, run: () => (onClose(), A.openAtLine(n.note!, n.line ?? 0, 'beside'), void readNotifications([n])) }] : []),
    ...(job && !job.t.reminder ? [{ heading: 'Due' }, ...api.days([job.t])] : []),
    ...(n.reminder && api.canEdit ? [{ heading: 'Remind me again' }, ...later(n)] : []),
    { separator: true },
    ...(n.read ? [] : [{ label: 'Mark read', icon: 'check' as const, run: () => markRead([n]) }]),
    { label: 'Clear', hint: 'Delete', icon: 'close', run: () => take(n, () => clear([n])) },
  ];
  const row = (n: UnifiedNotification) => {
    const job = jobs.get(n.id);
    const tone = toneOf(n);
    const said = wordsOf(n);
    const done = !!job && (api.ticked.get(job.t.key) ?? job.t.done);
    const facts = job && jobFacts(job, writtenIn(job, api.today));
    const due = job && (tone === 'late' ? whenWords(job, api.today) : job.t.time ? clock(job.t.time) : 'Any time');
    return (
      <Row
        key={n.id}
        name={plain(n.title)}
        say={!job && said.say}
        facts={facts?.length ? facts : undefined}
        done={done}
        late={tone === 'late' && (dated(n) || !!n.when)}
        tick={
          job ? <Tick on={done} name={`${done ? 'Not done' : 'Done'}: ${n.title}`} disabled={!api.canEdit} onChange={(on) => take(n, () => api.tick(job.t, on))} />
          : n.reminder ? <Tick on={false} name={`Done: ${n.title}`} disabled={!api.canEdit} onChange={() => take(n, () => tick(n))} />
          : <span className="d-notices-draw" data-tone={tone}><Icon name={sortOf(n).icon as IconName} size={18} /></span>
        }
        aside={
          <span className="d-notices-when">
            {n.reminder && api.canEdit && <Btn kind="quiet" aria-haspopup="menu" aria-label={`Remind me later: ${n.title}`} onClick={(e) => openMenu(e.currentTarget, later(n))}>Later</Btn>}
            {job && !job.t.reminder ? <button type="button" className="g-press" data-tone={tone} title="Change when" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, api.days([job.t]))}>{due}</button> : due || said.when}
          </span>
        }
        onOpen={(e) => press(n, e)}
        acts={<Tool icon="close" name="Clear this notice" onClick={() => take(n, () => clear([n]))} />}
        menu={() => menu(n, job)}
        data={{ 'data-key': n.id, 'data-read': n.read ? '' : undefined }}
      />
    );
  };

  return (
    <Slip name="Notices" onClose={onClose} className="d-notices">
      <div className="d-notices-top">
        <h2 className="d-sub">Notices</h2>
        <span className="d-head-gap" />
        {unread.length > 0 && <Btn kind="quiet" onClick={() => (markRead(all), toList())}>{only ? 'Mark these read' : 'Mark all read'}</Btn>}
        {all.length > 0 && <Btn kind="quiet" onClick={() => (clear(all), toList())}>{only ? 'Clear these' : 'Clear all'}</Btn>}
      </div>
      {sorts.length > 1 && <Tally name="How many of each kind" value={only} onChange={(id) => setAsked(id === only ? '' : id)} of={sorts.map((s) => ({ id: s.id, n: s.n, label: s.name, tone: s.late === s.n ? 'late' : undefined, title: s.late && s.late < s.n ? `${s.late} late` : undefined, draw: <Icon name={s.icon as IconName} size={18} className={s.tone} /> }))} />}
      <div ref={box} tabIndex={-1} className="d-notices-list d-scroll" onKeyDown={onKeyDown}>
        {shown.map((g) => (
          <section key={g.urgency} aria-label={g.label}>
            <h3>{g.label}<span className="d-count">{howMany(g.items)}</span></h3>
            <ul className="d-rows">{g.items.map(row)}</ul>
          </section>
        ))}
        {!all.length && (failed ? <None title="The notices couldn’t be read" act={<Btn onClick={refreshNotifications}>Try again</Btn>}>What was waiting is still waiting.</None> : <None title="Nothing waiting">Reminders, answers and finished recordings turn up here.</None>)}
      </div>
      <footer>
        {all.length > 0 && <Keys of={[['↑ ↓', 'move'], ['Enter', 'open'], ...(jobs.size ? [['X', 'done'], ['S', 'tomorrow']] as const : []), ['Delete', 'clear']]} />}
        <Said after={toList} />
      </footer>
    </Slip>
  );
}
