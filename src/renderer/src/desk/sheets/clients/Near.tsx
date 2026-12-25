// A client as a thing, beside the list: how to reach them, what is due next, the papers still to come and what there is to
// do for them, each ticked there.

import { useMemo, useState } from 'react';
import { isDateTask } from '../../../../../shared/client-practice';
import { type ClientDate, isOpenDate } from '../../../../../shared/client-year';
import { openMenu } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { getReadyFor } from '../../../state/clients';
import { openPersonByName } from '../../../state/openRef';
import { MonthNames } from '../../kit/figures';
import { Btn, Tick } from '../../kit/parts';
import { type Job, type JobsApi, whenWords } from '../../work/jobs';
import { shortDay } from '../meeting/say';
import { copyIt } from '../people/bits';
import { isLateJob, nameOf } from '../tasks/bits';
import { askedWords, dateName, kindWords, Letter, PapersIn, useDateTick, usePaperTick, Year } from './bits';
import { clientMenu, type Known, useKnown } from './data';
import { Request } from './Papers';

/** The next few dates, each ticked when it is done. */
function DateLine({ d, api }: { d: ClientDate; api: JobsApi }) {
  const [on, tick] = useDateTick(d, api);
  return <li data-done={on || undefined}>{tick}<span>{dateName(d)}</span><time dateTime={d.date} data-late={d.is === 'late' || undefined} data-soon={d.is === 'soon' || undefined}>{shortDay(d.date, api.today)}</time></li>;
}
function PaperLine({ k, paper, api }: { k: Known; paper: Known['waiting'][number]; api: JobsApi }) {
  const [on, tick] = usePaperTick(k, paper, api);
  return <li data-done={on || undefined}>{tick}<span>{paper.name}</span><time>{askedWords(paper, api.today)}</time></li>;
}
function TaskLine({ job, api }: { job: Job; api: JobsApi }) {
  const done = api.ticked.get(job.t.key) ?? job.t.done;
  return (
    <li data-done={done || undefined}>
      <Tick on={done} name={`${done ? 'Not done' : 'Done'}: ${nameOf(job)}`} disabled={!api.canEdit} onChange={(on) => api.tick(job.t, on)} />
      <button type="button" onClick={(e) => A.openAtLine(job.t.path, job.t.line, A.whereOf(e))}>{nameOf(job)}</button>
      {job.t.due && <time dateTime={job.t.due} data-late={isLateJob(job) || undefined}>{whenWords(job, api.today)}</time>}
    </li>
  );
}

const DATES = 4;
const TASKS = 5;
export function NearClient({ path }: { path: string }) {
  const { api, today, all, over } = useKnown();
  const [asking, setAsking] = useState(false);
  const k = useMemo(() => all?.find((x) => x.client.path === path), [all, path]);
  if (!k) return null;
  const { client } = k;
  const open = (e: React.MouseEvent) => A.openPath(path, { where: A.whereOf(e) });
  const next = k.dates.filter(isOpenDate);
  // A date's own task is ticked by its date.
  const tasks = k.tasks.filter((j) => j.t.path !== path || !next.some((d) => isDateTask(j.t.text, d)));
  return (
    <div className="tk-look pp-side cl-look">
      <header>
        <div>
          <button type="button" className="d-look-name" onClick={open}>{client.name}</button>
          <p className="d-facts">{kindWords(k).map((w) => w && <span key={w}>{w}</span>)}</p>
        </div>
      </header>
      {(client.contact || client.email || client.phone) && (
        <p className="pp-call">
          {client.contact && <button type="button" className="d-link" title="Everything with them" onClick={(e) => void openPersonByName(client.contact, A.whereOf(e))}>{client.contact}</button>}
          {client.phone && <button type="button" className="d-link" title="Copy the number" onClick={() => copyIt(client.phone, 'Phone number')}>{client.phone}</button>}
          {client.email && <button type="button" className="d-link" title="Write to them" onClick={() => window.open(`mailto:${client.email}`)}>{client.email}</button>}
        </p>
      )}
      <section>
        <h3>What is due</h3>
        {over && k.dates.length > 0 && <div className="cl-year"><MonthNames over={over} /><Year dates={k.dates} over={over} api={api} name={`${client.name}: what is due`} /></div>}
        {next.length ? <ul>{next.slice(0, DATES).map((d) => <DateLine key={d.id} d={d} api={api} />)}</ul> : <p>Nothing more is listed for them in the 2026-27 year.</p>}
        {next.length > DATES && <p>And <button type="button" className="d-link" onClick={open}>{next.length - DATES} more</button> on their page.</p>}
      </section>
      {client.documents.length > 0 && (
        <section>
          <h3>Papers<PapersIn k={k} most={10} /></h3>
          {k.waiting.length > 0 && <ul>{k.waiting.map((p) => <PaperLine key={`${p.row}:${p.name}`} k={k} paper={p} api={api} />)}</ul>}
          {k.waiting.length > 0 && <p><button type="button" className="d-link" onClick={() => setAsking(true)}>Write the request</button></p>}
        </section>
      )}
      {tasks.length > 0 && (
        <section>
          <h3>To do</h3>
          <ul>{tasks.slice(0, TASKS).map((j) => <TaskLine key={j.t.key} job={j} api={api} />)}</ul>
          {tasks.length > TASKS && <p>And <button type="button" className="d-link" onClick={open}>{tasks.length - TASKS} more</button> on their page.</p>}
        </section>
      )}
      <dl><dt>Engagement letter</dt><dd><Letter k={k} canEdit={api.canEdit} /></dd></dl>
      <footer>
        <Btn title="Their page" onClick={open}>Open</Btn>
        <Btn kind="quiet" title="The assistant sums up their page, what is open, the papers, the last meetings and the next dates" onClick={() => getReadyFor(client)}>Get ready for them</Btn>
        <Btn kind="quiet" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, clientMenu(client, today, api.canEdit, () => setAsking(true)))}>More</Btn>
      </footer>
      {asking && <Request client={client} today={today} onClose={() => setAsking(false)} />}
    </div>
  );
}
