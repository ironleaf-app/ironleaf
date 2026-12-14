// SPDX-License-Identifier: AGPL-3.0-or-later
// The Clients view (4.0 client practice kit): the Client type's page. Every client with their next deadline, the
// documents still to come and their open tasks, in a table sorted by any column (a button in each header, aria-sort on
// the sorted one, as Modern Web Guidance's sortable-table has it); a row opens the client's page. The Deadlines tab puts
// every client's deadlines on a month, from each client's settings (src/shared/client-practice.ts).

import { useMemo, useRef, useState } from 'react';
import { clientDeadlines, clientRow, dayDue, deadlineWords, movedDeadline, shortDay, sortClientRows, type Client, type ClientRow, type ClientSort, type Deadline } from '../../../../shared/client-practice';
import { EmptyState } from '../../components/EmptyState';
import { Icon } from '../../components/Icon';
import { PageHead } from '../../components/PageHead';
import { RoomStats } from '../../components/RoomStats';
import * as A from '../../state/actions';
import { clientTasks, getReadyChoose, useClients, useOpenTasks } from '../../state/clients';
import { newNoteOfType } from '../../state/noteTypes';
import { todayIso } from '../../state/starterTemplates';
import { useApp } from '../../state/store';
import type * as W from '../../state/workspace';
import '../../styles/clients.css';

const dateOf = (iso: string) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
const offsetOf = (iso: string, today: string) => Math.round((dateOf(iso).getTime() - dateOf(today).getTime()) / 86_400_000);
const dueWords = dayDue;

const COLUMNS: { key: ClientSort | null; label: string; number?: boolean; wide?: boolean }[] = [
  { key: 'name', label: 'Client' },
  { key: null, label: 'Entities', wide: true },
  { key: null, label: 'BAS', wide: true },
  { key: 'next', label: 'Next due' },
  { key: 'outstanding', label: 'Documents to come', number: true },
  { key: 'openTasks', label: 'Open tasks', number: true },
  { key: 'fee', label: 'Fee', number: true },
];

const money = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 });

export function ClientsView({ tab: _tab }: { tab: W.TabState }) {
  const clients = useClients();
  const tasks = useOpenTasks();
  const byPath = useApp((s) => s.byPath);
  const canEdit = useApp((s) => s.canEdit);
  const today = todayIso();
  const [part, setPart] = useState<'list' | 'deadlines'>('list');
  const [sort, setSort] = useState<{ by: ClientSort; dir: 'asc' | 'desc' }>({ by: 'next', dir: 'asc' });
  const status = useRef<HTMLParagraphElement>(null);

  const rows = useMemo(() => (clients ?? []).map((c) => clientRow(c, today, tasks ? clientTasks(c, tasks, byPath).length : 0)), [clients, tasks, byPath, today]);
  const sorted = useMemo(() => sortClientRows(rows, sort.by, sort.dir), [rows, sort]);
  const fortnight = rows.filter((r) => r.next && offsetOf(r.next.date, today) <= 14).length;
  const docs = rows.reduce((n, r) => n + r.outstanding, 0);
  const open = rows.reduce((n, r) => n + r.openTasks, 0);
  const newClient = () => void newNoteOfType('client', { where: 'tab' });

  const sortBy = (key: ClientSort, label: string) => {
    const dir = sort.by === key && sort.dir === 'asc' ? 'desc' : 'asc';
    setSort({ by: key, dir });
    if (status.current) status.current.textContent = `Sorted by ${label}, ${dir === 'asc' ? 'ascending' : 'descending'}, ${rows.length === 1 ? '1 client' : `${rows.length} clients`}`;
  };

  return (
    <div className="sv-page cl-page nt-teal">
      <PageHead
        className="sv-head nt-head rm31-head rm-view"
        icon="briefcase"
        title="Clients"
        count={clients?.length ?? null}
        lead="Every client with their next deadline, the documents still to come and their open tasks. Deadlines come from each client’s settings and the ATO’s 2026-27 dates."
        stats={
          <RoomStats
            label="Across your clients"
            items={[
              { n: fortnight, label: 'due in 2 weeks', tone: fortnight ? 'due' : 'none', run: () => setPart('deadlines') },
              { n: docs, label: docs === 1 ? 'document to come' : 'documents to come', tone: docs ? 'wait' : 'none', run: () => (setPart('list'), setSort({ by: 'outstanding', dir: 'desc' })) },
              { n: open, label: open === 1 ? 'open task' : 'open tasks', tone: open ? 'note' : 'none', run: () => (setPart('list'), setSort({ by: 'openTasks', dir: 'desc' })) },
            ]}
          />
        }
        actions={
          <div className="sv-tools">
            <div className="cl-parts" role="tablist" aria-label="Show">
              <button type="button" role="tab" aria-selected={part === 'list'} className="cl-part" onClick={() => setPart('list')}>
                <Icon name="table" size={14} /> List
              </button>
              <button type="button" role="tab" aria-selected={part === 'deadlines'} className="cl-part" onClick={() => setPart('deadlines')}>
                <Icon name="calendar" size={14} /> Deadlines
              </button>
            </div>
            <button type="button" className="sv-tool" onClick={() => void getReadyChoose()} disabled={!rows.length}>
              <Icon name="sparkle" size={14} /> Get ready for a client
            </button>
            {canEdit && (
              <button type="button" className="sv-tool nt-new" onClick={newClient}>
                <Icon name="plus" size={14} /> New client
              </button>
            )}
          </div>
        }
      />
      <p ref={status} className="cl-status" role="status" aria-live="polite" />
      <div className="sv-body cl-body">
        {clients === null ? (
          <p className="cl-wait" role="status">Reading your clients…</p>
        ) : !clients.length ? (
          <EmptyState icon="briefcase" title="No clients yet." line="Add a client to keep their entities, deadlines, documents and meetings in one place. Never their tax file number." action={canEdit ? { label: 'New client', icon: 'plus', run: newClient } : undefined} />
        ) : part === 'list' ? (
          <ClientTable rows={sorted} sort={sort} sortBy={sortBy} today={today} />
        ) : (
          <DeadlineMonth clients={clients} today={today} />
        )}
      </div>
    </div>
  );
}

function ClientTable({ rows, sort, sortBy, today }: { rows: ClientRow[]; sort: { by: ClientSort; dir: 'asc' | 'desc' }; sortBy(key: ClientSort, label: string): void; today: string }) {
  return (
    <div className="cl-table-wrap">
      <table className="cl-table">
        <caption className="cl-caption">Clients, {rows.length}</caption>
        <thead>
          <tr>
            {COLUMNS.map((c) => (
              <th key={c.label} scope="col" className={[c.number && 'is-number', c.wide && 'cl-wide'].filter(Boolean).join(' ') || undefined} aria-sort={c.key && sort.by === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
                {c.key ? (
                  <button type="button" className="cl-sort" onClick={() => sortBy(c.key!, c.label)}>
                    {c.label}
                    <Icon name="chevronDown" size={11} className="cl-sort-mark" />
                  </button>
                ) : (
                  <span className="cl-th">{c.label}</span>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const due = r.next ? dueWords(r.next.date, today) : null;
            return (
              <tr key={r.path}>
                <th scope="row" className="cl-name">
                  <button type="button" className="cl-open" title={`Open ${r.name} (Ctrl for a new tab)`} onClick={(e) => A.openPath(r.path, { where: e.ctrlKey || e.metaKey ? 'tab' : 'current' })}>
                    {r.name}
                  </button>
                </th>
                <td className="cl-wide">{r.entities}</td>
                <td className="cl-wide">{r.bas}</td>
                <td className="cl-next">
                  {r.next && due ? (
                    <>
                      <span className={`cl-day${due.tone === 'attention' ? ' is-late' : ''}`}>{due.words}</span>
                      <span className="cl-what">{deadlineWords(r.next)}</span>
                    </>
                  ) : (
                    <span className="cl-quiet">None in 2026-27</span>
                  )}
                </td>
                <td className={`is-number${r.outstanding ? '' : ' cl-quiet'}`}>{r.outstanding}</td>
                <td className={`is-number${r.openTasks ? '' : ' cl-quiet'}`}>{r.openTasks}</td>
                <td className={`is-number${r.fee === null ? ' cl-quiet' : ''}`}>{r.fee === null ? 'Not set' : money.format(r.fee)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const iso = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** Every client's deadlines on a month, Monday first; a deadline opens its client. */
function DeadlineMonth({ clients, today }: { clients: Client[]; today: string }) {
  const [at, setAt] = useState(() => ({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 }));
  const first = iso(at.y, at.m, 1);
  const days = new Date(at.y, at.m + 1, 0).getDate();
  const last = iso(at.y, at.m, days);
  const byDay = useMemo(() => {
    const out = new Map<string, (Deadline & { client: Client })[]>();
    for (const c of clients) for (const d of clientDeadlines(c, first, last)) out.set(d.date, [...(out.get(d.date) ?? []), { ...d, client: c }]);
    return out;
  }, [clients, first, last]);
  const lead = (new Date(at.y, at.m, 1).getDay() + 6) % 7;
  const cells: (string | null)[] = [...Array.from({ length: lead }, () => null), ...Array.from({ length: days }, (_, i) => iso(at.y, at.m, i + 1))];
  while (cells.length % 7) cells.push(null);
  const move = (n: number) => setAt(({ y, m }) => ({ y: m + n < 0 ? y - 1 : m + n > 11 ? y + 1 : y, m: (m + n + 12) % 12 }));
  const count = [...byDay.values()].reduce((n, l) => n + l.length, 0);
  return (
    <section className="cl-month" aria-labelledby="cl-month-h">
      <header className="cl-month-head">
        <h2 id="cl-month-h">
          {MONTHS[at.m]} {at.y}
        </h2>
        <span className="cl-quiet">{count === 1 ? '1 deadline' : `${count} deadlines`}</span>
        <span className="cl-month-move">
          <button type="button" className="icon-button" aria-label="Last month" title="Last month" onClick={() => move(-1)}>
            <Icon name="back" size={15} />
          </button>
          <button type="button" className="button" onClick={() => setAt({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 })}>
            This month
          </button>
          <button type="button" className="icon-button" aria-label="Next month" title="Next month" onClick={() => move(1)}>
            <Icon name="forward" size={15} />
          </button>
        </span>
      </header>
      <div className="cl-grid" role="grid" aria-label={`Deadlines in ${MONTHS[at.m]} ${at.y}`}>
        <div className="cl-week" role="row">
          {WEEK.map((w) => (
            <span key={w} role="columnheader" className="cl-weekday">
              {w}
            </span>
          ))}
        </div>
        {Array.from({ length: cells.length / 7 }, (_, r) => (
          <div key={r} className="cl-week" role="row">
            {cells.slice(r * 7, r * 7 + 7).map((day, i) => {
              const list = day ? (byDay.get(day) ?? []) : [];
              return (
                <div key={day ?? `x${r}-${i}`} role="gridcell" className={`cl-day-cell${!day ? ' is-blank' : ''}${day === today ? ' is-today' : ''}${day && day < today ? ' is-past' : ''}`} aria-label={day ? `${shortDay(day, today)}: ${list.length ? `${list.length} due` : 'nothing due'}` : undefined}>
                  {day && <span className="cl-day-n">{Number(day.slice(8))}</span>}
                  {list.map((d) => (
                    <button key={`${d.client.path}:${d.id}`} type="button" className="cl-chip" title={`${d.client.name}: ${deadlineWords(d)}${movedDeadline(d) ? ` (the ATO lists ${shortDay(d.listed, today)}; it falls on a weekend or public holiday)` : ''}`} onClick={() => A.openPath(d.client.path, { where: 'current' })}>
                      <span className="cl-chip-client">{d.client.name}</span>
                      <span className="cl-chip-what">{d.what}</span>
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}
