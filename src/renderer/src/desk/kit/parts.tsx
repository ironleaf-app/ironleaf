// The small parts every sheet is made of. Styles in css/kit.css.

import { useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ButtonHTMLAttributes, type CSSProperties, type HTMLAttributes, type KeyboardEvent, type MouseEvent, type ReactNode, type Ref, type RefObject } from 'react';
import { bared, briefly, passage } from './words';
import { Icon, type IconName } from '../../components/Icon';
import { openMenu, type MenuItem } from '../../components/Menu';
import { formatHotkey } from '../../lib/hotkeys';
import { Leaving } from '../../lib/useLeaving';
import type { TabState } from '../../state/workspace';
import { ViewHeader } from '../../views/ViewHeader';

type Press = ButtonHTMLAttributes<HTMLButtonElement>;

export function Btn({ kind, className, ...rest }: Press & { kind?: 'main' | 'quiet' | 'danger' | 'danger-main' }) {
  return <button type="button" className={`d-btn${className ? ` ${className}` : ''}`} data-kind={kind} {...rest} />;
}

/** Words in a sentence that can be pressed. They wrap as the words round them do: a button is a box, which goes to a line
 *  of its own when it is long and leaves the full stop after it on the next. */
export function Word({ className, plain, disabled, onClick, ...rest }: Omit<HTMLAttributes<HTMLElement>, 'onClick'> & { plain?: true; disabled?: boolean; ref?: Ref<HTMLAnchorElement>; onClick?(e: MouseEvent<HTMLElement>): void }) {
  return (
    <a
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled || undefined}
      className={plain ? className : `d-link${className ? ` ${className}` : ''}`}
      onClick={(e) => !disabled && onClick?.(e)}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        e.currentTarget.click();
      }}
      {...rest}
    />
  );
}

/** A button that is only a drawing: its name is always there for the pointer and the screen reader. */
export function Tool({ icon, name, size = 16, className, ...rest }: Press & { icon: IconName; name: string; size?: number }) {
  return (
    <button type="button" className={`d-tool${className ? ` ${className}` : ''}`} title={name} aria-label={name} {...rest}>
      <Icon name={icon} size={size} />
    </button>
  );
}

export const Key = ({ keys }: { keys: string }) => <kbd className="d-key">{formatHotkey(keys)}</kbd>;

export function Tick({ on, name, onChange, disabled }: { on: boolean; name: string; onChange?(next: boolean): void; disabled?: boolean }) {
  return <button type="button" role="checkbox" className="d-tick" aria-checked={on} aria-label={name} disabled={disabled} onClick={(e) => { e.stopPropagation(); onChange?.(!on); }} />;
}

export function Switch({ on, name, onChange, disabled }: { on: boolean; name: string; onChange(next: boolean): void; disabled?: boolean }) {
  return <button type="button" role="switch" className="d-switch" aria-checked={on} aria-label={name} disabled={disabled} onClick={() => onChange(!on)} />;
}

/** One of a few, in words. */
export function PickOne<T extends string>({ of, value, onChange, name }: { of: readonly { id: NoInfer<T>; label: ReactNode; count?: number; title?: string }[]; value: T; onChange(next: NoInfer<T>): void; name: string }) {
  return (
    <div className="d-pickone" role="radiogroup" aria-label={name}>
      {of.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={o.id === value} title={o.title} onClick={() => onChange(o.id)}>
          {o.label}
          {o.count !== undefined && <small>{o.count}</small>}
        </button>
      ))}
    </div>
  );
}

/** A named box: the name above, a word of help below. */
export function Field({ name, help, children }: { name: ReactNode; help?: ReactNode; children: ReactNode }) {
  return (
    <label className="d-field">
      <span>{name}</span>
      {children}
      {help && <small>{help}</small>}
    </label>
  );
}

/** A page on its sheet: the head, its name, one sentence of what matters, what can be done, then the rest. It scrolls
 *  as one. `room`: 'wide' for tables and boards, 'narrow' for words and settings. */
export function SheetPage({ tab, title, lede, acts, tools, menu, crumb, room, children, className, scroll }: { tab: TabState; title?: ReactNode; lede?: ReactNode; acts?: ReactNode; tools?: ReactNode; menu?: () => MenuItem[]; crumb?: ReactNode; room?: 'wide' | 'narrow'; children: ReactNode; className?: string; scroll?: Ref<HTMLDivElement> }) {
  return (
    <>
      <ViewHeader tab={tab} menu={menu} crumb={crumb} hideName>{tools}</ViewHeader>
      <div ref={scroll} className="d-fill d-scroll" data-page-scroll>
        <div className={`d-page${className ? ` ${className}` : ''}`} data-wide={room === 'wide' || undefined} data-narrow={room === 'narrow' || undefined}>
          {title && (
            <header className="d-page-top">
              <div>
                <h1 className="d-title" tabIndex={-1}>{title}</h1>
                {lede && <p className="d-lede">{bared(lede)}</p>}
              </div>
              {acts && <div className="d-page-acts">{acts}</div>}
            </header>
          )}
          {children}
        </div>
      </div>
    </>
  );
}

/** A part of a page: its name over a rule, how many, and what can be done to all of it. */
export function Part({ name, count, acts, children, id }: { name: ReactNode; count?: ReactNode; acts?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section className="d-part" id={id}>
      <header className="d-part-top">
        <h2 className="d-sub">{name}</h2>
        {count !== undefined && count !== null && <span className="d-count">{count}</span>}
        <span className="d-gap" />
        {acts}
      </header>
      <div className="d-part-in">{children}</div>
    </section>
  );
}

const STEP: Record<string, number> = { ArrowDown: 1, ArrowUp: -1, Home: -Infinity, End: Infinity };

/** A list the arrow keys walk: Up and Down go from line to line and on into the list under it, Home and End to the ends. */
export function Rows({ children, name, className, choices }: { children: ReactNode; name?: string; className?: string; choices?: 2 | 3 }) {
  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    const step = STEP[e.key];
    if (!step || (e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return;
    const here = e.currentTarget;
    const left = here.getBoundingClientRect().left;
    const column = [...(here.closest('dialog, .d-sheet') ?? here).querySelectorAll('.d-rows')].filter((l) => l === here || Math.abs(l.getBoundingClientRect().left - left) < 24);
    const all = [...new Set(column.flatMap((l) => [...l.querySelectorAll<HTMLElement>('.d-row-main:is(button, a)')]))];
    const at = all.findIndex((x) => x === document.activeElement || x.parentElement?.contains(document.activeElement));
    const next = all[Math.max(0, Math.min(all.length - 1, at + step))];
    if (!next) return;
    e.preventDefault();
    next.focus();
    next.scrollIntoView({ block: 'nearest' });
  };
  return <ul className={`d-rows${className ? ` ${className}` : ''}`} data-choices={choices} aria-label={name} onKeyDown={onKeyDown}>{children}</ul>;
}

// ── A list whose facts stand in columns ──

/** `from` is the width of sheet a column needs: m 800 px, l 1000, xl 1300. Below it, its fact goes under the name in
 *  something marked `data-below` with the same letter. */
export interface Col {
  id: string;
  label?: ReactNode;
  /** A width that is the same in every group of one list: pixels or fr. */
  w: string;
  from?: 'm' | 'l' | 'xl';
  end?: boolean;
  /** Its heading puts the list in order. */
  sort?: boolean;
}
export interface Order {
  by: string;
  up?: boolean;
}
/** From what width of sheet a column shows, as a step. */
const stepOf = (c: Col) => [undefined, 'm', 'l', 'xl'].indexOf(c.from);

/** Rows that line up under their headings; a heading pressed puts them in order, pressed again turns them round. For a
 *  list in groups: one with no rows for the headings, then a `bare` one for each group. */
export function Ledger({ name, cols, order, onOrder, bare, short, children }: { name: string; cols: readonly Col[]; order?: Order; onOrder?(next: Order): void; bare?: boolean; short?: boolean; children?: ReactNode }) {
  const at = (step: number) => cols.filter((c) => stepOf(c) <= step).map((c) => c.w).join(' ');
  return (
    <div className="g-ledger" data-short={short || undefined} style={{ '--cols-s': at(0), '--cols-m': at(1), '--cols-l': at(2), '--cols-xl': at(3) } as CSSProperties}>
      {!bare && (
        <div className="g-heads">
          {cols.map((c) => {
            const on = order?.by === c.id ? (order.up ? 'up' : 'down') : undefined;
            return c.sort && onOrder ? (
              <button key={c.id} type="button" className="g-head" data-from={c.from} data-end={c.end || undefined} data-on={on} aria-pressed={!!on} title={on ? 'The other way round' : 'Put them in this order'} onClick={() => onOrder({ by: c.id, up: on === 'down' })}>{c.label}</button>
            ) : (
              <span key={c.id} className="g-head" data-from={c.from} data-end={c.end || undefined}>{c.label}</span>
            );
          })}
        </div>
      )}
      {children && <Rows name={name}>{children}</Rows>}
    </div>
  );
}

/** One fact of a row in a `Ledger`. `stack` puts what is in it one under the other. */
export function Cell({ from, end, late, stack, children }: { from?: Col['from']; end?: boolean; late?: boolean; stack?: boolean; children?: ReactNode }) {
  return <span className="g-cell" data-from={from} data-end={end || undefined} data-tone={late ? 'late' : undefined} data-stack={stack || undefined}>{bared(children)}</span>;
}

/** The keys that work on a page, in one line at its foot. */
export function Keys({ of }: { of: readonly (readonly [string, string])[] }) {
  return <p className="g-keys">{of.map(([key, does]) => <span key={key}><kbd className="d-key">{key}</kbd>{does}</span>)}</p>;
}

/** More of a long list as its end comes near: how many to draw now, and the mark to put after them. */
export function useMore(total: number, of: unknown, step = 60): [number, ReactNode] {
  const [shown, setShown] = useState(step);
  const foot = useRef<HTMLDivElement>(null);
  const more = total > shown;
  useEffect(() => setShown(step), [of, step]);
  useEffect(() => {
    if (!foot.current) return;
    const watch = new IntersectionObserver((e) => e[0].isIntersecting && setShown((n) => n + step), { rootMargin: '600px' });
    watch.observe(foot.current);
    return () => watch.disconnect();
  }, [more, step]);
  return [shown, more && <div ref={foot} className="d-foot" />];
}

/** A line of a list. `name` is what it is, `say` what it says (prose), `facts` where and whose, `aside` when. Right
 *  click and the Menu key open `menu`; it is offered as a button under the pointer too. `always` shows its buttons without
 *  the pointer, on a list that is there for them. In a `Ledger`, `cells` are its facts, a `Cell` for each column. */
/** About three lines of a wide row: what is longer ends at a stop, never where the line happens to be full. */
const SAID = 260;
export function Row({ name, say, facts, aside, late, tick, done, on, title, onOpen, onNear, menu, acts, always, lead, drag, data, cells }: { name: ReactNode; say?: ReactNode; facts?: ReactNode; aside?: ReactNode; late?: boolean; tick?: ReactNode; done?: boolean; on?: boolean; title?: string; onOpen?(e: MouseEvent): void; onNear?(): void; menu?: () => MenuItem[]; acts?: ReactNode; always?: boolean; lead?: ReactNode; cells?: ReactNode; drag?(e: React.DragEvent): void; data?: Record<`data-${string}`, string | undefined> }) {
  const words = (
    <>
      <b>{bared(name)}</b>
      {say && <span className="d-say">{typeof say === 'string' && say.length > SAID ? bared(passage(say, SAID)) : bared(say)}</span>}
      {facts && <span className="d-facts">{bared(facts)}</span>}
    </>
  );
  return (
    <li>
      <div
        className="d-row"
        {...data}
        onPointerEnter={onNear}
        onFocus={onNear}
        data-done={done || undefined}
        data-on={on || undefined}
        draggable={!!drag || undefined}
        onDragStart={drag}
        onContextMenu={
          menu &&
          ((e) => {
            e.preventDefault();
            openMenu(e, menu());
          })
        }
      >
        {tick}
        {lead}
        {onOpen ? (
          <button type="button" className="d-row-main" title={title} onClick={onOpen} onAuxClick={(e) => e.button === 1 && onOpen(e)}>{words}</button>
        ) : (
          <div className="d-row-main" title={title}>{words}</div>
        )}
        {cells}
        {aside && <span className="d-aside" data-tone={late ? 'late' : undefined} title={typeof aside === 'string' && aside.length > 48 ? aside : undefined}>{typeof aside === 'string' && aside.length > 48 ? briefly(aside, 48) : bared(aside)}</span>}
        {(acts || menu) && (
          <span className="d-row-acts" data-always={always || undefined}>
            {acts}
            {menu && <Tool icon="more" name="More" onClick={(e) => openMenu(e.currentTarget, menu())} />}
          </span>
        )}
      </div>
    </li>
  );
}

/** A box that narrows what is below it. */
export function Find({ value, onChange, placeholder = 'Find', autoFocus, onDown, box }: { value: string; onChange(next: string): void; placeholder?: string; autoFocus?: boolean; onDown?(): void; box?: Ref<HTMLInputElement> }) {
  const here = useFindKey();
  return (
    <span ref={here} className="d-find">
      <Icon name="search" size={15} />
      <input
        ref={box}
        className="d-box"
        type="search"
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        autoFocus={autoFocus}
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && value) {
            e.stopPropagation();
            onChange('');
          } else if (e.key === 'ArrowDown' && onDown) {
            e.preventDefault();
            onDown();
          }
        }}
      />
    </span>
  );
}

/** What is chosen, in words; pressing it offers the others. */
export function Pick({ children, menu, name, className, ...rest }: Press & { menu(): MenuItem[]; name: string }) {
  return <button type="button" className={className ? `d-pick ${className}` : 'd-pick'} aria-haspopup="menu" aria-label={typeof children !== 'string' ? name : children.startsWith(name) ? children : `${name}: ${children}`} title={name} onClick={(e) => openMenu(e.currentTarget, menu())} {...rest}>{children}</button>;
}

/** How far along, said and drawn. */
export function Meter({ done, of, say }: { done: number; of: number; say?: ReactNode }) {
  return (
    <span className="d-meter">
      <i style={{ '--part': of ? Math.min(1, done / of) : 0 } as React.CSSProperties} aria-hidden="true" />
      {say ?? `${done} of ${of}`}
    </span>
  );
}

/** Nothing here yet, or nothing to show: what this place is for, and the one thing to do about it. */
export function None({ title, children, act }: { title: ReactNode; children?: ReactNode; act?: ReactNode }) {
  return (
    <div className="d-none">
      <b>{title}</b>
      {children && <p>{children}</p>}
      {act && <div className="d-none-acts">{act}</div>}
    </div>
  );
}

export function Wait({ lines = 6, name = 'Opening' }: { lines?: number; name?: string }) {
  return (
    <div className="d-wait" role="status" aria-label={name}>
      {Array.from({ length: lines }, (_, i) => <i key={i} />)}
    </div>
  );
}

const slips: HTMLDialogElement[] = [];
const slipsHeard = new Set<() => void>();
const slipsAre = (el: HTMLDialogElement, open: boolean) => {
  const at = slips.indexOf(el);
  if (at >= 0) slips.splice(at, 1);
  if (open) slips.push(el);
  slipsHeard.forEach((hear) => hear());
};
/** The slip on top, or null. Nothing outside it can be pressed, so what must be is put on it. */
export const useSlipOnTop = (): HTMLDialogElement | null =>
  useSyncExternalStore((hear) => (slipsHeard.add(hear), () => void slipsHeard.delete(hear)), () => slips.at(-1) ?? null);

/** A slip of paper over the desk: the platform's own dialog, so focus, Escape and the page behind are its job. */
export function Slip({ open: asked = true, wide, onClose, children, name, className }: { open?: boolean; wide?: boolean; onClose(): void; children: ReactNode; name?: string; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const open = !useContext(Leaving) && asked;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    else if (!open && el.open) el.close();
    slipsAre(el, open);
    return () => slipsAre(el, false);
  }, [open]);
  // Shut before it is taken away, so the keys go back to where it was opened from.
  useLayoutEffect(() => () => ref.current?.close(), []);
  return (
    <dialog
      ref={ref}
      className={`d-slip${className ? ` ${className}` : ''}`}
      data-wide={wide || undefined}
      aria-label={name}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {children}
    </dialog>
  );
}

/** The leaf, folded at its corner. */
export function Leaf({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 256 256" aria-hidden="true">
      <path fill="currentColor" d="M50.56 195.34 13.24 232.66l10.1 10.1L60.66 205.44Z" />
      <path fill="currentColor" d="M42.44 213.56C50.01 126.96 8 42.08 99.52 24.76L174.36 10.6l-14.42 76.24-86.99 86.99 9.22 9.22 86.99-86.99 76.24-14.42-14.16 74.84C213.92 248 129.04 205.99 42.44 213.56Z" />
      <path fill="var(--leaf)" d="M188.13 8 248 67.87l-73.84 13.97Z" />
    </svg>
  );
}

// ── Group day ──

/** Keys for a whole page (give what comes back to SheetPage's `scroll`). They work on its name too, where the keys are
 *  when it opens, and when they are nowhere, say after a toast is put away. What a part of the page took for itself is
 *  left to it. */
export function usePageKeys(focused: boolean, onKey: (e: globalThis.KeyboardEvent) => void): RefObject<HTMLDivElement | null> {
  const page = useRef<HTMLDivElement>(null);
  const press = useRef(onKey);
  press.current = onKey;
  useEffect(() => {
    if (!focused) return;
    const on = (e: globalThis.KeyboardEvent) => {
      const at = e.target as Element;
      if (e.defaultPrevented || at.closest('dialog')) return;
      if (at === document.body || page.current?.contains(at)) press.current(e);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [focused]);
  return page;
}

// ── Group "folk" ──

/** "/" goes to the first Find box of the page in front from anywhere on it: from its name, which has the keys as a page
 *  opens, and from nowhere, after a press on the paper. */
function useFindKey(): RefObject<HTMLSpanElement | null> {
  const here = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const press = (e: globalThis.KeyboardEvent) => {
      const at = e.target as HTMLElement;
      const page = here.current?.closest('dialog, .d-sheet[data-front]');
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || !page || page.querySelector('.d-find') !== here.current) return;
      if ((at !== document.body && !page.contains(at)) || at.closest('input, textarea, select, [contenteditable]')) return;
      e.preventDefault();
      here.current!.querySelector('input')!.focus();
    };
    addEventListener('keydown', press);
    return () => removeEventListener('keydown', press);
  }, []);
  return here;
}
