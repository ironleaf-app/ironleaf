// The keys through everything on a page, whatever lists it is in: ↑ ↓ and Home and End, down one column and then the next.

import type { KeyboardEvent } from 'react';

const STEP: Record<string, number> = { ArrowDown: 1, ArrowUp: -1, Home: -Infinity, End: Infinity };

/** `of` finds the things under `root`, `press` what is pressed in each. Whether the key was one of these. */
export function walk(e: KeyboardEvent, root: HTMLElement | null, of: string, press: string): boolean {
  const at = e.target as HTMLElement;
  const step = STEP[e.key];
  if (!step || !root || e.ctrlKey || e.metaKey || e.altKey || at.closest('input, textarea, select, [role="slider"], [role="radiogroup"]')) return false;
  const all = [...root.querySelectorAll<HTMLElement>(of)].map((el) => ({ el, box: el.getBoundingClientRect() })).sort((a, b) => (Math.abs(a.box.left - b.box.left) > 90 ? a.box.left - b.box.left : a.box.top - b.box.top));
  const here = all.findIndex((x) => x.el.contains(at));
  if (here < 0) return false;
  const to = all[Math.max(0, Math.min(all.length - 1, here + step))].el.querySelector<HTMLElement>(press);
  (e.preventDefault(), e.stopPropagation(), to?.focus(), to?.scrollIntoView({ block: 'nearest' }));
  return true;
}
