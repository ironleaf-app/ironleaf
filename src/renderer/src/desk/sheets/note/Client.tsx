// What stands above the words of a client's own note, and of a person's or an organisation's (people/Band.tsx). For a
// client: what is due next, the papers still to come in, who to talk to and what is open for them. The assistant can be
// asked to get ready for them.

import { useMemo, useState } from 'react';
import { type ChaseRow, CLIENT_TYPE, dayDue, looksLikeTfn, paydaySuperWords, readClient } from '../../../../../shared/client-practice';
import { type ClientDate, dateKinds, isOpenDate, monthsOver, saidName, tickedSince } from '../../../../../shared/client-year';
import { readType } from '../../../../../shared/note-page';
import { typeOfNote } from '../../../../../shared/note-types';
import * as A from '../../../state/actions';
import { clientMeetings, getReadyFor, useClients } from '../../../state/clients';
import { getNoteTypes } from '../../../state/noteTypes';
import { openPersonByName } from '../../../state/openRef';
import { useApp, usePrefs } from '../../../state/store';
import { MonthNames } from '../../kit/figures';
import { Btn, Cell, Ledger, Part, Row, Rows } from '../../kit/parts';
import { Jobs } from '../../work/JobRows';
import { useJobs, type JobsApi } from '../../work/jobs';
import { saidTitle } from '../../work/notes';
import { dayWords, factWords } from '../../words';
import { askedWords, dateName, farWords, Letter, movedWords, SIGNED, NextDue, PapersIn, useDateTick, usePaperTick, Year } from '../clients/bits';
import { addFor, ALL_TASKS, known, type Known, useEditorOf, useTasksOf } from '../clients/data';
import { AskFor, Request } from '../clients/Papers';
import { midDay, shortDay } from '../meeting/say';
import { NoteBand } from '../people/Band';
import { AddHere } from '../tasks/Add';
import { WithAi } from '../../kit/doors';

interface Props {
  path: string;
  text: string;
  canEdit: boolean;
  onChange(next: string): void;
}

const ORGANISATION = /^(org|organi[sz]ation|company|business)$/;

/** What stands above the words of a client's note, a person's or an organisation's. A template is the shape of one, not one. */
export function ClientParts(p: Props) {
  const props = useApp((s) => s.byPath.get(p.path)?.props);
  const { templatesFolder } = usePrefs();
  if (/(^|\/)Templates\//.test(p.path)) return null;
  const type = typeOfNote({ path: p.path, props }, getNoteTypes(), templatesFolder);
  if (type === CLIENT_TYPE) return <Parts {...p} />;
  return type === 'person' || (type && ORGANISATION.test(readType(props) ?? '')) ? <NoteBand key={p.path} path={p.path} canEdit={p.canEdit} /> : null;
}

/** A client's dates with how each stands, kind by kind along the months; their papers; what there is to do for them. All
 *  of it is changed here, and kept in the words of the note. */
function Parts({ path, text, canEdit, onChange }: Props) {
  const entry = useApp((s) => s.byPath.get(path));
  const notes = useApp((s) => s.notes);
  const others = useClients();
  const jobs = useJobs(ALL_TASKS);
  const tasksOf = useTasksOf(jobs);
  const api = { ...jobs, canEdit: jobs.canEdit && canEdit };
  const { today } = api;
  useEditorOf(path, onChange);
  const client = useMemo(() => readClient({ path, title: entry?.title, props: entry?.props, content: text }), [path, entry, text]);
  const since = useMemo(() => tickedSince([client, ...(others ?? []).filter((c) => c.path !== path)]), [client, others, path]);
  const k = useMemo(() => known(client, tasksOf(client), today, since), [client, tasksOf, today, since]);
  const over = useMemo(() => monthsOver(k.dates, today), [k, today]);
  const met = useMemo(() => clientMeetings(client, notes).slice(0, 5), [client, notes]);
  const people = useMemo(() => {
    const bare = (s: string) => s.replace(/^\[\[|\]\]$/g, '').replace(/\|.*$/, '').trim();
    const all = [...client.contacts.map((c) => ({ name: bare(c.name), role: c.role })), { name: bare(client.contact), role: '' }];
    return all.filter((c, i) => c.name && all.findIndex((x) => x.name.toLowerCase() === c.name.toLowerCase()) === i);
  }, [client]);
  const [every, setEvery] = useState(false);
  const [writing, setWriting] = useState(false);
  const { next } = k;
  const open = k.dates.filter(isOpenDate);
  const what = next && next.what.replace(/^[A-Z](?=[a-z])/, (c) => c.toLocaleLowerCase('en-AU')) + (next.entity && next.entity !== client.name ? ` for ${next.entity}` : '');
  const short = saidName(client.name);

  return (
    <section className="n-client" aria-label={`${client.name}: dates, papers, meetings and tasks`}>
      {looksLikeTfn(text) && <p className="d-said" data-tone="late" role="alert">This page looks like it holds a tax file number. Take it out: those belong in your practice software and the tax office’s own systems, never in notes.</p>}
      <p className="n-client-say">
        {!next ? 'Nothing is listed for them in the 2026-27 year.' : next.is === 'late' ? <>The {what} was due {midDay(shortDay(next.date, today))}: <b data-tone="late">{farWords(next.date, today)}</b>.</> : <>Next is the {what}, <b>{factWords(dayDue(next.date, today).words)}</b>.</>}
        {people.length > 0 && <> You deal with {people.map((c, i) => <span key={c.name}>{i > 0 && (i === people.length - 1 ? ' and ' : ', ')}<button type="button" className="d-link" onClick={(e) => void openPersonByName(c.name, A.whereOf(e))}>{c.name}</button>{c.role && ` (${c.role})`}</span>)}.</>}
      </p>
      <div className="d-bar">
        <WithAi><Btn onClick={() => getReadyFor(client)} title="The assistant sums up this page, what is open, the papers, the last meetings and the next dates">Get ready for them</Btn></WithAi>
        {k.row.letter !== SIGNED && <span className="cl-letter">Engagement letter<Letter k={k} canEdit={api.canEdit} /></span>}
      </div>
      <Part name="Dates" acts={open.length > 1 && <Btn kind="quiet" aria-expanded={every} onClick={() => setEvery(!every)}>{every ? 'Fewer' : `All ${open.length}`}</Btn>}>
        {over ? (
          <Ledger name="Dates" cols={[{ id: 'name', label: 'What', w: 'minmax(120px, .7fr)' }, { id: 'year', label: <MonthNames over={over} />, w: 'minmax(200px, 1.5fr)' }, { id: 'next', label: 'Next', w: '92px', end: true }]} short>
            {dateKinds(k.dates).map((kind) => (
              <Row
                key={kind.id}
                name={kind.name}
                facts={kind.entity && kind.entity !== client.name && <span>{kind.entity}</span>}
                cells={
                  <>
                    <Cell><Year dates={kind.dates} over={over} api={api} name={`${kind.name}: its dates`} /></Cell>
                    <Cell end>{kind.next ? <NextDue next={kind.next} api={api} under={farWords(kind.next.date, today)} /> : <span className="cl-none">All done</span>}</Cell>
                  </>
                }
              />
            ))}
          </Ledger>
        ) : (
          <p className="d-said">Say how often they do a BAS and which return in the Entities table, and payroll, PAYG, FBT and TPAR in the fields above.</p>
        )}
        {every && open.length > 1 && <div className="cl-every"><Rows name="Every date">{open.map((d) => <EachDate key={d.id} d={d} api={api} />)}</Rows></div>}
        {client.payroll && <p className="d-said n-client-note">{paydaySuperWords(client)}</p>}
      </Part>
      <div className="n-client-two">
        <Part name="Papers" count={client.documents.length > 0 && <span className="cl-papers"><PapersIn k={k} most={12} /></span>} acts={k.waiting.length > 0 && <Btn kind="quiet" onClick={() => setWriting(true)}>Write the request</Btn>}>
          {client.documents.length > 0 && <Rows name="Papers">{client.documents.map((p) => <EachPaper key={`${p.row}:${p.name}`} k={k} paper={p} api={api} />)}</Rows>}
          {api.canEdit && <AskFor client={client} today={today} />}
        </Part>
        {(k.tasks.length > 0 || api.canEdit) && (
          <Part name="To do" count={k.tasks.length || undefined}>
            {k.tasks.length > 0 && <Jobs jobs={k.tasks} api={jobs} name="To do" where={(j) => j.t.path !== client.path} limit={6} />}
            {api.canEdit && <AddHere under={{ say: `Something ${k.tasks.length ? 'else ' : ''}for ${short}`, write: (words, due) => addFor(client, words, due) }} api={api} />}
          </Part>
        )}
      </div>
      {met.length > 0 && <Part name="Meetings"><Rows name="Meetings">{met.map((m) => <Row key={m.path} name={saidTitle(m.title, m.label)} aside={typeof m.props?.date === 'string' && dayWords(m.props.date.slice(0, 10))} onOpen={(e) => A.openPath(m.path, { where: A.whereOf(e) })} />)}</Rows></Part>}
      {writing && <Request client={client} today={today} onClose={() => setWriting(false)} />}
    </section>
  );
}

function EachDate({ d, api }: { d: ClientDate; api: JobsApi }) {
  const [on, tick] = useDateTick(d, api);
  const moved = movedWords(d, api.today);
  return <Row name={dateName(d)} done={on} tick={tick} facts={moved && <span>{moved}</span>} aside={shortDay(d.date, api.today)} late={d.is === 'late'} />;
}
function EachPaper({ k, paper, api }: { k: Known; paper: ChaseRow; api: JobsApi }) {
  const [on, tick] = usePaperTick(k, paper, api);
  return <Row name={paper.name} done={on} tick={tick} aside={askedWords(paper, api.today)} />;
}
