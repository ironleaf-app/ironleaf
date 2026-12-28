// The calendars Today shows: Outlook and Google by signing in, any other account by its address (CalDAV), and links or
// .ics files. Only Outlook and Google are ever written to.

import { useState } from 'react';
import type { CalDavFound } from '../../../../../main/caldav';
import type { ConnectView } from '../../../../../main/connect/service';
import { plural } from '../../../../../shared/words';
import { setConnections, useConnections } from '../../../state/connections';
import { openModal } from '../../../state/modals';
import { useApp } from '../../../state/store';
import { Btn, Switch, Tick } from '../../kit/parts';
import { Ask, Choice, Setting, useAct, useRead, when } from './parts';

type Run<T> = (work: () => Promise<T>, done?: string) => void;
interface Shown { id: string; name: string; on: boolean; say: string; flip(on: boolean): void }

function List({ of }: { of: Shown[] }) {
  return <div className="set-ticks">{of.map((c) => <label key={c.id}><Switch on={c.on} name={`Show ${c.name}`} onChange={c.flip} /><span>{c.name}</span><small>{c.say}</small></label>)}</div>;
}
const readAt = (at: number | null) => (at ? `Read ${when(at)}.` : 'Not read yet.');

function Signed({ view, busy, run }: { view: ConnectView; busy: boolean; run: Run<ConnectView[]> }) {
  const api = window.nv.connect;
  const canEdit = useApp((s) => s.canEdit);
  const p = view.provider;
  const here = view.status === 'connected' && view.account;
  const canTake = view.calendars.filter((c) => c.canWrite);
  return (
    <Setting
      name={view.name}
      say={here ? <>{here.email || here.name}. {!view.persistent && 'This PC can’t keep the sign-in safely, so it lasts until Ironleaf closes.'}</> : view.words}
      below={
        (here || view.problem) && (
          <>
            {view.problem && <p className="set-wrong" role="alert">{view.problem}</p>}
            {here && <List of={view.calendars.map((c) => ({ ...c, say: c.primary ? 'Your main one' : '', flip: (on) => run(() => api.calendar(p, c.id, { on })) }))} />}
            {here && canTake.length > 1 && (
              <Setting name="Tasks and meetings go on" find={`${view.name}: tasks and meetings go on`}>
                <Choice name="Tasks and meetings go on" value={view.chosen} disabled={busy} of={canTake.map((c) => [c.id, c.name] as const)} onChange={(id) => run(() => api.calendar(p, id, { chosen: true }))} />
              </Setting>
            )}
            {here && view.todo && (
              <Setting name="Keep dated tasks in Microsoft To Do" say={view.todo.on && !view.todo.ok && view.todo.words ? view.todo.words : `In a list called Ironleaf, both ways: a tick in either place ticks the other.${view.todo.on && view.todo.at ? ` In step ${when(view.todo.at)}.` : ''}`}>
                {view.todo.on && <Btn kind="quiet" disabled={busy || !canEdit} onClick={() => run(() => api.todoSync())}>Sync now</Btn>}
                <Switch on={view.todo.on} name="Keep dated tasks in Microsoft To Do" onChange={(on) => run(() => api.todo(on))} />
              </Setting>
            )}
            {here && p === 'microsoft' && (
              <Setting name="Put an email in a client’s file" say="Kept as a note in their folder, attachments and all.">
                <Btn disabled={!canEdit} onClick={() => openModal({ kind: 'mail-to-file' })}>Choose an email…</Btn>
              </Setting>
            )}
          </>
        )
      }
    >
      {here && <Btn kind="quiet" disabled={busy} onClick={() => run(() => api.signOut(p), `Signed out of ${view.name}.`)}>Sign out</Btn>}
      {here && <Btn disabled={busy} onClick={() => run(() => api.refresh(p), 'Read again.')}>Read again</Btn>}
      {view.status === 'signing-in' && <Btn kind="quiet" onClick={() => run(() => api.cancel(p))}>Stop waiting for the browser</Btn>}
      {view.status === 'signed-out' && <Btn disabled={busy} onClick={() => run(() => api.signIn(p), `${view.name} is connected.`)}>Sign in…</Btn>}
    </Setting>
  );
}

function CalDav() {
  const api = window.nv.calendar.caldav;
  const [list, setList] = useRead(() => api.list());
  const [asking, setAsking] = useState(false);
  const [found, setFound] = useState<{ token: string; where: string; found: CalDavFound[] } | null>(null);
  const [off, setOff] = useState<string[]>([]);
  const [busy, act] = useAct();
  const run: Run<NonNullable<typeof list>> = (work, done) => void act(async () => setList(await work()), done);
  const picked = found?.found.map((c) => c.href).filter((h) => !off.includes(h)) ?? [];
  const cancel = <Btn kind="quiet" data-esc-cancel onClick={() => (setAsking(false), setFound(null))}>Cancel</Btn>;
  return (
    <>
      <Setting
        name="CalDAV calendars"
        say="iCloud, Fastmail, Nextcloud or your own server, by its address and an app password. To read only."
        below={
          found ? (
            <div className="set-ticks">
              {found.found.map((c) => <label key={c.href}><Tick on={!off.includes(c.href)} name={c.name} onChange={(on) => setOff((o) => (on ? o.filter((x) => x !== c.href) : [...o, c.href]))} /><span>{c.name}</span></label>)}
              <div className="set-ask-acts"><Btn kind="main" disabled={busy || !picked.length} onClick={() => run(async () => { const next = await api.add(found.token, picked); setFound(null); return next; }, 'Its events show on Today.')}>Show {plural(picked.length, 'calendar')}</Btn>{cancel}</div>
            </div>
          ) : (
            asking && (
              <Ask ok="Find its calendars" boxes={[{ id: 'server', name: 'Server address', placeholder: 'https://calendar.example.com' }, { id: 'user', name: 'User name' }, { id: 'pass', name: 'App password', secret: true }]} run={async (t) => {
                setFound(await api.discover(t.server.trim(), t.user.trim(), t.pass));
                setOff([]);
                setAsking(false);
              }}>
                {cancel}
              </Ask>
            )
          )
        }
      >
        {!asking && !found && <Btn onClick={() => setAsking(true)}>Add an account…</Btn>}
      </Setting>
      {list?.map((a) => (
        <Setting key={a.id} name={a.where} say={a.problem ? <span className="set-wrong">{a.problem}</span> : `${a.user}. ${readAt(a.read)}`} below={<List of={a.calendars.map((c) => ({ id: c.href, name: c.name, on: c.on, say: c.on ? plural(c.events, 'event') : '', flip: (on) => run(() => api.set(a.id, c.href, { on })) }))} />}>
          <Btn kind="quiet" disabled={busy} onClick={() => run(() => api.remove(a.id), `${a.where} is removed.`)}>Remove</Btn>
          <Btn disabled={busy} onClick={() => run(() => api.refresh(), 'Read again.')}>Read again</Btn>
        </Setting>
      ))}
    </>
  );
}

function Links() {
  const api = window.nv.calendar.links;
  const [list, setList] = useRead(() => api.list());
  const [asking, setAsking] = useState(false);
  const [busy, act] = useAct();
  const run: Run<NonNullable<typeof list>> = (work, done) => void act(async () => setList(await work()), done);
  return (
    <>
      <Setting
        name="Calendar links"
        say="A calendar’s private iCal address, or an .ics file. Read every 15 minutes, never written to."
        below={asking && (
          <Ask ok="Add it" boxes={[{ id: 'link', name: 'Its address', placeholder: 'https:// or webcal://' }]} run={async (t) => {
            setList(await api.add(t.link.trim()));
            setAsking(false);
          }}>
            <Btn kind="quiet" data-esc-cancel onClick={() => setAsking(false)}>Cancel</Btn>
          </Ask>
        )}
      >
        <Btn kind="quiet" disabled={busy} onClick={() => run(() => api.addFile())}>Choose a file…</Btn>
        {!asking && <Btn onClick={() => setAsking(true)}>Add a link…</Btn>}
      </Setting>
      {list?.map((c) => (
        <Setting key={c.id} name={c.name} say={c.problem ? <span className="set-wrong">{c.problem}</span> : `${c.kind === 'file' ? 'A file' : c.where}${c.local ? ', on your own network' : ''}, ${plural(c.events, 'event')}. ${readAt(c.read)}`}>
          <Btn kind="quiet" disabled={busy} onClick={() => run(() => api.remove(c.id), `${c.name} is removed.`)}>Remove</Btn>
          {c.kind !== 'file' && <Btn kind="quiet" disabled={busy} onClick={() => run(() => api.refresh(), 'Read again.')}>Read again</Btn>}
          <Switch on={c.on} name={`Show ${c.name}`} onChange={(on) => run(() => api.set(c.id, { on }))} />
        </Setting>
      ))}
    </>
  );
}

export function Calendars() {
  const views = useConnections();
  const [busy, act] = useAct();
  return (
    <>
      {views?.map((v) => <Signed key={v.provider} view={v} busy={busy} run={(work, done) => void act(async () => setConnections(await work()), done)} />)}
      <CalDav />
      <Links />
    </>
  );
}

/** An IT team's own registration for Outlook or Google, in place of the one Ironleaf comes with. */
export function OwnApps() {
  return useConnections()?.map((v) => (
    <Setting
      key={v.provider}
      name={v.provider === 'microsoft' ? 'Your own app for Outlook' : 'Your own app for Google'}
      say={v.provider === 'microsoft' ? 'For an organisation with its own registration: a public client that returns to http://127.0.0.1/callback.' : 'For your own Google app: an OAuth client of the kind “Desktop app”, with its secret.'}
      below={
        <Ask ok="Use this app" boxes={[{ id: 'id', name: 'Client ID', value: v.own.clientId }, ...(v.provider === 'google' ? [{ id: 'secret', name: 'Client secret', secret: true, optional: true, placeholder: v.own.hasSecret ? 'Kept on this PC' : '' }] : [])]} run={async (t) => setConnections(await window.nv.connect.ownClient(v.provider, t.id.trim(), (t.secret ?? '').trim()))}>
          {v.own.clientId && <Btn kind="quiet" onClick={() => void window.nv.connect.ownClient(v.provider, '').then(setConnections)}>Use the one Ironleaf came with</Btn>}
        </Ask>
      }
    />
  ));
}
