// What is late, or due in the next two weeks, day by day: ticked when it is done, put on the to do list, and with it the
// papers that are still to come from that client.

import { useMemo, useRef } from 'react';
import type { ClientDate } from '../../../../../shared/client-year';
import { longDay } from '../../../../../shared/hub';
import { openMenu } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { Cell, type Col, Ledger, Row } from '../../kit/parts';
import type { JobsApi } from '../../work/jobs';
import { When, Whose } from '../tasks/bits';
import { dateName, farWords, PapersIn, useDateTick, walkAndTick } from './bits';
import { clientMenu, dateMenu, type Known, papersMenu, putOnList, taskOfDate } from './data';

const COLS: Col[] = [
  { id: 'tick', w: '18px' },
  { id: 'client', label: 'Client', w: 'minmax(170px, 1fr)' },
  { id: 'what', label: 'What', w: 'minmax(170px, 1.2fr)', from: 'm' },
  { id: 'papers', label: 'Papers', w: '96px', from: 'm' },
  { id: 'task', label: 'Its task', w: '150px', from: 'l' },
];
interface Shown {
  api: JobsApi;
  near(k: Known): void;
  onRequest(k: Known): void;
}

function One({ d, k, api, near, onRequest }: Shown & { d: ClientDate; k: Known }) {
  const [on, tick] = useDateTick(d, api);
  const { today, canEdit } = api;
  const job = taskOfDate(d, api);
  return (
    <Row
      data={{ 'data-id': `${k.client.path}:${d.id}` }}
      name={k.client.name}
      facts={<><span data-below="m">{dateName(d)}</span>{k.waiting.length > 0 && <span data-below="m">{k.waiting.length} of {k.client.documents.length} papers to come</span>}</>}
      done={on}
      tick={tick}
      cells={
        <>
          <Cell from="m">{dateName(d)}</Cell>
          <Cell from="m">{k.client.documents.length > 0 && <button type="button" className="g-press cl-papers" title="Tick in what has come" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, papersMenu(k.client, today, canEdit, () => onRequest(k)))}><PapersIn k={k} /></button>}</Cell>
          <Cell from="l">{job ? <span className="cl-task"><Whose job={job} api={api} /><When job={job} api={api} /></span> : canEdit && !on && <button type="button" className="g-press cl-none" title={`Write one on their page, for ${longDay(d.date, today)}`} onClick={() => void putOnList(d, today)}>Add one</button>}</Cell>
        </>
      }
      onOpen={(e) => A.openPath(k.client.path, { where: A.whereOf(e) })}
      onNear={() => near(k)}
      menu={() => [...dateMenu(d, api), { separator: true }, ...clientMenu(k.client, today, canEdit, () => onRequest(k))]}
    />
  );
}

export function DueList({ dates, of, ...at }: Shown & { dates: readonly ClientDate[]; of: readonly Known[] }) {
  const { api } = at;
  const root = useRef<HTMLDivElement>(null);
  const days = useMemo(() => [...new Set(dates.map((d) => d.date))].map((iso) => [iso, dates.filter((d) => d.date === iso)] as const), [dates]);
  return (
    <div ref={root} className="cl-days" onKeyDownCapture={(e) => walkAndTick(e, root.current)}>
      <Ledger name="What is due" cols={COLS} short />
      {days.map(([iso, these]) => (
        <section key={iso}>
          <h2 className="d-sub">{longDay(iso, api.today)}<span className="d-count" data-late={iso < api.today || undefined}>{farWords(iso, api.today)}</span></h2>
          <Ledger name={longDay(iso, api.today)} cols={COLS} bare short>{these.map((d) => <One key={`${d.client.path}:${d.id}`} d={d} k={of.find((k) => k.client === d.client)!} {...at} />)}</Ledger>
        </section>
      ))}
    </div>
  );
}
