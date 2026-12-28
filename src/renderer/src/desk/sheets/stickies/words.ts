// A sticky's words, line by line: plain lines and ticks. And the order the slips lie in, which is this PC's own.

import type { StickyNote } from '../../../../../shared/stickies';

const TICK = /^([ \t]*[-*+][ \t]+)\[([ xX])\]([ \t]*)(.*)$/;
const ORDER = 'nv-stickies-order';

export interface Line { index: number; kind: 'task' | 'text'; checked?: boolean; text: string }

export function linesOf(text: string): Line[] {
  return text.split(/\r?\n/).map((raw, index) => {
    const m = TICK.exec(raw);
    return m ? { index, kind: 'task', checked: m[2] !== ' ', text: m[4] } : { index, kind: 'text', text: raw };
  });
}

/** Ticks or unticks one line, leaving every other as it was. */
export function tickLine(text: string, index: number): string {
  const lines = text.split(/\r?\n/);
  const m = TICK.exec(lines[index] ?? '');
  if (!m) return text;
  lines[index] = `${m[1]}[${m[2] === ' ' ? 'x' : ' '}]${m[3]}${m[4]}`;
  return lines.join('\n');
}

/** What Enter does after a tick line: the next one starts, or an empty one ends the list. Null when it is just Enter. */
export function nextLine(text: string, at: number): { text: string; at: number } | null {
  const start = text.lastIndexOf('\n', at - 1) + 1;
  const m = TICK.exec(text.slice(start, at));
  if (!m) return null;
  if (!m[4].trim()) return { text: text.slice(0, start) + text.slice(at), at: start };
  const next = `\n${m[1]}[ ] `;
  return { text: text.slice(0, at) + next + text.slice(at), at: at + next.length };
}

/** `from` moved to where `to` lies. */
export function moved<T extends { path: string }>(all: readonly T[], from: string, to: string): T[] {
  const a = all.findIndex((x) => x.path === from);
  const b = all.findIndex((x) => x.path === to);
  const next = [...all];
  if (a >= 0 && b >= 0 && a !== b) next.splice(b, 0, ...next.splice(a, 1));
  return next;
}

/** As they were laid by hand; the ones never moved come after, newest first. */
export function inOrder(all: readonly StickyNote[]): StickyNote[] {
  let laid: unknown = [];
  try {
    laid = JSON.parse(localStorage.getItem(ORDER) ?? '[]');
  } catch {
    // Never kept, or not ours: newest first.
  }
  const at = new Map((Array.isArray(laid) ? laid : []).map((p, i) => [p, i]));
  return all.toSorted((a, b) => (at.get(a.path) ?? Infinity) - (at.get(b.path) ?? Infinity) || b.updated - a.updated);
}
export const keepOrder = (all: readonly StickyNote[]) => localStorage.setItem(ORDER, JSON.stringify(all.map((s) => s.path)));
