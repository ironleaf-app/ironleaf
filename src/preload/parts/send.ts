// A note sent as one file and taken back in pencil: what the window may ask for.

import type { SendMade, SendRecord, SendTaken, ToSend } from '../../shared/send-say';
import type { Ask, Hear } from './types';

export const sendApi = (ask: Ask, hear: Hear) => ({
  list: () => ask<SendRecord[]>('send:list'),
  /** Saves the pages where the person says. null when they change their mind. */
  make: (what: ToSend) => ask<SendMade | null>('send:make', what),
  /** Reads a file that came back, by its place or by its words; with neither, asks which. */
  take: (file?: string, words?: string) => ask<SendTaken | null>('send:take', file, words),
  settle: (id: string, person: string, name: string, keys: string[], on: boolean) => ask<void>('send:settle', id, person, name, keys, on),
  stop: (id: string, on: boolean) => ask<void>('send:stop', id, on),
  moved: (from: string, to: string) => ask<void>('send:moved', from, to),
  bringBack: (id: string) => ask<string>('send:bring-back', id),
  show: (id: string) => ask<void>('send:show', id),
  copy: (id: string) => ask<void>('send:copy', id),
  onChanged: (cb: (r: SendRecord) => void) => hear('send:changed', cb),
});
