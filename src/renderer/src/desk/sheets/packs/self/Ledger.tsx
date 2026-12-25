// Habits as a ruled ledger: a line each, a box a day, ticked where it stands. Tab stops once a line, on today; the
// arrows walk the other days.

import type { KeyboardEvent, ReactNode } from 'react';
import { openMenu, type MenuItem } from '../../../../components/Menu';
import { useApp } from '../../../../state/store';
import { todayIso } from '../../../../../../shared/health';
import { Tool } from '../../../kit/parts';
import { dayLong } from './days';

interface LedgerRow {
  key: string;
  name: ReactNode;
  /** The name in words, where it is more than words. */
  called?: string;
  /** What stands under the name. */
  say?: ReactNode;
  /** Done, not done, or nothing said, for each of the ledger's days. */
  days: (boolean | null)[];
  run: ReactNode;
  menu?(): MenuItem[];
  onDay?(day: string, was: boolean | null): void;
}

const WORDS = (yes: boolean | null) => (yes === null ? 'nothing yet' : yes ? 'done' : 'not done');

export function Ledger({ name, days, rows, runs = 'In a row' }: { name: string; days: string[]; rows: LedgerRow[]; runs?: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const today = todayIso();
  const stop = days.includes(today) ? today : days.at(-1);
  const walk = (e: KeyboardEvent<HTMLTableSectionElement>) => {
    const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    const box = (e.target as HTMLElement).closest('td');
    if (!step || !box?.dataset.day) return;
    const row = box.parentElement as HTMLTableRowElement;
    const next = (row.parentElement as HTMLTableSectionElement).rows[row.sectionRowIndex + step[0]]?.cells[box.cellIndex + step[1]]?.querySelector<HTMLElement>('.d-tick');
    if (!next) return;
    e.preventDefault();
    next.focus();
  };
  return (
    <div className="d-table-box">
      <table className="d-table ps-ledger" aria-label={name} data-long={days.length > 7 || undefined}>
        <thead>
          <tr>
            <th>{name}</th>
            {days.map((d) => (
              <th key={d} data-day={d} aria-label={dayLong(d, today)} data-today={d === today || undefined}>
                <span>{new Date(`${d}T12:00:00`).toLocaleDateString('en-AU', { weekday: 'narrow' })}</span>
                {Number(d.slice(8))}
              </th>
            ))}
            <th data-n>{runs}</th>
            <th aria-label="More" />
          </tr>
        </thead>
        <tbody onKeyDown={walk}>
          {rows.map((r) => (
            <tr key={r.key} onContextMenu={r.menu && ((e) => (e.preventDefault(), openMenu(e, r.menu!())))}>
              <td>
                {r.name}
                {r.say && <small>{r.say}</small>}
              </td>
              {r.days.map((yes, i) => {
                const says = `${dayLong(days[i], today)}: ${WORDS(yes)}`;
                return (
                  <td key={days[i]} data-day={days[i]}>
                    <button type="button" role="checkbox" className="d-tick" aria-checked={yes === null ? false : yes || 'mixed'} aria-label={`${r.called ?? r.name}, ${says}`} title={says} tabIndex={days[i] === stop ? 0 : -1} disabled={!canEdit || !r.onDay || days[i] > today} onClick={() => r.onDay?.(days[i], yes)} />
                  </td>
                );
              })}
              <td data-n>{r.run}</td>
              <td>{r.menu && <Tool icon="more" name="More" onClick={(e) => openMenu(e.currentTarget, r.menu!())} />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
