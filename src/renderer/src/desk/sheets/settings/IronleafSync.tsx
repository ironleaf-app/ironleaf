// Ironleaf Sync: these notes on every PC of the person's, sealed with a passphrase only they have. One switch, then the
// passphrase, then how it stands. The work is src/main/sync/service.ts.

import { useEffect, useState } from 'react';
import type { SyncView } from '../../../../../main/sync/view';
import { plural } from '../../../../../shared/words';
import { confirm } from '../../../components/Dialogs';
import * as A from '../../../state/actions';
import { toast } from '../../../state/store';
import { Btn, Meter, Row, Rows, Switch } from '../../kit/parts';
import { Ask, Folders, Setting, useAct, useRead, when, type AskBox } from './parts';

const size = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.round(b / 1e3)} KB`);
const TWICE: AskBox[] = [
  { id: 'pass', name: 'Passphrase', secret: true, help: 'At least 10 characters. A few words you’ll remember is best.' },
  { id: 'again', name: 'The same again', secret: true },
];

/** Shown once, so it stays till the person says they have it, wherever they go meanwhile. */
let unkept = '';

function standing(v: SyncView): string {
  const left = [v.waiting > 0 && `${v.waiting} waiting`, v.skipped > 0 && `${v.skipped} couldn’t be read`].filter(Boolean).join(', ');
  const say = { syncing: 'Syncing now.', paused: 'Paused. Changes wait here until you carry on.', 'read-only': 'Waiting: another app has these notes open for writing.', offline: v.error || 'Offline.', error: v.error || 'Sync didn’t finish.' }[v.phase as string];
  return `${say ?? (v.lastOk ? `Up to date, ${when(v.lastOk)}.` : 'Starting.')}${left ? ` ${left}.` : ''}${v.conflicts ? ` ${plural(v.conflicts, 'file')} changed on two PCs at once: both are kept, the other marked “conflict”.` : ''}`;
}

export function IronleafSync() {
  const api = window.nv.cloudSync;
  const [v, setV] = useRead(() => api.view());
  const [setUp, setSetUp] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [recovery, showRecovery] = useState(unkept);
  const setRecovery = (key: string) => showRecovery((unkept = key));
  const [busy, act] = useAct();
  useEffect(() => api.onChange(setV), []);
  if (!v) return null;
  const run = (work: () => Promise<SyncView>, done?: string) => act(async () => setV(await work()), done);
  const twice = (t: Record<string, string>) => {
    if (t.pass !== t.again) throw new Error('The two aren’t the same.');
  };
  const flip = async (on: boolean) => {
    if (!v.on) return setSetUp(on);
    if (await confirm('Turn off Ironleaf Sync on this PC?', { message: 'Your notes stay here as they are, and your other PCs carry on. To sync again, turn it on and type your passphrase.', ok: 'Turn it off' })) void run(() => api.off());
  };
  const say = v.on ? standing(v) : v.noVault ? 'Open your notes first.' : `${v.team ? 'Shared with your team: the key is on each member’s PC. ' : ''}The same notes on all your PCs, sealed before they leave this one. The sync service sees neither names nor words.`;
  return (
    <>
      {recovery && (
        <Setting name="Your recovery key" say="Shown once. Keep it away from this PC: in a password manager, or printed. It sets a new passphrase if you forget yours; without both, nobody can open your synced notes." below={<code className="set-key">{recovery}</code>}>
          <Btn onClick={() => void navigator.clipboard.writeText(recovery).then(() => toast('Copied.'))}>Copy</Btn>
          <Btn kind="main" onClick={() => setRecovery('')}>I’ve kept it</Btn>
        </Setting>
      )}
      <Setting
        name="Sync these notes"
        say={say}
        below={
          !v.on && setUp ? (
            !v.signedIn ? (
              v.canSignIn ? <Btn kind="main" disabled={busy} onClick={() => void run(() => api.signIn())}>Sign in to Ironleaf…</Btn> : <p className="d-said">Signing in isn’t in this copy of Ironleaf yet.</p>
            ) : !v.entitled ? (
              <p className="d-said">Sync comes with Standard, Plus and Pro. {v.canUpgrade && <button type="button" className="d-link" onClick={() => A.openSettings('account', 'current', 'Upgrade')}>See the plans</button>}</p>
            ) : !v.existing ? (
              <Ask boxes={TWICE} ok="Set up sync" run={async (t) => {
                twice(t);
                const made = await api.create(t.pass);
                setV(made.view);
                setRecovery(made.recovery);
              }} />
            ) : (
              <Ask key={String(forgot)} ok="Join" boxes={forgot ? [{ id: 'recovery', name: 'Recovery key' }, { id: 'pass', name: 'New passphrase', secret: true, optional: true }, { id: 'again', name: 'The same again', secret: true, optional: true }] : [{ id: 'pass', name: 'Your sync passphrase', secret: true, help: 'The one your other PC was set up with.' }]} run={async (t) => {
                if (forgot) twice(t);
                setV(await api.join(forgot ? { recovery: t.recovery, ...(t.pass ? { newPassphrase: t.pass } : {}) } : { passphrase: t.pass }));
                toast('Joined. These notes sync with your other PCs now.');
              }}>
                <Btn kind="quiet" onClick={() => setForgot(!forgot)}>{forgot ? 'Use the passphrase' : 'Forgot it?'}</Btn>
              </Ask>
            )
          ) : undefined
        }
      >
        {v.on && <Btn kind="quiet" disabled={busy} onClick={() => void run(() => api.pause(v.phase !== 'paused'))}>{v.phase === 'paused' ? 'Carry on' : 'Pause'}</Btn>}
        {v.on && v.phase !== 'paused' && <Btn disabled={busy} onClick={() => void run(() => api.now())}>Sync now</Btn>}
        <Switch on={v.on || setUp} name="Sync these notes" disabled={v.noVault} onChange={(on) => void flip(on)} />
      </Setting>
      {v.on && v.devices.length > 0 && (
        <Setting
          name="PCs that sync"
          below={
            <Rows name="PCs that sync">
              {v.devices.map((d) => (
                <Row key={d.id} name={d.name} facts={d.me ? 'This PC' : `Last here ${when(d.lastSeen)}`} acts={!d.me && <Btn kind="quiet" disabled={busy} onClick={() => void confirm(`Remove ${d.name} from sync?`, { message: 'Its notes stay on it. To stop it for good, change your passphrase as well.', ok: 'Remove', danger: true }).then((yes) => yes && run(() => api.removeDevice(d.id)))}>Remove</Btn>} />
              ))}
            </Rows>
          }
        >
          {v.usage && <Meter done={v.usage.bytes} of={v.usage.quota} say={`${size(v.usage.bytes)} of ${size(v.usage.quota)}, on ${v.usage.devices} of ${v.usage.maxDevices} PCs`} />}
        </Setting>
      )}
      {v.on && <Setting name="Folders left out" say="Not synced to or from this PC: big videos, say." below={<Folders name="Leave out a folder…" list={v.excluded} back={(f) => void run(() => api.exclude(v.excluded.filter((x) => x !== f)))} add={(f) => void run(() => api.exclude([...v.excluded, f]))} />} />}
    </>
  );
}
