// Saved passwords and keys, while it is open. Press one to copy it; hold its dots to see it. A value reaches the window
// only when it is held, and leaves it the moment it is let go. The clipboard clears itself (src/main/sensitive.ts).

import { useCallback, useEffect, useRef, useState } from 'react';
import { KIND_LABELS } from '../../../../../shared/secret-scan';
import type { SecretType, SecretView } from '../../../../../shared/secrets';
import { plural } from '../../../../../shared/words';
import { confirm } from '../../../components/Dialogs';
import type { MenuItem } from '../../../components/Menu';
import { errorMessage } from '../../../lib/errors';
import { whenAgo } from '../../../lib/projectLook';
import { withStepUp } from '../../../lib/step-up';
import * as A from '../../../state/actions';
import { usePrivacy } from '../../../state/privacy';
import { showError, toast, useApp } from '../../../state/store';
import { Btn, Field, None, Part, Row, Rows, Slip, Wait } from '../../kit/parts';

export const KINDS: Record<SecretType, string> = { ...KIND_LABELS, other: 'Something else' };

/** A strong password: letters, digits and the few symbols every sign-in form takes, none that look alike. */
function makePassword(length = 20): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!#%+=?@';
  return [...crypto.getRandomValues(new Uint32Array(length))].map((n) => chars[n % chars.length]).join('');
}

const copy = (s: SecretView) => void withStepUp(() => window.nv.secrets.copy(s.id)).then(({ seconds }) => toast(`Copied. It leaves the clipboard in ${plural(seconds, 'second')}.`), showError);
const copyLink = (s: SecretView) => void window.nv.secrets.copyLink(s.id).then(({ seconds }) => toast(`Copied. Paste it into a note within ${plural(seconds, 'second')}. It opens this, and never holds the secret.`), showError);

async function remove(s: SecretView): Promise<boolean> {
  if (!(await confirm(`Delete “${s.name}”?`, { ok: 'Delete', danger: true, message: 'It goes to Recently deleted, still locked. Notes that link to it will show it as missing.' }))) return false;
  return window.nv.secrets.remove(s.id).then(() => (toast(`${s.name} is in Recently deleted.`), true), (err) => (showError(err), false));
}

/** Its value while the button is held: the pointer, Space or Enter. Twenty seconds at most, and never after it is let go. */
function useHeld(id: string) {
  const [value, setValue] = useState<string | null>(null);
  const held = useRef(false);
  const cap = useRef(0);
  const hide = useCallback(() => {
    held.current = false;
    window.clearTimeout(cap.current);
    setValue(null);
  }, []);
  useEffect(() => {
    window.addEventListener('blur', hide);
    return () => {
      window.removeEventListener('blur', hide);
      window.clearTimeout(cap.current);
      held.current = false;
    };
  }, [hide]);
  const show = async () => {
    if (held.current) return;
    held.current = true;
    try {
      // Some kinds ask first that it is you. By then the button has been let go, so nothing is read until it is held again.
      const got = await withStepUp(async () => (held.current ? window.nv.secrets.reveal(id) : null));
      if (got === null) toast('Thank you. Hold it again to see it.');
      else if (held.current) {
        setValue(got);
        cap.current = window.setTimeout(hide, 20_000);
      }
    } catch (err) {
      hide();
      showError(err);
    }
  };
  return { value, show, hide };
}

function Secret({ s, onEdit, onGone }: { s: SecretView; onEdit(): void; onGone(): void }) {
  const canEdit = useApp((x) => x.canEdit);
  const { value, show, hide } = useHeld(s.id);
  const menu = (): MenuItem[] => [
    { label: 'Copy it', icon: 'copy', run: () => copy(s) },
    ...(s.username ? [{ label: `Copy ${s.username}`, icon: 'person' as const, run: () => void navigator.clipboard.writeText(s.username!).then(() => toast('Copied.'), showError) }] : []),
    { label: 'Copy a locked link for a note', icon: 'link', run: () => copyLink(s) },
    { separator: true },
    { label: 'Look at it, or change it', icon: 'edit', run: onEdit },
    ...(s.from ? [{ label: 'Open the note it came from', icon: 'file' as const, run: () => A.openPath(s.from!, { where: 'tab' }) }] : []),
    { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void remove(s).then((gone) => gone && onGone()) },
  ];
  return (
    <Row
      name={s.name}
      title="Press to copy it"
      facts={value !== null ? <span className="tm-value">{value}</span> : [s.where, s.username].some(Boolean) ? [s.where, s.username].filter(Boolean).map((x) => <span key={x}>{x}</span>) : KINDS[s.kind]}
      onOpen={() => copy(s)}
      menu={menu}
      aside={
        <button
          type="button"
          className="tm-hold"
          aria-label={`Hold to see ${s.name}`}
          title="Hold to see it"
          data-shown={value !== null || undefined}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            void show();
          }}
          onLostPointerCapture={hide}
          onKeyDown={(e) => {
            if (e.key !== ' ' && e.key !== 'Enter') return;
            e.preventDefault();
            if (!e.repeat) void show();
          }}
          onKeyUp={hide}
          onBlur={hide}
        >
          {s.masked}
        </button>
      }
    />
  );
}

export function Secrets({ find, onNew, onScan }: { find: string; onNew(): void; onScan(): void }) {
  const { secretsRevision } = usePrivacy();
  const canEdit = useApp((s) => s.canEdit);
  const [list, setList] = useState<SecretView[] | null>(null);
  const [open, setOpen] = useState<SecretView | null>(null);
  const load = useCallback(() => void window.nv.secrets.list().then(setList, showError), []);
  useEffect(load, [load, secretsRevision]);
  const words = find.trim().toLowerCase();
  const shown = (list ?? []).filter((s) => [s.name, s.username, s.where, s.notes, KINDS[s.kind]].some((w) => w?.toLowerCase().includes(words))).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Part name="Passwords and keys" count={list ? (words ? `${shown.length} of ${list.length}` : list.length) : undefined} acts={<Btn kind="quiet" disabled={!canEdit} onClick={onNew}>New password</Btn>}>
      {!list ? (
        <Wait lines={4} />
      ) : !list.length ? (
        <None title="Nothing saved yet" act={<Btn onClick={onScan}>Find passwords left in your notes</Btn>}>Keep passwords, passcodes, card numbers and licence keys here, and link to one from a note instead of writing it there.</None>
      ) : (
        <>
          <p className="d-said">{shown.length ? 'Press one to copy it. Hold the dots to see it.' : 'Nothing here goes by that name.'}</p>
          <Rows name="Passwords and keys">{shown.map((s) => <Secret key={s.id} s={s} onEdit={() => setOpen(s)} onGone={load} />)}</Rows>
        </>
      )}
      {open && <SecretSlip key={open.id} secret={open} onClose={() => (setOpen(null), load())} />}
    </Part>
  );
}

/** One to add, or one to look at and change. Its value is never filled in: typing a new one replaces it. */
export function SecretSlip({ secret: s, onClose }: { secret?: SecretView; onClose(): void }) {
  const canEdit = useApp((x) => x.canEdit);
  const was = { name: s?.name ?? '', kind: s?.kind ?? ('password' as SecretType), username: s?.username ?? '', where: s?.where ?? '', notes: s?.notes ?? '' };
  const [now, setNow] = useState(was);
  const [value, setValue] = useState('');
  const [plain, setPlain] = useState(false);
  const [used, setUsed] = useState<{ path: string; title: string }[]>([]);
  const [said, setSaid] = useState('');
  const [busy, setBusy] = useState(false);
  const id = s?.id;
  useEffect(() => void (id && window.nv.secrets.usedIn(id).then(setUsed, () => undefined)), [id]);
  const change = (next: Partial<typeof was>) => setNow({ ...now, ...next });
  const dirty = !!value || JSON.stringify(now) !== JSON.stringify(was);
  const ready = canEdit && !busy && !!now.name.trim() && (s ? dirty : !!value);
  const save = async () => {
    setBusy(true);
    setSaid('');
    try {
      const input = { ...now, name: now.name.trim(), ...(value ? { value } : {}) };
      const saved = s ? await withStepUp(() => window.nv.secrets.update(s.id, input)) : await window.nv.secrets.add(input);
      toast(s ? `Saved ${saved.name}.` : `${saved.name} is locked away.`);
      onClose();
    } catch (err) {
      setSaid(errorMessage(err));
      setBusy(false);
    }
  };
  return (
    <Slip name={s?.name ?? 'New password or key'} onClose={onClose}>
      <form className="d-slip-in" onSubmit={(e) => (e.preventDefault(), ready && void save())}>
        <h2>{s?.name ?? 'New password or key'}</h2>
        <fieldset className="d-form tm-plain" disabled={!canEdit}>
          <Field name="Name"><input className="d-box" autoFocus={!s} value={now.name} placeholder="What it is for" onChange={(e) => change({ name: e.target.value })} /></Field>
          <Field name="Kind">
            <select className="d-box" value={now.kind} onChange={(e) => change({ kind: e.target.value as SecretType })}>
              {(Object.keys(KINDS) as SecretType[]).map((k) => <option key={k} value={k}>{KINDS[k]}</option>)}
            </select>
          </Field>
          <div data-wide>
            <Field name={now.kind === 'passcode' ? 'Passcode' : now.kind === 'card' ? 'Number' : now.kind === 'password' ? 'Password' : 'The secret'}>
              <input className="d-box tm-value" type={plain ? 'text' : 'password'} value={value} autoComplete="off" spellCheck={false} placeholder={s ? 'As it is. Type a new one to replace it' : undefined} onChange={(e) => setValue(e.target.value)} />
            </Field>
            <span className="tm-value-acts">
              <Btn kind="quiet" disabled={!value} onClick={() => setPlain(!plain)}>{plain ? 'Hide it' : 'Show it'}</Btn>
              {now.kind === 'password' && <Btn kind="quiet" onClick={() => (setValue(makePassword()), setPlain(true))}>Make a strong one</Btn>}
            </span>
          </div>
          <Field name="Signs in as"><input className="d-box" value={now.username} autoComplete="off" onChange={(e) => change({ username: e.target.value })} /></Field>
          <Field name="Website, device or place"><input className="d-box" value={now.where} onChange={(e) => change({ where: e.target.value })} /></Field>
          <div data-wide><Field name="Notes"><textarea className="d-box tm-short" value={now.notes} placeholder="Anything that helps, never the secret itself" onChange={(e) => change({ notes: e.target.value })} /></Field></div>
        </fieldset>
        {s && <p className="d-said">Added {whenAgo(s.created)}{s.modified !== s.created && `, changed ${whenAgo(s.modified)}`}. {used.length ? 'Linked from:' : 'No note links to it yet.'}</p>}
        {used.length > 0 && <Rows name="Linked from">{used.map((u) => <Row key={u.path} name={u.title} onOpen={() => (onClose(), A.openPath(u.path, { where: 'tab' }))} />)}</Rows>}
        {said && <p className="tm-wrong" role="alert">{said}</p>}
        <div className="d-slip-acts">
          {s && <Btn kind="danger" disabled={!canEdit} onClick={() => void remove(s).then((gone) => gone && onClose())}>Delete</Btn>}
          <span className="d-gap" />
          <Btn onClick={onClose}>{s && !dirty ? 'Close' : 'Cancel'}</Btn>
          <Btn type="submit" kind="main" disabled={!ready}>{busy ? 'Saving' : 'Save it'}</Btn>
        </div>
      </form>
    </Slip>
  );
}
