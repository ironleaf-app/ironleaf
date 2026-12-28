// The one switch for all of the AI (Settings › AI, "Use AI"; 27 Dec 2026). Off means off at the door, whatever a
// page, a rule or another program asks for: no connection is listed or answered (providers/index.ts), Ironleaf AI is
// not reached (ironleaf-ai/index.ts), and other AI apps on this PC are let in no further (policy.ts, the one place that
// says whether they may connect). Nothing is forgotten: switched back on, every connection and choice is as it was.

let off = false;
const watchers = new Set<() => void>();

export const aiOff = (): boolean => off;

/** Taken from the kept setting at the start, and each time it changes. */
export function setAiOff(next: boolean): void {
  if (next === off) return;
  off = next;
  for (const fn of watchers) fn();
}

export function onAiOff(fn: () => void): () => void {
  watchers.add(fn);
  return () => void watchers.delete(fn);
}

export const AI_OFF = 'AI is switched off in Settings › AI.';
