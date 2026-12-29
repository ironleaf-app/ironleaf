// How you write: what the window may ask about it.

import type { Voiced } from '../../shared/again';
import type { Way } from '../../shared/voice/way';
import type { Ask, Hear } from './types';

export interface WayShown extends Way {
  now: { path: string; title: string; closed?: true }[];
}
export const voiceApi = (ask: Ask, _hear: Hear) => ({
  /** `but`: the page about to be put that way, never one it learns from by itself. */
  get: (but?: string) => ask<WayShown>('voice:get', but),
  /** What it learns from, or the lines themselves. */
  set: (next: Partial<Way>, but?: string) => ask<WayShown>('voice:set', next, but),
  /** Sends the pages to the AI that was chosen, and keeps what it says of them. */
  learn: (but?: string) => ask<WayShown>('voice:learn', but),
  /** A draft said again that way. `of`: the note it is in. */
  put: (text: string, of?: string) => ask<Voiced>('voice:put', text, of),
  stop: () => ask<void>('voice:stop'),
});
