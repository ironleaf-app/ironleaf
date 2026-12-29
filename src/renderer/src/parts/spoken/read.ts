// What was said in a note, laid out with everything the notes know, and the door to it.

import { frontOf } from '../../../../shared/page-back';
import { layOut, type LaidOut } from '../../../../shared/spoken/points';
import { spokenIn, wordsSaid } from '../../../../shared/spoken/said';
import { VOICE_PROP, voiceRel } from '../../../../shared/voice-note';
import type { HeadContext } from '../../../../shared/head/sort';
import { docs } from '../../state/docs';
import { resolveFile } from '../../lib/resolve';
import { getState } from '../../state/store';
import { knownIn } from '../../desk/sheets/head/known';
import { openSlip } from '../noticed/open';

export interface SaidHere { of: LaidOut; words: number; audio?: string; known: HeadContext }

/** The recording that goes with a note. */
export const audioOf = (path: string): string | undefined => voiceRel(getState().byPath.get(path)?.props?.[VOICE_PROP]) ?? undefined;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** The day it was said, which is what "tomorrow" in it counts from. */
function daySaid(path: string, audio?: string): Date {
  const m = /Voice note (\d{1,2}) ([A-Z][a-z]{2}) (\d{4})/.exec(audio ?? '');
  if (m) return new Date(Number(m[3]), MONTHS.indexOf(m[2].toLowerCase()), Number(m[1]), 12);
  const note = getState().byPath.get(path);
  return new Date(note?.mtime ?? Date.now());
}

export function readSaid(path: string, text: string): SaidHere {
  const audio = audioOf(path);
  const all = spokenIn(text, audio);
  const known: HeadContext = { ...knownIn(getState().notes), today: daySaid(path, audio) };
  return { of: layOut(all, known), words: wordsSaid(all), known, ...(audio && { audio }) };
}
/** The sound itself, where it is. */
export const soundOf = (audio: string, path: string): string | null => resolveFile(audio, path);

/** Said no more once it has its page, or is told not to. */
export const keyOf = (path: string): string => `said\n${path}`;

export async function openSaid(path: string): Promise<void> {
  const text = frontOf(await docs.acquire(path));
  docs.release(path);
  const words = 'Put it in order';
  openSlip({ key: `said\n${path}`, by: 'spoken', words, rank: 0, on: [], about: [], from: [], acts: [] }, { is: 'slip', label: words, slip: 'spoken', with: { path, text } }, document.activeElement instanceof HTMLElement ? document.activeElement : null);
}
