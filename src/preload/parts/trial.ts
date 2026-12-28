// Try it in pencil, and Put it down: what the window may ask for.

import type { PutDown } from '../../shared/put-down';
import type { Since } from '../../shared/put-down-news';
import type { Trial } from '../../shared/trial';
import type { Ask, Hear } from './types';

export const trialApi = (ask: Ask, hear: Hear) => ({
  /** Every project's tries, by the project's path. */
  tries: () => ask<Record<string, Trial[]>>('trial:tries'),
  saveTries: (path: string, tries: Trial[]) => ask<void>('trial:save-tries', path, tries),
  onTries: (fn: () => void) => hear('trial:tries-changed', fn),
  /** What has been put down, newest first. */
  downs: () => ask<PutDown[]>('trial:downs'),
  onDowns: (fn: () => void) => hear('trial:downs-changed', fn),
  putDown: (down: PutDown) => ask<void>('trial:put-down', down),
  changeDown: (id: string, to: { name?: string; line?: string }) => ask<void>('trial:change-down', id, to),
  forget: (id: string) => ask<void>('trial:forget', id),
  /** One forgotten a moment ago, back as it was. */
  remember: (id: string) => ask<void>('trial:remember', id),
  /** What has changed in each of its notes, by the path it had. */
  since: (id: string) => ask<Record<string, Since>>('trial:since', id),
  moved: (from: string, to: string) => ask<void>('trial:moved', from, to),
});
