// SPDX-License-Identifier: AGPL-3.0-or-later
// Outlook (Microsoft 365) and Google Calendar in Settings (4.0; src/main/connect/), beside the calendar links and
// CalDAV calendars: sign in in the browser, which calendars show, which one tasks and meetings go on, Microsoft To Do
// kept in step, an email put in a client's file, and an own app's client ID under Advanced. While this build has no
// app registered for one, it says so plainly. The rows' titles are in lib/settingsSearch.ts.

import { useEffect, useId, useState } from 'react';
import type { ConnectView } from '../../../main/connect/service';
import { setConnections, useConnections } from '../state/connections';
import { openModal } from '../state/modals';
import { showError, toast, useApp } from '../state/store';
import { Icon } from './Icon';
import { Row, Toggle } from './Settings';

const ago = (ms: number | null) => {
  if (!ms) return 'not yet';
  const mins = Math.round((Date.now() - ms) / 60_000);
  return mins < 1 ? 'just now' : mins < 60 ? `${mins} min ago` : `${Math.round(mins / 60)} h ago`;
};

export function ConnectionsSettings() {
  const list = useConnections();
  const [busy, setBusy] = useState(false);
  const run = (job: () => Promise<ConnectView[]>, words?: string) => {
    setBusy(true);
    void job()
      .then((v) => {
        setConnections(v);
        if (words) toast(words);
      })
      .catch(showError)
      .finally(() => setBusy(false));
  };
  const views = list ?? [];
  const ms = views.find((v) => v.provider === 'microsoft');
  const g = views.find((v) => v.provider === 'google');
  return (
    <>
      {ms && <ConnectionRow view={ms} busy={busy} run={run} />}
      {g && <ConnectionRow view={g} busy={busy} run={run} />}
    </>
  );
}

function ConnectionRow({ view, busy, run }: { view: ConnectView; busy: boolean; run(job: () => Promise<ConnectView[]>, words?: string): void }) {
  const p = view.provider;
  const canEdit = useApp((s) => s.canEdit);
  const writable = view.calendars.filter((c) => c.canWrite);
  const chooseId = useId();
  return (
    <Row title={view.name} hint={view.words} stacked>
      <div className="cn-body">
        {view.status === 'connected' && view.account ? (
          <div className="cn-account">
            <div className="cn-head">
              <span className={`cn-badge is-${p}`} aria-hidden="true">
                <Icon name={p === 'microsoft' ? 'mail' : 'calendar'} size={14} />
              </span>
              <span className="cn-who">
                <span className="cn-name">{view.account.name || view.account.email}</span>
                {view.account.email && view.account.email !== view.account.name && <span className="cn-meta">{view.account.email}</span>}
              </span>
              <span className="cn-go">
                <button className="btn small quiet" disabled={busy} onClick={() => run(() => window.nv.connect.refresh(p), 'Calendars read again.')}>
                  Read again
                </button>
                <button className="btn small quiet" disabled={busy} onClick={() => run(() => window.nv.connect.signOut(p), `Signed out of ${view.name}. Its sign-in was removed from this PC.`)}>
                  Sign out
                </button>
              </span>
            </div>
            {!view.persistent && <p className="cn-note">This PC can’t keep the sign-in safely, so it lasts until Ironleaf closes.</p>}
            {view.calendars.length > 0 && (
              <ul className="cd-cals cn-cals" aria-label={`Your ${view.name} calendars`}>
                {view.calendars.map((c) => (
                  <li key={c.id} className={`cd-cal${c.on ? '' : ' is-off'}`}>
                    <span className="cd-dot" aria-hidden="true" style={c.color ? ({ ['--cd-dot' as string]: c.color } as React.CSSProperties) : undefined} />
                    <span className="cd-name">{c.name}</span>
                    <span className="cn-meta">{c.primary ? 'Main' : c.on ? 'Shown' : 'Hidden'}</span>
                    <Toggle label={`Show ${c.name}`} value={c.on} onChange={(on) => run(() => window.nv.connect.calendar(p, c.id, { on }))} />
                  </li>
                ))}
              </ul>
            )}
            {writable.length > 1 && (
              <label className="cn-choose" htmlFor={chooseId}>
                <span>Tasks and meetings go on</span>
                <select id={chooseId} className="setting-input" value={view.chosen} disabled={busy} onChange={(e) => run(() => window.nv.connect.calendar(p, e.target.value, { chosen: true }))}>
                  {writable.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {p === 'microsoft' && view.todo && (
              <div className="cn-todo">
                <div className="cn-todo-text">
                  <span className="cn-name">Keep dated tasks in Microsoft To Do</span>
                  <span className="cn-meta">
                    {view.todo.on
                      ? `In a list called Ironleaf. A tick in either place ticks the other. Last in step ${ago(view.todo.at)}${view.todo.words && view.todo.ok ? `: ${view.todo.words}` : '.'}`
                      : 'Tasks with a due day go to a list called Ironleaf, both ways. A tick in either place ticks the other.'}
                  </span>
                  {view.todo.on && !view.todo.ok && view.todo.words && <span className="cl-problem">{view.todo.words}</span>}
                </div>
                <span className="cn-go">
                  {view.todo.on && (
                    <button className="btn small quiet" disabled={busy || !canEdit} onClick={() => run(() => window.nv.connect.todoSync())}>
                      Sync now
                    </button>
                  )}
                  <Toggle label="Keep dated tasks in Microsoft To Do" value={view.todo.on} onChange={(on) => run(() => window.nv.connect.todo(on), on ? 'Dated tasks will keep in step with To Do.' : 'To Do is no longer kept in step. Nothing was removed.')} />
                </span>
              </div>
            )}
            {p === 'microsoft' && (
              <div className="cn-actions">
                <button className="btn small" disabled={!canEdit} onClick={() => openModal({ kind: 'mail-to-file' })}>
                  <Icon name="mail" size={13} /> Put an email in a client’s file…
                </button>
              </div>
            )}
          </div>
        ) : view.status === 'signing-in' ? (
          <div className="cn-actions">
            <span className="cn-wait" role="status">
              Waiting for your browser…
            </span>
            <button className="btn small quiet" onClick={() => run(() => window.nv.connect.cancel(p))}>
              Cancel
            </button>
          </div>
        ) : view.status === 'signed-out' ? (
          <div className="cn-actions">
            <button className="btn small primary" disabled={busy} onClick={() => run(() => window.nv.connect.signIn(p), `${view.name} connected.`)}>
              {p === 'microsoft' ? 'Sign in with Microsoft' : 'Sign in with Google'}
            </button>
          </div>
        ) : null}
        {view.problem && <span className="cl-problem">{view.problem}</span>}
        <OwnClient view={view} busy={busy} run={run} />
      </div>
    </Row>
  );
}

/** Advanced: an own app's client ID (an IT team's registration), and Google's desktop secret with it. */
function OwnClient({ view, busy, run }: { view: ConnectView; busy: boolean; run(job: () => Promise<ConnectView[]>, words?: string): void }) {
  const p = view.provider;
  const [id, setId] = useState(view.own.clientId);
  const [secret, setSecret] = useState('');
  useEffect(() => setId(view.own.clientId), [view.own.clientId]);
  const idField = useId();
  const secretField = useId();
  const changed = id.trim() !== view.own.clientId || !!secret;
  return (
    <details className="cn-advanced">
      <summary>Advanced</summary>
      <p className="cn-note">
        {p === 'microsoft'
          ? 'Use your organisation’s own app registration: a public client with the redirect address http://127.0.0.1/callback under Mobile and desktop applications.'
          : 'Use your own Google app: an OAuth client of type Desktop app. Google asks for its client secret too; for a desktop app it isn’t kept secret.'}
      </p>
      <form
        className="cn-own"
        onSubmit={(e) => {
          e.preventDefault();
          if (!changed) return;
          run(async () => {
            const v = await window.nv.connect.ownClient(p, id.trim(), secret.trim());
            setSecret('');
            return v;
          }, id.trim() ? 'Your own app will be used to sign in.' : 'The built-in app will be used to sign in.');
        }}
      >
        <label className="cd-field" htmlFor={idField}>
          <span>Client ID</span>
          <input id={idField} className="setting-input" value={id} spellCheck={false} autoComplete="off" placeholder={p === 'microsoft' ? '00000000-0000-0000-0000-000000000000' : '…apps.googleusercontent.com'} onChange={(e) => setId(e.target.value)} />
        </label>
        {p === 'google' && (
          <label className="cd-field" htmlFor={secretField}>
            <span>Client secret{view.own.hasSecret ? ' (kept; type to change it)' : ''}</span>
            <input id={secretField} className="setting-input" type="password" value={secret} spellCheck={false} autoComplete="off" onChange={(e) => setSecret(e.target.value)} />
          </label>
        )}
        <div className="cd-form-go">
          <button type="submit" className="btn small" disabled={busy || !changed}>
            Use this app
          </button>
          {view.own.clientId && (
            <button type="button" className="btn small quiet" disabled={busy} onClick={() => run(() => window.nv.connect.ownClient(p, ''), 'The built-in app will be used to sign in.')}>
              Use the built-in app
            </button>
          )}
        </div>
      </form>
    </details>
  );
}
