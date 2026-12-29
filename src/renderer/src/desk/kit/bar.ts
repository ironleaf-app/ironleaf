// The one scroll bar of a page: a table or a plan that scrolls in itself says so to the page it is on, which then draws
// none of its own. Said with a mark and not looked for by a style, so that writing costs nothing for it.
import { useLayoutEffect, type RefObject } from 'react';

const held = new WeakMap<Element, number>();

export function useOwnBar(box: RefObject<HTMLElement | null>, on: boolean): void {
  useLayoutEffect(() => {
    const page = on && !box.current?.closest('.rc-embed') ? box.current?.closest('.d-scroll') : null;
    if (!page) return;
    held.set(page, (held.get(page) ?? 0) + 1);
    page.setAttribute('data-own-bar', '');
    return () => {
      const left = (held.get(page) ?? 1) - 1;
      held.set(page, left);
      if (left < 1) page.removeAttribute('data-own-bar');
    };
  }, [box, on]);
}
