// The files hung as prints: each in its own shape, the rows run edge to edge, and parts with only a few in them share a
// line. A press says what is known about one beside the wall; pressed twice it opens.

import { type CSSProperties, Fragment, type KeyboardEvent, type MouseEvent, type RefObject, useLayoutEffect, useRef, useState } from 'react';
import { BRAND_ROLES, docType, sizeWords, type AssetEntry, type AssetKind } from '../../../../../shared/assets';
import { hang, type HungRow, shapeOf, sortOf } from '../../../../../shared/file-sums';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { Btn, Part } from '../../kit/parts';
import { briefly } from '../../kit/words';
import { besides } from '../view/walk';
import { Art, saidName, dragAsset } from './Art';

export interface FileGroup {
  id: string;
  name: string;
  of: AssetEntry[];
  /** How many there are, when they are not all drawn yet. */
  n: number;
  /** How high its rows stand. */
  high: number;
  /** Only so many rows of it are shown, or lines in the list, with a way to the rest. */
  most?: number;
  all?(): void;
}
export const HIGH: Record<AssetKind, number> = { image: 232, document: 200, logo: 118, icon: 108, media: 118, other: 118 };
/** Between prints, and between parts on one line, as css/places.css has them. */
const GAP = 18;
const FOLD = 72;
const px = (v: Record<string, number>) => v as CSSProperties;

export const places = (n: number): string => `In ${n} ${n === 1 ? 'place' : 'places'}`;
const said = (a: AssetEntry): string => (a.role ? BRAND_ROLES.find((r) => r.id === a.role)!.label : a.uses ? places(a.uses) : a.attachment ? 'Pasted into a note' : '');

function Print({ a, on, reach, menu, onPress }: { a: AssetEntry; on: boolean; reach: boolean; menu(): MenuItem[]; onPress(e: MouseEvent<HTMLElement>): void }) {
  const about = said(a);
  return (
    <button type="button" className="pl-print" style={px({ '--shape': shapeOf(a) })} data-id={a.path} aria-current={on || undefined} tabIndex={reach ? 0 : -1} title={[a.name, a.description].filter(Boolean).join('\n')} draggable onDragStart={(e) => dragAsset(e, a)} onClick={onPress} onContextMenu={(e) => (e.preventDefault(), openMenu(e, menu()))}>
      <Art a={a} large />
      <b>{briefly(saidName(a.name), 60)}</b>
      <small><span>{sortOf(a) === 'picture' ? '' : `${docType(a.name).word} `}{sizeWords(a.size)}</span>{about && <span>{about}</span>}</small>
    </button>
  );
}

/** Left and Right go along the wall, Up and Down by its rows, Home and End to its ends. */
function walk(e: KeyboardEvent<HTMLElement>): void {
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('.pl-print')];
  const from = e.target as HTMLElement;
  if (!from.matches('.pl-print') || e.ctrlKey || e.metaKey || !/^(Arrow|Home$|End$)/.test(e.key)) return;
  const next = e.key === 'Home' ? all[0] : e.key === 'End' ? all[all.length - 1] : besides(all, from, e.key);
  e.preventDefault();
  next?.focus();
}

/** Where a print stands on the screen, so it can be kept there when the wall makes room for what lies beside it. */
export interface Held {
  id: string;
  top: number;
}
const printOf = (id: string) => [...document.querySelectorAll<HTMLElement>('.pl-print')].find((x) => x.dataset.id === id);
export function hold(id?: string): Held | null {
  const top = id && printOf(id)?.getBoundingClientRect().top;
  return typeof top === 'number' ? { id: id!, top } : null;
}

export function Wall({ groups, chosen, held, menu, onChoose, onOpen }: { groups: readonly FileGroup[]; /** What is known about it lies beside the wall. */ chosen?: AssetEntry; held: RefObject<Held | null>; menu(a: AssetEntry): MenuItem[]; onChoose(a: AssetEntry): void; onOpen(a: AssetEntry): void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [reached, setReached] = useState('');
  const first = useRef<{ a: AssetEntry; timer: number } | null>(null);
  const beside = !!chosen;
  useLayoutEffect(() => {
    const el = ref.current!;
    const read = () => setWidth(el.clientWidth);
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, [beside]);
  useLayoutEffect(() => {
    const at = held.current && printOf(held.current.id);
    const page = at && at.closest('[data-page-scroll]');
    if (page) page.scrollTop += at.getBoundingClientRect().top - held.current!.top;
    held.current = null;
  }, [width, held]);

  const press = (e: MouseEvent, a: AssetEntry) => {
    if (first.current) clearTimeout(first.current.timer);
    // The first press may have moved the wall, so the second opens what the first was on.
    if (e.detail !== 1 || e.ctrlKey || e.metaKey) return onOpen(e.detail > 1 && first.current ? first.current.a : a);
    first.current = { a, timer: beside ? 0 : window.setTimeout(() => onChoose(a), 180) };
    if (beside) onChoose(a);
  };

  const small = width < 700 ? 0.76 : 1;
  const lines = width ? hang(groups.map((g) => ({ shapes: g.of.map(shapeOf), high: g.high * small })), width, GAP, FOLD) : [];
  const here = (id?: string) => groups.some((g) => g.of.some((a) => a.path === id));
  const reach = here(chosen?.path) ? chosen!.path : here(reached) ? reached : groups[0]?.of[0]?.path;
  const prints = (g: FileGroup, rows: readonly HungRow[]) => rows.flatMap((r) => g.of.slice(r.from, r.to).map((a, i) => (
    <Fragment key={a.path}>
      {!i && r.from > 0 && <i className="pl-break" />}
      <Print a={a} on={a === chosen} reach={a.path === reach} menu={() => menu(a)} onPress={(e) => press(e, a)} />
      {r.fill > 0 && r.from + i === r.to - 1 && <i style={px({ '--shape': r.fill })} />}
    </Fragment>
  )));
  return (
    <div ref={ref} className="pl-hung" onKeyDown={walk} onFocus={(e) => setReached((e.target as HTMLElement).dataset.id ?? '')}>
      {lines.flatMap((line) => line.map((h, i) => {
        const g = groups[h.at];
        const rows = g.most ? h.rows.slice(0, g.most) : h.rows;
        const shown = rows[rows.length - 1]?.to ?? 0;
        return (
          <Fragment key={g.id}>
            {!i && <i className="pl-break" />}
            <div style={px({ '--wide': h.width })}>
              <Part name={g.name} count={g.n} acts={shown < g.of.length && <Btn kind="quiet" onClick={g.all}>All {g.n}</Btn>}>
                <div className="pl-hang" role="group" aria-label={g.name}>{prints(g, rows)}</div>
              </Part>
            </div>
          </Fragment>
        );
      }))}
    </div>
  );
}
