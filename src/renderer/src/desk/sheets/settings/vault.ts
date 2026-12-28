// Where the notes are, which vaults and PCs there are, and how they keep in step. Read when a vault opens, when the
// window comes back, and when something here changes them.

import { useCallback, useEffect, useState } from 'react';
import { docs } from '../../../state/docs';
import { saveWorkspaceNow } from '../../../state/layout';
import { loadSettings, toast, useApp } from '../../../state/store';

const CHANGED = 'nv-home-changed';
export const vaultChanged = (): void => void window.dispatchEvent(new Event(CHANGED));

function useLive<T>(read: (fresh: boolean) => Promise<T>): { status: T | null; failed: boolean; refresh(fresh?: boolean): void } {
  const vault = useApp((s) => s.vault?.path);
  const [status, setStatus] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const refresh = useCallback((fresh = false) => void read(fresh).then((s) => (setStatus(s), setFailed(false)), () => setFailed(true)), []);
  useEffect(() => {
    refresh(true);
    const again = () => refresh();
    window.addEventListener(CHANGED, again);
    window.addEventListener('focus', again);
    return () => {
      window.removeEventListener(CHANGED, again);
      window.removeEventListener('focus', again);
    };
  }, [vault, refresh]);
  return { status, failed, refresh };
}
export const usePlace = () => useLive((fresh) => window.nv.place.status(fresh));
export const useHome = () => useLive((fresh) => window.nv.home.status(fresh));
export const useSync = () => useLive((fresh) => window.nv.sync.status(fresh));

/** What is being typed goes to disk first, so it comes along. */
export const settle = async (): Promise<void> => {
  await docs.flush();
  await saveWorkspaceNow().catch(() => undefined);
};

export async function openVault(path: string, name: string): Promise<void> {
  await settle();
  const info = await window.nv.home.open(path);
  if (!info) return;
  await loadSettings();
  vaultChanged();
  toast(info.library ? `“${name}” is open.` : `“${name}” is open for a look. Nothing was added to it.`);
}

/** The end of a folder's path, where its name is: "Documents\Ironleaf". */
export const folderTail = (folder: string): string => folder.split(/[\\/]+/).filter(Boolean).slice(-2).join(folder.includes('\\') ? '\\' : '/');
