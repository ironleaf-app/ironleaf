// The one list of tasks. Every tick box in the notes is read once here and shared: Today, Tasks, a project and a person
// show parts of the same list, so no two of them can disagree. What can be done to a task is here too, each with Undo.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent as Pressed } from 'react';
import type { TasksView } from '../../../../main/tasks';
import { dayInWords } from '../../../../shared/day-in-words';
import { addDays, dueDayWords, isIsoDay, isoOf, midDay, plainDay, weekOf } from '../../../../shared/hub';
import { ensureTaskId, keepDepMarks, setTaskIds, setWaitsOn, stripDepMarks, taskIdsOf, waitChain, waitingOn, waitsOnIds } from '../../../../shared/task-deps';
import { whoAndWait } from '../../../../shared/task-days';
import { plannedBy } from '../../../../shared/task-plan';
import type { Ticks } from '../../../../shared/notebooks';
import { boardStatus, DEFAULT_FILTER, doneWords, filterTasks, setTaskPriority, taskEditableRest, type Priority, type TaskFilter, type VaultTask } from '../../../../shared/tasks';
import { personLabel, teamPerson } from '../../../../shared/team-people';
import { givenLine } from '../../../../shared/team-week';
import { isPerson } from '../../../../shared/today';
import { plural } from '../../../../shared/words';
import { prompt } from '../../components/Dialogs';
import type { MenuItem } from '../../components/Menu';
import { pick } from '../../components/Pickers';
import { taskInfos, visibleWho, type TaskInfo } from '../../components/plan/plan';
import { peopleInSpace, useTeamName } from '../../components/teams/TeamEntry';
import { fuzzyFilter } from '../../lib/fuzzy';
import { todayData, todayDataSync } from '../../lib/todayData';
import * as A from '../../state/actions';
import { calendarName, connectedOf, putOnCalendar, useConnections } from '../../state/connections';
import { openPersonByName } from '../../state/openRef';
import { getState, showError, toast, useApp } from '../../state/store';
import { askOf } from '../../../../shared/project-ways/asks';
import { openAsked } from '../../parts/money/open';
import { NO_THREAD } from '../../parts/money/asked';
import { PRESSING, pressingOf, STEPS, type Step } from './marks';
import { dayTyped, planInfo, planMenu, typedDay } from './plan';

export interface Job {
  t: VaultTask;
  info: TaskInfo;
  /** Someone else's: their name, or ''. */
  who: string;
  /** Somebody it waits for. */
  waitsFor?: string;
}

let kept: { revision: number; templates: string; day: string; data: TasksView } | null = null;
let reading: Promise<void> | null = null;
const listeners = new Set<() => void>();
const keyNow = () => ({ revision: getState().revision, templates: getState().settings?.prefs?.templatesFolder ?? '', day: isoOf(Date.now()) });
const fresh = (): boolean => {
  const k = kept;
  const now = keyNow();
  return !!k && k.revision === now.revision && k.templates === now.templates && k.day === now.day;
};

/** Reads the tasks again, once however many pages ask. */
export function readJobs(force = false): Promise<void> {
  if (!force && fresh()) return Promise.resolve();
  reading ??= (async () => {
    const key = keyNow();
    let read = false;
    try {
      const data = await window.nv.tasks.view();
      setTaskIds(data.ids ? new Map(data.ids) : null);
      kept = { ...key, data };
      read = true;
    } catch (e) {
      showError(e);
    } finally {
      reading = null;
      listeners.forEach((l) => l());
      // Something was written while this was being read: whoever asked then was given this answer, so it is read again.
      if (read && !fresh()) setTimeout(() => void readJobs(), 120);
    }
  })();
  return reading;
}

let ticks: { of: TasksView; on: ReadonlyMap<string, Ticks> } | null = null;
const NO_TICKS: ReadonlyMap<string, Ticks> = new Map();
function ticksNow(): ReadonlyMap<string, Ticks> {
  if (!kept) return NO_TICKS;
  if (ticks?.of === kept.data) return ticks.on;
  const on = new Map<string, Ticks>();
  for (const t of kept.data.tasks) {
    const at = on.get(t.path) ?? { open: 0, done: 0 };
    at[t.done ? 'done' : 'open']++;
    on.set(t.path, at);
  }
  ticks = { of: kept.data, on };
  return on;
}
/** How many boxes on each note are ticked and how many are not. */
export function useTicks(): ReadonlyMap<string, Ticks> {
  const revision = useApp((s) => s.revision);
  useEffect(() => {
    const wait = setTimeout(() => void readJobs(), kept ? 200 : 0);
    return () => clearTimeout(wait);
  }, [revision]);
  return useSyncExternalStore((fn) => (listeners.add(fn), () => void listeners.delete(fn)), ticksNow);
}

// ── Changing a task's line ──

/** What can be changed: how far along it is, its words, who does it, how pressing it is, what it waits on (the ids of
 *  other tasks), its day and time. */
export interface Facts {
  step?: Step;
  words?: string;
  who?: string;
  pressing?: Priority | null;
  waits?: string[];
  due?: string | null;
  time?: string | null;
  /** Off the plan for today: it was put on a later day. */
  unplan?: boolean;
  /** The day it is planned for, which leaves the day it is due alone. */
  planned?: string | null;
}
export const BOX: Record<Step, ' ' | '/' | 'x'> = { todo: ' ', doing: '/', done: 'x' };
/** A line's words after its box. */
const restOf = (line: string) => line.replace(/^\s*(?:[-*+]|\d{1,9}[.)])\s+\[[^\]]\]\s+/, '');
/** Its words as a person changes them: the box, day and marks stay where they are. */
const wordsOf = (t: VaultTask) => taskEditableRest(`- [ ] ${t.text}`) ?? '';
/** The same once who does it, or how pressing it is, says something else. */
function rewritten(t: VaultTask, { words, who, pressing, waits }: Facts): string {
  if (words !== undefined) return words;
  let line = `- [ ] ${t.text}`;
  if (who !== undefined) {
    const team = peopleInSpace(t.path);
    line = givenLine(line, who, team);
    if (who && teamPerson(team, who)) line = ensureTaskId(line).line;
  }
  if (pressing !== undefined) line = setTaskPriority(line, pressing);
  if (waits) line = setWaitsOn(line, waits);
  return taskEditableRest(line) ?? wordsOf(t);
}
/** What those facts are now, to put them back. */
const factsNow = (t: VaultTask, { step, words, who, pressing, waits, due, unplan, planned }: Facts): Facts => ({
  ...(step && { step: boardStatus(t) }),
  ...((words ?? who ?? waits ?? pressing ?? (unplan || undefined)) !== undefined && { words: wordsOf(t) }),
  ...(due !== undefined && { due: t.due, time: t.time ?? null }),
  ...(planned !== undefined && { planned: t.scheduled ?? null }),
});
/** Writes facts on the line. Each write gives the words the next one finds it by; the day goes last, as it gives none. */
async function put(t: VaultTask, to: Facts): Promise<void> {
  let { text } = t;
  const write = async (did: Promise<{ line: string }>) => void (text = restOf((await did).line));
  const at = boardStatus(t);
  if (to.step && to.step !== at) {
    if (at === 'done') await write(window.nv.tasks.tick(t.path, t.line, text, false));
    if (at !== 'done' || to.step === 'doing') await write(window.nv.tasks.mark(t.path, t.line, text, BOX[to.step]));
  }
  const words = rewritten(t, to);
  if (words !== wordsOf(t)) await write(window.nv.tasks.edit(t.path, t.line, text, words));
  if (to.unplan || to.planned !== undefined) await write(window.nv.tasks.plan(t.path, t.line, text, 'scheduled', to.planned ?? null));
  if (to.due !== undefined) await window.nv.tasks.setDue(t.path, t.line, text, to.due, to.time ?? null);
}

const saidDays = new Map<string, string | null>();
function saidDayOf(text: string, today: string): string | null {
  const key = `${today}\n${text}`;
  const had = saidDays.get(key);
  if (had !== undefined) return had;
  if (saidDays.size > 4000) saidDays.clear();
  const said = dayInWords(text, new Date(`${today}T12:00:00`))?.iso ?? null;
  saidDays.set(key, said);
  return said;
}

/** What was done lately to tasks, and to what stands on a page with them, so Ctrl+Z there takes the last of it back. */
const past: (() => Promise<unknown>)[] = [];
export function offer(said: string, back: () => Promise<unknown>): void {
  past.push(back);
  if (past.length > 20) past.shift();
  toast(said, { label: 'Undo', run: () => undoJob(back) });
}
export function undoJob(back = past.at(-1)): void {
  const at = back ? past.indexOf(back) : -1;
  if (at < 0) return;
  past.splice(at, 1);
  void back!().then(() => (toast('Undone.'), readJobs(true)), showError);
}
/** Ctrl+Z on a page of tasks takes the last thing done to one back. Once a row is dropped or ticked away nothing has the
 *  keys, and as a page opens its name does, or a fact beside it: it still works. A page of other things says what
 *  `takes` its own last one back. */
export function useUndoKey(focused: boolean, takes: () => void = undoJob): (e: KeyboardEvent | Pressed) => void {
  const now = useRef(takes);
  now.current = takes;
  const pressed = useCallback((e: KeyboardEvent | Pressed) => {
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== 'z' || (e.target as HTMLElement).closest?.('input, textarea')) return;
    e.preventDefault();
    now.current();
  }, []);
  useEffect(() => {
    if (!focused) return;
    const lost = (e: KeyboardEvent) => document.activeElement?.matches('body, .d-page-top *') && pressed(e);
    addEventListener('keydown', lost);
    return () => removeEventListener('keydown', lost);
  }, [focused, pressed]);
  return pressed;
}

/** "3 pm", "9:30 am", from "15:00". */
export function clock(time: string): string {
  const [h, m] = time.split(':').map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`;
}

/** When a task is due, as its line says it. */
export function whenWords(job: Job, today: string): string {
  const { t, info } = job;
  if (t.done) return t.due ? plainDay(t.due, today) : '';
  if (info.offset !== null && info.offset < 0) return info.offset === -1 ? '1 day late' : `${-info.offset} days late`;
  if (info.offset === 0) return t.time ? clock(t.time) : 'Today';
  if (!t.due) return '';
  return `${dueDayWords(t.due, today)}${t.time ? `, ${clock(t.time)}` : ''}`;
}

export function useJobs(filter: TaskFilter = DEFAULT_FILTER) {
  const revision = useApp((s) => s.revision);
  const canEdit = useApp((s) => s.canEdit);
  const teamName = useTeamName();
  const calendars = connectedOf(useConnections());
  const [, again] = useState(0);
  const [me, setMe] = useState<string | null>(() => todayDataSync()?.me ?? null);
  // A tick shows at once; when the notes say so, the list does.
  const [ticked, setTicked] = useState<ReadonlyMap<string, boolean>>(new Map());
  useEffect(() => {
    const hear = () => {
      setTicked(new Map());
      again((n) => n + 1);
    };
    listeners.add(hear);
    return () => void listeners.delete(hear);
  }, []);
  useEffect(() => {
    if (fresh()) return;
    const wait = setTimeout(() => void readJobs(), kept ? 120 : 0);
    return () => clearTimeout(wait);
  }, [revision]);
  useEffect(() => {
    let live = true;
    void todayData().then((d) => live && setMe(d.me), () => undefined);
    return () => void (live = false);
  }, [teamName, revision]);

  const data = kept?.data ?? null;
  const today = data?.today ?? isoOf(Date.now());
  const jobs = useMemo<Job[] | null>(() => {
    if (!data) return null;
    const when = filter.when === 'someday' || filter.when === 'later' ? filter.when : 'any';
    const list = filterTasks(data.tasks, { ...filter, when }, today);
    const infos = taskInfos(list.map((t) => ({ words: t.words, due: t.due, done: t.done, people: t.people.map((p) => A.titleOf(p)) })), me, today, data.known);
    return list.map((t, i) => {
      const info = planInfo(t, infos[i], today);
      return { t, info, who: visibleWho(info.owner, me), waitsFor: whoAndWait(infos[i].owner).waitsFor };
    });
  }, [data, filter, me, today]);

  const reload = useCallback(() => void readJobs(true), []);

  /** A task as it reads now, found by its line: a write changes its words, so Undo looks for the line, not the words. */
  const now = async (list: readonly VaultTask[]): Promise<Map<string, VaultTask>> => {
    const v = await window.nv.tasks.view().catch(() => null);
    const byLine = new Map((v?.tasks ?? []).map((x) => [`${x.path}:${x.line}`, x]));
    return new Map(list.map((t) => [t.key, byLine.get(`${t.path}:${t.line}`) ?? t]));
  };

  const tick = (t: VaultTask, done: boolean) => {
    setTicked((m) => new Map(m).set(t.key, done));
    void window.nv.tasks.tick(t.path, t.line, t.text, done).then(
      (r) => {
        const what = doneWords(t.words);
        // One that repeats has moved to its next time: nothing to undo.
        if (done && t.repeats) return toast(`${r.words} “${what}”`);
        if (done && r.parent) {
          const p = r.parent;
          return toast(`All parts of “${doneWords(p.words)}” are done.`, { label: 'Tick it too', run: () => void window.nv.tasks.tick(t.path, p.line, p.text, true).then(reload, showError) }, 9000);
        }
        offer(`${done ? 'Done' : 'Not done'}: “${what}”`, () => put({ ...t, done, mark: done ? 'x' : ' ', text: restOf(r.line) }, { step: boardStatus(t) }));
      },
      (e) => {
        setTicked((m) => {
          const next = new Map(m);
          next.delete(t.key);
          return next;
        });
        showError(e);
      },
    );
  };

  /** Facts changed on each of some tasks: said once, undone once. */
  const change = async (list: readonly VaultTask[], to: (t: VaultTask) => Facts, said: (n: number) => string) => {
    const did: VaultTask[] = [];
    let why: unknown;
    for (const t of list) {
      try {
        await put(t, to(t));
        did.push(t);
      } catch (e) {
        why = e;
      }
    }
    reload();
    if (!did.length) return why && showError(why);
    const left = list.length - did.length;
    offer(`${said(did.length)}${left ? ` ${plural(left, 'task')} couldn’t be changed.` : ''}`, async () => {
      const f = await now(did);
      for (const t of did) await put(f.get(t.key)!, factsNow(t, to(t))).catch(showError);
    });
  };

  const setDue = (list: readonly VaultTask[], iso: string | null, time?: string | null) => {
    const can = list.filter((t) => !t.reminder);
    if (!can.length) return toast('A reminder keeps its own time. Change it where it is written.');
    const day = iso ? plainDay(iso, today) : '';
    const said = (n: number) => (iso ? `${n === 1 ? 'Due' : `${n} tasks due`} ${midDay(day)}${time ? ` at ${clock(time)}` : ''}.` : n === 1 ? 'No day on it now.' : `No day on ${n} tasks now.`);
    void change(can, (t) => ({ due: iso, time: time !== undefined ? time : iso === t.due ? t.time : null, ...(iso && iso > today && plannedBy(t.text, today) && { unplan: true }) }), said);
  };

  /** The day its own words give a task with none ("deadline 12 Jan"): offered, never written unasked. */
  const sayDay = (t: VaultTask): string | null => (t.due || t.done || t.reminder ? null : saidDayOf(t.text, today));
  const giveSaid = (list: readonly VaultTask[]) => void change(list.filter(sayDay), (t) => ({ due: sayDay(t)!, time: null }), (n) => (n === 1 ? 'It has the day it says.' : `${n} tasks have the day they say.`));

  const chooseDay = async (list: readonly VaultTask[]) => {
    const typed = await prompt('Due when?', { value: list.length === 1 && list[0].due ? dayTyped(list[0].due) : '', message: 'Tomorrow, Friday, 24 Oct.', ok: 'Set the day' });
    if (!typed?.trim()) return;
    const iso = typedDay(typed, today);
    if (!iso) return toast('Ironleaf can’t read that as a day. Try 24 Oct.');
    setDue(list, iso);
  };

  const chooseTime = async (t: VaultTask) => {
    const typed = await prompt('At what time?', { value: t.time ? clock(t.time) : '', message: '3 pm, 9:30 am.', ok: 'Set the time' });
    if (!typed?.trim()) return;
    const m = /^(\d{1,2})(?:[:.](\d{2}))?\s*([ap])?\.?m?\.?$/i.exec(typed.trim());
    let h = m ? Number(m[1]) : NaN;
    const min = m?.[2] ? Number(m[2]) : 0;
    if (m?.[3]) h = (h % 12) + (m[3].toLowerCase() === 'p' ? 12 : 0);
    if (!m || (!m[2] && !m[3]) || h > 23 || min > 59) return toast('Ironleaf can’t read that as a time. Try 3 pm.');
    setDue([t], t.due ?? today, `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`);
  };

  const setWords = (t: VaultTask, words: string) => {
    const said = words.replace(/\s+/g, ' ').trim();
    const next = said && keepDepMarks(said, wordsOf(t));
    if (next && next !== wordsOf(t)) void change([t], () => ({ words: next }), () => 'Changed.');
  };

  /** One task waits until another is done: chosen from the open ones that don't wait on it themselves. */
  const waitFor = async (t: VaultTask) => {
    const own = taskIdsOf(t.text);
    const have = waitsOnIds(t.text);
    const open = (data?.tasks ?? []).filter((x) => !x.done && !x.reminder && x.key !== t.key && !taskIdsOf(x.text).some((id) => have.includes(id)) && !waitChain(x.text, 40).some((w) => own.includes(w.id)));
    const key = await pick({
      placeholder: `“${doneWords(t.words)}” waits until this is done`,
      items: (q) => fuzzyFilter(open, q, (x) => `${x.words} ${x.projectName ?? A.titleOf(x.path)}`).map((x) => ({ id: x.key, label: doneWords(x.words), detail: x.projectName ?? A.titleOf(x.path) })),
    });
    const first = open.find((x) => x.key === key);
    if (!first) return;
    try {
      let [id] = taskIdsOf(first.text);
      if (!id) {
        const made = ensureTaskId(`- [ ] ${first.text}`);
        ({ id } = made);
        await window.nv.tasks.edit(first.path, first.line, first.text, taskEditableRest(made.line)!);
      }
      await change([t], () => ({ waits: [...have, id] }), () => `Waits until “${doneWords(first.words)}” is done.`);
    } catch (e) {
      showError(e);
    }
  };

  const setWho = async (list: readonly VaultTask[], had = '') => {
    const typed = await prompt('Who does it?', { value: had, message: 'Their name goes on the task’s line. Empty takes it off.', ok: 'Set who' });
    if (typed === null) return;
    const who = typed.replace(/\s+/g, ' ').trim();
    const can = list.filter((t) => rewritten(t, { who }) !== wordsOf(t));
    if (can.length) void change(can, () => ({ who }), (n) => (who ? `${who} has ${n === 1 ? 'it' : plural(n, 'task')}.` : `No name on ${n === 1 ? 'it' : plural(n, 'task')} now.`));
  };

  const tickAll = (list: readonly VaultTask[]) => {
    setTicked((m) => new Map([...m, ...list.map((t) => [t.key, true] as const)]));
    void change(list, () => ({ step: 'done' }), (n) => `${plural(n, 'task')} done.`);
  };

  const monday = addDays(weekOf(today)[0], 7);
  const days = (list: readonly VaultTask[]): MenuItem[] => [
    { label: 'Today', icon: 'sun', disabled: !canEdit, run: () => setDue(list, today) },
    { label: 'Tomorrow', icon: 'calendar', disabled: !canEdit, run: () => setDue(list, addDays(today, 1)) },
    { label: 'Next Monday', hint: dueDayWords(monday, today), icon: 'calendar', disabled: !canEdit, run: () => setDue(list, monday) },
    { label: 'In a week', icon: 'calendar', disabled: !canEdit, run: () => setDue(list, addDays(today, 7)) },
    { label: 'Another day', icon: 'calendar', disabled: !canEdit, run: () => void chooseDay(list) },
    ...(list.some((t) => t.due) ? [{ label: 'No day', icon: 'close' as const, disabled: !canEdit, run: () => setDue(list, null, null) }] : []),
  ];

  /** When one is due: its day, its time, a reminder, a place in the calendar. */
  const whenMenu = ({ t }: Job): MenuItem[] => [
    ...(t.reminder
      ? [{ label: 'A reminder keeps its own time', icon: 'clock' as const, disabled: true, run: () => undefined }]
      : [
          ...days([t]),
          { label: t.time ? 'Change the time' : 'Add a time', hint: t.time ? clock(t.time) : undefined, icon: 'clock' as const, disabled: !canEdit, run: () => void chooseTime(t) },
          { label: 'Remind me', hint: !t.due ? 'Give it a day first' : t.time ? clock(t.time) : '9 am that day', icon: 'clock' as const, disabled: !canEdit || !t.due || t.done, run: () => void window.nv.tasks.remind(t.path, t.line, t.text).then((w) => (toast(w), reload()), showError) },
        ]),
    ...calendars.map((c) => ({ label: `Put on your ${calendarName(c)} calendar`, icon: 'calendar' as const, hint: t.due ? undefined : 'Give it a day first', disabled: !canEdit || !t.due || t.reminder, run: () => void putOnCalendar({ provider: c.provider, kind: 'task', path: t.path, line: t.line, text: t.text }) })),
  ];

  /** How far along, how pressing, and who: one fact of some tasks, the one they all have marked. */
  const only = <V>(list: readonly Job[], of: (j: Job) => V) => (list.every((j) => of(j) === of(list[0])) ? of(list[0]) : undefined);
  const setStep = (list: readonly Job[], step: Step) =>
    step === 'done' ? (list.length === 1 ? tick(list[0].t, true) : tickAll(list.map((j) => j.t))) : void change(list.map((j) => j.t), () => ({ step }), (n) => (n > 1 ? `${n} tasks: ${STEPS.find(([s]) => s === step)![1].toLowerCase()}.` : step === 'doing' ? 'Started.' : 'Back to do.'));
  const stepMenu = (list: readonly Job[]): MenuItem[] => STEPS.map(([step, label]) => ({ label, checked: only(list, (j) => boardStatus(j.t)) === step, disabled: !canEdit, run: () => setStep(list, step) }));
  const pressingMenu = (list: readonly Job[]): MenuItem[] => PRESSING.map(([pressing, label]) => ({ label, checked: only(list, (j) => pressingOf(j.t)) === pressing, disabled: !canEdit, run: () => void change(list.map((j) => j.t), () => ({ pressing }), (n) => (n > 1 ? `${n} tasks: ${label.toLowerCase()}.` : `${label}.`)) }));
  const whoMenu = (list: readonly Job[]): MenuItem[] => {
    const tasks = list.map((j) => j.t);
    // In a shared space a task with no name on it is nobody's: yours says so, as anybody else's does.
    const team = peopleInSpace(tasks[0].path);
    const mine = team.find((p) => p.me);
    const nobody = !!mine && only(list, (j) => !j.info.owner) === true;
    const has = nobody ? undefined : only(list, (j) => j.who);
    const give = (who: string, said = who) => void change(tasks, () => ({ who }), (n) => (said ? `${said} has ${n === 1 ? 'it' : plural(n, 'task')}.` : n === 1 ? 'It is yours.' : `${n} tasks are yours.`));
    // Whoever has the most to do is the likeliest, then everybody with a page of their own.
    const open = new Map<string, number>();
    for (const x of data?.tasks ?? []) for (const p of x.done ? [] : x.people) open.set(A.titleOf(p), (open.get(A.titleOf(p)) ?? 0) + 1);
    const people = getState().notes.filter((n) => n.props?.type === 'person').map((n) => n.title).sort((a, b) => (open.get(b) ?? 0) - (open.get(a) ?? 0) || a.localeCompare(b));
    const names = [...new Set([...(has ? [has] : []), ...team.filter((p) => !p.me).map(personLabel), ...people])].filter((n) => !(me && isPerson(n, me)));
    return [
      { label: 'You', checked: has === '', disabled: !canEdit, run: () => give(mine ? personLabel(mine) : '', '') },
      ...(mine ? [{ label: 'Nobody yet', checked: nobody, disabled: !canEdit, run: () => give('', 'Nobody') }] : []),
      ...names.slice(0, 12).map((name) => ({ label: name, checked: has === name, disabled: !canEdit, run: () => give(name) })),
      { separator: true as const },
      { label: 'Someone else', icon: 'person' as const, disabled: !canEdit, run: () => void setWho(tasks, list.length === 1 ? list[0].info.owner : '') },
    ];
  };

  const menu = (job: Job, more: { change?(): void } = {}): MenuItem[] => {
    const { t, info, who } = job;
    const on = t.done ? [] : waitingOn(t.text);
    const own = taskIdsOf(t.text);
    /** Something waits on it, or it is part of a bigger step. */
    const hangs = !t.done && !t.reminder && !!t.project && (t.parentLine !== undefined || (own.length > 0 && (data?.tasks ?? []).some((x) => !x.done && x.waits?.some((id) => own.includes(id)))));
    return [
      { heading: 'Due' },
      ...whenMenu(job),
      { separator: true },
      ...planMenu(t, { today, canEdit, reload }),
      { separator: true },
      { label: 'How far along', icon: 'task', disabled: !canEdit || t.reminder, submenu: stepMenu([job]) },
      { label: 'How pressing', icon: 'flag', disabled: !canEdit, submenu: pressingMenu([job]) },
      ...(more.change ? [{ label: 'Change the words', icon: 'pencil' as const, hint: 'F2', disabled: !canEdit, run: more.change }] : []),
      { label: 'Who does it', icon: 'person', hint: info.owner, disabled: !canEdit, submenu: whoMenu([job]) },
      ...(who ? [{ label: `Everything about ${who}`, icon: 'person' as const, run: () => void openPersonByName(info.owner!) }] : []),
      ...(t.done || t.reminder ? [] : [{ label: on.length ? 'Wait for one more task' : 'Wait for another task', icon: 'link' as const, disabled: !canEdit, run: () => void waitFor(t) }]),
      ...on.map((x) => ({ label: `Open “${doneWords(x.words)}”`, icon: 'forward' as const, run: () => A.openAtLine(x.path, x.line) })),
      ...(on.length ? [{ label: 'Stop waiting', icon: 'close' as const, disabled: !canEdit, run: () => void change([t], () => ({ waits: [] }), () => 'Waits on nothing now.') }] : []),
      ...(hangs ? [{ label: 'Pull this thread', icon: 'branch' as const, run: () => void openAsked('thread', askOf(t.project!, t.key), NO_THREAD) }] : []),
      { separator: true },
      { label: 'Open its note', icon: 'forward', run: () => A.openAtLine(t.path, t.line) },
      { label: 'Open beside', icon: 'splitRight', run: () => A.openAtLine(t.path, t.line, 'beside') },
      ...(t.due && isIsoDay(t.due) && t.due !== today ? [{ label: `Open ${midDay(plainDay(t.due, today))}`, icon: 'calendar' as const, run: () => A.openDay(t.due!) }] : []),
      ...(t.project ? [{ label: `All tasks in ${t.projectName ?? 'its project'}`, icon: 'layers' as const, run: () => A.openTasks('current', { project: t.project! }) }] : []),
    ];
  };

  /** Its words for a box to change them in. */
  const typed = (t: VaultTask) => stripDepMarks(wordsOf(t));

  return { data, jobs, today, me, canEdit, ticked, reload, change, tick, tickAll, setDue, sayDay, giveSaid, chooseDay, setWho, setWords, wordsOf: typed, days, whenMenu, setStep, stepMenu, pressingMenu, whoMenu, menu };
}

export type JobsApi = ReturnType<typeof useJobs>;
