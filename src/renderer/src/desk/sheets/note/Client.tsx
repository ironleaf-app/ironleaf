// A client's own note, above its words: what is due next, the papers still to come in (ticked here, kept in the note's
// Documents table), who to talk to, and what is open for them. The assistant can be asked to get ready for them.

import { useMemo, useState } from 'react';
import { chaseEmail, chaseWithNew, chaseWithReceived, CLIENT_TYPE, clientDeadlines, dayDue, deadlineWords, looksLikeTfn, movedDeadline, outstanding, paydaySuperWords, readClient, requestTo, shortDay } from '../../../../../shared/client-practice';
import { isoDay } from '../../../../../shared/days';
import { typeOfNote } from '../../../../../shared/note-types';
import { DEFAULT_FILTER } from '../../../../../shared/tasks';
import * as A from '../../../state/actions';
import { clientMeetings, clientTasks, getReadyFor, useOpenTasks } from '../../../state/clients';
import { getNoteTypes } from '../../../state/noteTypes';
import { openPersonByName } from '../../../state/openRef';
import { usePerson } from '../../../state/person';
import { showError, toast, useApp, usePrefs } from '../../../state/store';
import { Btn, Field, Part, Row, Rows, Slip, Tick } from '../../kit/parts';
import { Jobs } from '../../work/JobRows';
import { useJobs, type Job } from '../../work/jobs';
import { saidTitle } from '../../work/notes';
import { dayWords, factWords } from '../../words';
import { many } from '../today/say';

interface Props {
  path: string;
  text: string;
  canEdit: boolean;
  onChange(next: string): void;
}

/** A client's template is the shape of a client, not one. */
export function ClientParts(p: Props) {
  const props = useApp((s) => s.byPath.get(p.path)?.props);
  const { templatesFolder } = usePrefs();
  const is = !/(^|\/)Templates\//.test(p.path) && typeOfNote({ path: p.path, props }, getNoteTypes(), templatesFolder) === CLIENT_TYPE;
  return is ? <Parts {...p} /> : null;
}

const FIRST = 4;

function Parts({ path, text, canEdit, onChange }: Props) {
  const entry = useApp((s) => s.byPath.get(path));
  const notes = useApp((s) => s.notes);
  const byPath = useApp((s) => s.byPath);
  const tasks = useOpenTasks();
  const api = useJobs(DEFAULT_FILTER);
  const today = isoDay(new Date());
  const client = useMemo(() => readClient({ path, title: entry?.title, props: entry?.props, content: text }), [path, entry, text]);
  const dates = useMemo(() => clientDeadlines(client, today), [client, today]);
  const met = useMemo(() => clientMeetings(client, notes).slice(0, 5), [client, notes]);
  const open = useMemo(() => {
    const keys = new Set((tasks ? clientTasks(client, tasks, byPath) : []).map((t) => t.key));
    return (api.jobs ?? []).filter((j): j is Job => keys.has(j.t.key));
  }, [client, tasks, byPath, api.jobs]);
  const people = useMemo(() => {
    const bare = (s: string) => s.replace(/^\[\[|\]\]$/g, '').replace(/\|.*$/, '').trim();
    const all = [...client.contacts.map((c) => ({ name: bare(c.name), role: c.role })), { name: bare(client.contact), role: '' }];
    return all.filter((c, i) => c.name && all.findIndex((x) => x.name.toLowerCase() === c.name.toLowerCase()) === i);
  }, [client]);
  const [every, setEvery] = useState(false);
  const [asking, setAsking] = useState('');
  const [writing, setWriting] = useState(false);
  const waiting = outstanding(client.documents);
  const change = (next: () => string) => {
    try {
      onChange(next());
    } catch (err) {
      showError(err);
    }
  };
  const next = dates[0];

  return (
    <section className="n-client" aria-label={`${client.name}: dates, papers, meetings and tasks`}>
      {looksLikeTfn(text) && <p className="d-said" data-tone="late" role="alert">This page looks like it holds a tax file number. Take it out: those belong in your practice software and the tax office’s own systems, never in notes.</p>}
      <p className="n-client-say">
        {next ? <>Next is the {deadlineWords(next).replace(/^[A-Z](?=[a-z])/, (c) => c.toLocaleLowerCase('en-AU'))}, <b data-tone={dayDue(next.date, today).tone === 'attention' ? 'late' : undefined}>{factWords(dayDue(next.date, today).words)}</b>.</> : 'Nothing is listed for them in the 2026-27 year.'}
        {people.length > 0 && <> You deal with {people.map((c, i) => <span key={c.name}>{i > 0 && (i === people.length - 1 ? ' and ' : ', ')}<button type="button" className="d-link" onClick={(e) => void openPersonByName(c.name, A.whereOf(e))}>{c.name}</button>{c.role && ` (${c.role})`}</span>)}.</>}
      </p>
      <Btn onClick={() => getReadyFor(client)} title="The assistant sums up this page, what is open, the papers, the last meetings and the next dates">Get ready for them</Btn>
      <div className="n-client-two">
        <Part name="Dates" acts={dates.length > FIRST + 1 && <Btn kind="quiet" aria-expanded={every} onClick={() => setEvery(!every)}>{every ? 'The next few' : `All ${dates.length}`}</Btn>}>
          {dates.length ? (
            <Rows name="Dates">{(every || dates.length === FIRST + 1 ? dates : dates.slice(0, FIRST)).map((d) => <Row key={d.id} name={deadlineWords(d)} facts={movedDeadline(d) && <span>Listed for {shortDay(d.listed, today)}, a day off</span>} aside={dayWords(d.date)} />)}</Rows>
          ) : (
            <p className="d-said">Say how often they do a BAS and which return in the Entities table, and payroll, PAYG, FBT and TPAR in the fields above.</p>
          )}
          {client.payroll && <p className="d-said n-client-note">{paydaySuperWords(client)}</p>}
        </Part>
        <Part name="Papers" count={waiting.length ? `${many(waiting.length)} to come` : undefined} acts={waiting.length > 0 && <Btn kind="quiet" onClick={() => setWriting(true)}>Write the request</Btn>}>
          {client.documents.length > 0 && (
            <Rows name="Papers">
              {client.documents.map((r) => (
                <Row
                  key={`${r.row}:${r.name}`}
                  name={r.name}
                  done={r.done}
                  tick={<Tick on={r.done} name={`${r.done ? 'Not in yet' : 'It came in'}: ${r.name}`} disabled={!canEdit} onChange={(on) => change(() => chaseWithReceived(text, r, on ? today : null))} />}
                  aside={r.done ? (r.received === 'Yes' ? 'In' : `In ${shortDay(r.received, today)}`) : r.asked ? `Asked ${shortDay(r.asked, today)}` : 'Not asked yet'}
                />
              ))}
            </Rows>
          )}
          {canEdit && (
            <form
              className="n-client-ask"
              onSubmit={(e) => {
                e.preventDefault();
                if (!asking.trim()) return;
                change(() => chaseWithNew(text, asking, today));
                setAsking('');
              }}
            >
              <input className="d-box" value={asking} placeholder={client.documents.length ? 'Another paper to ask for' : 'A paper to ask them for'} aria-label="A paper to ask for" onChange={(e) => setAsking(e.target.value)} />
              {asking.trim() && <Btn type="submit">Asked today</Btn>}
            </form>
          )}
        </Part>
      </div>
      {open.length > 0 && <Part name="To do" count={open.length}><Jobs jobs={open} api={api} name="To do" limit={6} /></Part>}
      {met.length > 0 && <Part name="Meetings"><Rows name="Meetings">{met.map((m) => <Row key={m.path} name={saidTitle(m.title, m.label)} aside={typeof m.props?.date === 'string' && dayWords(m.props.date.slice(0, 10))} onOpen={(e) => A.openPath(m.path, { where: A.whereOf(e) })} />)}</Rows></Part>}
      {writing && <Request client={client} today={today} onClose={() => setWriting(false)} />}
    </section>
  );
}

/** A polite email asking for what is still to come, to copy or keep as a draft. Nothing is sent. */
function Request({ client, today, onClose }: { client: ReturnType<typeof readClient>; today: string; onClose(): void }) {
  const me = usePerson();
  const first = useMemo(() => chaseEmail(client, client.documents, { today, from: me ?? undefined }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [subject, setSubject] = useState(first.subject);
  const [words, setWords] = useState(first.body);
  const [busy, setBusy] = useState(false);
  const to = requestTo(client) || client.contacts.find((c) => c.email)?.email || '';
  const draft = () => {
    setBusy(true);
    void window.nv.connect.mailDraft({ to: to ? [to] : [], subject, body: words }).then((r) => (toast(r.words), onClose()), showError).finally(() => setBusy(false));
  };
  return (
    <Slip wide name={`Ask ${client.name} for their papers`} onClose={onClose}>
      <div className="d-slip-in">
        <h2>Ask {client.name} for their papers</h2>
        <p className="d-slip-say">Copy it into your own email{to && `, to ${to}`}. Nothing is sent from here.</p>
        <Field name="Subject"><input className="d-box" value={subject} onChange={(e) => setSubject(e.target.value)} /></Field>
        <Field name="Message"><textarea className="d-box" rows={13} autoFocus value={words} onChange={(e) => setWords(e.target.value)} /></Field>
        <div className="d-slip-acts">
          <Btn kind="quiet" onClick={onClose}>Close</Btn>
          <Btn disabled={busy} title="Kept, unsent, in your Outlook drafts" onClick={draft}>{busy ? 'Saving it' : 'Save as an Outlook draft'}</Btn>
          <Btn kind="main" onClick={() => void navigator.clipboard.writeText(`${subject}\n\n${words}`).then(() => (toast('Copied the email.'), onClose()), showError)}>Copy it</Btn>
        </div>
      </div>
    </Slip>
  );
}
