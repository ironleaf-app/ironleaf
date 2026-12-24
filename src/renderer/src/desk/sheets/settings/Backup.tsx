// Copies of your own: an encrypted copy in a folder the person picks, and a Git history. Each says what it protects, when
// it last ran and what went wrong. The work is src/main/backup.ts.

import { useEffect, useState } from 'react';
import { BACKUP_MINUTES, type BackupRunState, type BackupView } from '../../../../../shared/backup';
import { keyKeeper } from '../../../../../shared/key-protection';
import { plural } from '../../../../../shared/words';
import { toast } from '../../../state/store';
import { Btn, PickOne, Switch } from '../../kit/parts';
import { Ask, Box, Choice, Setting, useAct, useRead, when } from './parts';

const every = (m: number) => (m < 60 ? `Every ${plural(m, 'minute')}` : m === 60 ? 'Every hour' : `Every ${plural(m / 60, 'hour')}`);
const lastRun = (r: BackupRunState, busy: string) => (r.busy ? busy : r.error || (r.lastOk ? `${when(r.lastOk)}. ${r.words}` : 'Not yet.'));

export function Backup() {
  const api = window.nv.backup;
  const [view, setView] = useRead(() => api.view());
  const [picked, setPicked] = useState<{ folder: string; existing: boolean } | null>(null);
  const [busy, act] = useAct();
  useEffect(() => api.onChange(setView), []);
  if (!view) return null;
  const { git: g, sync: s } = view;
  const run = (work: () => Promise<BackupView>, done?: string) => void act(async () => setView(await work()), done);
  const token = g.prefs.signIn === 'token' || !g.hostSignIn;
  return (
    <>
      <Setting
        name="Encrypted copy"
        say={s.prefs.folder ? <span className="set-path">{s.prefs.folder}</span> : 'A sealed copy in a folder you pick: OneDrive, Dropbox, a NAS or a USB drive. Whoever holds it sees only scrambled files with scrambled names, and roughly how many there are and how big. If you forget the passphrase nobody can open it, us included.'}
        below={
          picked && (
            <Ask
              key={picked.folder}
              ok={picked.existing ? 'Open and sync' : 'Set it up'}
              boxes={picked.existing ? [{ id: 'pass', name: 'Its passphrase', secret: true, help: 'This folder already holds a copy, from another PC.' }] : [{ id: 'pass', name: 'Passphrase', secret: true, help: 'At least 10 characters.' }, { id: 'again', name: 'The same again', secret: true }]}
              run={async (t) => {
                if (!picked.existing && t.pass !== t.again) throw new Error('The two aren’t the same.');
                const r = await api.setUpSync(picked.folder, t.pass);
                setView(r.view);
                setPicked(null);
                toast(r.joined ? 'That opened the copy your other PC made. Syncing now.' : 'The encrypted copy is set up. Copying now.');
              }}
            >
              <Btn kind="quiet" data-esc-cancel onClick={() => setPicked(null)}>Cancel</Btn>
            </Ask>
          )
        }
      >
        {s.prefs.folder && <Btn kind="quiet" disabled={busy} onClick={() => run(() => api.forgetSync(), 'This PC no longer uses that folder. The copy stays there.')}>Stop using it</Btn>}
        {s.prefs.folder && s.passphraseSaved ? <Switch on={s.prefs.on} name="Encrypted copy" onChange={(on) => run(() => api.sync({ on }))} /> : !picked && <Btn disabled={busy} onClick={() => void act(async () => setPicked(await api.pickFolder()))}>Choose a folder…</Btn>}
      </Setting>
      {s.prefs.folder && s.prefs.on && (
        <Setting name="Last copy" say={`${lastRun(s, 'Copying now.')}${s.files ? ` ${plural(s.files, 'file')} in it.` : ''}${s.conflicts ? ' A note changed on two PCs at once: both are kept, the other marked “conflict”.' : ''}`}>
          <Btn disabled={busy || s.busy || !s.passphraseSaved} onClick={() => run(() => api.syncNow())}>Copy now</Btn>
          <Choice name="How often to copy" value={String(s.prefs.minutes)} of={BACKUP_MINUTES.map((m) => [String(m), every(m)] as const)} onChange={(m) => run(() => api.sync({ minutes: Number(m) }))} />
        </Setting>
      )}
      <Setting name="Git backup" say={g.git === 'missing' ? 'Git isn’t on this PC. Install it, then come back here.' : 'Every saved version of your notes in a Git history, copied to a repository you choose. It isn’t encrypted: whoever can open the repository can read your notes, so use a private one. Private notes stay locked.'}>
        <Switch on={g.prefs.on} name="Git backup" disabled={g.git === 'missing' && !g.prefs.on} onChange={(on) => run(() => api.git({ on }), on ? 'Backing up now, then whenever notes change.' : 'Off. The history stays in your notes folder.')} />
      </Setting>
      {g.prefs.on && (
        <>
          <Setting name="Repository" say="A web address, an ssh address, or a folder on a NAS or USB drive. Empty keeps the history on this PC only.">
            <Box name="Repository" value={g.prefs.remote} placeholder="https://" onSave={(remote) => run(() => api.git({ remote }))} />
          </Setting>
          {/^https?:\/\//i.test(g.prefs.remote) && (
            <Setting
              name="Signing in"
              say={!token ? 'With the Git accounts already on this PC.' : g.tokenSaved ? `A token is saved, encrypted by ${keyKeeper(window.nv.window.platform)}. Type a new one to replace it.` : 'Make a token on the site, allowed to write to that one repository.'}
              below={token && <Ask ok="Save" boxes={[{ id: 'user', name: 'User name', value: g.prefs.user, optional: true }, { id: 'token', name: 'Token', secret: true }]} run={async (t) => setView(await api.gitToken(t.token.trim(), t.user.trim()))}>{g.tokenSaved && <Btn kind="quiet" onClick={() => run(() => api.gitToken(''), 'Forgotten on this PC.')}>Forget the saved one</Btn>}</Ask>}
            >
              {g.hostSignIn && <PickOne name="Signing in" value={g.prefs.signIn} of={[{ id: 'neuralspark', label: 'This PC’s accounts' }, { id: 'token', label: 'A token' }]} onChange={(signIn) => run(() => api.git({ signIn }))} />}
            </Setting>
          )}
          <Setting name="Last backup" say={`${lastRun(g, 'Backing up now.')}${g.commits ? ` ${plural(g.commits, 'version')} in the history.` : ''}`}>
            <Btn disabled={busy || g.busy || g.git === 'missing'} onClick={() => run(() => api.gitNow())}>Back up now</Btn>
            <Choice name="How often to back up" value={String(g.prefs.minutes)} of={BACKUP_MINUTES.map((m) => [String(m), every(m)] as const)} onChange={(m) => run(() => api.git({ minutes: Number(m) }))} />
          </Setting>
        </>
      )}
    </>
  );
}
