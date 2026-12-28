// Meetings as a list: what is coming, then the ones that have been, week by week, each with what was agreed in it and
// how much of that is done.

import type { ReactNode } from 'react';
import { howAgreed } from '../../../../../shared/meeting-sums';
import { openMenu } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { Bricks } from '../../kit/figures';
import { Btn, Cell, type Col, Ledger, type Order, Row } from '../../kit/parts';
import { listWords, shortDay } from '../meeting/say';
import type { MeetingActs } from './acts';
import { byWeek, foundIn, gist, isDone, type Meet, type Meeting } from './data';

const COLS: Col[] = [
  { id: 'when', label: 'When', w: '92px', sort: true },
  { id: 'name', label: 'Meeting', w: 'minmax(180px, 1fr)', sort: true },
  { id: 'project', label: 'Project', w: 'minmax(150px, .34fr)', from: 'xl', sort: true },
  { id: 'agreed', label: 'Agreed', w: '112px', from: 'm', sort: true },
  { id: 'decided', label: 'Decided', w: '58px', from: 'l', end: true, sort: true },
];
const agreedIn = (n: Meet | undefined, today: string) => howAgreed((n?.actions ?? []).map((a) => ({ done: isDone(a), due: a.due })), today);

/** "2 of 6 done", "All 4 done". */
export function agreedWords({ done, open, late }: { done: number; open: number; late: number }): string {
  const all = done + open + late;
  return !all ? '' : done === all ? (all === 1 ? 'Done' : `All ${all} done`) : `${done} of ${all} done`;
}

/** Every one of them in the order of a heading. */
export function inOrder(of: readonly Meeting[], order: Order, today: string): Meeting[] {
  const left = (m: Meeting) => { const a = agreedIn(m.note, today); return a.late * 1000 + a.open * 10 + Math.min(9, a.done); };
  const by: Record<string, (a: Meeting, b: Meeting) => number> = {
    when: (a, b) => b.day.localeCompare(a.day) || (b.at?.from ?? 0) - (a.at?.from ?? 0),
    name: () => 0,
    project: (a, b) => (a.note?.project || '\uffff').localeCompare(b.note?.project || '\uffff'),
    agreed: (a, b) => left(b) - left(a),
    decided: (a, b) => (b.note?.decisions.length ?? 0) - (a.note?.decisions.length ?? 0),
  };
  return of.toSorted((a, b) => (order.up ? -1 : 1) * (by[order.by](a, b) || a.name.localeCompare(b.name)) || b.day.localeCompare(a.day));
}

export function List({ coming, were, today, acts, words, waiting, order, onOrder, near, onReady, more }: { coming: readonly Meeting[]; were: readonly Meeting[]; today: string; acts: MeetingActs; /** What Find holds. */ words: readonly string[]; /** The notes written up and not kept yet. */ waiting?: readonly string[]; order?: Order; onOrder?(next: Order): void; near(m: Meeting): void; onReady?(m: Meeting): void; more?: ReactNode }) {
  const row = (m: Meeting, i: number, of: readonly Meeting[]) => {
    const n = m.note;
    const agreed = agreedIn(n, today);
    const said = agreedWords(agreed);
    const talk = m.over ? 0 : (n?.agenda.filter((a) => !a.done).length ?? 0);
    const found = words.length ? foundIn(m, words) : null;
    const day = order || of[i - 1]?.day !== m.day ? (n && !n.dated ? 'No day' : shortDay(m.day, today)) : '';
    const when = <>{day && <b>{day}</b>}<span>{m.time || (day ? '' : 'No time')}</span></>;
    // What a meeting today needs is offered where what came of it will stand.
    const doing = !m.over && m.day === today && acts.canEdit;
    return (
      <Row
        key={m.key}
        lead={acts.canMove(m) ? <span className="g-cell pp-when"><button type="button" className="g-press" aria-label={`${m.name}: ${shortDay(m.day, today)}${m.time && `, ${m.time}`}. Move it`} onClick={(e) => openMenu(e.currentTarget, acts.when(m))}>{when}</button></span> : <span className="g-cell pp-when"><span>{when}</span></span>}
        name={m.name}
        say={found ? <>{found.before}<mark>{found.hit}</mark>{found.after}</> : (m.over && n && gist(n)) || undefined}
        facts={
          <>
            {n && waiting?.includes(n.path) && <span className="pp-waits">Waiting for you to keep it</span>}
            {m.people.length > 0 && <span>{listWords(m.people.length > 4 ? [...m.people.slice(0, 3), `${m.people.length - 3} more`] : m.people)}</span>}
            {!m.over && m.where && !/^https?:/i.test(m.where) && <span>{m.where}</span>}
            {talk > 0 && <span>{talk} to talk about</span>}
            {n?.project && <span data-below="xl">{n.project}</span>}
            {said && <span data-below="m">{said}{agreed.late > 0 && `, ${agreed.late} late`}</span>}
            {n && n.transcripts > 0 ? <span>Transcript</span> : n && n.recordings > 0 && <span>Recorded</span>}
            {m.series && <span>{m.series.cadence}</span>}
            {!n && m.event && <span>In your calendar</span>}
          </>
        }
        cells={
          <>
            <Cell from="xl">{n && (acts.canEdit ? <button type="button" className="g-press" data-empty={!n.project || undefined} aria-label={n.project ? `Its project: ${n.project}` : 'Put it with a project'} onClick={(e) => openMenu(e.currentTarget, acts.project(n))}>{n.project || 'No project'}</button> : n.project)}</Cell>
            {doing ? (
              <span className="g-cell pp-needs" data-from="m">
                {onReady && n && <Btn kind="quiet" onClick={() => onReady(m)}>Get ready</Btn>}
                {acts.canRecord(m) ? <Btn onClick={() => acts.record(m)}>{m.join ? 'Join and record' : 'Record'}</Btn> : <Btn onClick={() => acts.open(m)}>Start its note</Btn>}
              </span>
            ) : (
              <>
                <Cell from="m" stack>{said && <><Bricks {...agreed} most={12} /><span>{said}</span>{agreed.late > 0 && <span data-late>{agreed.late} late</span>}</>}</Cell>
                <Cell from="l" end>{n?.decisions.length || ''}</Cell>
              </>
            )}
          </>
        }
        title={n ? 'Open its note' : m.later ? 'Open the regular meeting' : 'Start its note'}
        onOpen={(e) => acts.open(m, A.whereOf(e))}
        onNear={n && (() => near(m))}
        menu={() => acts.menu(m)}
      />
    );
  };
  const all = [...coming, ...were];
  return (
    <>
      <Ledger name="Meetings" cols={COLS} order={order} onOrder={onOrder}>{order && inOrder(all, order, today).map(row)}</Ledger>
      {!order && [...(coming.length ? [{ name: 'Coming up', meetings: coming }] : []), ...byWeek(were, today)].map((g) => (
        <section key={g.name} className="pj-group">
          <h2 className="d-sub">{g.name}<span className="d-count">{g.meetings.length}</span></h2>
          <Ledger name={g.name} cols={COLS} bare>{g.meetings.map(row)}</Ledger>
        </section>
      ))}
      {more}
    </>
  );
}
