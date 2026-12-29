// The door to "Before it goes": held here so a menu, a command or the slip that sends a note can open it, and it is drawn
// once, over whatever it was opened from.

import { useSyncExternalStore } from 'react';
import { isPrivatePath } from '../../../../shared/private';
import { toast } from '../../state/store';

let now: { path: string; onClose?(): void } | null = null;
const heard = new Set<() => void>();
const set = (next: typeof now): void => ((now = next), heard.forEach((h) => h()));
export const beforeItGoes = (path: string, onClose?: () => void): void =>
  isPrivatePath(path) ? toast('Private notes stay private: their words can’t be sent.') : set({ path, onClose });
export const closeBefore = (): void => { const was = now; set(null); was?.onClose?.(); };
export const useBefore = (): typeof now => useSyncExternalStore((h) => (heard.add(h), () => void heard.delete(h)), () => now);
