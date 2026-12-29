// The slim band along the top: whose notes these are, the way back, and only the news worth a glance (a recording
// running, changes the assistant left in pencil, something waiting). It is also what the window is dragged by.

import { plural } from '../../../shared/words';
import { useSyncExternalStore } from 'react';
import { clockWords } from '../../../shared/recorder';
import { openMenu, type MenuItem } from '../components/Menu';
import { accountItems } from '../components/account/accountMenu';
import { useAccount } from '../components/account/accountState';
import { useTeams } from '../components/teams/TeamEntry';
import { openAboutPage, useUpdateState } from '../components/about/aboutState';
import { Icon } from '../components/Icon';
import { ironleafAiView, isReading, onReadingChange, readAloud } from '../lib/ironleafAi';
import { POPOUT } from '../lib/popout';
import * as A from '../state/actions';
import { runCommand } from '../state/commands';
import { canGo, goBack, goForward, setWorkspace, useWorkspace } from '../state/layout';
import * as W from '../state/workspace';
import { toggleSide, useContents } from '../state/fit';
import { openModal } from '../state/modals';
import { useNotifications } from '../state/notifications';
import { useElapsed, useRecorder } from '../state/recorder';
import { useShut } from '../state/focus';
import { getState, savePrefs, showError, useApp, usePrefs } from '../state/store';
import { PutDownDoor } from '../parts/trial/Door';
import { Leaf } from './kit/parts';

function vaultMenu(account: MenuItem[], team?: string): MenuItem[] {
  const s = getState();
  const here = s.vault?.path;
  const others = (s.settings?.recentVaults ?? []).filter((p) => p !== here).slice(0, 6);
  const dark = document.documentElement.dataset.theme === 'dark';
  return [
    ...(others.length ? [{ heading: 'Open instead' } as const, ...others.map((p) => ({ label: p.split(/[\\/]/).filter(Boolean).pop() ?? p, icon: 'folder' as const, hint: p.split(/[\\/]/).slice(-3, -1).join('/'), run: () => void window.nv.vault.open(p).catch(showError) })), { separator: true } as const] : []),
    { label: 'Open a folder of notes…', icon: 'folderOpen', run: () => void window.nv.vault.pick().catch(showError) },
    { label: 'Bring notes in…', icon: 'download', run: () => A.openImport() },
    { label: team ?? 'Share and work together', icon: 'people', run: () => A.openTeam() },
    { separator: true },
    { label: dark ? 'Switch to light' : 'Switch to dark', icon: 'sun', run: () => void savePrefs({ theme: dark ? 'light' : 'dark' }) },
    { label: 'Change the look…', icon: 'palette', run: () => setWorkspace((w) => W.open(w, { type: 'look' }, 'beside')) },
    { label: 'Settings', icon: 'settings', hotkey: 'Mod+,', run: () => openModal({ kind: 'settings' }) },
    { separator: true },
    ...account,
  ];
}

function Recording() {
  const rec = useRecorder();
  const at = useElapsed(rec.live);
  if (!rec.live.note || rec.live.phase === 'idle') return null;
  return (
    <button type="button" className="d-news" data-live="" data-tone="late" title="Open the meeting being recorded" onClick={() => A.openPath(rec.live.note!, { reuse: true })}>
      <i />
      Recording {clockWords(at)}
    </button>
  );
}

/** Something is being read out: the way to stop it, wherever you have gone since. */
function Aloud() {
  return useSyncExternalStore(onReadingChange, isReading) ? <button type="button" className="d-news" onClick={() => void readAloud('')}><i />Stop reading aloud</button> : null;
}

const online = (fn: () => void) => {
  window.addEventListener('online', fn);
  window.addEventListener('offline', fn);
  return () => {
    window.removeEventListener('online', fn);
    window.removeEventListener('offline', fn);
  };
};

export function Band({ onNotices }: { onNotices(): void }) {
  // Follows the desk, so the arrows know whether there is anywhere to go.
  useWorkspace();
  const way = canGo();
  const contents = useContents();
  const vault = useApp((s) => s.vault);
  const canEdit = useApp((s) => s.canEdit);
  const acct = useAccount();
  const team = useTeams()?.team?.name;
  const update = useUpdateState();
  const news = useNotifications();
  const pressing = news.groups.find((g) => g.urgency === 'urgent')?.items.filter((n) => !n.read).length ?? 0;
  const net = useSyncExternalStore(online, () => navigator.onLine);
  usePrefs();
  // While somebody works with the door shut, nothing here calls for them.
  const shut = useShut();
  const waiting = update?.stage === 'ready' && !shut;
  return (
    <header className="d-band">
      {!POPOUT && (
        <button type="button" className="d-round" title={contents === 'hidden' ? 'Show the contents (Ctrl+\\)' : 'Put the contents away (Ctrl+\\)'} aria-label="Contents" aria-pressed={contents !== 'hidden'} onClick={() => toggleSide('left')}>
          <Icon name="sidebarLeft" size={16} />
        </button>
      )}
      <button type="button" className="d-vault" title={vault?.path} aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, vaultMenu(accountItems(acct, update, getState().settings?.about.version ?? '', ironleafAiView()?.usage?.plan), team))}>
        <Leaf size={17} />
        <span>{vault?.name ?? 'Ironleaf'}</span>
      </button>
      <button type="button" className="d-round" title="Back (Alt+Left)" aria-label="Back" disabled={!way.back} onClick={() => goBack()}>
        <Icon name="back" size={16} />
      </button>
      <button type="button" className="d-round" title="Forward (Alt+Right)" aria-label="Forward" disabled={!way.forward} onClick={() => goForward()}>
        <Icon name="forward" size={16} />
      </button>
      {canEdit && (
        <button type="button" className="d-new" title="New note (Ctrl+N)" onClick={() => runCommand('new-note')}>
          <Icon name="plus" size={14} />
          <span>New note</span>
        </button>
      )}
      {!POPOUT && <PutDownDoor />}
      <span className="d-band-gap" />
      <Recording />
      <Aloud />
      {!canEdit && <span className="d-news">Reading only</span>}
      {!net && <span className="d-news" title="Everything here works without the internet.">Offline</span>}
      {waiting && (
        <button type="button" className="d-news" onClick={() => openAboutPage()}>
          <i />
          Update ready
        </button>
      )}
      {news.items.length > 0 && (
        <button type="button" className="d-news" data-read={!news.unread || shut || undefined} onClick={onNotices}>
          {news.unread > 0 && !shut && <i />}
          {shut ? 'Notices' : pressing ? `${pressing} need${pressing === 1 ? 's' : ''} attention` : news.unread > 0 ? plural(news.unread, 'notice') : 'Notices'}
        </button>
      )}
    </header>
  );
}
