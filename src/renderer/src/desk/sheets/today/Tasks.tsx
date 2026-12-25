// Tasks to put on a day, on Today and in the weekly review: tick, words, and when, changed where it stands. The keys are
// the ones every list of tasks has (work/JobRows.tsx). A row is dragged onto a day, or given one from its own "when".

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { readClockTime } from '../../../../../shared/clock';
import { howLong, timeText, type Span } from '../../../../../shared/day-hours';
import { dailyPageTitle } from '../../../../../shared/notes-list';
import { TaskWords } from '../../../components/LinkParts';
import { prompt } from '../../../components/Dialogs';
import { openMenu, type MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { toast } from '../../../state/store';
import { clockOf } from '../../kit/figures';
import { keysFree } from '../../kit/keys';
import { Btn, Cell, type Col, Ledger, Row, Tick } from '../../kit/parts';
import { jobFacts, jobKey, whereWords, Words } from '../../work/JobRows';
import { clock, whenWords, type Job, type JobsApi } from '../../work/jobs';
import { midDay, shortDay } from '../meeting/say';
import { liftJob } from './DayHours';

const COLS: Col[] = [{ id: 'tick', w: '18px' }, { id: 'what', w: 'minmax(0, 1fr)' }, { id: 'when', w: '108px', end: true }];
const PUT: Col = { id: 'put', w: '112px', end: true };

/** A time someone types: "3 pm", "9:30". Null: they thought better of it, or it can't be read. */
async function askTime(had: string | null): Promise<string | null> {
  const typed = (await prompt('At what time?', { value: had ? clock(had) : '', message: '3 pm, 9:30 am.', ok: 'Set the time' }))?.trim();
  if (!typed) return null;
  const t = readClockTime(typed);
  if (!t) toast('Ironleaf can’t read that as a time. Try 3 pm.');
  return t ? timeText(t.hours * 60 + t.minutes) : null;
}

/** The times a task can have on a day, the free ones first, then the other days. */
function whenMenu(job: Job, api: JobsApi, day: string | undefined, free: readonly Span[]): MenuItem[] {
  const { t } = job;
  return [
    ...(free.length ? [{ heading: 'At' }] : []),
    ...free.slice(0, 5).map((f): MenuItem => ({ label: clockOf(f.from), hint: `${howLong(f.to - f.from)} free`, icon: 'clock', disabled: !api.canEdit, run: () => api.setDue([t], day!, timeText(f.from)) })),
    ...(day ? [{ label: free.length ? 'Another time' : 'Give it a time', icon: 'clock' as const, disabled: !api.canEdit, run: () => void askTime(t.time).then((at) => at && api.setDue([t], day, at)) }] : []),
    ...(t.time ? [{ label: 'Any time', icon: 'close' as const, disabled: !api.canEdit, run: () => api.setDue([t], t.due, null) }] : []),
    { heading: 'Due' },
    ...api.days([t]),
  ];
}

/** Where it is written. One in a day's note says so: that note's name alone, under another day, reads as when it is due. */
export const writtenIn = (job: Job, today: string): string =>
  !job.t.projectName && dailyPageTitle(job.t.title) ? `Written ${midDay(shortDay(job.t.title.trim(), today))}` : whereWords(job);

const NONE: readonly Span[] = [];
/** `day`: the one they are all looked at on, if there is one. `home`: that day's own note, which a task written in it
 *  needn't name. `free`: when the day has room. `put`: one press puts a task there. */
export function DayTasks({ jobs, api, name, day, home, free = NONE, limit, put }: { jobs: readonly Job[]; api: JobsApi; name: string; day?: string; home?: string; free?: readonly Span[]; limit?: number; put?: { say: string; run(job: Job): void } }) {
  const [all, setAll] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const next = useRef<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const shown = all || !limit || jobs.length <= limit + 1 ? jobs : jobs.slice(0, limit);
  const rows = () => [...(root.current?.querySelectorAll<HTMLElement>('.d-row[data-key]') ?? [])];
  const focus = (row?: HTMLElement) => row?.querySelector<HTMLElement>('.d-row-main')?.focus();
  // After one goes, the one below takes its place, so they are worked through without the mouse.
  useEffect(() => {
    const key = next.current;
    if (!key) return;
    next.current = null;
    if (keysFree(root.current)) focus(rows().find((r) => r.dataset.key === key));
  }, [jobs]);
  const onKeyDown = (e: KeyboardEvent) => {
    const list = rows();
    const at = list.findIndex((r) => r.contains(document.activeElement));
    const job = shown.find((j) => j.t.key === list[at]?.dataset.key);
    if (!job) return;
    const step = { j: 1, k: -1 }[e.key];
    if (step && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target as HTMLElement).closest('input')) return e.preventDefault(), focus(list[at + step]);
    const did = jobKey(e, job, api, () => setEditing(job.t.key));
    if (!did || did === 'words' || did === 'day') return;
    next.current = list[at + 1]?.dataset.key ?? list[at - 1]?.dataset.key ?? null;
    if (did === 'tick') focus(list[at + 1]);
  };
  const row = (job: Job) => {
    const { t, info } = job;
    const done = api.ticked.get(t.key) ?? t.done;
    const late = !done && (info.group === 'late' || info.group === 'stale');
    const words = info.title || t.words;
    const facts = jobFacts(job, t.path === home && !t.projectName ? '' : writtenIn(job, api.today));
    const edit = editing === t.key;
    const when = late ? whenWords(job, api.today) : t.time ? clock(t.time) : t.due && t.due !== day ? whenWords(job, api.today) : day ? 'Any time' : 'No day';
    return (
      <Row
        key={t.key}
        name={edit ? <Words job={job} api={api} done={() => setEditing(null)} /> : <TaskWords shown={words} written={t.words} from={t.path} />}
        facts={facts.length ? facts : undefined}
        done={done}
        tick={<Tick on={done} name={`${done ? 'Not done' : 'Done'}: ${words}`} disabled={!api.canEdit} onChange={(on) => api.tick(t, on)} />}
        onOpen={(e) => !edit && A.openAtLine(t.path, t.line, A.whereOf(e))}
        drag={api.canEdit && !t.reminder && !edit ? (e) => liftJob(e, job) : undefined}
        cells={
          <>
            <Cell end late={late}>
              {t.reminder ? when : <button type="button" className="g-press t-when" data-tone={late ? 'late' : undefined} data-any={/^(Any time|No day)$/.test(when) || undefined} title="Change when" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, whenMenu(job, api, day, free))}>{when}</button>}
            </Cell>
            {put && <Cell end>{api.canEdit && !t.reminder && !done && <Btn title={put.say} aria-label={`${put.say}: ${words}`} onClick={() => put.run(job)}>Put it here</Btn>}</Cell>}
          </>
        }
        menu={() => api.menu(job, { change: () => setEditing(t.key) })}
        data={{ 'data-key': t.key }}
      />
    );
  };
  return (
    <div ref={root} onKeyDown={onKeyDown}>
      <Ledger name={name} cols={put ? [...COLS, PUT] : COLS} bare short>{shown.map(row)}</Ledger>
      {shown.length < jobs.length && <Btn kind="quiet" className="d-rows-more" onClick={() => setAll(true)}>All {jobs.length}</Btn>}
    </div>
  );
}
