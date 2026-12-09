// Settings › Capture (3.1, 9 Dec 2026): two ways in from away from the desk.
//   - Mail to Ironleaf (src/main/mail-in.ts): a mailbox the person owns, looked in on a schedule; each new message lands
//     in the Inbox with its attachments, then is marked read or moved. The app password is kept by this PC's protected
//     store, never in the notes and never shown again.
//   - Capture from your phone (src/main/phone-capture.ts): a tiny page on the home network, paired by a QR code.

import { useEffect, useMemo, useState } from 'react';
import type { MailInConfig, MailInView } from '../../../main/mail-in';
import type { PhoneStatus } from '../../../main/phone-capture';
import { qrMatrix, qrPath } from '../../../shared/qr';
import { errorMessage } from '../lib/errors';
import { Icon } from './Icon';
import { Row, Segmented, Toggle } from './Settings';

const EVERY: { id: string; label: string }[] = [
  { id: '5', label: '5 min' },
  { id: '15', label: '15 min' },
  { id: '30', label: '30 min' },
  { id: '60', label: 'Hourly' },
];

/** "2 minutes ago" for the last look. */
function since(t: number | null): string {
  if (!t) return 'Not checked yet.';
  const mins = Math.round((Date.now() - t) / 60_000);
  const when = mins < 1 ? 'just now' : mins < 60 ? `${mins} min ago` : new Date(t).toLocaleString('en-AU', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  return `Last checked ${when}.`;
}

export function MailInSettings() {
  const [view, setView] = useState<MailInView | null>(null);
  const [draft, setDraft] = useState<Partial<MailInConfig>>({});
  const [pass, setPass] = useState('');
  const [said, setSaid] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    void window.nv.mailIn.status().then((v) => live && setView(v), () => undefined);
    const off = window.nv.mailIn.onChanged((v) => live && setView(v));
    return () => {
      live = false;
      off();
    };
  }, []);
  if (!view) return null;
  const val = <K extends keyof MailInConfig>(k: K): MailInConfig[K] => (draft[k] ?? view[k]) as MailInConfig[K];
  const dirty = Object.keys(draft).some((k) => draft[k as keyof MailInConfig] !== view[k as keyof MailInConfig]) || !!pass;
  const save = async (patch: Partial<MailInConfig> = {}) => {
    if (patch.on !== undefined) setView({ ...view, on: patch.on });
    setBusy(true);
    setSaid('');
    try {
      const next = await window.nv.mailIn.set({ ...draft, ...patch }, pass);
      setView(next);
      setDraft({});
      setPass('');
      return next;
    } catch (e) {
      setSaid(errorMessage(e));
      return null;
    } finally {
      setBusy(false);
    }
  };
  const check = async () => {
    if (dirty && !(await save())) return;
    setBusy(true);
    try {
      setView(await window.nv.mailIn.check());
    } catch (e) {
      setSaid(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const ready = !!view.host && !!view.user && view.hasPassword;
  return (
    <>
      <h3>Mail to Ironleaf</h3>
      <Row
        title="Mail to Ironleaf"
        hint="Forward anything to a mailbox of your own and it lands in your Inbox: the subject, who it’s from, the words and the attachments. Use a spare address, or a folder or label in your usual one."
      >
        <Toggle label="Mail to Ironleaf" value={view.on} onChange={(on) => void save({ on })} />
      </Row>
      {view.on && (
        <div className="ci-mail">
          <Row title="Mailbox" hint="Its IMAP server (secure, usually port 993) and the address you sign in with." stacked>
            <div className="ci-fields">
              <label className="ci-field ci-grow">
                <span>Server</span>
                <input className="setting-input" value={val('host')} placeholder="imap.example.com" spellCheck={false} autoComplete="off" onChange={(e) => setDraft({ ...draft, host: e.target.value })} />
              </label>
              <label className="ci-field ci-port">
                <span>Port</span>
                <input className="setting-input" inputMode="numeric" value={String(val('port'))} onChange={(e) => setDraft({ ...draft, port: Number(e.target.value.replace(/\D/g, '')) || 0 })} />
              </label>
              <label className="ci-field ci-grow">
                <span>User name</span>
                <input className="setting-input" value={val('user')} placeholder="you@example.com" spellCheck={false} autoComplete="off" onChange={(e) => setDraft({ ...draft, user: e.target.value })} />
              </label>
              <label className="ci-field ci-grow">
                <span>App password</span>
                <input className="setting-input" type="password" value={pass} placeholder={view.hasPassword ? 'Kept on this PC' : 'An app password'} autoComplete="new-password" onChange={(e) => setPass(e.target.value)} />
              </label>
            </div>
          </Row>
          <Row title="Folder to watch" hint="Only mail not yet read in this folder or label is taken. Inbox is the main one.">
            <input className="setting-input ci-folder" value={val('folder')} spellCheck={false} onChange={(e) => setDraft({ ...draft, folder: e.target.value })} />
          </Row>
          <Row title="After it’s in your Inbox" hint={val('after') === 'move' ? 'Moved to this folder in the mailbox, so the mailbox stays tidy.' : 'Marked read in the mailbox, and left where it is.'}>
            <div className="field-row">
              <Segmented value={val('after')} options={[{ id: 'read', label: 'Mark it read' }, { id: 'move', label: 'Move it' }]} onChange={(after) => setDraft({ ...draft, after })} />
              {val('after') === 'move' && <input className="setting-input ci-folder" aria-label="Move to folder" value={val('moveTo')} spellCheck={false} onChange={(e) => setDraft({ ...draft, moveTo: e.target.value })} />}
            </div>
          </Row>
          <Row title="Check every" hint="While Ironleaf is open.">
            <Segmented value={String(val('every'))} options={EVERY} onChange={(v) => setDraft({ ...draft, every: Number(v) })} />
          </Row>
          <div className={`ci-status${view.ok ? '' : ' is-problem'}`} role="status">
            <Icon name={view.checking ? 'clock' : view.ok ? 'mail' : 'close'} size={14} />
            <span>
              <b>{view.checking ? 'Checking…' : since(view.lastChecked)}</b> {view.checking ? '' : view.words}
              {view.landed > 0 && <span className="ci-count"> {view.landed} filed so far.</span>}
            </span>
            <span className="ci-actions">
              {dirty && (
                <button className="button" disabled={busy} onClick={() => void save()}>
                  Save
                </button>
              )}
              <button className="button primary" disabled={busy || view.checking || (!ready && !(val('host') && val('user') && pass))} onClick={() => void check()}>
                Check now
              </button>
              {(view.hasPassword || view.host) && (
                <button className="button quiet" disabled={busy} onClick={() => void window.nv.mailIn.forget().then(setView, (e) => setSaid(errorMessage(e)))}>
                  Forget this mailbox
                </button>
              )}
            </span>
          </div>
          {said && <p className="ci-said">{said}</p>}
          <p className="ci-small">
            The password is kept by this PC’s protected store, never in your notes, and only ever sent to that mail server, over a secure connection. Links in mail are never opened.
            {!view.canKeep && ' This PC can’t protect a saved password right now, so one can’t be kept.'}
          </p>
        </div>
      )}
    </>
  );
}

/** The pairing link as a QR code (drawn here; the link never leaves this PC to be drawn). */
function Qr({ text }: { text: string }) {
  const m = useMemo(() => {
    try {
      return qrMatrix(text);
    } catch {
      return null;
    }
  }, [text]);
  if (!m) return null;
  const n = m.length + 8;
  return (
    <svg className="ci-qr" viewBox={`0 0 ${n} ${n}`} role="img" aria-label="QR code for the capture page" shapeRendering="crispEdges">
      <rect width={n} height={n} className="ci-qr-bg" />
      <path d={qrPath(m)} className="ci-qr-fg" />
    </svg>
  );
}

export function PhoneCaptureSettings() {
  const [status, setStatus] = useState<PhoneStatus | null>(null);
  const [said, setSaid] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let live = true;
    void window.nv.phoneCapture.status().then((s) => live && setStatus(s), () => undefined);
    return () => {
      live = false;
    };
  }, []);
  if (!status) return null;
  const flip = async (on: boolean) => {
    setSaid('');
    // Shown at once; the real state follows when the PC answers.
    setStatus({ ...status, on, listening: false, words: on ? 'Starting…' : 'Off. Nothing is listening.' });
    try {
      setStatus(await window.nv.phoneCapture.set(on));
    } catch (e) {
      setSaid(errorMessage(e));
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(status.link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // The link stays on show to copy by hand.
    }
  };
  return (
    <>
      <h3>Capture from your phone</h3>
      <Row title="Capture from your phone" hint="Open a small page on your phone, on the same Wi-Fi, and type a note or a task or take a photo. It lands in your Inbox. No app to install.">
        <Toggle label="Capture from your phone" value={status.on} onChange={(v) => void flip(v)} />
      </Row>
      {status.on && (
        <div className="ci-phone">
          <div className="ci-phone-pair">
            {status.link ? <Qr text={status.link} /> : <div className="ci-qr ci-qr-none"><Icon name="close" size={18} /></div>}
            <div className="ci-phone-words">
              <p className="ci-phone-lead">
                <b>Point your phone’s camera at the code</b>, then add the page to your home screen.
              </p>
              <p className={`ci-status-line${status.listening ? '' : ' is-problem'}`}>{status.words}</p>
              {status.link && (
                <div className="field-row ci-link-row">
                  <code className="ci-link" aria-label="The capture page’s link">{status.link}</code>
                  <button className="button" onClick={() => void copy()}>
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              )}
              {status.received > 0 && <p className="ci-small">{status.received === 1 ? 'One capture' : `${status.received} captures`} received since Ironleaf started.</p>}
            </div>
          </div>
          {/* wave D */}
          <Row title="Today on the phone" hint="The page also shows today’s tasks and the day’s agenda, to read. Nothing else in your notes is shown, and private notes never are.">
            <Toggle label="Today on the phone" value={status.today} onChange={(v) => void window.nv.phoneCapture.setToday(v).then(setStatus, (e) => setSaid(errorMessage(e)))} />
          </Row>
          <Row title="Make a new link" hint="The old link and its code stop working at once, on every phone that had them.">
            <button className="button" onClick={() => void window.nv.phoneCapture.renew().then(setStatus, (e) => setSaid(errorMessage(e)))}>
              New link
            </button>
          </Row>
          <div className="ci-exposes">
            <Icon name="eye" size={14} />
            <div>
              <b>What this opens up.</b> While it’s on, Ironleaf answers on your home network, at the address above. Anyone on the same network who has this link can <i>add</i> notes, tasks and photos to your Inbox. {status.today ? 'With Today on the phone, it can also read today’s tasks and agenda; nothing else can be read, and nothing can be listed or changed.' : 'Nothing can be read, listed or changed through it.'} Devices outside your network are turned away, and the page isn’t encrypted, so use it on a network you trust. Switch it off, or make a new link, to shut it.
            </div>
          </div>
          {said && <p className="ci-said">{said}</p>}
        </div>
      )}
    </>
  );
}
