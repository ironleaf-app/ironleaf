// What is locked: saved passwords and private notes, under one lock. Shut, it asks for the password (or Windows Hello);
// open, it is two plain lists. Search, the assistant and other programs never read any of it.

import { useCallback, useEffect, useRef, useState } from 'react';
import { unlockedPhrase } from '../../../../shared/prefs';
import type { LockedStatus } from '../../../../shared/secrets';
import type { MenuItem } from '../../components/Menu';
import { withStepUp } from '../../lib/step-up';
import { openModal } from '../../state/modals';
import { onLockedSection, takeLockedSection, usePrivacy, type LockedSection } from '../../state/privacy';
import { lockPrivate, privateOpened, refreshPrivate, usePrivate, usePrivateWindowUse } from '../../state/private';
import { showError, toast, useApp, usePrefs } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { Btn, Find, SheetPage, Wait } from '../kit/parts';
import { Activity } from './locked/Activity';
import { ChangePassword, SetUp, Unlock } from './locked/Gate';
import { newPrivateNote, PrivateNotes } from './locked/PrivateNotes';
import { Scan } from './locked/Scan';
import { SecretSlip, Secrets } from './locked/Secrets';

/** "at 4:15 pm", "tomorrow at 9:05 am", "on Friday at 9:05 am". */
function atWords(ms: number): string {
  const time = new Date(ms).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' });
  const days = Math.round((new Date(ms).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86_400_000);
  return `${days === 0 ? '' : days === 1 ? 'tomorrow ' : `on ${new Date(ms).toLocaleDateString('en-AU', { weekday: 'long' })} `}at ${time}`;
}

export function LockedSheet({ tab }: { tab: TabState }) {
  const prefs = usePrefs();
  const canEdit = useApp((s) => s.canEdit);
  const { secretsRevision } = usePrivacy();
  const { notes } = usePrivate();
  const [status, setStatus] = useState<LockedStatus | null>(null);
  const [section, setSection] = useState<LockedSection | null>(takeLockedSection);
  const [find, setFind] = useState('');
  const [slip, setSlip] = useState<'new' | 'password' | null>(null);
  /** It locked by itself while this page was open. */
  const [itself, setItself] = useState(false);
  const byHand = useRef(false);
  const page = useRef<HTMLDivElement>(null);
  usePrivateWindowUse(!!status?.unlocked);

  const refresh = useCallback(() => void window.nv.locked.status().then(setStatus, showError), []);
  useEffect(() => {
    void refreshPrivate();
    refresh();
  }, [refresh, secretsRevision]);
  useEffect(
    () =>
      window.nv.on.privateLocked(() => {
        setItself(!byHand.current);
        byHand.current = false;
        setSlip(null);
        setStatus((s) => s && { ...s, unlocked: false });
        refresh();
      }),
    [refresh],
  );
  // A part asked for from elsewhere also reads the lock again: the page may have been showing the gate.
  useEffect(() => onLockedSection((p) => (takeLockedSection(), setSection(p), refresh())), [refresh]);

  if (!status) return <SheetPage tab={tab} title="Locked"><Wait /></SheetPage>;
  if (!status.exists) return <SetUp tab={tab} status={status} onOpened={refresh} />;
  if (!status.unlocked) return <Unlock tab={tab} status={status} itself={itself} onOpened={() => (setItself(false), refresh())} />;

  const lock = () => {
    byHand.current = true;
    void lockPrivate().then(refresh);
  };
  const back = () => setSection(null);
  if (section === 'scan') return <Scan tab={tab} back={back} />;
  if (section === 'activity') return <Activity tab={tab} back={back} />;

  const menu = (): MenuItem[] => [
    { label: 'New password or key', icon: 'key', disabled: !canEdit, run: () => setSlip('new') },
    { label: 'New private note', icon: 'pencil', disabled: !canEdit, run: () => void newPrivateNote() },
    { separator: true },
    { label: 'Passwords left in notes', icon: 'search', run: () => setSection('scan') },
    { label: 'What was read', icon: 'history', run: () => setSection('activity') },
    { separator: true },
    ...(status.hello && !status.thisPc
      ? [{
          label: 'Use Windows Hello here',
          icon: 'lock' as const,
          run: () => void withStepUp(() => window.nv.private.addThisPc()).then(privateOpened).then(() => (refresh(), toast('This computer unlocks with Windows Hello now.')), showError),
        }]
      : []),
    { label: 'Change the password', icon: 'edit', run: () => setSlip('password') },
    { label: 'When it locks', icon: 'settings', run: () => openModal({ kind: 'settings', section: 'privacy' }) },
  ];
  return (
    <SheetPage
      tab={tab}
      title="Locked"
      lede={`${status.rememberedUntil ? `It locks itself ${atWords(status.rememberedUntil)}.` : `Open ${unlockedPhrase(prefs.secretsKeepUnlocked, prefs.privateLockMinutes)}.`} Search, the assistant and other programs never read what is here.`}
      acts={<Btn onClick={lock}>Lock now</Btn>}
      menu={menu}
    >
      <div ref={page}>
        <div className="d-bar"><Find value={find} onChange={setFind} placeholder="Find a password or a private note" autoFocus onDown={() => page.current?.querySelector<HTMLElement>('.d-row-main:is(button)')?.focus()} /></div>
        <div className="d-spread" data-lead>
          <div><Secrets find={find} onNew={() => setSlip('new')} onScan={() => setSection('scan')} /></div>
          <div><PrivateNotes notes={notes} find={find} /></div>
        </div>
      </div>
      {slip === 'new' && <SecretSlip onClose={() => setSlip(null)} />}
      {slip === 'password' && <ChangePassword onClose={() => setSlip(null)} />}
    </SheetPage>
  );
}
