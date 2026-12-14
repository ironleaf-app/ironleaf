// Calendar links in Settings (3.1, 9 Dec 2026; src/main/ics-calendars.ts): paste a private iCal link (Google, Outlook,
// iCloud) or choose an .ics file; each calendar listed with where it is from, how many events it holds, an on/off and
// Remove. Read only: Ironleaf shows the events on Today and never writes back. The row's title is in
// lib/settingsSearch.ts.

import { useEffect, useRef, useState } from 'react';
import type { IcsCalendarView } from '../../../main/ics-calendars';
import type { CalDavAccountView, CalDavFound } from '../../../main/caldav';
import { showError, toast } from '../state/store';
import { Row, Toggle } from './Settings';
import { Icon } from './Icon';
import { ConnectionsSettings } from './ConnectionsSettings';

const ago = (ms: number | null) => {
  if (!ms) return 'not read yet';
  const mins = Math.round((Date.now() - ms) / 60_000);
  return mins < 1 ? 'read just now' : mins < 60 ? `read ${mins} min ago` : `read ${Math.round(mins / 60)} h ago`;
};

export function CalendarLinksSettings() {
  const [list, setList] = useState<IcsCalendarView[] | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    window.nv.calendar.links.list().then(setList, () => setList([]));
  }, []);
  const run = (job: () => Promise<IcsCalendarView[]>, words?: string) => {
    setBusy(true);
    void job()
      .then((l) => {
        setList(l);
        if (words) toast(words);
      })
      .catch(showError)
      .finally(() => setBusy(false));
  };
  const add = () => {
    if (!draft.trim()) return;
    run(async () => {
      const l = await window.nv.calendar.links.add(draft.trim());
      setDraft('');
      return l;
    }, 'Calendar added. Its events show on Today.');
  };
  return (
    <>
      <h3>Calendars</h3>
      {/* Outlook and Google, both ways (4.0), first: a firm's day lives there. */}
      <ConnectionsSettings />
      <Row title="Calendar links" hint="Paste a calendar’s private iCal address (Google, Outlook, iCloud) or choose an .ics file. Its events show on Today, read only, checked every 15 minutes." stacked>
        <div className="cl-body">
        <div className="cl-add">
          <input className="setting-input" value={draft} placeholder="https://…/basic.ics or webcal://…" spellCheck={false} aria-label="Calendar link" onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
          <button className="btn small primary" disabled={busy || !draft.trim()} onClick={add}>
            Add
          </button>
          <button className="btn small" disabled={busy} onClick={() => run(() => window.nv.calendar.links.addFile())}>
            Choose a file…
          </button>
          {!!list?.length && (
            <button className="btn small quiet" disabled={busy} onClick={() => run(() => window.nv.calendar.links.refresh(), 'Calendars read again.')}>
              Read again
            </button>
          )}
        </div>
        {list && list.length > 0 && (
          <ul className="cl-list" aria-label="Your calendars">
            {list.map((c) => (
              <li key={c.id} className={`cl-item${c.on ? '' : ' is-off'}`}>
                <span className="cl-dot" aria-hidden="true" />
                <span className="cl-name">{c.name}</span>
                <span className="cl-meta">
                  {c.kind === 'file' ? 'File' : c.where}
                  {c.local ? ' · On your own network' : ''} · {c.events} {c.events === 1 ? 'event' : 'events'} · {ago(c.read)}
                </span>
                {c.problem && <span className="cl-problem">{c.problem}</span>}
                <Toggle label={`Show ${c.name}`} value={c.on} onChange={(on) => run(() => window.nv.calendar.links.set(c.id, { on }))} />
                <button className="link-button" disabled={busy} onClick={() => run(() => window.nv.calendar.links.remove(c.id), `${c.name} removed.`)}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        </div>
      </Row>
      <CalDavSettings />
    </>
  );
}

/** CalDAV calendars (3.1, 10 Dec 2026; src/main/caldav.ts): a calendar account's address, user name and app password;
 *  its calendars found, the ones to show picked, each shown or hidden after. Read only. The password is sealed on this
 *  PC and never comes back to the window. */
function CalDavSettings() {
  const [list, setList] = useState<CalDavAccountView[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [server, setServer] = useState('');
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [found, setFound] = useState<{ token: string; where: string; found: CalDavFound[] } | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  // 3.1 polish 3 (10 Dec 2026): Escape in the form puts the form away (Settings' own Escape left the whole page and
  // the half-typed address with it), and focus goes back to the button that opened it.
  const addButton = useRef<HTMLButtonElement>(null);
  const wasAdding = useRef(false);
  useEffect(() => {
    if (wasAdding.current && !adding && document.activeElement === document.body) addButton.current?.focus();
    wasAdding.current = adding;
  }, [adding]);
  useEffect(() => {
    window.nv.calendar.caldav.list().then(setList, () => setList([]));
  }, []);
  const reset = () => {
    setAdding(false);
    setServer('');
    setUser('');
    setPassword('');
    setFound(null);
    setPicked(new Set());
  };
  const run = (job: () => Promise<CalDavAccountView[]>, words?: string) => {
    setBusy(true);
    void job()
      .then((l) => {
        setList(l);
        if (words) toast(words);
      })
      .catch(showError)
      .finally(() => setBusy(false));
  };
  const find = () => {
    if (!server.trim() || !user.trim() || !password) return;
    setBusy(true);
    void window.nv.calendar.caldav
      .discover(server.trim(), user.trim(), password)
      .then((f) => {
        setFound(f);
        setPicked(new Set(f.found.map((c) => c.href)));
        setPassword('');
      })
      .catch(showError)
      .finally(() => setBusy(false));
  };
  const keep = () => {
    if (!found) return;
    run(async () => {
      const l = await window.nv.calendar.caldav.add(found.token, [...picked]);
      reset();
      return l;
    }, 'Calendar added. Its events show on Today.');
  };
  return (
    <Row title="CalDAV calendars" hint="Your own calendar account (iCloud, Fastmail, Nextcloud or your own server): its address, your user name and an app password. Pick which calendars to show. Read only, checked every 15 minutes; the password stays sealed on this PC." stacked>
      <div className="cl-body cd-body">
        {list && list.length > 0 && (
          <ul className="cd-accounts" aria-label="Your CalDAV calendars">
            {list.map((a) => (
              <li key={a.id} className="cd-account">
                <div className="cd-account-head">
                  <span className="cd-badge" aria-hidden="true">
                    <Icon name="calendar" size={14} />
                  </span>
                  <span className="cd-where">{a.where}</span>
                  <span className="cl-meta">
                    {a.user}
                    {a.local ? ' · On your own network' : ''} · {ago(a.read)}
                  </span>
                  <button className="btn small quiet" disabled={busy} onClick={() => run(() => window.nv.calendar.caldav.refresh(), 'Calendars read again.')}>
                    Read again
                  </button>
                  <button className="link-button" disabled={busy} onClick={() => run(() => window.nv.calendar.caldav.remove(a.id), `${a.where} removed.`)}>
                    Remove
                  </button>
                </div>
                {a.problem && <span className="cl-problem">{a.problem}</span>}
                <ul className="cd-cals">
                  {a.calendars.map((c) => (
                    <li key={c.href} className={`cd-cal${c.on ? '' : ' is-off'}`}>
                      <span className="cd-dot" aria-hidden="true" style={c.color ? ({ ['--cd-dot' as string]: c.color } as React.CSSProperties) : undefined} />
                      <span className="cd-name">{c.name}</span>
                      <span className="cl-meta">{c.on ? `${c.events} ${c.events === 1 ? 'event' : 'events'}` : 'Hidden'}</span>
                      <Toggle label={`Show ${c.name}`} value={c.on} onChange={(on) => run(() => window.nv.calendar.caldav.set(a.id, c.href, { on }))} />
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
        {!adding ? (
          <div className="cl-add">
            <button ref={addButton} className="btn small" disabled={busy} onClick={() => setAdding(true)}>
              <Icon name="plus" size={13} /> Add a CalDAV calendar
            </button>
          </div>
        ) : !found ? (
          <form
            className="cd-form"
            onSubmit={(e) => {
              e.preventDefault();
              find();
            }}
          >
            <label className="cd-field">
              <span>Server address</span>
              <input className="setting-input" value={server} placeholder="https://calendar.example.com" spellCheck={false} autoFocus onChange={(e) => setServer(e.target.value)} />
            </label>
            <label className="cd-field">
              <span>User name</span>
              <input className="setting-input" value={user} placeholder="you@example.com" spellCheck={false} autoComplete="username" onChange={(e) => setUser(e.target.value)} />
            </label>
            <label className="cd-field">
              <span>App password</span>
              <input className="setting-input" type="password" value={password} autoComplete="current-password" onChange={(e) => setPassword(e.target.value)} />
            </label>
            <div className="cd-form-go">
              <button type="submit" className="btn small primary" disabled={busy || !server.trim() || !user.trim() || !password}>
                {busy ? 'Looking…' : 'Find calendars'}
              </button>
              <button type="button" className="btn small quiet" data-esc-cancel disabled={busy} onClick={reset}>
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <div className="cd-pick" role="group" aria-label={`Calendars found on ${found.where}`}>
            <p className="cd-pick-head">
              {found.found.length === 1 ? 'One calendar' : `${found.found.length} calendars`} on {found.where}. Pick the ones to show.
            </p>
            <ul className="cd-cals">
              {found.found.map((c) => (
                <li key={c.href} className="cd-cal">
                  <label className="cd-check">
                    <input
                      type="checkbox"
                      checked={picked.has(c.href)}
                      onChange={(e) =>
                        setPicked((s) => {
                          const n = new Set(s);
                          if (e.target.checked) n.add(c.href);
                          else n.delete(c.href);
                          return n;
                        })
                      }
                    />
                    <span className="cd-dot" aria-hidden="true" style={c.color ? ({ ['--cd-dot' as string]: c.color } as React.CSSProperties) : undefined} />
                    <span className="cd-name">{c.name}</span>
                  </label>
                </li>
              ))}
            </ul>
            <div className="cd-form-go">
              <button className="btn small primary" disabled={busy || picked.size === 0} onClick={keep}>
                {picked.size === 1 ? 'Show this calendar' : `Show ${picked.size} calendars`}
              </button>
              <button className="btn small quiet" data-esc-cancel disabled={busy} onClick={reset}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </Row>
  );
}
