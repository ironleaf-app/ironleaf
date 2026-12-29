// The slip a noticed line opened, held here so any page can open one and it is drawn once, over all of them.

import { useSyncExternalStore } from 'react';
import type { Act, NoticedBy } from '../../../../shared/noticed';

export interface OpenSlip { of: NoticedBy; act: Extract<Act, { is: 'slip' | 'letter' }>; anchor: HTMLElement | null }
let now: OpenSlip | null = null;
const heard = new Set<() => void>();
const set = (next: OpenSlip | null) => ((now = next), heard.forEach((h) => h()));
export const openSlip = (of: NoticedBy, act: OpenSlip['act'], anchor: HTMLElement | null): void => set({ of, act, anchor });
export const closeSlip = (): void => { const back = now?.anchor; set(null); if (back?.isConnected) back.focus(); };
export const useOpenSlip = (): OpenSlip | null => useSyncExternalStore((h) => (heard.add(h), () => void heard.delete(h)), () => now);
