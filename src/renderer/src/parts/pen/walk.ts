// Arrow keys go from one choice to the next.

import type { KeyboardEvent } from 'react';

export function walk(e: KeyboardEvent<HTMLElement>): void {
  const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button')];
  if (!by || !all.length) return;
  all[(all.indexOf(document.activeElement as HTMLElement) + by + all.length) % all.length].focus();
  e.preventDefault();
  e.stopPropagation();
}
