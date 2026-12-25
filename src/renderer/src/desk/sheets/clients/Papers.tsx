// The papers clients were asked for: ticked as they come in, asked for on a line at the foot, and the email that asks for
// what is still to come. They are kept in the Documents table on each client's page.

import { useMemo, useRef, useState } from 'react';
import { chaseEmail, type ChaseRow, type Client, requestTo } from '../../../../../shared/client-practice';
import { saidName } from '../../../../../shared/client-year';
import { daysApart } from '../../../../../shared/hub';
import { isEnterKey } from '../../../lib/enterKey';
import * as A from '../../../state/actions';
import { usePerson } from '../../../state/person';
import { showError, toast } from '../../../state/store';
import { Btn, Cell, type Col, Field, Ledger, Row, Slip } from '../../kit/parts';
import type { JobsApi } from '../../work/jobs';
import { shortDay } from '../meeting/say';
import { PapersIn, usePaperTick, walkAndTick } from './bits';
import { askFor, type Known } from './data';

const COLS: Col[] = [{ id: 'tick', w: '18px' }, { id: 'name', label: 'Paper', w: 'minmax(180px, 1fr)' }, { id: 'asked', label: 'Asked', w: '132px', end: true }];

function One({ k, paper, api, near }: { k: Known; paper: ChaseRow; api: JobsApi; near(k: Known): void }) {
  const [on, tick] = usePaperTick(k, paper, api);
  return <Row data={{ 'data-id': `${k.client.path}:${paper.row}` }} name={paper.name} done={on} tick={tick} cells={<Cell end><Asked paper={paper} today={api.today} /></Cell>} onOpen={(e) => A.openPath(k.client.path, { where: A.whereOf(e) })} onNear={() => near(k)} />;
}

function Asked({ paper: { asked }, today }: { paper: ChaseRow; today: string }) {
  if (!asked) return <span className="cl-none">Not yet</span>;
  const ago = daysApart(asked, today);
  return <span className="pp-dated"><b>{shortDay(asked, today)}</b>{ago > 1 && <small>{ago} days ago</small>}</span>;
}

/** What each of these clients still has to send. */
export function PapersToCome({ of, api, near, onRequest }: { of: readonly Known[]; api: JobsApi; near(k: Known): void; onRequest(k: Known): void }) {
  const root = useRef<HTMLDivElement>(null);
  return (
    <div ref={root} className="cl-days" onKeyDownCapture={(e) => walkAndTick(e, root.current)}>
      <Ledger name="Papers to come" cols={COLS} short />
      {of.map((k) => (
        <section key={k.client.path}>
          <h2 className="d-sub">
            <button type="button" className="g-press" onClick={(e) => A.openPath(k.client.path, { where: A.whereOf(e) })}>{k.client.name}</button>
            <span className="cl-papers"><PapersIn k={k} /></span>
            <span className="d-gap" />
            <Btn kind="quiet" onClick={() => onRequest(k)}>Write the request</Btn>
          </h2>
          <Ledger name={k.client.name} cols={COLS} bare short>{k.waiting.map((p) => <One key={`${p.row}:${p.name}`} k={k} paper={p} api={api} near={near} />)}</Ledger>
          {api.canEdit && <AskFor client={k.client} today={api.today} />}
        </section>
      ))}
    </div>
  );
}

/** A line to ask for another on. */
export function AskFor({ client, today }: { client: Client; today: string }) {
  const [typed, setTyped] = useState('');
  const say = client.documents.length ? 'Another paper to ask for' : 'A paper to ask them for';
  const add = () => {
    setTyped('');
    void askFor(client, typed, today).then((did) => did || setTyped(typed));
  };
  return (
    <div className="tk-add">
      <input value={typed} placeholder={say} aria-label={`${say}, ${saidName(client.name)}`} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => {
        e.stopPropagation();
        if (isEnterKey(e) && typed.trim()) (e.preventDefault(), add());
        else if (e.key === 'Escape') typed ? setTyped('') : e.currentTarget.blur();
      }} />
      {typed.trim() && <Btn kind="quiet" onClick={add}>Asked today</Btn>}
    </div>
  );
}

/** A polite email asking for what is still to come, to copy or keep as a draft. Nothing is sent. */
export function Request({ client, today, onClose }: { client: Client; today: string; onClose(): void }) {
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
