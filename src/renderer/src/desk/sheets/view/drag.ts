// Carrying a thing about: what letting go would do is said beside the pointer while it is held.

import { useEffect, useState, type DragEvent } from 'react';
import { minPopupTop } from '../../../lib/windowButtons';
import type { Book, Drop } from './book';

let slip: HTMLDivElement | null = null;
export function setHint(words: string | null, x = 0, y = 0): void {
  if (!words) {
    slip?.remove();
    slip = null;
    return;
  }
  if (!slip) {
    slip = document.createElement('div');
    slip.className = 'rc-hint';
    document.body.append(slip);
  }
  slip.textContent = words;
  slip.style.translate = `${Math.min(x + 14, innerWidth - slip.offsetWidth - 8)}px ${Math.max(minPopupTop(), y + 16)}px`;
}

/** Makes an element a place to let go: `plan` says what it would do with what is held, or null. */
export function useDrop(plan: (e: DragEvent) => Drop | null) {
  const [over, setOver] = useState(false);
  useEffect(() => () => setHint(null), []);
  return {
    over,
    props: {
      onDragOver: (e: DragEvent) => {
        const p = plan(e);
        if (!p) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'move';
        setOver(true);
        setHint(p.words, e.clientX, e.clientY);
      },
      onDragLeave: (e: DragEvent) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setOver(false);
        setHint(null);
      },
      onDrop: (e: DragEvent) => {
        const p = plan(e);
        setOver(false);
        setHint(null);
        if (!p) return;
        e.preventDefault();
        e.stopPropagation();
        p.run();
      },
    },
  };
}

let lit: HTMLElement | null = null;
/** The same for every `[data-id]` inside one element, so five thousand rows need one set of listeners. */
export function ontoAny<T>(book: Pick<Book<T>, 'onto' | 'held'>, find: (id: string) => T | undefined) {
  if (!book.onto) return {};
  const plan = (e: DragEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-id]');
    const held = book.held();
    const t = el && find(el.dataset.id!);
    const p = held && t && held !== t ? book.onto!(held, t) : null;
    return p ? { el: el!, p } : null;
  };
  const dim = () => {
    lit?.removeAttribute('data-over');
    lit = null;
    setHint(null);
  };
  return {
    onDragOver: (e: DragEvent) => {
      const at = plan(e);
      if (at?.el !== lit) dim();
      if (!at) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'move';
      lit = at.el;
      lit.dataset.over = '';
      setHint(at.p.words, e.clientX, e.clientY);
    },
    onDragLeave: (e: DragEvent) => !e.currentTarget.contains(e.relatedTarget as Node) && dim(),
    onDrop: (e: DragEvent) => {
      const at = plan(e);
      dim();
      if (!at) return;
      e.preventDefault();
      e.stopPropagation();
      at.p.run();
    },
  };
}
