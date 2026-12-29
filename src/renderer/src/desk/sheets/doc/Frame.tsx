// The page a file is shown on: its name and its tools along the top, the file itself filling the sheet, and what is known
// about it in a column of its own when that is wanted, or when there is room to spare.

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { fitPages, GAP, SIDE, type Size } from '../../../../../shared/page-fit';
import type { MenuItem } from '../../../components/Menu';
import { isEnterKey } from '../../../lib/enterKey';
import { markRanges, searchWords } from '../../../state/fileSearch';
import type { TabState } from '../../../state/workspace';
import { stepZoom, ZOOM_STEPS, CSS_PER_POINT } from '../../../views/pdf/geometry';
import { ViewHeader } from '../../../views/ViewHeader';
import { Pick, Tool } from '../../kit/parts';

/** `wide` is the page under the header, and `left` what the details beside the file leave of it. A file goes by these and
 *  never by its own box: a column that came for its width and then took it would come and go for ever. */
const Slot = createContext<{ el: HTMLElement | null; wide: number; left: number; spare(on: boolean): void }>({ el: null, wide: 0, left: 0, spare: () => undefined });
export const useLeft = (): number => useContext(Slot).left;

/** Put among the tools at the top of the page by what is shown on it. */
export const HeadTools = ({ children }: { children: ReactNode }) => {
  const { el } = useContext(Slot);
  return el && createPortal(children, el);
};
/** Said by a file that leaves room beside it on this sheet: what is known about it stands there unless it was put away. */
export function useSpare(test: boolean | ((wide: number) => boolean)): void {
  const { spare, wide } = useContext(Slot);
  const on = typeof test === 'function' ? wide > 0 && test(wide) : test;
  useEffect(() => (spare(on), () => spare(false)), [on, spare]);
}

const KEY = 'nv-file-details';
/** About how wide the details stand. */
const DETAILS = 400;
export function FileFrame({ tab, name, crumb, menu, acts, look, foot, children }: { tab: TabState; name: string; crumb?: ReactNode; menu(): MenuItem[]; acts?: ReactNode; look: ReactNode; /** Under the file: what can be done with what it says. */ foot?: ReactNode; children: ReactNode }) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [spare, setSpare] = useState(false);
  const [asked, setAsked] = useState(() => localStorage.getItem(KEY));
  const open = asked === null ? spare : asked === '1' || (asked === 'spare' && spare);
  const press = () => {
    // Put away or brought out by hand, it stays so; where there is room for it, "out" is what it is anyway.
    const next = open ? '0' : spare ? 'spare' : '1';
    localStorage.setItem(KEY, next);
    setAsked(next);
  };
  const body = useRef<HTMLDivElement>(null);
  const { w: wide } = useRoom(body);
  const left = wide - (look && open ? DETAILS : 0);
  const slot = useMemo(() => ({ el, wide, left, spare: setSpare }), [el, wide, left]);
  return (
    <Slot value={slot}>
      <div className="pl-pdf rd-file" data-own-zoom data-page-landing tabIndex={-1}>
        <ViewHeader tab={tab} title={name} menu={menu} crumb={crumb} heads>
          <span className="rd-tools" ref={setEl} />
          {acts}
          {look && <Tool icon="info" name={open ? 'Put its details away' : 'What is known about it'} aria-pressed={open} onClick={press} />}
        </ViewHeader>
        <div className="pl-pdf-body" ref={body}>
          {children}
          {look && open && <aside className="pl-pdf-marks rd-about pl-look d-scroll" aria-label="What is known about it">{look}</aside>}
        </div>
        {foot}
      </div>
    </Slot>
  );
}

export type { Size };
const sizes = new Map<string, Size>();
/** How large a file is shown: kept while the app is open. `now` is the size it has, as a part of its printed one. */
export function useSize(id: string) {
  const [size, set] = useState<Size>(() => sizes.get(id) ?? 'fit');
  return [size, useCallback((next: Size) => (sizes.set(id, next), set(next)), [id])] as const;
}

/** Ctrl with plus, minus or nought, and Ctrl with the wheel, make the file larger or smaller and not the window. */
export function useSizeKeys(box: React.RefObject<HTMLElement | null>, now: number, set: (s: Size) => void): void {
  const at = useRef(now);
  at.current = now;
  useEffect(() => {
    const el = box.current;
    const root = el?.closest<HTMLElement>('.rd-file');
    if (!el || !root) return;
    const step = (dir: 1 | -1) => set(stepZoom(at.current * CSS_PER_POINT, dir) / 100);
    let travel = 0;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      travel += e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      if (Math.abs(travel) < 90) return;
      step(travel < 0 ? 1 : -1);
      travel = 0;
    };
    const key = (e: globalThis.KeyboardEvent) => {
      if ((!e.ctrlKey && !e.metaKey) || e.altKey || !/^[-=+0_]$/.test(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === '0') set('fit');
      else step(/[-_]/.test(e.key) ? -1 : 1);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    root.addEventListener('keydown', key);
    return () => (el.removeEventListener('wheel', wheel), root.removeEventListener('keydown', key));
  }, [box, set]);
}

export function SizeTools({ size, now, set, fits = 'Fits the page' }: { size: Size; now: number; set(s: Size): void; fits?: string }) {
  const menu = (): MenuItem[] => [
    { label: fits, checked: size === 'fit', hotkey: 'Mod+0', run: () => set('fit') },
    { separator: true },
    ...ZOOM_STEPS.filter((z) => z >= 50 && z <= 300).map((z): MenuItem => ({ label: `${z}%`, checked: size === z / 100, run: () => set(z / 100) })),
  ];
  const step = (dir: 1 | -1) => set(stepZoom(now * CSS_PER_POINT, dir) / 100);
  return (
    <span className="pl-zoom">
      <Tool icon="zoomOut" name="Smaller (Ctrl+-)" onClick={() => step(-1)} />
      <Pick name="Size" menu={menu}>{size === 'fit' ? fits : `${Math.round(size * 100)}%`}</Pick>
      <Tool icon="zoomIn" name="Larger (Ctrl+=)" onClick={() => step(1)} />
    </span>
  );
}

export function PageNo({ what = 'Page', at, of, onGo }: { what?: string; at: number; of: number; onGo(index: number): void }) {
  const [box, setBox] = useState<string | null>(null);
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (isEnterKey(e) && Number(box) >= 1) onGo(Math.min(Number(box), of) - 1);
    if (isEnterKey(e) || e.key === 'Escape') e.currentTarget.blur();
  };
  return (
    <label className="pl-pageno">
      {what}
      <input aria-label={`${what} number`} value={box ?? String(at + 1)} inputMode="numeric" size={Math.max(2, String(of).length)} onFocus={(e) => (setBox(String(at + 1)), requestAnimationFrame(() => e.target.select()))} onChange={(e) => setBox(e.target.value.replace(/\D/g, '').slice(0, 6))} onBlur={() => setBox(null)} onKeyDown={onKeyDown} />
      of {of}
    </label>
  );
}

/** The room something has, as it changes. */
export function useRoom(box: React.RefObject<HTMLElement | null>): { w: number; h: number } {
  const [room, setRoom] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const look = () => setRoom((r) => (r.w === el.clientWidth && r.h === el.clientHeight ? r : { w: el.clientWidth, h: el.clientHeight }));
    look();
    const seen = new ResizeObserver(look);
    seen.observe(el);
    return () => seen.disconnect();
  }, [box]);
  return room;
}

/** Pages on the ground, filling it: as many side by side as the sheet has room for. `draw` is asked for a page as it
 *  comes near, at its size. */
export function Leaves({ id, of, whole, what, draw, under, start = 0, find, rail, own }: { id: string; of: readonly { w: number; h: number }[]; whole?: boolean; what?: string; draw(i: number, scale: number): ReactNode; under?(i: number): ReactNode; start?: number; find?: string; rail?(at: number, go: (i: number) => void): ReactNode; own?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useSize(id);
  const room = useRoom(box);
  const [at, setAt] = useState(0);
  const fit = useMemo(() => fitPages(of, size, room, !!whole), [of, size, room, whole]);
  const now = of.length ? fit.scale(Math.min(at, of.length - 1)) : 1;
  useSizeKeys(box, now, setSize);
  const left = useLeft();
  useSpare((wide) => of.length === 1 && size === 'fit' && !whole && wide > 1300);
  const pages = () => [...(box.current?.firstElementChild?.children ?? [])] as HTMLElement[];
  const go = useCallback((i: number) => {
    const el = pages()[i];
    if (el) box.current!.scrollTop = el.offsetTop - GAP;
  }, []);
  const seen = () => {
    const el = box.current!;
    const y = el.scrollTop + el.clientHeight * 0.3;
    const all = pages();
    const now = all.findIndex((p) => p.offsetTop + p.offsetHeight > y);
    setAt(now < 0 ? Math.max(0, all.length - 1) : now);
  };
  // A new size, or a wider sheet, keeps the page being read in view.
  const kept = useRef(0);
  kept.current = at;
  const ready = room.w > 0 && of.length > 0;
  useLayoutEffect(() => void (ready && go(kept.current)), [ready, fit.across, now]);
  useLayoutEffect(() => void (ready && start > 0 && go(start)), [ready, start]);
  useFoundMarks(box, find);
  return (
    <>
      {of.length > 0 && (
        <HeadTools>
          <PageNo what={what} at={Math.min(at, of.length - 1)} of={of.length} onGo={go} />
          <SizeTools size={size} now={now} set={setSize} />
        </HeadTools>
      )}
      {rail && left > 900 && rail(at, go)}
      <div ref={box} className="rd-pdf" role="region" aria-label={`Its ${(what ?? 'Page').toLowerCase()}s`} tabIndex={0} onScroll={seen}>
        <div className="rd-leaves" data-own={own || undefined} style={{ gridTemplateColumns: `repeat(${fit.across}, max-content)`, gap: GAP, padding: `${GAP}px ${SIDE}px` }}>
          {ready && of.map((p, i) => <Leaf key={i} w={Math.floor(p.w * fit.scale(i))} h={Math.floor(p.h * fit.scale(i))} n={i + 1} under={under?.(i)}>{() => draw(i, fit.scale(i))}</Leaf>)}
        </div>
      </div>
    </>
  );
}

function Leaf({ w, h, n, under, children }: { w: number; h: number; n: number; under?: ReactNode; children(): ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const near = useNear(box, '700px 0px');
  return (
    <div ref={box} className="rd-cell" style={{ width: w }}>
      <div className="rd-page" data-page={n} style={{ width: w, height: h }}>{near ? children() : <span className="rd-pageno">{n}</span>}</div>
      {under}
    </div>
  );
}

export function useNear(box: React.RefObject<HTMLElement | null>, by: string): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const seen = new IntersectionObserver((e) => setNear(e[e.length - 1].isIntersecting), { rootMargin: by });
    seen.observe(box.current!);
    return () => seen.disconnect();
  }, []);
  return near;
}

/** The words a file was found by, marked wherever they stand on the pages drawn now. */
export function useFoundMarks(box: React.RefObject<HTMLElement | null>, find?: string): void {
  useEffect(() => {
    const words = searchWords(find ?? '');
    const el = box.current;
    if (!words.length || !el || !('highlights' in CSS)) return;
    let wait = 0;
    const mark = () => {
      const all: Range[] = [];
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n && all.length < 4000; n = walk.nextNode()) for (const [a, b] of markRanges(n.nodeValue ?? '', words)) { const r = new Range(); r.setStart(n, a); r.setEnd(n, b); all.push(r); }
      CSS.highlights.set('rd-found', new Highlight(...all));
    };
    const soon = () => (clearTimeout(wait), void (wait = window.setTimeout(mark, 60)));
    const changed = new MutationObserver(soon);
    changed.observe(el, { childList: true, subtree: true, characterData: true });
    soon();
    return () => (clearTimeout(wait), changed.disconnect(), void CSS.highlights.delete('rd-found'));
  }, [find]);
}
