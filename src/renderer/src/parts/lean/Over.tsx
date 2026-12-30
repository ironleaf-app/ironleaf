// On every note's page: Alt and the wheel lean back from it, and the headings you are under stand at its top edge. The page
// that folds is loaded the first time somebody leans back.

import { lazy, useEffect, useRef } from 'react';
import type { NotePlace } from '../types';
import { leanBy, places, useLeaning } from './state';
import { Trail } from './Trail';

const LeanPage = lazy(() => import('./Page'));

/** How much of a stop one notch of the wheel is. */
const NOTCH = 0.34;

export function LeanOver(at: NotePlace) {
  const { tabId: tab, path, mode, free, within } = at;
  const lean = useLeaning(tab);
  const latest = useRef(at);
  latest.current = at;
  useEffect(() => {
    const get = () => latest.current;
    places.set(tab, get);
    return () => void (places.get(tab) === get && places.delete(tab));
  }, [tab]);

  // The wheel is only listened for while Alt is down: a page that waits to hear whether its wheel is wanted scrolls worse.
  useEffect(() => {
    const page = within.current;
    if (!page || mode === 'source' || free) return;
    let on = false;
    let used = false;
    const wheel = (e: WheelEvent) => {
      if (!e.altKey) return set(false);
      if (e.ctrlKey || e.metaKey || !e.deltaY) return;
      e.preventDefault();
      e.stopPropagation();
      used = true;
      const notches = e.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? e.deltaY / 120 : e.deltaY / 3;
      leanBy(tab, path, Math.max(-3, Math.min(3, notches)) * NOTCH, { x: e.clientX, y: e.clientY });
    };
    const set = (next: boolean) => {
      if (next === on) return;
      on = next;
      if (on) page.addEventListener('wheel', wheel, { passive: false, capture: true });
      else page.removeEventListener('wheel', wheel, { capture: true });
    };
    const down = (e: KeyboardEvent) => e.key === 'Alt' && set(true);
    const up = (e: KeyboardEvent) => {
      if (e.key !== 'Alt') return;
      // Alt let go on its own would go to the window's menu.
      if (used) e.preventDefault();
      used = false;
      set(false);
    };
    const off = () => set(false);
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    window.addEventListener('blur', off);
    return () => {
      off();
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
      window.removeEventListener('blur', off);
    };
  }, [within, tab, path, mode, free]);

  // A page laid out freely has no lines down it to fold, nor headings that stand over what is under them.
  if (mode === 'source' || free) return null;
  return lean?.path === path ? <LeanPage key={path} {...at} lean={lean} /> : <Trail {...at} />;
}
