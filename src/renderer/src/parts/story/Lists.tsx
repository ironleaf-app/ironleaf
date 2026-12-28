// What there was on a day: the notes as they were then, what was still to do, and how the projects stood.

import { useMemo, useState, type MouseEvent } from 'react';
import { dayLabel, dayWords } from '../../../../shared/days';
import { dateOf, isoOf } from '../../../../shared/hub';
import { todoThen, upTo, type Day, type State, type Then } from '../../../../shared/rewind';
import { stripDepMarks } from '../../../../shared/task-deps';
import { plural } from '../../../../shared/words';
import { Run } from '../../desk/kit/figures';
import { Btn, Cell, Ledger, None, Part, Row, Rows, Tick, useMore, type Col, type Order } from '../../desk/kit/parts';
import { called } from '../../desk/sheets/places/parts';
import type { MenuItem } from '../../components/Menu';
import * as A from '../../state/actions';

const SAYS: Record<State, string> = { changed: 'Different now', gone: 'Gone since', new: 'Not yet written', same: 'As it is now', unkept: 'Words not kept' };
const COLS: readonly Col[] = [
  { id: 'pick', w: '20px' },
  { id: 'name', label: 'Note', w: 'minmax(0, 1fr)', sort: true },
  { id: 'state', label: 'Since then', w: '136px', sort: true, from: 'm' },
  { id: 'last', label: 'Last changed', w: '124px', sort: true, end: true, from: 'l' },
];
const day = (t: number) => dayLabel(dateOf(isoOf(t)));

/** Words from a copy, without a task's marks and with its days said as days. */
const plain = (words: string) =>
  stripDepMarks(words)
    .replace(/\s?✅\s?\d{4}-\d{2}-\d{2}/g, '')
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, (iso) => dayWords(dateOf(iso)))
    .replace(/\[\[(?:[^\]|]{0,200}\|)?([^\]|]{0,200})\]\]/g, '$1')
    .replace(/\*\*|==|`/g, '');

/** Whether a note can be put back as it was. */
export const canGoBack = (x: Then) => x.copy >= 0 && x.state !== 'same';

export function NotesThen({ of, t, chosen, onChoose, onOpen, menu, find }: { of: readonly Then[]; t: number; chosen: ReadonlySet<string>; onChoose(path: string, on: boolean): void; onOpen(x: Then): void; menu(x: Then): MenuItem[]; find: string }) {
  const [order, setOrder] = useState<Order | undefined>();
  const sorted = useMemo(() => {
    const by = { name: (a: Then, b: Then) => a.note.title.localeCompare(b.note.title), state: (a: Then, b: Then) => SAYS[a.state].localeCompare(SAYS[b.state]), last: (a: Then, b: Then) => b.note.changed - a.note.changed }[order?.by ?? 'last']!;
    const list = of.toSorted((a, b) => by(a, b) || a.note.title.localeCompare(b.note.title));
    return order?.up ? list.reverse() : list;
  }, [of, order]);
  const [most, foot] = useMore(sorted.length, find);
  return (
    <>
      <Ledger name="The notes on that day" cols={COLS} order={order} onOrder={setOrder}>
        {sorted.slice(0, most).map((x) => {
          const n = x.note;
          const at = x.copy >= 0 ? n.at[x.copy] : t;
          const said = x.state === 'unkept' || x.state === 'new' ? '' : n.said[Math.max(0, upTo(n.said.map((s) => s[0]), at))]?.[1];
          const name = n.names?.find(([until]) => until > t)?.[1];
          const folder = n.path.split('/').slice(0, -1).join(' / ');
          return (
            <Row
              key={n.path}
              name={called(name ?? n.title)}
              say={said ? plain(said) : undefined}
              facts={<>{folder && <span>{folder}</span>}{name && <span>now called {called(n.title)}</span>}<span data-below="m">{SAYS[x.state]}</span></>}
              on={chosen.has(n.path)}
              tick={<Tick on={chosen.has(n.path)} name={`Choose ${called(n.title)}`} disabled={!canGoBack(x)} onChange={(on) => onChoose(n.path, on)} />}
              data={{ 'data-path': n.path }}
              onOpen={() => onOpen(x)}
              menu={() => menu(x)}
              cells={
                <>
                  <Cell from="m">{x.state === 'changed' ? <b>{SAYS.changed}</b> : x.state === 'gone' ? <b className="x-story-gone">{SAYS.gone}</b> : SAYS[x.state]}</Cell>
                  <Cell from="l" end>{n.here ? day(n.changed) : `Gone ${day(n.went ?? n.changed)}`}</Cell>
                </>
              }
            />
          );
        })}
      </Ledger>
      {foot}
    </>
  );
}

const SOME = 12;

/** `known`: some words from then are kept, so an empty list means something. */
export function TodosThen({ of, t, today, known }: { of: Day['todos']; t: number; today: string; known: boolean }) {
  const [all, setAll] = useState(false);
  const rows = useMemo(() => of.map((x) => ({ ...x, then: todoThen(x.todo, t) })).sort((a, b) => (a.then.due ?? '9').localeCompare(b.then.due ?? '9') || a.then.words.localeCompare(b.then.words)), [of, t]);
  const done = rows.filter((r) => r.now === 'done').length;
  const now = t >= Date.now();
  return (
    <Part name={now ? 'Still to do' : 'What was still to do'} count={rows.length}>
      {!known ? (
        <None title="What was still to do isn’t known.">No note’s words are kept from then.</None>
      ) : !rows.length ? (
        <None title={now ? 'Nothing is waiting to be done.' : 'Nothing was waiting to be done.'}>As far as the copies kept from then show.</None>
      ) : (
        <>
          {!now && <p className="x-story-sum">{done ? `${done === rows.length ? (done === 1 ? 'It is' : 'All of them are') : `${done} of them ${done === 1 ? 'is' : 'are'}`} done now.` : 'None of them is done yet.'}</p>}
          <Rows name="To do then">
            {rows.slice(0, all ? undefined : SOME).map((r, i) => (
              <Row
                key={i}
                name={plain(r.then.words)}
                done={r.now === 'done'}
                facts={<><span>{called(r.note.title)}</span>{r.then.due && <span>due {dayLabel(dateOf(r.then.due))}</span>}</>}
                aside={r.now === 'done' ? `done ${day(r.todo.to!)}` : r.now === 'gone' ? 'taken out since' : r.then.due && r.then.due < today ? 'still to do, late' : 'still to do'}
                late={r.now === 'open' && !!r.then.due && r.then.due < today}
                onOpen={r.note.here ? (e: MouseEvent) => A.openPath(r.note.path, { where: A.whereOf(e) }) : undefined}
              />
            ))}
          </Rows>
          {!all && rows.length > SOME && <Btn kind="quiet" onClick={() => setAll(true)}>Show all {rows.length}</Btn>}
        </>
      )}
    </Part>
  );
}

const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase());

export function ProjectsThen({ of, t }: { of: Day['projects']; t: number }) {
  if (!of.length) return null;
  const now = t >= Date.now();
  return (
    <Part name={now ? 'Projects as they stand' : 'Projects as they stood'} count={of.length}>
      <Rows name="Projects then">
        {of.map(({ note, then, now: since }) => {
          const next = then.dates[0];
          const steps = then.done + then.open;
          // The bar goes by the page's own figure when it gives one, so that is said where the steps say otherwise.
          const own = then.part !== null && (!steps || then.part !== then.done / steps);
          return (
            <Row
              key={note.path}
              name={called(note.title)}
              say={<>{steps ? `${then.done} of ${plural(steps, 'step')} done` : 'No steps yet'}{!now && since && (since.done !== then.done || since.open !== then.open) && `, and ${since.done} of ${since.done + since.open} now`}{!since && ', and gone since'}</>}
              facts={<>{(then.health || then.status) && <span>{cap(then.health ?? then.status!)}</span>}{own && <span>its page {now ? 'says' : 'said'} {Math.round(then.part! * 100)}%</span>}{next && <span>next was {next.what}, {dayLabel(dateOf(next.day))}</span>}</>}
              lead={<span className="x-story-run"><Run part={since?.part ?? then.part} was={now ? null : then.part} name={`${note.title}, how far along`} /></span>}
              onOpen={note.here ? (e: MouseEvent) => A.openPath(note.path, { where: A.whereOf(e) }) : undefined}
            />
          );
        })}
      </Rows>
    </Part>
  );
}
