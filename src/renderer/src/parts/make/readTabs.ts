// Tabs on the page being read: the names along the top, and one tab's words at a time.

import { openTab, setOpenTab, Strip } from './strip';

const turns = new WeakMap<Element, (nth: number) => void>();

/** Gives every set of tabs on a page its names. A page drawn again is as it was left. */
export function readTabs(page: HTMLElement, path: string): void {
  for (const box of page.querySelectorAll<HTMLElement>('.x-make-tabs[data-nth]')) {
    if (turns.has(box)) continue;
    const nth = Number(box.dataset.nth);
    const tabs = [...box.querySelectorAll<HTMLElement>(':scope > .x-make-tab')];
    const names = tabs.map((t) => t.dataset.name ?? '');
    let on = openTab(path, nth, tabs.length);
    const turn = (to: number, first = false) => {
      on = to;
      setOpenTab(path, nth, to);
      tabs.forEach((t, i) => {
        t.toggleAttribute('hidden', i !== to);
        t.toggleAttribute('data-in', i === to && !first);
      });
      strip.draw(names, to);
    };
    const strip = new Strip({ open: (to) => turn(to) });
    turns.set(box, (to) => to !== on && turn(to));
    box.prepend(strip.dom);
    turn(on, true);
  }
}
/** Opens the tab something is in, so it can be gone to. */
export function outOfTab<T extends Element | null | undefined>(target: T): T {
  const tab = target?.closest('.x-make-tab[hidden]');
  const box = tab?.parentElement;
  if (box) turns.get(box)?.([...box.querySelectorAll(':scope > .x-make-tab')].indexOf(tab));
  return target;
}
/** The next tab, or the one before, of the first set in sight. */
export function stepReadTab(page: Element, by: 1 | -1): boolean {
  const { top, bottom } = page.getBoundingClientRect();
  const box = [...page.querySelectorAll('.x-make-tabs[data-nth]')].find((b) => b.getBoundingClientRect().bottom > top + 60 && b.getBoundingClientRect().top < bottom);
  if (!box) return false;
  const tabs = [...box.querySelectorAll(':scope > .x-make-tab')];
  const on = tabs.findIndex((t) => !t.hasAttribute('hidden'));
  turns.get(box)?.((on + by + tabs.length) % tabs.length);
  return true;
}
