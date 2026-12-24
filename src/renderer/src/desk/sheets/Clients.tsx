// The practice's clients: who is due next, what they still have to send in and what is open for them, as a list or on a
// month. The dates come from each client's settings (shared/client-practice.ts).

import { useMemo, useState } from 'react';
import { clientDeadlines, clientRow, dayDue, deadlineWords, movedDeadline, shortDay, sortClientRows, type Client, type ClientRow, type ClientSort, type Deadline } from '../../../../shared/client-practice';
import { isoDay } from '../../../../shared/days';
import * as A from '../../state/actions';
import { clientTasks, getReadyChoose, getReadyFor, useClients, useOpenTasks } from '../../state/clients';
import { fileMenu } from '../../state/menus';
import { newNoteOfType } from '../../state/noteTypes';
import { useApp } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { Btn, None, Pick, PickOne, SheetPage, Wait } from '../kit/parts';
import { factWords } from '../words';
import { Ledger } from './packs/pw/parts';
import { many } from './today/say';
import { Month } from './view/Month';
import type { Book } from './view/book';

const ORDERS: { by: ClientSort; dir: 'asc' | 'desc'; label: string }[] = [
  { by: 'next', dir: 'asc', label: 'Next due first' },
  { by: 'name', dir: 'asc', label: 'By name' },
  { by: 'outstanding', dir: 'desc', label: 'Most papers to come first' },
  { by: 'openTasks', dir: 'desc', label: 'Most to do first' },
  { by: 'fee', dir: 'desc', label: 'Biggest fee first' },
];
const money = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 });
const soon = (iso: string, today: string) => Date.parse(iso) - Date.parse(today) <= 14 * 86_400_000;

type Due = Deadline & { client: Client };
const refuse = () => undefined;
/** The deadlines as the month draws them. The tax office sets the days, so nothing is moved here. */
const dueBook = (today: string): Book<Due> => ({
  nameKey: 'what',
  id: (d) => `${d.client.path}:${d.id}`,
  name: (d) => `${d.client.name}: ${d.what}`,
  label: () => 'Due',
  kind: () => 'date',
  draw: () => null,
  words: () => '',
  day: (d) => d.date,
  can: () => false,
  set: refuse,
  used: () => [],
  open: (d, e) => A.openPath(d.client.path, { where: e?.ctrlKey || e?.metaKey || e?.button === 1 ? 'tab' : 'current' }),
  menu: (d) => [
    { heading: movedDeadline(d) ? `Listed for ${shortDay(d.listed, today)}, a day off` : deadlineWords(d) },
    { label: `Get ready for ${d.client.name}`, icon: 'sparkle', run: () => getReadyFor(d.client) },
    ...fileMenu(d.client.path),
  ],
  owns: () => false,
  bin: refuse,
  done: () => false,
  late: (d) => d.date < today,
  lift: refuse,
  held: () => null,
});

export function Clients({ tab }: { tab: TabState }) {
  const clients = useClients();
  const tasks = useOpenTasks();
  const byPath = useApp((s) => s.byPath);
  const canEdit = useApp((s) => s.canEdit);
  const today = isoDay(new Date());
  const [look, setLook] = useState<'list' | 'month'>('list');
  const [order, setOrder] = useState(ORDERS[0]);
  const rows = useMemo(() => (clients ?? []).map((c) => clientRow(c, today, tasks ? clientTasks(c, tasks, byPath).length : 0)), [clients, tasks, byPath, today]);
  const sorted = useMemo(() => sortClientRows(rows, order.by, order.dir), [rows, order]);
  const dues = useMemo<Due[]>(() => (clients ?? []).flatMap((client) => clientDeadlines(client).map((d) => ({ ...d, client }))), [clients]);
  const book = useMemo(() => dueBook(today), [today]);
  const add = () => void newNoteOfType('client', { where: 'tab' });

  const close = rows.filter((r) => r.next && soon(r.next.date, today)).length;
  const papers = rows.reduce((n, r) => n + r.outstanding, 0);
  const lede = [
    `${many(rows.length, true)} ${rows.length === 1 ? 'client' : 'clients'}${close ? `, ${many(close)} with something due in the next fortnight` : ', and nothing due in the next fortnight'}.`,
    papers ? `${many(papers, true)} ${papers === 1 ? 'paper is' : 'papers are'} still to come in.` : '',
  ].filter(Boolean).join(' ');
  const when = (r: ClientRow) => {
    if (!r.next) return 'Nothing listed';
    const due = dayDue(r.next.date, today);
    return <><span data-tone={due.tone === 'attention' ? 'late' : undefined}>{factWords(due.words)}</span><small>{deadlineWords(r.next)}</small></>;
  };

  return (
    <SheetPage
      tab={tab}
      title="Clients"
      room="wide"
      lede={rows.length > 0 && lede}
      acts={canEdit && rows.length > 0 && <><Btn onClick={() => void getReadyChoose()}>Get ready for one</Btn><Btn kind="main" onClick={add}>New client</Btn></>}
    >
      {!clients ? (
        <Wait />
      ) : !rows.length ? (
        <None title="No clients yet" act={canEdit && <Btn kind="main" onClick={add}>New client</Btn>}>Each one keeps their entities, dates, papers and meetings on one page. Never their tax file number.</None>
      ) : (
        <>
          <div className="d-bar">
            <PickOne<'list' | 'month'> name="How they are shown" value={look} onChange={setLook} of={[{ id: 'list', label: 'List' }, { id: 'month', label: 'Month' }]} />
            {look === 'list' && <Pick name="In what order" menu={() => ORDERS.map((o) => ({ label: o.label, checked: o === order, run: () => setOrder(o) }))}>{order.label}</Pick>}
          </div>
          {look === 'month' ? (
            <Month book={book} rows={dues} col="due" />
          ) : (
            <Ledger<ClientRow>
              name="Clients"
              first="Client"
              of={sorted}
              id={(r) => r.path}
              title={(r) => r.name}
              say={(r) => r.entities}
              open={(r, e) => A.openPath(r.path, { where: A.whereOf(e) })}
              menu={(r) => [{ label: 'Get ready for them', icon: 'sparkle', run: () => getReadyFor(r) }, { separator: true }, ...fileMenu(r.path)]}
              cols={[
                { name: 'Next due', cell: when },
                { name: 'BAS', wide: true, cell: (r) => r.bas },
                { name: 'Papers to come', n: true, cell: (r) => r.outstanding || 'None' },
                { name: 'To do', n: true, cell: (r) => r.openTasks || 'None' },
                { name: 'Fee', n: true, wide: true, cell: (r) => (r.fee === null ? '' : money.format(r.fee)) },
              ]}
            />
          )}
          <p className="d-said" data-foot>Dates are the tax office’s for 2026-27, worked out from each client’s settings. Check them in its online services before you lodge.</p>
        </>
      )}
    </SheetPage>
  );
}
