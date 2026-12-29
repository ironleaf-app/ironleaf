// How you write, read once and shared by whatever shows it: Settings, a message, a page about to go.

import { useEffect, useSyncExternalStore } from 'react';
import type { Way } from '../../../../shared/voice/way';
import type { WayShown } from '../../../../preload/parts/voice';
import { aiReadyOrSay } from '../../components/AiSetup';
import { askedToStop } from '../../lib/errors';
import { showError } from '../../state/store';

interface Is { way: WayShown | null; busy: 'learn' | 'put' | null }
let is: Is = { way: null, busy: null };
const heard = new Set<() => void>();
const set = (next: Partial<Is>): void => ((is = { ...is, ...next }), heard.forEach((h) => h()));

export function useWay(but?: string): Is {
  // The pages it would read change with the notes: asked for again wherever it comes into view.
  useEffect(() => void window.nv.voice.get(but).then((way) => set({ way }), () => undefined), [but]);
  return useSyncExternalStore((h) => (heard.add(h), () => void heard.delete(h)), () => is);
}
export const setWay = (next: Partial<Way>, but?: string): Promise<void> => window.nv.voice.set(next, but).then((way) => set({ way }), showError);

/** Runs one asking at a time; null when it was stopped or went wrong, which has been said. */
async function asking<T>(busy: 'learn' | 'put', ask: () => Promise<T>): Promise<T | null> {
  if (is.busy || !aiReadyOrSay()) return null;
  set({ busy });
  try {
    return await ask();
  } catch (e) {
    if (!askedToStop(e)) showError(e);
    return null;
  } finally {
    set({ busy: null });
  }
}
export async function learnWay(but?: string): Promise<boolean> {
  const way = await asking('learn', () => window.nv.voice.learn(but));
  if (way) set({ way });
  return !!way;
}
export const putMyWay = (text: string, of?: string) => asking('put', () => window.nv.voice.put(text, of));
export const stopVoice = (): void => void window.nv.voice.stop().catch(() => undefined);
