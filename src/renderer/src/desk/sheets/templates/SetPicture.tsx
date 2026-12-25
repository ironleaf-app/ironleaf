// The page a whole set opens on, with the set's own examples on it: a board, a table, a month or cards.

import type { ReactNode } from 'react';
import type { FirstPage } from '../../../../../shared/template-makes';
import { columnLabel, groupBoard, monthGrid, monthWords, placeOnDays, summarize, summaryText, valueOf, type ViewDef, type ViewRow } from '../../../../../shared/views';
import { called } from '../places/parts';
import { dayOf, worked } from '../view/values';

interface Of {
  def: ViewDef;
  rows: ViewRow[];
}

const Thing = ({ r, cols }: { r: ViewRow; cols: readonly string[] }) => (
  <li>
    <b>{called(r.title)}</b>
    {cols.map((c) => <span key={c}>{worked(valueOf(r, c))}</span>)}
  </li>
);

const Board = ({ def, rows }: Of) => (
  <div className="tp-board">
    {groupBoard(rows, def).filter((g) => g.key).map((g) => (
      <div key={g.key}>
        <strong>{g.label}<small>{g.rows.length}</small></strong>
        <ul>{g.rows.map((r) => <Thing key={r.path} r={r} cols={def.cardProps} />)}</ul>
      </div>
    ))}
  </div>
);

function Table({ def, rows }: Of) {
  const cols = def.columns.slice(0, 3);
  const end = (v: unknown) => typeof v === 'number' || undefined;
  return (
    <table className="tp-table">
      <thead><tr><th>Name</th>{cols.map((c) => <th key={c} data-end={end(valueOf(rows[0], c))}>{columnLabel(def, c)}</th>)}</tr></thead>
      <tbody>{rows.map((r) => <tr key={r.path}><td>{called(r.title)}</td>{cols.map((c) => <td key={c} data-end={end(valueOf(r, c))}>{worked(valueOf(r, c))}</td>)}</tr>)}</tbody>
      {Object.keys(def.summaries).length > 0 && <tfoot><tr><td>In all</td>{cols.map((c) => <td key={c} data-end>{def.summaries[c] && summaryText(summarize(rows, c, def.summaries[c]))}</td>)}</tr></tfoot>}
    </table>
  );
}

function Month({ def, rows, today, big }: Of & { today: string; big?: boolean }) {
  const { byDay } = placeOnDays(rows, def.dateProp);
  const days = Array.from(byDay.keys()).sort();
  // The month that holds the most of them.
  const held = (month: string) => days.filter((d) => d.startsWith(month)).length;
  const month = days.map((d) => d.slice(0, 7)).reduce((most, m) => (held(m) > held(most) ? m : most));
  const [y, m] = month.split('-').map(Number);
  return (
    <div className="tp-month">
      <strong>{monthWords(y, m - 1)}</strong>
      <ol>
        {monthGrid(y, m - 1, today).flat().map((d) => (
          <li key={d.iso} data-out={!d.inMonth || undefined} data-today={d.today || undefined}>{d.date}{byDay.get(d.iso)?.map((r) => <i key={r.path} />)}</li>
        ))}
      </ol>
      {big && (
        <table className="tp-table">
          <tbody>{days.flatMap((d) => byDay.get(d)!.map((r) => <tr key={r.path}><td><span className="d-when">{dayOf(d)}</span></td><td><b>{called(r.title)}</b></td>{def.cardProps.map((c) => <td key={c}>{worked(valueOf(r, c))}</td>)}</tr>))}</tbody>
        </table>
      )}
    </div>
  );
}

const Cards = ({ def, rows }: Of) => <ul className="tp-cards">{rows.map((r) => <Thing key={r.path} r={r} cols={def.columns} />)}</ul>;

/** `big` is beside the list, with room for more words. */
export function SetPicture({ of, today, big }: { of: Extract<FirstPage, Of>; today: string; big?: boolean }): ReactNode {
  if (of.def.layout === 'board') return <Board {...of} />;
  if (of.def.layout === 'calendar') return <Month {...of} today={today} big={big} />;
  if (of.def.layout === 'cards') return <Cards {...of} />;
  return <Table {...of} />;
}
