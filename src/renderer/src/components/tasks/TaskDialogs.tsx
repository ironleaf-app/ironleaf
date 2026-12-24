// The 3.1 task dialogs (9 Dec 2026; state/taskDialogs.ts says which is open): Find tasks — the jobs in a note, pasted
// text or a selection, each one reviewed (kept or not, words, who and day changed) before any is written — and the
// day's routine: Plan my day (pick today's tasks from late, due, planned, Someday and loose ones, give each a rough
// length, see the day laid out and whether it is too full) and Shut down (tick what got done, move the rest to
// tomorrow or Someday). Plain native <dialog>s, opened modal.

import { useEffect, useMemo, useRef, useState } from 'react';
import { addDays, isoOf } from '../../../../shared/hub';
import { plainLabel } from '../../../../shared/mind-map';
import { findJobs, jobLine, type FoundJob } from '../../../../shared/find-tasks';
import { appendUnder } from '../../../../shared/capture';
import { isPrivatePath } from '../../../../shared/private';
import { clockAt, doneToday, planGroups, plannedAlready, planStart, shutdownRows, timeBlocks, type RoutineTask } from '../../../../shared/day-routine';
import { dayLoad, minutesWords } from '../../../../shared/task-plan';
import type { VaultTask } from '../../../../shared/tasks';
import { closeTaskDialog, openTaskDialog, useTaskDialog, type TaskDialog } from '../../state/taskDialogs';
import { docs } from '../../state/docs';
import { showError, toast } from '../../state/store';
import * as A from '../../state/actions';
import { Icon } from '../Icon';
import { taskInfos } from '../plan/plan';
import { todayData } from '../../lib/todayData';

// 3.2: a task's words as people read them: links read as names, a bare day reads in words.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayInWords = (iso: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return iso;
  const year = Number(m[1]);
  const thisYear = new Date().getFullYear();
  return `${day} ${MONTHS[month - 1]}${year === thisYear ? '' : ` ${year}`}`;
};
function taskWords(words: string): string {
  return plainLabel(words).replace(/\s+/g, ' ').replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (m) => dayInWords(m)).trim();
}

function Shell({ title, sub, wide, children, foot }: { title: string; sub?: string; wide?: boolean; children: React.ReactNode; foot: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeTaskDialog();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  // 3.2: focus lands on the first useful control, never the close button: until a control in the body has
  // taken it once, each render moves it there from the dialog or its close (so late-loaded rows take it); after
  // that the person's own Tab to Close stays put.
  const placed = useRef(false);
  useEffect(() => {
    if (placed.current) return;
    const active = document.activeElement;
    if (!active || (active !== ref.current && !(active instanceof HTMLElement && active.classList.contains('tdlg-x')))) return;
    const first = body.current?.querySelector<HTMLElement>('textarea, select, input, button');
    if (!first) return;
    first.focus();
    placed.current = true;
  });
  return (
    <dialog ref={ref} className={`tdlg${wide ? ' is-wide' : ''}`} aria-label={title} onClose={closeTaskDialog} onCancel={closeTaskDialog}>
      <header className="tdlg-head">
        <div>
          <h2 className="tdlg-title">{title}</h2>
          {sub && <p className="tdlg-sub">{sub}</p>}
        </div>
        <button type="button" className="tdlg-x" aria-label="Close" onClick={() => ref.current?.close()}>
          <Icon name="close" size={14} />
        </button>
      </header>
      <div className="tdlg-body" ref={body}>{children}</div>
      <footer className="tdlg-foot">{foot}</footer>
    </dialog>
  );
}

// ── Find tasks ───────────────────────────────────────────────────────────────────────────────────────────────────────

interface Pick extends FoundJob {
  id: string;
  keep: boolean;
}

const HOW_WORDS: Record<FoundJob['how'], string> = { actions: 'Under Actions', phrase: 'Someone to do it', mention: 'An @mention', words: 'Reads as a job', assistant: 'Found by AI' };

async function writeInto(path: string, lines: string[], heading: string): Promise<void> {
  const open = docs.text(path);
  const before = open ?? (await window.nv.notes.read(path));
  const next = appendUnder(before, lines, heading);
  if (open !== undefined) docs.update(path, next, 'find-tasks');
  else await window.nv.notes.write(path, next);
}

function FindTasks({ d }: { d: Extract<TaskDialog, { kind: 'find' }> }) {
  const [text, setText] = useState(d.text);
  const [picks, setPicks] = useState<Pick[] | null>(null);
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  const today = isoOf(Date.now());
  const read = (t: string) => setPicks(findJobs(t, { date: new Date() }).map((j, i) => ({ ...j, id: `r${i}`, keep: true })));
  useEffect(() => {
    if (d.text.trim()) read(d.text);
  }, [d.text]);
  const set = (id: string, patch: Partial<Pick>) => setPicks((ps) => (ps ?? []).map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const kept = (picks ?? []).filter((p) => p.keep && p.what.trim());
  const canAsk = !!d.path && !isPrivatePath(d.path) && !!text.trim();
  const askAi = async () => {
    if (!d.path) return;
    setAsking(true);
    try {
      const r = await window.nv.meetings.findMore(d.path, text);
      if (r.error) toast(r.error);
      const more = r.actions.filter((a) => !(picks ?? []).some((p) => p.what.toLowerCase() === a.what.toLowerCase()));
      setPicks((ps) => [...(ps ?? []), ...more.map((a, i) => ({ line: a.line, what: a.what, ...(a.who ? { who: a.who } : {}), ...(a.due ? { due: a.due } : {}), how: 'assistant' as const, id: `ai${Date.now()}${i}`, keep: false }))]);
      if (!r.error && !more.length) toast('The assistant found nothing more.');
    } catch (e) {
      showError(e);
    } finally {
      setAsking(false);
    }
  };
  const save = async () => {
    if (!kept.length) return;
    setSaving(true);
    try {
      const target = d.path && !d.selection ? d.path : d.path ?? (await window.nv.hub.start(today));
      await writeInto(target, kept.map(jobLine), 'Tasks');
      toast(`${kept.length === 1 ? 'One task' : `${kept.length} tasks`} added to “${A.titleOf(target)}”. They’re in Tasks now.`);
      closeTaskDialog();
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  };
  const where = d.path ? `“${d.title ?? A.titleOf(d.path)}”` : 'today’s note';
  return (
    <Shell
      title="Find tasks"
      sub={d.selection ? `In the words you selected in ${where}.` : d.path ? `In ${where}. Nothing is written until you add them.` : 'Paste any text: notes, an email, a list. Nothing is written until you add them.'}
      wide
      foot={
        <>
          {canAsk && (
            <button type="button" className="btn quiet" disabled={asking} onClick={() => void askAi()} title="The assistant reads the text for jobs said in passing. Its finds start unticked.">
              <Icon name="sparkle" size={13} /> {asking ? 'Reading…' : 'Ask AI for more'}
            </button>
          )}
          <span className="tdlg-gap" />
          <button type="button" className="btn" onClick={closeTaskDialog}>Cancel</button>
          <button type="button" className="btn pri" disabled={!kept.length || saving} onClick={() => void save()}>
            {kept.length ? `Add ${kept.length === 1 ? 'one task' : `${kept.length} tasks`} to ${d.path && !d.selection ? 'this note' : d.path ? 'this note' : 'today’s note'}` : 'Add tasks'}
          </button>
        </>
      }
    >
      {!d.text.trim() && (
        <div className="ft-paste">
          <textarea className="input" rows={6} placeholder="Paste text here…" value={text} onChange={(e) => setText(e.target.value)} aria-label="Text to find tasks in" />
          <button type="button" className="btn" disabled={!text.trim()} onClick={() => read(text)}>
            Find tasks
          </button>
        </div>
      )}
      {picks && !picks.length && <p className="tdlg-empty">No jobs found in these words. Lines that are tick boxes already are tasks already.</p>}
      {picks && picks.length > 0 && (
        <ul className="fj-list" aria-label="Tasks found">
          {picks.map((p) => (
            <li key={p.id} className={`fj-row${p.keep ? '' : ' is-off'}`}>
              <input type="checkbox" checked={p.keep} onChange={(e) => set(p.id, { keep: e.target.checked })} aria-label={`Keep “${p.what}”`} />
              <input className="input fj-what" value={p.what} onChange={(e) => set(p.id, { what: e.target.value })} aria-label="The task" />
              <input className="input fj-who" value={p.who ?? ''} placeholder="Who" onChange={(e) => set(p.id, { who: e.target.value || undefined })} aria-label="Who does it" />
              <input className="input fj-due" type="date" value={p.due ?? ''} onChange={(e) => set(p.id, { due: e.target.value || undefined })} aria-label="Due day" />
              <span className={`fj-how is-${p.how}`} title={p.whenWords ? `Said: ${p.whenWords}` : undefined}>{HOW_WORDS[p.how]}</span>
            </li>
          ))}
        </ul>
      )}
    </Shell>
  );
}

// ── The day's routine ────────────────────────────────────────────────────────────────────────────────────────────────

const HOURS_KEY = 'nv:day-hours';
const readHours = () => {
  try {
    const n = Number(localStorage.getItem(HOURS_KEY));
    return n >= 1 && n <= 16 ? n : 6;
  } catch {
    return 6;
  }
};
const LENGTHS = [0, 15, 30, 45, 60, 90, 120, 180];

function useTasks(): { tasks: (VaultTask & RoutineTask)[] | null; reload(): void } {
  const [tasks, setTasks] = useState<(VaultTask & RoutineTask)[] | null>(null);
  // Your own tasks only, by Tasks' own reading of whose a task is (components/plan/plan.ts taskInfos).
  const reload = () =>
    void Promise.all([window.nv.tasks.view(), todayData().catch(() => null)]).then(([v, d]) => {
      const infos = taskInfos(v.tasks.map((t) => ({ words: t.words, due: t.due, done: t.done, people: t.people.map((p) => A.titleOf(p)) })), d?.me ?? null, v.today, v.known);
      setTasks(v.tasks.filter((_, i) => infos[i].ownership === 'mine') as (VaultTask & RoutineTask)[]);
    }, showError);
  useEffect(reload, []);
  return { tasks, reload };
}

function PlanDay() {
  const { tasks } = useTasks();
  const today = isoOf(Date.now());
  const groups = useMemo(() => (tasks ? planGroups(tasks, today) : null), [tasks, today]);
  const [chosen, setChosen] = useState<Map<string, boolean>>(new Map());
  const [lengths, setLengths] = useState<Map<string, number>>(new Map());
  const [hours, setHours] = useState(readHours);
  const [saving, setSaving] = useState(false);
  const all = groups ? [...groups.planned, ...groups.due, ...groups.late, ...groups.someday, ...groups.undated] : [];
  const isOn = (t: RoutineTask) => chosen.get(t.key) ?? plannedAlready(t, today);
  const lengthOf = (t: RoutineTask) => lengths.get(t.key) ?? t.length ?? 0;
  const picked = all.filter(isOn);
  const blocks = timeBlocks(picked.map((t) => ({ key: t.key, text: t.text, minutes: lengthOf(t) || null })), planStart(new Date()));
  const load = dayLoad(picked.map((t) => (lengthOf(t) ? `⏱ ${lengthOf(t)}m` : '')), hours);
  const save = async () => {
    setSaving(true);
    let planned = 0;
    try {
      for (const t of all) {
        const on = isOn(t);
        const was = !!t.scheduled && t.scheduled <= today && !t.someday;
        let line = t.text;
        if (on && !was) {
          line = (await window.nv.tasks.plan(t.path, t.line, line, 'scheduled', today)).line.replace(/^\s*(?:[-*+]|\d{1,9}[.)])\s+\[[^\]]\]\s+/, '');
          planned++;
        } else if (!on && was) line = (await window.nv.tasks.plan(t.path, t.line, line, 'scheduled', null)).line.replace(/^\s*(?:[-*+]|\d{1,9}[.)])\s+\[[^\]]\]\s+/, '');
        const len = lengths.get(t.key);
        if (len !== undefined && len !== (t.length ?? 0)) await window.nv.tasks.plan(t.path, t.line, line, 'length', len || null);
      }
      toast(picked.length ? `Your day: ${picked.length === 1 ? 'one task' : `${picked.length} tasks`}, about ${minutesWords(load.minutes)}.${planned ? '' : ''}` : 'Nothing planned for today.');
      closeTaskDialog();
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  };
  const section = (label: string, list: RoutineTask[], tone: string) =>
    list.length > 0 && (
      <section className="dr-group" key={label}>
        <h3 className={`dr-head is-${tone}`}>
          {label} <span className="n">{list.length}</span>
        </h3>
        {list.map((t) => (
          <div key={t.key} className={`dr-row${isOn(t) ? ' is-on' : ''}`}>
            <label className="dr-pick">
              <input type="checkbox" checked={isOn(t)} onChange={(e) => setChosen((m) => new Map(m).set(t.key, e.target.checked))} />
              <span className="dr-words">{taskWords(t.words)}</span>
            </label>
            <select className="select dr-len" aria-label={`How long “${taskWords(t.words)}” takes`} value={lengthOf(t)} onChange={(e) => setLengths((m) => new Map(m).set(t.key, Number(e.target.value)))}>
              {LENGTHS.map((m) => (
                <option key={m} value={m}>{m ? minutesWords(m) : 'Length'}</option>
              ))}
            </select>
          </div>
        ))}
      </section>
    );
  return (
    <Shell
      title="Plan my day"
      sub="Tick what you’ll do today and roughly how long each takes. Ticked tasks are planned for today (⏳) and show under Today."
      wide
      foot={
        <>
          <label className="dr-hours">
            Hours I have today
            <input
              className="input"
              type="number"
              min={1}
              max={16}
              value={hours}
              onChange={(e) => {
                const n = Math.min(16, Math.max(1, Number(e.target.value) || 6));
                setHours(n);
                try {
                  localStorage.setItem(HOURS_KEY, String(n));
                } catch {
                  // A convenience only.
                }
              }}
            />
          </label>
          <span className="tdlg-gap" />
          <button type="button" className="btn" onClick={closeTaskDialog}>Cancel</button>
          <button type="button" className="btn pri" disabled={saving || !groups} onClick={() => void save()}>
            Plan the day
          </button>
        </>
      }
    >
      {!groups ? (
        <p className="tdlg-empty">Reading your tasks…</p>
      ) : !all.length ? (
        <p className="tdlg-empty">Nothing open to plan. A clear day.</p>
      ) : (
        <div className="dr-split">
          <div className="dr-pickers">
            {section('Planned for today', groups.planned, 'ok')}
            {section('Due today', groups.due, 'due')}
            {section('Late', groups.late, 'late')}
            {section('Someday', groups.someday, 'wait')}
            {section('No date', groups.undated, 'note')}
          </div>
          <aside className="dr-day" aria-label="Your day">
            <h3 className="dr-head">Your day</h3>
            <p className={`dr-load${load.tooFull ? ' is-full' : ''}`} role="status">
              {picked.length ? (
                load.tooFull ? (
                  <>
                    <Icon name="warning" size={13} /> Too full: about {minutesWords(load.minutes)} for {hours} hr. Move {minutesWords(load.over)} to another day.
                  </>
                ) : (
                  <>About {minutesWords(load.minutes)} of {hours} hr{load.unsized ? ` (${load.unsized} without a length count as 30 min)` : ''}.</>
                )
              ) : (
                'Tick tasks to lay out your day. For example, pick two and give each 30 minutes.'
              )}
            </p>
            <div className="dr-meter" aria-hidden="true">
              <span style={{ inlineSize: `${Math.min(100, (load.minutes / (hours * 60)) * 100)}%` }} className={load.tooFull ? 'is-full' : ''} />
            </div>
            <ol className="dr-blocks">
              {blocks.map((b) => {
                const t = picked.find((x) => x.key === b.key)!;
                return (
                  <li key={b.key} className={`dr-block${b.to > planStart(new Date()) + hours * 60 ? ' is-over' : ''}`} style={{ '--dr-len': String(Math.max(1, (b.to - b.from) / 15)) } as React.CSSProperties}>
                    <span className="dr-at">{clockAt(b.from)}</span>
                    <span className="dr-what">{taskWords(t.words)}</span>
                    <span className="dr-for">{minutesWords(b.to - b.from)}{b.guessed ? '?' : ''}</span>
                  </li>
                );
              })}
            </ol>
          </aside>
        </div>
      )}
    </Shell>
  );
}

type Fate = 'done' | 'tomorrow' | 'someday' | 'leave';

function ShutDown() {
  const { tasks } = useTasks();
  const today = isoOf(Date.now());
  const rows = useMemo(() => (tasks ? shutdownRows(tasks, today) : []), [tasks, today]);
  const done = useMemo(() => (tasks ? doneToday(tasks, today) : []), [tasks, today]);
  const [fates, setFates] = useState<Map<string, Fate>>(new Map());
  const [saving, setSaving] = useState(false);
  const fateOf = (t: RoutineTask): Fate => fates.get(t.key) ?? 'tomorrow';
  const save = async () => {
    setSaving(true);
    const n = { done: 0, tomorrow: 0, someday: 0 };
    try {
      for (const t of rows) {
        const f = fateOf(t);
        if (f === 'done') {
          await window.nv.tasks.tick(t.path, t.line, t.text, true);
          n.done++;
        } else if (f === 'tomorrow') {
          await window.nv.tasks.plan(t.path, t.line, t.text, 'scheduled', addDays(today, 1));
          n.tomorrow++;
        } else if (f === 'someday') {
          await window.nv.tasks.plan(t.path, t.line, t.text, 'someday', true);
          n.someday++;
        }
      }
      const said = [n.done && `${n.done} ticked`, n.tomorrow && `${n.tomorrow} moved to tomorrow`, n.someday && `${n.someday} to Someday`].filter(Boolean).join(', ');
      toast(`Day closed${said ? `: ${said}` : ''}. Well done.`);
      closeTaskDialog();
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  };
  const FATES: { id: Fate; label: string }[] = [
    { id: 'done', label: 'Done' },
    { id: 'tomorrow', label: 'Tomorrow' },
    { id: 'someday', label: 'Someday' },
    { id: 'leave', label: 'Leave' },
  ];
  return (
    <Shell
      title="Shut down"
      sub="Close the day: tick what got done and move the rest, so tomorrow starts clear."
      foot={
        <>
          <span className="tdlg-gap" />
          <button type="button" className="btn" onClick={closeTaskDialog}>Cancel</button>
          <button type="button" className="btn pri" disabled={saving || !tasks} onClick={() => void save()}>
            Close the day
          </button>
        </>
      }
    >
      {!tasks ? (
        <p className="tdlg-empty">Reading your tasks…</p>
      ) : (
        <>
          <p className={`dr-done${done.length ? '' : ' is-empty'}`}>
            <Icon name="check" size={13} /> {done.length ? `${done.length === 1 ? 'One task' : `${done.length} tasks`} done today.` : 'Nothing ticked yet today.'}
          </p>
          {rows.length ? (
            <section className="dr-group">
              <h3 className="dr-head is-due">
                Still open from today <span className="n">{rows.length}</span>
              </h3>
              {rows.map((t) => (
                <div key={t.key} className="dr-row is-on">
                  <span className="dr-words">{taskWords(t.words)}</span>
                  <span className="seg dr-fate" role="radiogroup" aria-label={`What happens to “${taskWords(t.words)}”`}>
                    {FATES.map((f) => (
                      <button key={f.id} type="button" role="radio" aria-checked={fateOf(t) === f.id} className={fateOf(t) === f.id ? 'on' : ''} onClick={() => setFates((m) => new Map(m).set(t.key, f.id))}>
                        {f.label}
                      </button>
                    ))}
                  </span>
                </div>
              ))}
            </section>
          ) : (
            <p className="tdlg-empty">Nothing planned or due today is left open.</p>
          )}
        </>
      )}
    </Shell>
  );
}

/** Whichever task dialog is open. */
export function TaskDialogs() {
  const d = useTaskDialog();
  if (!d) return null;
  if (d.kind === 'find') return <FindTasks key={`${d.path}:${d.text.length}`} d={d} />;
  if (d.kind === 'plan') return <PlanDay />;
  return <ShutDown />;
}

/** Today's way into the day's routine (3.1): Plan my day and Shut down, and how full the planned day is. */
export function DayRoutineButtons({ canEdit }: { canEdit: boolean }) {
  const [tasks, setTasks] = useState<VaultTask[] | null>(null);
  const open = useTaskDialog();
  useEffect(() => {
    if (open) return;
    let live = true;
    const read = () => void window.nv.tasks.view().then((v) => live && setTasks(v.tasks), () => undefined);
    read();
    // The list is kept warm on the main side, so a quiet re-read keeps the day's load current as notes change.
    const id = window.setInterval(read, 30_000);
    return () => {
      live = false;
      window.clearInterval(id);
    };
  }, [open]);
  const today = isoOf(Date.now());
  const planned = (tasks ?? []).filter((t) => !t.done && !t.reminder && plannedAlready(t as RoutineTask, today));
  const load = dayLoad(planned.map((t) => t.text), readHours());
  const late = new Date().getHours() >= 15;
  return (
    <>
      <button type="button" className={`btn${late ? '' : ' pri'}`} disabled={!canEdit} title="Pick today’s tasks from late, due, planned and Someday, and see if the day fits" onClick={() => openTaskDialog({ kind: 'plan' })}>
        <Icon name="sun" size={13} /> Plan my day
      </button>
      <button type="button" className={`btn${late ? ' pri' : ''}`} disabled={!canEdit} title="Tick what got done and move the rest to tomorrow" onClick={() => openTaskDialog({ kind: 'shutdown' })}>
        <Icon name="check" size={13} /> Shut down
      </button>
      {planned.length > 0 && (
        <button type="button" className={`dr-chip${load.tooFull ? ' is-full' : ''}`} title={load.tooFull ? `More than the ${readHours()} hours you have. Open the plan to move some.` : 'Today’s planned and due tasks, with their rough lengths'} onClick={() => openTaskDialog({ kind: 'plan' })}>
          <Icon name={load.tooFull ? 'warning' : 'clock'} size={12} />
          {planned.length === 1 ? 'One task' : `${planned.length} tasks`} · about {minutesWords(load.minutes)}
          {load.tooFull ? ' · too full' : ''}
        </button>
      )}
    </>
  );
}
