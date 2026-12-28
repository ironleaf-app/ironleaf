// The list every pack keeps its records in: a line for each with its facts in columns, changed where they stand. A
// heading pressed puts it in order, pressed again turns it round, and a third time puts it back. Where there is no room
// for a column its fact goes under the name, in words only.

import { createContext, useContext, useLayoutEffect, useState, type MouseEvent, type ReactNode, type RefObject } from 'react';
import type { MenuItem } from '../../../components/Menu';
import { useWidth } from '../../kit/figures';
import { useNear } from '../../kit/pack';
import { Btn, Cell, Ledger as Ruled, type Order, Row } from '../../kit/parts';
import { bared } from '../../kit/words';
import { keep, kept } from '../view/book';

/** Under a name there are only words: what can be changed in its column reads as itself there. */
export const Flat = createContext(false);

export interface Col<T> {
  name: string;
  /** Its heading drawn, instead of its name in words: the days its lines run over. */
  head?: ReactNode;
  /** A number: it stands at the right edge, and its heading puts the biggest first. */
  n?: boolean;
  /** The room the list needs before it has a column: m 800 px, l 1000, xl 1300. `wide` is short for l. */
  from?: 'm' | 'l' | 'xl';
  wide?: boolean;
  /** Its width, when it isn't a share of what is left. */
  w?: string;
  /** What it comes to, in the last line. */
  sum?: ReactNode;
  /** What the list is put in order by, and whether there is anything to say. */
  by?(x: T): string | number | null | undefined;
  /** Under the name, the word before it, or words of its own. False: it isn't said there. */
  under?: string | false | ((x: T) => ReactNode);
  cell(x: T): ReactNode;
}

const EMPTY = (v: unknown) => v === null || v === undefined || v === '';

const NEEDS = { xl: 0, l: 1, m: 2 };
/** Words set in a strip, a few letters a line and one line under the other: the columns beside them leave them no room. */
const strip = (e: HTMLElement) => e.offsetWidth < 260 && e.offsetHeight > 84 && e.offsetHeight > 4.5 * parseFloat(getComputedStyle(e).lineHeight);
/** The columns a list has no room for even so, found by laying it out, or that would leave words beside them a strip: those that need the widest sheet go first, a
 *  number last. One with nothing to order by holds a drawing or something to press, and stays. */
function useRoom<T>(cols: readonly Col<T>[]): [RefObject<HTMLDivElement | null>, readonly string[]] {
  const [box, width] = useWidth<HTMLDivElement>();
  const [tried, setTried] = useState({ width: 0, n: 0 });
  const n = tried.width === width ? tried.n : 0;
  const need = (c: Col<T>) => (c.from ? NEEDS[c.from] : 3) + (c.n ? 0.5 : 0);
  const spare = cols.filter((c) => c.from || (c.by && c.under !== false)).toReversed().toSorted((a, b) => need(a) - need(b)).map((c) => c.name);
  useLayoutEffect(() => {
    const list = box.current?.firstElementChild;
    if (!list || !width || n >= spare.length) return;
    const { gridTemplateColumns, columnGap } = getComputedStyle(list);
    const tracks = gridTemplateColumns.split(' ').map(parseFloat);
    const over = tracks.reduce((sum, w) => sum + w, parseFloat(columnGap) * (tracks.length - 1)) > list.clientWidth + 1;
    if (over || [...list.querySelectorAll<HTMLElement>('.d-row-main > b, .g-cell > *')].some(strip)) setTried({ width, n: n + 1 });
  });
  return [box, spare.slice(0, n)];
}

/** What a list was put in order by, kept for next time. The same heading turns it round, then puts it back. */
export function useOrder(name: string): [Order | undefined, (next: Order) => void] {
  const [order, setOrder] = useState<Order | undefined>(() => kept<Record<string, Order>>('nv-packs-order', {})[name]);
  const put = (next: Order) => {
    const to = order?.by === next.by && order.up ? undefined : next;
    setOrder(to);
    const { [name]: _, ...others } = kept<Record<string, Order>>('nv-packs-order', {});
    keep('nv-packs-order', to ? { ...others, [name]: to } : others);
  };
  return [order, put];
}
/** In that order, what isn't filled in last. A number (`n`) starts at the biggest. */
export function inOrder<T>(of: readonly T[], order: Order | undefined, key: ((x: T) => string | number | null | undefined) | undefined, n?: boolean): readonly T[] {
  if (!order || !key) return of;
  const down = !!n !== !!order.up;
  return of.toSorted((a, b) => {
    const [x, y] = [key(a), key(b)];
    if (EMPTY(x) || EMPTY(y)) return Number(EMPTY(x)) - Number(EMPTY(y));
    return (down ? -1 : 1) * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'en-AU', { numeric: true }));
  });
}

/** `say`: a second line under the name; several facts as a list, which stand apart. `near`: the note to show beside the list for the line under the pointer. `foot`:
 *  the last line, by itself or beside each column's `sum`. `cap`: how many before the rest are asked for. */
export function Ledger<T>({ name, first, of, id, title, by, say, tick, lead, done, past, late, open, near, menu, act, foot, cap = 60, short, w = 'minmax(min(170px, 42%), 1.7fr)', data, ...rest }: {
  name: string;
  first: string;
  of: readonly T[];
  id(x: T): string;
  title(x: T): ReactNode;
  by?(x: T): string | number | null | undefined;
  say?(x: T): ReactNode | ReactNode[];
  tick?(x: T): ReactNode;
  lead?(x: T): ReactNode;
  done?(x: T): boolean;
  /** Over with, but not something that was done: only quieter. */
  past?(x: T): boolean;
  late?(x: T): boolean;
  open?(x: T, e: MouseEvent): void;
  near?(x: T): string | null | undefined;
  menu?(x: T): MenuItem[];
  /** One small tool at the end of the line. A button with words on it goes in a column, where there is room for it. */
  act?(x: T): ReactNode;
  cols: readonly Col<T>[];
  foot?: ReactNode;
  cap?: number;
  short?: boolean;
  w?: string;
  data?(x: T): Record<`data-${string}`, string | undefined>;
}) {
  const cols = rest.cols.map((c) => (c.wide ? { ...c, from: c.from ?? ('l' as const) } : c));
  const [all, setAll] = useState(false);
  const [order, put] = useOrder(name);
  const show = useNear();
  const named = by ?? ((x: T) => { const t = title(x); return typeof t === 'string' ? t : null; });
  const key = order && (order.by === 'name' ? named : cols.find((c) => c.name === order.by)?.by);
  const sorted = inOrder(of, order, key, cols.find((c) => c.name === order?.by)?.n);
  const [box, folded] = useRoom(cols);
  const across = cols.filter((c) => !folded.includes(c.name));
  // Three more than that are shown too, sooner than asked for.
  const shown = all || sorted.length <= cap + 3 ? sorted : sorted.slice(0, cap);
  const heads = [
    ...(tick ? [{ id: 'tick', w: '18px' }] : []),
    ...(lead ? [{ id: 'lead', w: 'max-content' }] : []),
    { id: 'name', label: first, w, sort: of.length > 1 && !of.every((x) => EMPTY(named(x))) },
    ...across.map((c) => ({ id: c.name, label: c.head ?? c.name, w: c.w ?? (c.n ? 'minmax(64px, max-content)' : 'minmax(92px, 1fr)'), from: c.from, end: c.n, sort: !!c.by && of.length > 1 })),
  ];
  // Its columns go by its own room, not the sheet's: it often stands beside something else.
  return (
    <div ref={box} className="pk-ledger">
      <Ruled name={name} cols={heads} order={order} onOrder={put} bare={!across.length} short={short ?? !say}>
        {shown.map((x) => {
          const under = cols.filter((c) => (c.from || folded.includes(c.name)) && c.under !== false && (!c.by || !EMPTY(c.by(x))));
          const said = [say?.(x)].flat().filter(Boolean);
          return (
            <Row
              key={id(x)}
              data={{ ...data?.(x), 'data-past': past?.(x) ? '' : undefined }}
              tick={tick && (tick(x) ?? <span />)}
              lead={lead && (lead(x) ?? <span />)}
              name={title(x)}
              facts={(said.length > 0 || under.length > 0) && <Flat value={true}>{said.map((s, i) => <span key={i}>{bared(s)}</span>)}{under.map((c) => <span key={c.name} data-below={folded.includes(c.name) ? undefined : c.from}>{typeof c.under === 'function' ? bared(c.under(x)) : <>{c.under && `${c.under} `}{c.cell(x)}</>}</span>)}</Flat>}
              done={done?.(x)}
              onOpen={open && ((e) => open(x, e))}
              onNear={near && (() => show(near(x)))}
              menu={menu && (() => menu(x))}
              acts={act?.(x)}
              cells={across.map((c) => <Cell key={c.name} from={c.from} end={c.n} late={c.n && late?.(x)}>{c.cell(x)}</Cell>)}
            />
          );
        })}
        {foot && <Row name={foot} data={{ 'data-sum': '' }} tick={tick && <span />} lead={lead && <span />} cells={across.map((c) => <Cell key={c.name} from={c.from} end={c.n}>{c.sum}</Cell>)} />}
      </Ruled>
      {sorted.length > shown.length && <Btn kind="quiet" className="d-rows-more" onClick={() => setAll(true)}>All {of.length}</Btn>}
    </div>
  );
}

/** Whether what is being drawn is only words, under a name. */
export const useFlat = () => useContext(Flat);

/** A drawing beside its words in a column. Under the name there are only the words. */
export const Drawn = ({ children }: { children: ReactNode }) => (useFlat() ? null : <>{children}</>);

/** Something pressed in a column. Under the name, where the whole line is pressed, it is only its words. */
export function Goes({ href, onClick, className = 'd-who', title, children }: { href?: string; onClick?(e: MouseEvent): void; className?: string; title?: string; children: ReactNode }) {
  if (useFlat()) return <span>{children}</span>;
  if (href) return <a className={className} href={href} title={title} {...(/^https?:/.test(href) ? { target: '_blank', rel: 'noreferrer' } : {})}>{children}</a>;
  return <button type="button" className={className} title={title} onClick={onClick}>{children}</button>;
}
