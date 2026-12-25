// The review's third step: the days ahead and how full each is, and what is on no day yet. A task is dropped on a day, or
// given one from its row; a day pressed shows only that day.

import { Fragment, useMemo, useState, type DragEvent, type ReactNode } from 'react';
import { weekOf } from '../../../../../shared/hub';
import { daysToSetUp } from '../../../../../shared/review-weeks';
import { plural } from '../../../../../shared/words';
import { findCardTask, readTaskDrag, TASK_CARD_MIME } from '../../../lib/taskCards';
import * as A from '../../../state/actions';
import { useWork } from '../../../state/workModules';
import { Days } from '../../kit/figures';
import { Part, Row, Rows } from '../../kit/parts';
import type { Job, JobsApi } from '../../work/jobs';
import { dayWords, listWords, midDay, shortDay } from '../meeting/say';
import { meetingActs } from '../meetings/acts';
import { type Meeting, meetingsFrom, type MeetingsView, useCalendar } from '../meetings/data';
import { type Card, isLate, isMine, isoAs, soonest } from '../projects/cards';
import { AddLine } from '../projects/edit';
import { addFor } from '../today/add';
import { some } from '../today/say';
import { DayTasks } from '../today/Tasks';
import { useNow } from '../today/useDay';

interface Mark {
  key: string;
  day: string;
  what: string;
  project: Card;
}
/** The days projects have set themselves: their key dates, and the day each is due. */
const marksOf = (cards: readonly Card[], days: readonly string[], today: number): Mark[] =>
  cards.flatMap((project) =>
    [...(project.dates ?? []).filter((d) => !d.done).map((d) => ({ what: d.what, when: d.when })), ...(project.due ? [{ what: '', when: project.due }] : [])].flatMap(({ what, when }) => {
      const day = isoAs(when, today);
      return day && days.includes(day) && project.gone !== null ? [{ key: `${project.path} ${what} ${day}`, day, what, project }] : [];
    }),
  );
const LATE = 'late';
const NO_DAY = 'none';

export function Next({ api, cards, canEdit, day: ref }: { api: JobsApi; cards: readonly Card[]; canEdit: boolean; day: number }) {
  const { today } = api;
  const [at, setAt] = useState('');
  const [over, setOver] = useState('');
  const days = useMemo(() => daysToSetUp(today), [today]);
  const end = days[days.length - 1];
  const { data: view } = useWork<MeetingsView>('meetings');
  const { events } = useCalendar(today, end);
  const now = Math.floor(useNow() / 300_000) * 300_000;
  const meets = useMemo(() => (view ? meetingsFrom(view, events, today, end, now, true).filter((m) => !m.over) : []), [view, events, today, end, now]);
  const marks = useMemo(() => marksOf(cards, days, ref), [cards, days, ref]);
  const mine = useMemo(() => (api.jobs ?? []).filter(isMine).toSorted(soonest), [api.jobs]);
  const late = mine.filter(isLate);
  const loose = mine.filter((j) => !j.t.due);
  const on = (iso: string) => mine.filter((j) => j.t.due === iso && !isLate(j)).sort((a, b) => (a.t.time ?? '~').localeCompare(b.t.time ?? '~'));

  const takes = (id: string, e: DragEvent) => canEdit && id !== LATE && e.dataTransfer.types.includes(TASK_CARD_MIME);
  const drop = (id: string, e: DragEvent) => {
    const from = readTaskDrag(e.dataTransfer);
    const t = from && findCardTask(api.data?.tasks ?? [], from);
    if (t && !t.done) api.setDue([t], id === NO_DAY ? null : id);
  };
  const onto = (id: string) => ({
    'data-over': over === id || undefined,
    onDragOver: (e: DragEvent) => takes(id, e) && (e.preventDefault(), setOver(id)),
    onDragLeave: (e: DragEvent) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(''),
    onDrop: (e: DragEvent) => (e.preventDefault(), setOver(''), drop(id, e)),
  });

  const heap = at === LATE || at === NO_DAY;
  const picked = heap ? '' : at;
  const acts = view && meetingActs(view, canEdit);
  const day = (iso: string) => ({ iso, jobs: on(iso), meets: meets.filter((m) => m.day === iso), marks: marks.filter((m) => m.day === iso) });
  const empty = (d: ReturnType<typeof day>) => !d.jobs.length && !d.meets.length && !d.marks.length;
  const column = (of: readonly string[]) => {
    const all = of.map(day);
    const free = picked ? [] : all.filter(empty);
    return (
      <>
        {all.filter((d) => !free.includes(d)).map(({ iso, jobs, meets, marks }) => (
          <Part key={iso} name={dayWords(iso, today)} count={[jobs.length > 0 && `${jobs.length} to do`, meets.length > 0 && plural(meets.length, 'meeting')].filter(Boolean).join(', ') || undefined}>
            <div {...onto(iso)}>
              {(meets.length > 0 || marks.length > 0) && (
                <Rows name={`${dayWords(iso, today)}: meetings and dates`}>
                  {marks.map((m) => <Row key={m.key} lead={<span className="t-at">All day</span>} name={m.what || `${m.project.name} is due`} facts={<span>{m.what ? m.project.name : `${some(m.project.openNext, 'task', 'tasks', true)} to do`}</span>} onOpen={(e) => A.openPath(m.project.path, { where: A.whereOf(e), mode: 'page' })} />)}
                  {acts && meets.map((m) => <Meets key={m.key} m={m} acts={acts} />)}
                </Rows>
              )}
              {jobs.length > 0 && <DayTasks jobs={jobs} api={api} name={`${dayWords(iso, today)}: tasks`} day={iso} limit={picked ? undefined : 8} />}
              {canEdit && picked && <AddLine say={`Add a task for ${midDay(dayWords(iso, today))}`} onAdd={(words) => addFor(words, iso, today)} />}
            </div>
          </Part>
        ))}
        {free.length > 0 && <Free of={free.map((d) => d.iso)} today={today} pick={setAt} />}
      </>
    );
  };
  // This week's days stand with what has no place yet, next week's beside them, whatever is moved from one to another.
  const sunday = weekOf(today)[6];
  const nothing = !at && days.map(day).every(empty);
  const here = at || nothing ? [] : days.filter((iso) => iso <= sunday);
  const there = at || nothing ? [] : days.filter((iso) => iso > sunday);
  const put = picked ? { say: `Put it on ${midDay(shortDay(picked, today))}`, run: (j: Job) => api.setDue([j.t], picked) } : undefined;
  const heaps = [
    { id: LATE, name: 'Late', jobs: late },
    { id: NO_DAY, name: 'No day', jobs: loose },
  ].filter((h) => h.jobs.length && (!heap || h.id === at));
  return (
    <>
      <Days
        name="The days ahead"
        of={days.map((iso) => ({ iso, open: on(iso).length, meets: meets.filter((m) => m.day === iso).length }))}
        before={late.length ? [{ id: LATE, label: 'Late', n: late.length, late: true }] : []}
        after={loose.length ? [{ id: NO_DAY, label: 'No day', n: loose.length }] : []}
        today={today}
        value={at}
        onPick={(id) => setAt(id === at ? '' : id)}
        onDrop={drop}
        takes={takes}
      />
      {nothing && <p className="d-said rv-says">There is nothing on these days yet.{canEdit && ' Press one to put something on it.'}</p>}
      <div className="rv-next" data-day={!!picked || undefined}>
        {picked && <div>{column([picked])}</div>}
        {(heaps.length > 0 || here.length > 0) && (
          <div>
            {heaps.length > 0 && (
              <Part name="To put on a day" count={heaps.reduce((n, h) => n + h.jobs.length, 0)}>
                <div {...onto(NO_DAY)}>
                  {heaps.map((h) => <Heap key={h.id} name={h.name} bare={heaps.length < 2}><DayTasks jobs={h.jobs} api={api} name={h.name} limit={heap ? 40 : 8} put={put} /></Heap>)}
                </div>
              </Part>
            )}
            {column(here)}
          </div>
        )}
        {there.length > 0 && <div>{column(there)}</div>}
      </div>
    </>
  );
}

const Heap = ({ name, bare, children }: { name: string; bare: boolean; children: ReactNode }) => (bare ? children : <section className="rv-heap"><h3>{name}</h3>{children}</section>);

const Meets = ({ m, acts }: { m: Meeting; acts: ReturnType<typeof meetingActs> }) => (
  <Row
    lead={<span className="t-at">{m.time || 'No time'}</span>}
    name={m.name}
    facts={<>{m.people.length > 0 && <span>{listWords(m.people.length > 4 ? [...m.people.slice(0, 3), `${m.people.length - 3} more`] : m.people)}</span>}{!m.note && m.event && <span>In your calendar</span>}</>}
    onOpen={(e) => acts.open(m, A.whereOf(e))}
    menu={() => acts.menu(m)}
  />
);

/** The days with nothing on them, each a way to put something there. */
const Free = ({ of, today, pick }: { of: readonly string[]; today: string; pick(iso: string): void }) => (
  <p className="d-said rv-says">
    Nothing on {of.map((iso, i) => <Fragment key={iso}>{i > 0 && (i === of.length - 1 ? ' or ' : ', ')}<button type="button" className="d-link" onClick={() => pick(iso)}>{midDay(shortDay(iso, today))}</button></Fragment>)} yet.
  </p>
);
