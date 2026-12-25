// The lock itself: choosing the recovery password the first time, unlocking, and changing the password later.

import { useState, type FormEvent, type ReactNode } from 'react';
import { unlockedPhrase } from '../../../../../shared/prefs';
import type { LockedStatus } from '../../../../../shared/secrets';
import { errorMessage } from '../../../lib/errors';
import { withStepUp } from '../../../lib/step-up';
import { privateOpened, refreshPrivate } from '../../../state/private';
import { toast, useApp, usePrefs } from '../../../state/store';
import type { TabState } from '../../../state/workspace';
import { Btn, Field, SheetPage, Slip, Tick } from '../../kit/parts';

const MIN = 10;

/** One thing asked at a time: busy while it runs, and what went wrong if it did. */
function useAsk() {
  const [busy, setBusy] = useState('');
  const [said, setSaid] = useState('');
  const ask = async (what: string, run: () => Promise<unknown>) => {
    setBusy(what);
    setSaid('');
    try {
      await run();
    } catch (err) {
      setSaid(errorMessage(err));
    } finally {
      setBusy('');
    }
  };
  return { busy, ask, said: said && <p className="tm-wrong" role="alert">{said}</p> };
}

/** The new password, typed twice. */
function useTwice() {
  const [first, setFirst] = useState('');
  const [again, setAgain] = useState('');
  const boxes: ReactNode = (
    <>
      <Field name="Recovery password"><input className="d-box" type="password" autoComplete="new-password" placeholder={`At least ${MIN} characters`} value={first} onChange={(e) => setFirst(e.target.value)} autoFocus /></Field>
      <Field name="Type it again" help={again && first !== again ? 'The two don’t match yet.' : undefined}><input className="d-box" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></Field>
    </>
  );
  return { boxes, password: first, ready: first.length >= MIN && first === again };
}

export function SetUp({ tab, status, onOpened }: { tab: TabState; status: LockedStatus; onOpened(): void }) {
  const canEdit = useApp((s) => s.canEdit);
  const prefs = usePrefs();
  const { boxes, password, ready } = useTwice();
  const [hello, setHello] = useState(status.hello);
  const { busy, ask, said } = useAsk();
  const go = (e: FormEvent) => {
    e.preventDefault();
    if (ready && !busy)
      void ask('set', async () => {
        await privateOpened(await window.nv.private.setUp(password, hello && status.hello));
        toast('Locked is set up and open.');
        onOpened();
      });
  };
  return (
    <SheetPage tab={tab} room="narrow" title="Locked" lede="Private notes and passwords, under one lock. Search, the assistant and other programs never read what is here.">
      <form className="tm-gate" onSubmit={go}>
        {boxes}
        {status.hello && <div className="tm-ticked"><Tick on={hello} name="Also unlock with Windows Hello on this computer" onChange={setHello} /><span>Also unlock with Windows Hello on this computer</span></div>}
        <p className="d-said">Keep this password somewhere safe, not in a note. Without it{status.hello ? ' or Windows Hello on this computer' : ''}, nobody can open what is locked, and neither can we. Once unlocked, it stays open {unlockedPhrase(prefs.secretsKeepUnlocked, prefs.privateLockMinutes)}.</p>
        {said}
        <Btn type="submit" kind="main" disabled={!canEdit || !ready || !!busy}>{busy ? 'Setting it up' : 'Set up the lock'}</Btn>
      </form>
    </SheetPage>
  );
}

export function Unlock({ tab, status, itself, onOpened }: { tab: TabState; status: LockedStatus; itself: boolean; onOpened(): void }) {
  const prefs = usePrefs();
  const [password, setPassword] = useState('');
  const { busy, ask, said } = useAsk();
  const withHello = status.hello && status.thisPc;
  const open = (what: string, run: () => Promise<unknown>) =>
    void ask(what, async () => {
      await run();
      await refreshPrivate();
      onOpened();
    });
  return (
    <SheetPage tab={tab} room="narrow" title="Locked" lede={itself ? 'It locked itself just now. Unlock it to carry on.' : 'Your private notes and passwords are here. Unlock to see them.'}>
      <form
        className="tm-gate"
        onSubmit={(e) => {
          e.preventDefault();
          if (password && !busy) open('password', () => window.nv.private.unlockWithPassword(password));
        }}
      >
        {withHello && <Btn kind="main" autoFocus disabled={!!busy} onClick={() => open('hello', () => window.nv.private.unlockWithHello())}>{busy === 'hello' ? 'Waiting for Windows Hello' : 'Unlock with Windows Hello'}</Btn>}
        <Field name={withHello ? 'Or your recovery password' : 'Your recovery password'}>
          <span className="tm-gate-line">
            <input className="d-box" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus={!withHello} />
            <Btn type="submit" kind={withHello ? undefined : 'main'} disabled={!password || !!busy}>{busy === 'password' ? 'Opening' : 'Unlock'}</Btn>
          </span>
        </Field>
        {said}
        <p className="d-said">
          Once unlocked, it stays open {unlockedPhrase(prefs.secretsKeepUnlocked, prefs.privateLockMinutes)}.
          {status.hello && !status.thisPc && ' This computer does not unlock with Windows Hello yet: open it with your password, then add this computer from the page’s menu.'}
        </p>
      </form>
    </SheetPage>
  );
}

export function ChangePassword({ onClose }: { onClose(): void }) {
  const { boxes, password, ready } = useTwice();
  const { busy, ask, said } = useAsk();
  return (
    <Slip name="A new recovery password" onClose={onClose}>
      <form
        className="d-slip-in"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready && !busy)
            void ask('change', async () => {
              await withStepUp(() => window.nv.private.changePassword(password));
              toast('The new recovery password works from now on. The old one doesn’t.');
              onClose();
            });
        }}
      >
        <h2>A new recovery password</h2>
        {boxes}
        {said}
        <div className="d-slip-acts">
          <Btn kind="quiet" onClick={onClose}>Cancel</Btn>
          <Btn type="submit" kind="main" disabled={!ready || !!busy}>{busy ? 'Saving' : 'Change it'}</Btn>
        </div>
      </form>
    </Slip>
  );
}
