// The practice's clients: what is late or due soon, the papers still to come in and what there is to do for them, each a
// number that lists just that. Then everybody, with their year. Or the dates on a month. The dates come from each client's
// settings (shared/client-practice.ts), and are ticked when they are done.

import { useEffect, useMemo, useState } from 'react';
import { type ClientSort, sortClientRows } from '../../../../shared/client-practice';
import { type ClientDate, saidName } from '../../../../shared/client-year';
import type { IconName } from '../../components/Icon';
import { useFindMemory } from '../../lib/findMemory';
import * as A from '../../state/actions';
import { getReadyChoose } from '../../state/clients';
import { newNoteOfType } from '../../state/noteTypes';
import { useApp } from '../../state/store';
import { type Glance, setBare, setGlance, setWhole } from '../glance';
import { Bricks, type Sum, Tally, Ways } from '../kit/figures';
import { Btn, Find, Keys, None, type Order, Pick, SheetPage, Wait } from '../kit/parts';
import type { SheetProps } from '../sheet';
import { type JobsApi, useUndoKey } from '../work/jobs';
import { dateName, letterOut } from './clients/bits';
import { askedFirst, clientMenu, dateMenu, datesThat, type Known, tasksByClient, useKnown } from './clients/data';
import { DueList } from './clients/DueList';
import { Listed } from './clients/Listed';
import { PapersToCome, Request } from './clients/Papers';
import { ClientTasks } from './clients/Tasks';
import { dayWords, listWords, midDay } from './meeting/say';
import { isLateJob } from './tasks/bits';
import { many, some } from './today/say';
import { Month } from './view/Month';
import { type Book, keep, kept } from './view/book';

type Look = 'list' | 'month';
const WAYS: { id: Look; label: string; icon: IconName }[] = [{ id: 'list', label: 'List', icon: 'list' }, { id: 'month', label: 'Month', icon: 'calendar' }];
/** What a number at the top counts. */
type Part = 'late' | 'soon' | 'papers' | 'tasks' | 'letters';
const PARTS: Record<Part, string> = { late: 'late', soon: 'due in two weeks', papers: 'to come in', tasks: 'to do', letters: 'waiting on a letter' };

/** Which way each order goes first; its heading pressed again turns it round. */
const DOWN: readonly ClientSort[] = ['outstanding', 'openTasks', 'fee'];
const ORDERS: [ClientSort, string, turned: string][] = [
  ['next', 'Next due first', 'Last due first'],
  ['name', 'By name', 'By name, from Z'],
  ['outstanding', 'Most papers to come first', 'Fewest papers first'],
  ['openTasks', 'Most to do first', 'Least to do first'],
  ['letter', 'Letters to send first', 'Signed letters first'],
  ['fee', 'Biggest fee first', 'Smallest fee first'],
];
type By = Order & { by: ClientSort };
const BAR = 'nv-clients';
interface Bar {
  look: Look;
  order: By;
}

const refuse = () => undefined;
/** The dates as the month draws them. The tax office sets the days, so nothing is moved here. */
const dueBook = (api: JobsApi, of: readonly Known[], onRequest: (k: Known) => void): Book<ClientDate> => ({
  nameKey: 'what',
  id: (d) => `${d.client.path}:${d.id}`,
  name: (d) => `${saidName(d.client.name)}: ${dateName(d)}`,
  label: () => 'Due',
  kind: () => 'date',
  draw: () => null,
  words: () => '',
  day: (d) => d.date,
  can: () => false,
  set: refuse,
  used: () => [],
  open: (d, e) => A.openPath(d.client.path, { where: e?.ctrlKey || e?.metaKey || e?.button === 1 ? 'beside' : 'current' }),
  menu: (d) => [...dateMenu(d, api), { separator: true }, ...clientMenu(d.client, api.today, api.canEdit, () => onRequest(of.find((k) => k.client === d.client)!))],
  owns: () => false,
  bin: refuse,
  done: (d) => d.is === 'done',
  late: (d) => d.is === 'late',
  lift: refuse,
  held: () => null,
});

export function Clients({ tab, focused }: SheetProps) {
  const canEdit = useApp((s) => s.canEdit);
  const { api, today, all, over } = useKnown();
  const [query, setQuery] = useFindMemory('clients');
  const [bar, setBar] = useState<Bar>(() => ({ look: 'list', order: { by: 'next' }, ...kept<Partial<Bar>>(BAR, {}) }));
  const [part, setPart] = useState<Part | ''>('');
  const [taskOrder, setTaskOrder] = useState<Order>();
  const [asking, setAsking] = useState<Known | null>(null);
  const undoKey = useUndoKey(focused);
  const set = (patch: Partial<Bar>) => {
    const next = { ...bar, ...patch };
    setBar(next);
    keep(BAR, next);
  };
  // A number is always a list of what it counts.
  const look = part ? 'list' : bar.look;
  const { order } = bar;
  const add = (title?: string) => void newNoteOfType('client', { where: 'tab', title });

  const q = query.trim().toLocaleLowerCase('en-AU');
  const found = useMemo(() => (all ?? []).filter((k) => !q || [k.client.name, k.client.contact, k.client.email, k.row.entities, ...k.client.entities.map((e) => e.name), ...k.client.contacts.map((c) => c.name)].some((w) => w.toLocaleLowerCase('en-AU').includes(q))), [all, q]);
  const sorted = useMemo(() => {
    const by = new Map(found.map((k) => [k.client.path, k]));
    const dir = DOWN.includes(order.by) === !!order.up ? 'asc' : 'desc';
    return sortClientRows(found.map((k) => k.row), order.by, dir).map((r) => by.get(r.path)!);
  }, [found, order]);
  const shown = part === 'letters' ? sorted.filter(letterOut) : sorted;
  const late = useMemo(() => datesThat(found, 'late'), [found]);
  const soon = useMemo(() => datesThat(found, 'soon'), [found]);
  const waiting = useMemo(() => askedFirst(found), [found]);
  const work = useMemo(() => tasksByClient(found), [found]);
  const tasks = work.flatMap((w) => w.jobs);
  const papers = found.reduce((n, k) => n + k.waiting.length, 0);
  const letters = found.filter(letterOut).length;

  // Beside the list: the client under the pointer or the keys, or the task, the first of them to begin with.
  const near = (k: Known) => setGlance(tab.id, { path: k.client.path });
  const dates = part === 'late' ? late : soon;
  const first = ((): Glance | undefined => {
    if (part === 'tasks') return tasks[0] && { path: tasks[0].t.path, line: tasks[0].t.line };
    const client = part === 'late' || part === 'soon' ? dates[0]?.client : (part === 'papers' ? waiting : shown)[0]?.client;
    return client && { path: client.path };
  })();
  useEffect(() => {
    if (focused && first) setGlance(tab.id, first);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as the page is opened or narrowed, not each time a note changes
  }, [focused, tab.id, !!first, part, q, order]);
  useEffect(() => (setBare(tab.id, !!all && !first, !!q), () => setBare(tab.id, false)), [tab.id, all, !!first, q]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => (setWhole(tab.id, look === 'month'), () => setWhole(tab.id, false)), [tab.id, look]);
  const onMonth = useMemo(() => found.flatMap((k) => k.dates), [found]);
  const book = useMemo(() => dueBook(api, found, setAsking), [api, found]);

  const sums: Sum<Part>[] = [
    ...(late.length ? [{ id: 'late' as const, n: late.length, label: late.length === 1 ? 'date is late' : 'dates are late', tone: 'late' as const, title: 'They went by without a tick' }] : []),
    { id: 'soon', n: soon.length, label: 'due in two weeks', tone: soon.length ? 'soon' : undefined, title: 'Dates in the next 14 days' },
    { id: 'papers', n: papers, label: papers === 1 ? 'paper to come' : 'papers to come', title: 'What clients still have to send in', draw: papers > 0 && <Bricks done={found.reduce((n, k) => n + k.client.documents.length, 0) - papers} open={papers} most={12} /> },
    { id: 'tasks', n: tasks.length, label: tasks.length === 1 ? 'thing to do' : 'things to do', title: 'Open tasks for them, wherever they are written', draw: tasks.length > 0 && <Bricks late={tasks.filter(isLateJob).length} open={tasks.filter((j) => !isLateJob(j)).length} most={12} /> },
    ...(letters ? [{ id: 'letters' as const, n: letters, label: letters === 1 ? 'letter not signed' : 'letters not signed', title: 'Engagement letters still to send, or sent and not back' }] : []),
  ];
  const narrow = (id: Part | '') => (setPart(part === id ? '' : id), setTaskOrder(undefined));
  const at = { api, near, onRequest: setAsking };
  const finds = !!all && (all.length > 6 || !!q);

  return (
    <SheetPage
      tab={tab}
      title="Clients"
      room="wide"
      className="pp-folk cl-page"
      lede={!all ? ' ' : all.length > 0 && leadSays(all, today)}
      acts={canEdit && !!all?.length && <><Btn onClick={() => void getReadyChoose()}>Get ready for one</Btn><Btn kind="main" onClick={() => add()}>New client</Btn></>}
    >
      {!all ? (
        <Wait />
      ) : !all.length ? (
        <None title="No clients yet" act={canEdit && <Btn kind="main" onClick={() => add()}>New client</Btn>}>Each one keeps their entities, dates, papers and meetings on one page. Never their tax file number.</None>
      ) : (
        <div onKeyDown={undoKey}>
          <Tally name="Your clients in numbers" value={part} onChange={narrow} of={sums as Sum<Part | ''>[]} />
          <div className="d-bar">
            {finds && <Find value={query} onChange={setQuery} placeholder="Find a client" onDown={() => document.querySelector<HTMLElement>('[data-front] .cl-page .d-row-main')?.focus()} />}
            {look === 'list' && all.length > 1 && (!part || part === 'letters') && <Pick name="In what order" menu={() => ORDERS.map(([by, label]) => ({ label, checked: order.by === by && !order.up, run: () => set({ order: { by } }) }))}>{ORDERS.find(([by]) => by === order.by)?.[order.up ? 2 : 1]}</Pick>}
            {part === 'tasks' && taskOrder && <Btn kind="quiet" onClick={() => setTaskOrder(undefined)}>Back in groups</Btn>}
            <span className="d-gap" />
            <Ways value={look} onChange={(to) => (setPart(''), set({ look: to }))} of={WAYS} />
          </div>
          {look === 'month' ? (
            <Month book={book} rows={onMonth} col="due" />
          ) : !first ? (
            <None title={q ? `No client${part ? ` ${PARTS[part]}` : ''} fits “${query.trim()}”.` : 'Nothing left here.'} act={<div className="pp-none">{q && !part && canEdit && <Btn onClick={() => add(query.trim())}>Make a page for them</Btn>}<Btn kind={q && !part ? 'quiet' : undefined} onClick={() => (setQuery(''), setPart(''))}>Show every client</Btn></div>} />
          ) : part === 'late' || part === 'soon' ? (
            <DueList dates={dates} of={found} {...at} />
          ) : part === 'papers' ? (
            <PapersToCome of={waiting} {...at} />
          ) : part === 'tasks' ? (
            <ClientTasks of={work} api={api} order={taskOrder} onOrder={setTaskOrder} glance={tab.id} finds={finds} />
          ) : (
            <Listed of={shown} over={over} order={order} onOrder={(next) => set({ order: next as By })} {...at} />
          )}
          {first && part !== 'tasks' && <Keys of={keysFor(look, part, finds)} />}
          <p className="d-said" data-foot>{look === 'list' && first && (!part || part === 'letters') && over && <span className="cl-legend">Each bar is a date: press one to tick it off, and it fills in. Tall ones come once a year, middle ones each quarter, short ones each month. </span>}Dates are the tax office’s for 2026-27, worked out from each client’s settings. Check them in its online services before you lodge.</p>
          {asking && <Request client={asking.client} today={today} onClose={() => setAsking(null)} />}
        </div>
      )}
    </SheetPage>
  );
}

const keysFor = (look: Look, part: Part | '', finds: boolean): [string, string][] => [
  ...(finds ? [['/', 'find']] as [string, string][] : []),
  [look === 'month' ? '← →' : '↑ ↓', 'move'],
  ['Enter', 'open'],
  ...(look === 'month' ? [['Page Up', 'the month before'], ['Page Down', 'the month after']] as [string, string][] : []),
  ...(part && part !== 'letters' ? [['X', part === 'papers' ? 'it came in' : 'done']] as [string, string][] : []),
  ['Right click', 'everything else'],
];

/** How many there are, and the next day anything is due: what the numbers don't say. */
function leadSays(all: readonly Known[], today: string): string {
  const count = `${some(all.length, 'client', undefined, true)}.`;
  const ahead = all.flatMap((k) => k.dates.filter((d) => !d.done && d.date >= today));
  const next = ahead.map((d) => d.date).sort()[0];
  if (!next) return `${count} Nothing more is listed for them in the 2026-27 year.`;
  const who = [...new Set(ahead.filter((d) => d.date === next).map((d) => saidName(d.client.name)))];
  return `${count} Next up is ${midDay(dayWords(next, today))}, for ${who.length > 3 ? `${many(who.length)} of them` : listWords(who)}.`;
}
