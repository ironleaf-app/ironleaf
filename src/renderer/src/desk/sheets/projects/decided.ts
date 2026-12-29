// What was decided, once each: a decision is often written on the project's page and in the meeting it came from, in
// nearly the same words.

import { splitStood } from '../../../../../shared/meets/stood';
import type { MeetingRec } from '../../../../../shared/work-meetings';

const words = (s: string) => new Set(s.replace(/\[\[[^\]|]+\|/g, '').toLowerCase().replace(/\((?:decided|agreed) by [^)]*\)/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean));
/** Whether two decisions say the same thing: nearly all of their words are the same ones. */
export function sameDecision(a: string, b: string): boolean {
  const [x, y] = [words(splitStood(a).words), words(splitStood(b).words)];
  if (!x.size || !y.size) return false;
  const both = [...x].filter((w) => y.has(w)).length;
  return both / (x.size + y.size - both) >= 0.8;
}

export type Decided<T> = { own: T & { index: number }; met: null } | { own: null; met: { m: MeetingRec; d: MeetingRec['decisions'][number] } };
/** Its page's own decisions, then those its meetings made that the page doesn't already say. */
export function decidedHere<T extends { what: string }>(own: readonly T[], meetings: readonly MeetingRec[]): Decided<T>[] {
  const out: Decided<T>[] = own.map((d, index) => ({ own: { ...d, index }, met: null }));
  const said = own.map((d) => d.what);
  for (const m of meetings)
    for (const d of m.decisions) {
      if (said.some((s) => sameDecision(s, d.text))) continue;
      said.push(d.text);
      out.push({ own: null, met: { m, d } });
    }
  return out;
}
