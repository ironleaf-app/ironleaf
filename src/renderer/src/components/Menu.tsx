// Menus that open where the person clicks (a right click, a ⋯ button): one at a time, kept on screen, worked with the
// pointer or the keys (arrows, Enter, Escape), submenus to the side.

import type { CoverColour } from '../../../shared/note-page';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { menuFlyout, menuPlace } from '../../../shared/menu-place';
import { formatHotkey } from '../lib/hotkeys';
import { useLeaving } from '../lib/useLeaving';
import { minPopupTop } from '../lib/windowButtons';
import { aiHere } from '../state/ai';
import { Icon, type IconName } from './Icon';

export type MenuItem =
  | { label: string; icon?: IconName; hotkey?: string; run?(): void; disabled?: boolean; danger?: boolean; checked?: boolean; submenu?: MenuItem[]; hint?: string; dot?: CoverColour; /** A colour to press, as CSS says it. */ swatch?: string; /** Several, side by side: the sections of a notebook. */ bars?: string[]; /** The AI does it: gone while the AI is switched off. */ ai?: boolean }
  | { separator: true }
  | { heading: string };
type Action = Extract<MenuItem, { label: string }>;

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
interface Open {
  at: Box;
  items: MenuItem[];
  /** Where it came from: it keeps its pressed look while the menu is open, and has the keys back after. */
  from?: HTMLElement;
  /** Beside the thing pressed rather than under it. */
  flyout?: boolean;
  keyed?: boolean;
}

let current: Open | null = null;
/** Opened with a key: it starts on its first row. */
const keyed = (e = window.event) => e instanceof KeyboardEvent || (e instanceof MouseEvent && e.type === 'click' && !e.detail);
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());
const isAction = (item: MenuItem): item is Action => 'label' in item;

const withoutAi = (items: MenuItem[]): MenuItem[] => (aiHere() ? items : items.filter((item) => !isAction(item) || !item.ai).map((item) => (isAction(item) && item.submenu ? { ...item, submenu: withoutAi(item.submenu) } : item)));

/** Opens a menu at the pointer (a mouse event) or below an element; with `flyout`, beside it. */
export function openMenu(at: { clientX: number; clientY: number } | HTMLElement, items: MenuItem[], opts?: { flyout?: boolean }): void {
  current?.from?.classList.remove('menu-open');
  const shown = withoutAi(items).filter((item, i, all) => !('separator' in item) || (i > 0 && i < all.length - 1 && !('separator' in all[i - 1])));
  if (at instanceof HTMLElement) {
    at.classList.add('menu-open');
    current = { at: at.getBoundingClientRect(), items: shown, from: at, flyout: opts?.flyout, keyed: keyed() };
  } else current = { at: { left: at.clientX, right: at.clientX, top: at.clientY - 4, bottom: at.clientY - 4 }, items: shown };
  emit();
}

export function closeMenu(returnFocus = false): void {
  if (!current) return;
  const from = current.from;
  from?.classList.remove('menu-open');
  current = null;
  emit();
  if (returnFocus) from?.focus({ preventScroll: true });
}

function List({ at, items, flyout, keyed, leaving, deep = 0, onBack }: { at: Box; items: MenuItem[]; flyout?: boolean; keyed?: boolean; leaving: boolean; deep?: number; onBack?(): void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number; maxHeight?: number }>({ left: at.left, top: at.bottom + 4 });
  const can = items.flatMap((item, i) => (isAction(item) && !item.disabled ? [i] : []));
  const [on, setOn] = useState(keyed ? (can[0] ?? -1) : -1);
  const [sub, setSub] = useState<{ index: number; box: Box; keyed?: boolean } | null>(null);
  // Where one line has a mark in front, every line starts after it.
  const marked = items.some((item) => isAction(item) && (item.icon || item.checked || item.dot || item.swatch || item.bars));

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // The top layer: over a slip of paper too, whichever opened first.
    if (!el.matches(':popover-open')) el.showPopover();
    const size = { width: el.offsetWidth, height: el.scrollHeight + 2 };
    const view = { width: window.innerWidth, height: window.innerHeight };
    setPlace(flyout ? menuFlyout({ top: at.top - 5, right: at.right, left: at.left }, size, view, minPopupTop()) : menuPlace({ left: at.left, top: at.top, bottom: at.bottom }, size, view, minPopupTop(), 8));
  }, [at, items, flyout]);

  const openSub = (i: number, viaKeys = false) => {
    const row = ref.current?.querySelector<HTMLElement>(`[data-i="${i}"]`);
    if (row) setSub({ index: i, box: row.getBoundingClientRect(), keyed: viaKeys });
  };
  const choose = (i: number, viaKeys = false) => {
    const item = items[i];
    if (leaving || !item || !isAction(item) || item.disabled) return;
    if (item.submenu?.length) return openSub(i, viaKeys);
    if (!item.run) return;
    closeMenu(viaKeys);
    item.run();
  };

  useEffect(() => {
    // Only the deepest open list answers the keys.
    if (leaving || sub) return;
    const step = (to: number) => {
      setOn(to);
      ref.current?.querySelector(`[data-i="${to}"]`)?.scrollIntoView({ block: 'nearest' });
    };
    const onKey = (e: KeyboardEvent) => {
      const at = can.indexOf(on);
      if (e.key === 'Tab') return closeMenu();
      const item = items[on];
      if (e.key === 'Escape' || (e.key === 'ArrowLeft' && deep)) deep ? onBack?.() : closeMenu(true);
      else if (e.key === 'ArrowDown') step(can[(at + 1) % can.length] ?? -1);
      else if (e.key === 'ArrowUp') step(can[(at - 1 + can.length) % can.length] ?? can[can.length - 1] ?? -1);
      else if (e.key === 'Home') step(can[0] ?? -1);
      else if (e.key === 'End') step(can[can.length - 1] ?? -1);
      else if (e.key === 'Enter' || e.key === ' ') !e.repeat && choose(on, true);
      else if (e.key === 'ArrowRight' && item && isAction(item) && item.submenu?.length) openSub(on, true);
      else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // A letter goes to the next row that starts with it.
        const from = can.indexOf(on);
        const next = [...can.slice(from + 1), ...can.slice(0, from + 1)].find((i) => (items[i] as Action).label.toLowerCase().startsWith(e.key.toLowerCase()));
        if (next !== undefined) step(next);
      } else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  const inner = sub ? items[sub.index] : null;
  return (
    <>
      <div ref={ref} className="d-menu" role="menu" popover="manual" data-leaving={leaving || undefined} inert={leaving} onMouseDown={(e) => e.preventDefault()} style={{ left: place.left, top: place.top, maxHeight: place.maxHeight, right: 'auto', bottom: 'auto' }}>
        {items.map((item, i) => {
          if ('separator' in item) return <hr key={i} />;
          if ('heading' in item) return <h6 key={i}>{item.heading}</h6>;
          return (
            <button
              key={i}
              type="button"
              role="menuitem"
              data-i={i}
              data-on={on === i || undefined}
              data-danger={item.danger || undefined}
              disabled={item.disabled}
              aria-haspopup={item.submenu?.length ? 'menu' : undefined}
              aria-checked={item.checked}
              onMouseEnter={() => {
                setOn(i);
                if (item.submenu?.length) openSub(i);
                else setSub(null);
              }}
              onClick={() => choose(i)}
            >
              {item.bars ? <i className="d-menu-bars">{item.bars.map((c, n) => <i key={n} style={{ background: c }} />)}</i> : item.checked ? <Icon name="check" size={15} /> : item.dot || item.swatch ? <i className="d-menu-dot" data-cover={item.dot} style={item.swatch ? { background: item.swatch } : undefined} /> : item.icon ? <Icon name={item.icon} size={15} /> : marked ? <i /> : null}
              <span>{item.label}</span>
              {item.hint && <small>{item.hint}</small>}
              {item.hotkey && <small>{formatHotkey(item.hotkey)}</small>}
              {!!item.submenu?.length && <Icon name="chevron" size={12} />}
            </button>
          );
        })}
      </div>
      {sub && inner && isAction(inner) && inner.submenu && <List at={sub.box} items={inner.submenu} flyout keyed={sub.keyed} leaving={leaving} deep={deep + 1} onBack={() => setSub(null)} />}
    </>
  );
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

/** Rendered once by the window: whichever menu is open, held for its fade when it closes. */
export function MenuHost() {
  const open = useSyncExternalStore(subscribe, () => current);
  const held = useLeaving(open, 100);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if ((e.target as Element | null)?.closest?.('.d-menu')) return;
      closeMenu();
    };
    const shut = () => closeMenu();
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('wheel', away, { capture: true, passive: true });
    window.addEventListener('blur', shut);
    window.addEventListener('resize', shut);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('wheel', away, true);
      window.removeEventListener('blur', shut);
      window.removeEventListener('resize', shut);
    };
  }, [open]);
  if (!held.value) return null;
  // Nothing outside a slip of paper can be pressed while it is up, so its menus are drawn on it.
  const on = [...document.querySelectorAll('dialog:modal')].at(-1);
  const list = <List key={`${held.value.at.left},${held.value.at.top}`} at={held.value.at} items={held.value.items} flyout={held.value.flyout} keyed={held.value.keyed} leaving={held.leaving} />;
  return on ? createPortal(list, on) : list;
}
