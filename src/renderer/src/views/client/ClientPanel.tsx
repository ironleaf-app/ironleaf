// SPDX-License-Identifier: AGPL-3.0-or-later
// A client's page (4.0 client practice kit): above a Client note's own words (its entities, contacts, engagement and
// fee, written in the note), the parts worked out from them: the key dates from its settings and the ATO's 2026-27
// dates, the document chase (asked, received, and "Write the request" for an email the person copies; nothing is
// sent), and its meetings and open tasks. "Get ready" asks the assistant to sum it all up. A tax file number typed in
// is noticed and the person is asked to take it out.

import { useMemo, useRef, useState } from 'react';
import { CLIENT_TYPE, dayDue as dueWords, chaseEmail, chaseWithNew, chaseWithReceived, clientDeadlines, deadlineWords, looksLikeTfn, movedDeadline, requestTo, outstanding, paydaySuperWords, readClient, shortDay, type ChaseRow } from '../../../../shared/client-practice';
import { typeOfNote } from '../../../../shared/note-types';
import { isPersonNote } from '../../../../shared/tasks';
import { Icon } from '../../components/Icon';
import { hoverProps } from '../../components/LinkParts';
import * as A from '../../state/actions';
import { clientMeetings, clientTasks, getReadyFor, useOpenTasks } from '../../state/clients';
import { getNoteTypes } from '../../state/noteTypes';
import { openPersonByName } from '../../state/peek';
import { usePerson } from '../../state/person';
import { todayIso } from '../../state/starterTemplates';
import { showError, toast, useApp, usePrefs } from '../../state/store';
import '../../styles/clients.css';

const FIRST_DATES = 6;
/** A task's words as read: [[Link|shown]] reads as its shown words, [[Link]] as its name. */
const readWords = (words: string) => words.replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g, (_, name: string, shown?: string) => shown ?? name);

export function ClientPanel({ path, text, canEdit, onChangeText }: { path: string; text: string; canEdit: boolean; onChangeText(next: string): void }) {
  const entry = useApp((s) => s.byPath.get(path));
  const templatesFolder = usePrefs().templatesFolder;
  // A template (a setup's own Templates folder too) is the shape of a client, not one.
  const isClient = !!entry && !/(^|\/)Templates\//.test(path) && typeOfNote({ path, props: entry.props }, getNoteTypes(), templatesFolder) === CLIENT_TYPE;
  if (!isClient) return null;
  return <ClientParts path={path} text={text} canEdit={canEdit} onChangeText={onChangeText} />;
}

function ClientParts({ path, text, canEdit, onChangeText }: { path: string; text: string; canEdit: boolean; onChangeText(next: string): void }) {
  const entry = useApp((s) => s.byPath.get(path));
  const notes = useApp((s) => s.notes);
  const byPath = useApp((s) => s.byPath);
  const tasks = useOpenTasks();
  const me = usePerson();
  const today = todayIso();
  const client = useMemo(() => readClient({ path, title: entry?.title, props: entry?.props, content: text }), [path, entry, text]);
  const dates = useMemo(() => clientDeadlines(client, today), [client, today]);
  const meetings = useMemo(() => clientMeetings(client, notes).slice(0, 5), [client, notes]);
  const open = useMemo(() => (tasks ? clientTasks(client, tasks, byPath) : []), [client, tasks, byPath]);
  const contacts = useMemo(() => {
    const out: { name: string; role: string }[] = [];
    const seen = new Set<string>();
    const add = (raw: string, role = '') => {
      const name = raw.replace(/^\[\[|\]\]$/g, '').replace(/\|.*$/, '').trim();
      if (!name || seen.has(name.toLowerCase())) return;
      seen.add(name.toLowerCase());
      out.push({ name, role });
    };
    for (const c of client.contacts) add(c.name, c.role);
    if (client.contact) add(client.contact);
    return out;
  }, [client.contacts, client.contact]);
  const personPathByName = useMemo(() => {
    const map = new Map<string, string>();
    for (const n of notes) {
      if (isPersonNote(n.path, n.props as Record<string, unknown>)) map.set(n.title.toLowerCase(), n.path);
    }
    return map;
  }, [notes]);
  const waiting = outstanding(client.documents);
  const [allDates, setAllDates] = useState(false);
  const [asking, setAsking] = useState('');
  const [draftBusy, setDraftBusy] = useState(false);
  const mail = useRef<HTMLDialogElement>(null);
  const tfn = looksLikeTfn(text);

  const write = (change: (t: string) => string) => {
    try {
      onChangeText(change(text));
    } catch (err) {
      showError(err);
    }
  };
  const tick = (row: ChaseRow, on: boolean) => write((t) => chaseWithReceived(t, row, on ? today : null));
  const ask = () => {
    if (!asking.trim()) return;
    write((t) => chaseWithNew(t, asking, today));
    setAsking('');
  };
  const request = chaseEmail(client, client.documents, { today, from: me ?? undefined });
  const shown = allDates ? dates : dates.slice(0, FIRST_DATES);

  return (
    <section className="cl-panel" aria-label={`${client.name}: dates, documents, meetings and tasks`} data-client-panel="">
      {tfn && (
        <p className="cl-tfn" role="alert">
          <Icon name="warning" size={14} />
          This page looks like it holds a tax file number. Take it out: keep TFNs in your practice software and the ATO’s systems, never in your notes.
        </p>
      )}
      <div className="cl-panel-head">
        <p className="cl-panel-line">
          <span>
            {dates[0] ? (
              <>
                Next: <strong>{deadlineWords(dates[0])}</strong>, <span className={dueWords(dates[0].date, today).tone === 'attention' ? 'is-late' : undefined}>{dueWords(dates[0].date, today).words}</span>
              </>
            ) : (
              'No deadlines in the 2026-27 year from these settings.'
            )}
          </span>
          {waiting.length > 0 && <span className="cl-fact">{waiting.length === 1 ? '1 document to come' : `${waiting.length} documents to come`}</span>}
          {open.length > 0 && <span className="cl-fact">{open.length === 1 ? '1 open task' : `${open.length} open tasks`}</span>}
        </p>
        <button type="button" className="button" onClick={() => getReadyFor(client)} title="The assistant sums up this client: the page, open items, documents, recent meetings and the next deadlines">
          <Icon name="sparkle" size={14} /> Get ready
        </button>
      </div>
      {contacts.length > 0 && (
        <div className="cl-contacts" aria-label="Contacts">
          {contacts.map((c) => (
            <button
              key={c.name}
              type="button"
              className="pill outline cl-contact-pill"
              {...hoverProps(personPathByName.get(c.name.toLowerCase()), path)}
              title={`Everything about ${c.name}${c.role ? ` (${c.role})` : ''} (Ctrl+click: in a new tab)`}
              onClick={(e) => void openPersonByName(c.name, A.whereOf(e))}
            >
              <Icon name="person" size={12} />
              <span>{c.name}</span>
              {c.role && <span className="cl-contact-role">{c.role}</span>}
            </button>
          ))}
        </div>
      )}
      <div className="cl-panel-grid">
        <div className="cl-part-box" aria-labelledby={`cl-dates-${path}`}>
          <h3 id={`cl-dates-${path}`} className="cl-part-h">
            Key dates
          </h3>
          {dates.length ? (
            <ul className="cl-list">
              {shown.map((d) => {
                const w = dueWords(d.date, today);
                return (
                  <li key={d.id} className="cl-row">
                    <span className={`cl-day${w.tone === 'attention' ? ' is-late' : ''}`} title={movedDeadline(d) ? `The ATO lists ${shortDay(d.listed, today)}; it falls on a weekend or public holiday, so it can be met the next business day.` : undefined}>
                      {w.words}
                    </span>
                    <span className="cl-what">{deadlineWords(d)}</span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="cl-quiet">Set the BAS cycle and return on the Entities table, and payroll, IAS, PAYG, FBT and TPAR in the fields above.</p>
          )}
          {dates.length > FIRST_DATES && (
            <button type="button" className="text-button" aria-expanded={allDates} onClick={() => setAllDates((v) => !v)}>
              {allDates ? 'Show fewer' : `Show all ${dates.length}`}
            </button>
          )}
          {client.payroll && <p className="cl-note">{paydaySuperWords(client)}</p>}
          <p className="cl-note">From the ATO’s 2026-27 dates and this page’s settings. Check each client’s dates in the ATO’s online services before lodging.</p>
        </div>

        <div className="cl-part-box" aria-labelledby={`cl-docs-${path}`}>
          <h3 id={`cl-docs-${path}`} className="cl-part-h">
            Documents
            {waiting.length > 0 && <span className="cl-count">{waiting.length} to come</span>}
          </h3>
          {client.documents.length ? (
            <ul className="cl-list">
              {client.documents.map((r) => (
                <li key={`${r.row}:${r.name}`} className={`cl-row cl-doc${r.done ? ' is-done' : ''}`}>
                  <label className="cl-doc-tick">
                    <input type="checkbox" checked={r.done} disabled={!canEdit} onChange={(e) => tick(r, e.currentTarget.checked)} />
                    <span className="cl-doc-name">{r.name}</span>
                  </label>
                  <span className="cl-doc-when">{r.done ? (r.received === 'Yes' ? 'In' : `In ${shortDay(r.received, today)}`) : r.asked ? `Asked ${shortDay(r.asked, today)}` : 'Not asked yet'}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="cl-quiet">Nothing asked for yet. Add what you need from them below.</p>
          )}
          {canEdit && (
            <form
              className="cl-ask"
              onSubmit={(e) => {
                e.preventDefault();
                ask();
              }}
            >
              <input type="text" className="cl-ask-input" value={asking} placeholder="A document to ask for" aria-label="A document to ask for" onChange={(e) => setAsking(e.currentTarget.value)} />
              <button type="submit" className="button" disabled={!asking.trim()}>
                Ask today
              </button>
            </form>
          )}
          <button type="button" className="button primary cl-write" disabled={!waiting.length} onClick={() => mail.current?.showModal()} title={waiting.length ? 'A polite email asking for what is still to come, for you to copy' : 'Everything asked for has come in'}>
            <Icon name="mail" size={14} /> Write the request
          </button>
        </div>

        <div className="cl-part-box" aria-labelledby={`cl-joined-${path}`}>
          <h3 id={`cl-joined-${path}`} className="cl-part-h">
            Meetings and tasks
          </h3>
          {meetings.length ? (
            <ul className="cl-list">
              {meetings.map((m) => (
                <li key={m.path} className="cl-row">
                  <span className="cl-day">{typeof m.props?.date === 'string' ? shortDay(m.props.date.slice(0, 10), today) : 'No date'}</span>
                  <button type="button" className="cl-link" {...hoverProps(m.path, path)} onClick={(e) => A.openPath(m.path, { where: A.whereOf(e) })}>
                    {m.title}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="cl-quiet">No meetings yet. A meeting note that links to this client shows here.</p>
          )}
          {open.length > 0 && (
            <ul className="cl-list cl-tasks" aria-label="Open tasks">
              {open.slice(0, 8).map((t) => (
                <li key={t.key} className="cl-row">
                  <input
                    type="checkbox"
                    aria-label={`Done: ${readWords(t.words)}`}
                    disabled={!canEdit}
                    onChange={() =>
                      void window.nv.tasks.tick(t.path, t.line, t.text, true).then(
                        (r) =>
                          toast(r.words, {
                            label: 'Undo',
                            run: () => void window.nv.tasks.tick(t.path, t.line, r.line.replace(/^\s*(?:[-*+]|\d{1,9}[.)])\s+\[[^\]]\]\s+/, ''), false).catch(showError),
                          }),
                        showError,
                      )
                    }
                  />
                  <button type="button" className="cl-link" title={`In ${t.title}`} onClick={(e) => A.openAtLine(t.path, t.line, A.whereOf(e))}>
                    {readWords(t.words)}
                  </button>
                  {t.due && <span className="cl-day">{dueWords(t.due, today).words}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <dialog ref={mail} className="cl-mail" aria-labelledby={`cl-mail-h-${path}`} closedby="any">
        <h2 id={`cl-mail-h-${path}`}>Request for {client.name}</h2>
        <p className="cl-quiet">Copy it into your own email{requestTo(client) ? ` to ${requestTo(client)}` : ''}. Ironleaf sends nothing.</p>
        <label className="cl-mail-label">
          Subject
          <input type="text" readOnly value={request.subject} className="cl-mail-subject" />
        </label>
        <label className="cl-mail-label">
          Email
          <textarea readOnly value={request.body} className="cl-mail-body" rows={14} />
        </label>
        <div className="cl-mail-actions">
          <button type="button" className="button" onClick={() => mail.current?.close()}>
            Close
          </button>
          {window.nv?.connect?.mailDraft && (
            <button
              type="button"
              className="button"
              disabled={draftBusy}
              title="Save an unsent draft in your Outlook Drafts folder (never sent automatically)"
              onClick={() => {
                const emailAddr = client.email || client.contacts.find((c) => c.email)?.email || '';
                setDraftBusy(true);
                void window.nv.connect
                  .mailDraft({
                    to: emailAddr ? [emailAddr] : [],
                    subject: request.subject,
                    body: request.body,
                  })
                  .then((res) => {
                    toast(res.words);
                  }, showError)
                  .finally(() => setDraftBusy(false));
              }}
            >
              <Icon name="mail" size={14} /> {draftBusy ? 'Saving draft…' : 'Save Outlook draft'}
            </button>
          )}
          <button
            type="button"
            className="button primary"
            onClick={() =>
              void navigator.clipboard.writeText(`${request.subject}\n\n${request.body}`).then(
                () => toast('Copied. Paste it into your email.'),
                () => toast('Couldn’t copy that. Select the words and copy them.'),
              )
            }
          >
            <Icon name="copy" size={14} /> Copy
          </button>
        </div>
      </dialog>
    </section>
  );
}
