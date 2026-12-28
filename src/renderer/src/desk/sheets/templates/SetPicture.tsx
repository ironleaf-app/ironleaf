// The page a whole set opens on, with the set's own examples on it: a board, a table, a month or cards.

import type { ReactNode } from 'react';
import { colourOf, propSaid, type PropBook } from '../../../../../shared/prop-book';
import type { FirstPage } from '../../../../../shared/template-makes';
import { columnLabel, groupBoard, monthGrid, monthWords, placeOnDays, valueOf, valueText, type ViewDef, type ViewRow } from '../../../../../shared/views';
import { called } from '../places/parts';
import { Choices } from '../view/Choice';
import { isMoney } from '../../../../../shared/in-common';
import { dayOf, isStatusField, worked } from '../view/values';
import { footOf, inMoney } from '../view/totals';

interface Of {
  def: ViewDef;
  rows: ViewRow[];
  /** Its choices' colours. */
  book: PropBook;
}
/** Said to be a choice, or one by its name, as the app itself draws it. */
const isChoice = (book: PropBook, c = '') => !!propSaid(book, c)?.choices || isStatusField(c);
const said = (r: ViewRow, c: string, book: PropBook) => {
  const v = valueOf(r, c);
  return isChoice(book, c) ? <Choices value={v} prop={c} book={book} /> : typeof v === 'number' && isMoney(c) ? inMoney(v) : worked(v);
};

const Thing = ({ r, cols, book }: { r: ViewRow; cols: readonly string[]; book: PropBook }) => (
  <li>
    <b>{called(r.title)}</b>
    {cols.map((c) => <span key={c}>{said(r, c, book)}</span>)}
  </li>
);

const Board = ({ def, rows, book }: Of) => (
  <div className="tp-board">
    {groupBoard(rows, def).filter((g) => g.key).map((g) => (
      <div key={g.key}>
        <strong>{isChoice(book, def.groupBy) ? <Choices value={g.label} prop={def.groupBy!} book={book} /> : g.label}<small>{g.rows.length}</small></strong>
        <ul>{g.rows.map((r) => <Thing key={r.path} r={r} cols={def.cardProps} book={book} />)}</ul>
      </div>
    ))}
  </div>
);

function Table({ def, rows, book }: Of) {
  const cols = def.columns.slice(0, 3);
  const end = (v: unknown) => typeof v === 'number' || undefined;
  return (
    <table className="tp-table">
      <thead><tr><th>Name</th>{cols.map((c) => <th key={c} data-end={end(valueOf(rows[0], c))}>{columnLabel(def, c)}</th>)}</tr></thead>
      <tbody>
        {(def.groupBy ? groupBoard(rows, def).filter((g) => g.rows.length) : [{ key: '', label: '', rows }]).map((g) => [
          g.key && <tr key={g.key} className="tp-group"><td colSpan={cols.length + 1}>{isChoice(book, def.groupBy) ? <Choices value={g.label} prop={def.groupBy!} book={book} /> : g.label}</td></tr>,
          ...g.rows.map((r) => <tr key={r.path}><td>{called(r.title)}</td>{cols.map((c) => <td key={c} data-end={end(valueOf(r, c))}>{said(r, c, book)}</td>)}</tr>),
        ])}
      </tbody>
      {Object.keys(def.summaries).length > 0 && <tfoot><tr><td>In all</td>{cols.map((c) => <td key={c} data-end>{def.summaries[c] && footOf(rows, c, def.summaries[c])}</td>)}</tr></tfoot>}
    </table>
  );
}

function Month({ def, rows, book, today, big }: Of & { today: string; big?: boolean }) {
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
          <li key={d.iso} data-out={!d.inMonth || undefined} data-today={d.today || undefined}>{d.date}{byDay.get(d.iso)?.map((r) => <i key={r.path} data-c={((c) => (c ? colourOf(book, c, valueText(valueOf(r, c))) : undefined))(def.cardProps.find((c) => isChoice(book, c)))} />)}</li>
        ))}
      </ol>
      {big && (
        <table className="tp-table">
          <tbody>{days.flatMap((d) => byDay.get(d)!.map((r) => <tr key={r.path}><td><span className="d-when">{dayOf(d)}</span></td><td><b>{called(r.title)}</b></td>{def.cardProps.map((c) => <td key={c}>{said(r, c, book)}</td>)}</tr>))}</tbody>
        </table>
      )}
    </div>
  );
}

const Cards = ({ def, rows, book }: Of) => <ul className="tp-cards">{rows.map((r) => <Thing key={r.path} r={r} cols={def.columns} book={book} />)}</ul>;

/** `big` is beside the list, with room for more words. */
export function SetPicture({ of: first, book, today, big }: { of: Extract<FirstPage, { def: ViewDef }>; book: PropBook; today: string; big?: boolean }): ReactNode {
  const of: Of = { ...first, book };
  if (of.def.layout === 'board') return <Board {...of} />;
  if (of.def.layout === 'calendar') return <Month {...of} today={today} big={big} />;
  if (of.def.layout === 'cards') return <Cards {...of} />;
  return <Table {...of} />;
}
