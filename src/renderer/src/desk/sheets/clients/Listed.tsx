// The clients as a list: what each has due next, their dates along the year, the papers that are in, what there is to do
// for them, and their letter, each changed where it stands.

import { useRef } from 'react';
import type { ClientSort } from '../../../../../shared/client-practice';
import { openMenu } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { MonthNames, type Months } from '../../kit/figures';
import { Cell, type Col, Ledger, type Order, Row, useMore } from '../../kit/parts';
import type { JobsApi } from '../../work/jobs';
import { walk } from '../people/walk';
import { isLateJob } from '../tasks/bits';
import { dateName, farWords, feeWords, kindWords, Letter, letterOut, NextDue, PapersIn, Year } from './bits';
import { clientMenu, type Known, papersMenu } from './data';

export function Listed({ of, over, order, onOrder, api, near, onRequest }: { of: readonly Known[]; over: Months | null; order: Order & { by: ClientSort }; onOrder(next: Order): void; api: JobsApi; near(k: Known): void; onRequest(k: Known): void }) {
  const root = useRef<HTMLDivElement>(null);
  const [most, foot] = useMore(of.length, JSON.stringify(order), 60);
  const { today, canEdit } = api;
  // A fact nobody's page says has no column.
  const letters = of.some((k) => k.row.letter !== null);
  const fees = of.some((k) => k.row.fee !== null);
  const cols: Col[] = [
    { id: 'name', label: 'Client', w: 'minmax(170px, 1.15fr)', sort: true },
    { id: 'next', label: 'Next due', w: 'minmax(130px, .85fr)', sort: true },
    ...(over ? [{ id: 'year', label: <MonthNames over={over} />, w: 'minmax(220px, 1.7fr)', from: 'l' as const }] : []),
    { id: 'outstanding', label: 'Papers', w: '96px', from: 'm', sort: true },
    { id: 'openTasks', label: 'To do', w: '58px', from: 'm', sort: true },
    ...(letters ? [{ id: 'letter', label: 'Letter', w: '84px', from: 'xl' as const, sort: true }] : []),
    ...(fees ? [{ id: 'fee', label: 'Fee', w: '62px', from: 'l' as const, end: true, sort: true }] : []),
  ];
  return (
    <div ref={root} onKeyDownCapture={(e) => walk(e, root.current, '[data-id]', '.d-row-main')}>
      <Ledger name="Clients" cols={cols} order={order} onOrder={onOrder}>
        {of.slice(0, most).map((k) => {
          const { client, row } = k;
          const late = k.tasks.filter(isLateJob).length;
          const papers = client.documents.length;
          return (
            <Row
              key={client.path}
              data={{ 'data-id': client.path }}
              name={client.name}
              facts={
                <>
                  {kindWords(k).map((w) => w && <span key={w}>{w}</span>)}
                  {k.waiting.length > 0 && <span data-below="m">{k.waiting.length} of {papers} papers to come</span>}
                  {k.tasks.length > 0 && <span data-below="m">{k.tasks.length} to do</span>}
                  {letterOut(k) && <span data-below="xl">Letter {row.letter ? 'sent' : 'to send'}</span>}
                </>
              }
              cells={
                <>
                  <Cell><NextDue next={k.next} api={api} under={k.next && <>{k.next.is === 'late' && <em>{farWords(k.next.date, today)}, </em>}{dateName(k.next)}</>} /></Cell>
                  {over && <Cell from="l"><Year dates={k.dates} over={over} api={api} name={`${client.name}: what is due`} /></Cell>}
                  <Cell from="m">{papers > 0 && <button type="button" className="g-press cl-papers" title="Tick in what has come" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, papersMenu(client, today, canEdit, () => onRequest(k)))}><PapersIn k={k} /></button>}</Cell>
                  <Cell from="m">{k.tasks.length > 0 && <span className="cl-todo"><b>{k.tasks.length}</b>{late > 0 && <small>{late} late</small>}</span>}</Cell>
                  {letters && <Cell from="xl"><Letter k={k} canEdit={canEdit} /></Cell>}
                  {fees && <Cell from="l" end>{feeWords(row.fee)}</Cell>}
                </>
              }
              onOpen={(e) => A.openPath(client.path, { where: A.whereOf(e) })}
              onNear={() => near(k)}
              menu={() => clientMenu(client, today, canEdit, () => onRequest(k))}
            />
          );
        })}
      </Ledger>
      {foot}
    </div>
  );
}
