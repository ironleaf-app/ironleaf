// The table: ruled like a book's, each cell changed where it stands. Arrows walk it, Enter or typing changes a cell, Tab
// goes on, Escape puts back; a heading sorts, drags to a new place, and its edge drags to a new width. Rows are drawn in
// batches as they come near, so five thousand of them cost what a screenful does.

import { memo, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { Icon } from '../../../components/Icon';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { isEnterKey } from '../../../lib/enterKey';
import { useOwnBar } from '../../kit/bar';
import { Tick, Tool } from '../../kit/parts';
import { bared } from '../../kit/words';
import { keep, kept, NUMERIC, ofAll, type Book, type Group, type Kind } from './book';
import { CellBox, type Go } from './CellBox';
import { ontoAny, useDrop } from './drag';
import { dayOf } from './values';

const BATCH = 10;
const LINE = 45;
const END = 44;
/** The most a kind of value may ask for, and how much of it is never broken over two lines: a number, a day, a short state. */
const MOST: Record<Kind, number> = { text: 260, long: 380, number: 150, money: 150, date: 160, bool: 90, status: 260, person: 200, tags: 240, links: 260, choices: 260, file: 240, url: 240, email: 240, phone: 170 };
const WHOLE: Partial<Record<Kind, number>> = { number: 150, money: 150, date: 160, bool: 90, status: 150, phone: 170 };
/** One nobody has filled in yet has room for a name or an address. */
const ROOMY = new Set<Kind>(['links', 'person', 'file', 'url', 'email', 'choices']);

/** How wide words come out as the table writes them. */
function ruler() {
  const css = getComputedStyle(document.documentElement);
  const pen = document.createElement('canvas').getContext('2d')!;
  const voices = { name: `550 15.5px ${css.getPropertyValue('--head')}`, words: `400 15.5px ${css.getPropertyValue('--prose')}`, facts: `400 14px ${css.getPropertyValue('--fact')}`, top: `400 13px ${css.getPropertyValue('--fact')}` };
  return (words: string, as: keyof typeof voices) => ((pen.font = voices[as]), pen.measureText(words).width);
}

type Line<T> = { g: Group<T>; t?: T };
interface At<T> {
  row: number;
  col: number;
  /** The one on that line. Where it goes, the selection goes. */
  id?: string;
  /** The box is open: with what was typed, or on the words already there (null). The lines hold still under it, so what
   *  is typed is never kept on another one. */
  edit?: { seed: string | null; on: Group<T>[] };
}
const placeOf = (cell: HTMLElement) => [Number(cell.parentElement!.dataset.row), Number(cell.dataset.col)];
/** A cell of the head, the rows or the foot. */
const cellAt = (table: HTMLElement | null, row: number, col: number) => table?.querySelector<HTMLElement>(`[data-row="${row}"] > [data-col="${col}"]`) ?? null;

export interface GridProps<T> {
  book: Book<T>;
  name: string;
  groups: Group<T>[];
  cols: string[];
  sort?: { col: string; dir: 'asc' | 'desc' };
  /** What its headings do. On a note the table only reads and takes changes, so they are plain words there; on a
   *  dashboard they only sort. */
  heads?: { sort(col: string): void; more?: { menu(col: string): MenuItem[]; add(): MenuItem[]; order(cols: string[]): void } };
  /** At the foot of a column: what it comes to, and what else it could say. */
  total?(col: string): ReactNode;
  totalMenu?(col: string): MenuItem[];
  /** The name its widths are kept under. */
  widths: string;
  picked?: ReadonlySet<string>;
  onPick?(next: ReadonlySet<string>): void;
}

const isGrouped = <T,>(groups: Group<T>[]) => groups.length > 1 || !!groups[0]?.fold;

export function Grid<T>({ book, name, groups: live, cols, sort, heads, total, totalMenu, widths, picked, onPick }: GridProps<T>) {
  const all = useMemo(() => [book.nameKey, ...cols], [book.nameKey, cols]);
  const [asked, setAt] = useState<At<T>>({ row: isGrouped(live) ? 1 : 0, col: 0 });
  const groups = asked.edit?.on ?? live;
  const grouped = isGrouped(groups);
  const lines = useMemo<Line<T>[]>(() => groups.flatMap((g) => [...(grouped ? [{ g }] : []), ...(g.folded ? [] : g.rows.map((t) => ({ g, t })))]), [groups, grouped]);
  const batches = useMemo(() => Array.from({ length: Math.ceil(lines.length / BATCH) }, (_, i) => lines.slice(i * BATCH, (i + 1) * BATCH)), [lines]);
  const rowOf = useMemo(() => new Map(lines.flatMap((l, i) => (l.t ? [[book.id(l.t), i] as const] : []))), [lines, book]);
  // Fewer lines or columns than there were: the keys carry on from the top.
  const now = rowOf.get(asked.id ?? '') ?? asked.row;
  const at: At<T> = now > lines.length || asked.col >= all.length ? { row: 0, col: 0 } : now === asked.row ? asked : { ...asked, row: now };
  const table = useRef<HTMLTableElement>(null);
  const goTo = useRef(false);
  const inside = useRef(false);
  const lastPick = useRef(-1);

  const put = useCallback((row: number, col: number, edit?: At<T>['edit']) => {
    const t = latest.current.lines[row]?.t;
    setAt({ row, col, id: t && book.id(t), edit });
  }, [book]);
  const go = useCallback((row: number, col: number, edit?: At<T>['edit']) => {
    goTo.current = !edit;
    put(row, col, edit);
  }, [put]);
  useLayoutEffect(() => {
    // A line that went to another part of the table was drawn anew there: the keys go with it.
    const lost = inside.current && !at.edit && document.activeElement === document.body;
    if (!goTo.current && !lost) return;
    const el = cellAt(table.current, at.row, at.col) ?? cellAt(table.current, at.row, 0);
    el?.focus({ preventScroll: true });
    if (goTo.current && el) {
      // The head, the foot, the names and the row's menu stay in sight over the cells, whatever size they are.
      const { tHead, tFoot } = table.current!;
      const top = tHead?.rows[0]?.cells;
      el.style.scrollMargin = [tHead?.offsetHeight, top?.[top.length - 1]?.offsetWidth, tFoot?.offsetHeight, top?.[0]?.offsetWidth].map((px) => `${(px ?? 0) + 8}px`).join(' ');
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    goTo.current = false;
  });

  // ── Widths: what a kind of value needs, or what it was dragged to; spare room is shared out ──
  const [sized, setSized] = useState<Record<string, number>>(() => kept(`rc-w:${widths}`, {}));
  const [room, setRoom] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const HANG = onPick ? 28 : 0;
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    // A table that scrolls takes the margin into its frame.
    const look = () => setRoom(el.clientWidth - (el.dataset.over === undefined ? 0 : HANG));
    look();
    const watch = new ResizeObserver(look);
    watch.observe(el);
    return () => watch.disconnect();
  }, [HANG]);
  // What each column would like, room for nine in ten of its values (all, if the longest is only a little longer), and
  // what it can't do without: its longest word. Looked up again only when the rows have doubled, as they do while they
  // arrive, so typing never moves the columns.
  const asks = useMemo(() => {
    const wide = ruler();
    const some = ofAll(groups).slice(0, 80);
    return Object.fromEntries(all.map((c) => {
      const name = c === book.nameKey;
      const kind = book.kind(c);
      const as = name ? 'name' : WHOLE[kind] && kind !== 'status' && kind !== 'phone' ? 'facts' : 'words';
      const extra = 22 + (name && book.lead ? 30 : 0) + (kind === 'status' || kind === 'choices' ? 22 : 0) + (NUMERIC.has(kind) ? 14 : 0);
      const says = some.map((t) => {
        if (name || kind === 'bool') return name ? book.name(t) : '';
        const drawn = book.draw(t, c);
        return typeof drawn === 'string' ? drawn : (kind === 'date' && dayOf(book.words(t, c))) || book.words(t, c);
      });
      const lengths = says.map((w) => wide(w, as)).sort((x, y) => x - y);
      const word = Math.max(0, ...says.flatMap((w) => w.split(/[\s,]+/)).map((w) => Math.min(170, wide(w, as))));
      const head = Math.max(...book.label(c).split(' ').map((w) => wide(w, 'top'))) + (NUMERIC.has(kind) ? 46 : 38);
      const longest = lengths.at(-1) ?? 0;
      const usual = lengths[Math.floor(lengths.length * 0.9)] || 90;
      const most = Math.min(name ? 420 : MOST[kind], (longest < usual * 1.25 ? longest : usual) + extra);
      const least = Math.max(head, name ? 190 : 0, !longest && ROOMY.has(kind) ? 130 : 0, word + extra, Math.min((!name && WHOLE[kind]) || 0, longest + extra));
      return [c, { least, want: Math.max(least, most, wide(book.label(c), 'top') + 40) }];
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, Math.ceil(Math.log2(lines.length + 1))]);
  const says = useMemo(() => new Map(all.map((c) => [c, total?.(c)])), [all, total]);
  const plan = useMemo(() => {
    const wide = ruler();
    // A total is never broken inside a word, and the names leave most of a narrow page to the rest.
    const needs = Object.fromEntries(all.map((c) => {
      const foot = says.get(c);
      const least = Math.max(asks[c].least, ...(typeof foot === 'string' ? foot.split(' ').map((w) => wide(w, NUMERIC.has(book.kind(c)) ? 'facts' : 'top') + 30) : []));
      return [c, { least, want: Math.max(least, c === book.nameKey ? Math.min(asks[c].want, room * 0.4) : asks[c].want) }];
    }));
    const as = (c: string, ease: number) => needs[c].least + (needs[c].want - needs[c].least) * ease;
    const sum = (cs: string[], ease: number) => cs.reduce((n, c) => n + as(c, ease), 0);
    // Room to spare is shared out; too little is taken from those with more than they need.
    const share = (cs: string[], px: number) => {
      const [least, want] = [sum(cs, 0), sum(cs, 1)];
      return cs.map((c) => (px > want ? (needs[c].want * px) / want : as(c, Math.max(0, (px - least) / (want - least || 1)))));
    };
    const page = room - END;
    let each = share(all, page);
    if (sum(all, 0) > page) {
      // Far too little and it scrolls: the first of them fill the page to its edge with none cut through, the name and
      // three more if they can, and what is left over goes to the name.
      let fill = all;
      while (fill.length > 1 && sum(fill, 0.6) > page) fill = fill.slice(0, -1);
      if (fill.length < 4 && sum(all.slice(0, 4), 0) <= page) fill = all.slice(0, 4);
      each = [...share(fill, Math.min(page, sum(fill, 1))), ...all.slice(fill.length).map((c) => needs[c].want)];
      each[0] += Math.max(0, page - sum(fill, 1));
    }
    // One that was dragged takes its room from those after it, so its edge stays under the hand.
    const last = all.findLastIndex((c) => sized[c]);
    each = each.map((w, i) => sized[all[i]] ?? w);
    const left = page - each.slice(0, last + 1).reduce((n, w) => n + w, 0);
    if (last >= 0 && sum(all.slice(last + 1), 0) <= left) each = [...each.slice(0, last + 1), ...share(all.slice(last + 1), left)];
    each = each.map(Math.round);
    each[0] += HANG;
    return { each, sum: each.reduce((n, w) => n + w, END) };
  }, [all, sized, room, asks, says, HANG, book]);

  const size = (col: string, i: number) => (e: PointerEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    const from = e.clientX;
    const was = plan.each[i] - (i ? 0 : HANG);
    el.setPointerCapture(e.pointerId);
    const move = (ev: globalThis.PointerEvent) => setSized((s) => ({ ...s, [col]: Math.max(70, Math.round(was + ev.clientX - from)) }));
    const up = () => {
      el.removeEventListener('pointermove', move);
      setSized((s) => (keep(`rc-w:${widths}`, s), s));
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up, { once: true });
  };
  const fit = (col: string) => setSized(({ [col]: _, ...rest }) => (keep(`rc-w:${widths}`, rest), rest));

  // ── A heading dragged along the row: a mark shows where it will stand ──
  const [mark, setMark] = useState<number | null>(null);
  const carry = (i: number) => (e: PointerEvent<HTMLElement>) => {
    if (e.button || !i || !heads?.more) return;
    const from = e.clientX;
    const rects = [...table.current!.querySelectorAll<HTMLElement>('thead th[data-col]')].slice(1).map((h) => h.getBoundingClientRect());
    let to: number | null = null;
    const move = (ev: globalThis.PointerEvent) => {
      if (to === null && Math.abs(ev.clientX - from) < 7) return;
      to = rects.filter((r) => ev.clientX > r.left + r.width / 2).length;
      setMark(to);
    };
    const up = () => {
      removeEventListener('pointermove', move);
      setMark(null);
      if (to === null) return;
      // The click that ends a drag does not sort.
      const hush = (ev: Event) => ev.stopPropagation();
      addEventListener('click', hush, true);
      setTimeout(() => removeEventListener('click', hush, true), 0);
      moveCol(i - 1, to > i - 1 ? to - 1 : to);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up, { once: true });
  };
  const moveCol = (from: number, to: number) => {
    if (from === to || to < 0 || to >= cols.length) return;
    const next = [...cols];
    next.splice(to, 0, ...next.splice(from, 1));
    heads!.more!.order(next);
  };
  const headItems = (col: string, i: number): MenuItem[] => [
    ...heads!.more!.menu(col),
    { separator: true },
    ...(i ? [{ label: 'Move left', icon: 'back', hotkey: 'Alt+Left', disabled: i < 2, run: () => moveCol(i - 1, i - 2) }, { label: 'Move right', icon: 'forward', hotkey: 'Alt+Right', disabled: i >= cols.length, run: () => moveCol(i - 1, i) }] satisfies MenuItem[] : []),
    { label: 'Usual width', icon: 'fit', disabled: !sized[col], run: () => fit(col) },
  ];

  // ── What the keys do ──
  const pick = (row: number, through?: boolean) => {
    if (!onPick) return;
    const next = new Set(picked);
    const t = lines[row]?.t;
    if (!t || !book.owns(t)) return;
    if (through && lastPick.current >= 0) for (const l of lines.slice(Math.min(row, lastPick.current), Math.max(row, lastPick.current) + 1)) l.t && book.owns(l.t) && next.add(book.id(l.t));
    else if (!next.delete(book.id(t))) next.add(book.id(t));
    lastPick.current = row;
    onPick(next);
  };
  const edit = (row: number, col: number, seed: string | null) => {
    const t = lines[row]?.t;
    const key = all[col];
    if (!t || !book.can(t, key)) return false;
    if (book.kind(key) === 'bool') book.set(t, key, !book.words(t, key));
    else if (!book.choose?.(t, key)) go(row, col, { seed, on: groups });
    return true;
  };
  const latest = useRef({ edit, pick, lines, at });
  latest.current = { edit, pick, lines, at };

  const onKeyDown = (e: KeyboardEvent<HTMLTableElement>) => {
    const cell = (e.target as HTMLElement).closest<HTMLElement>('[data-col]');
    if (!cell || at.edit || (e.target as HTMLElement).closest('input, textarea, select')) return;
    const [row, col] = placeOf(cell);
    const line = lines[row];
    const t = line?.t;
    const key = all[col];
    const last = all.length - 1;
    const ctrl = e.ctrlKey || e.metaKey;
    const inHead = row === -1;
    const inFoot = row === lines.length;
    const page = Math.max(1, Math.floor(innerHeight / LINE) - 5);
    const to = (r: number, c = col) => go(Math.max(-1, Math.min(lines.length - (total ? 0 : 1), r)), Math.max(0, Math.min(last, c)));
    if (heads?.more && e.altKey && inHead && col && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      const next = col + (e.key === 'ArrowLeft' ? -1 : 1);
      if (next > 0 && next <= last) {
        moveCol(col - 1, next - 1);
        go(-1, next);
      }
    } else if (e.altKey && e.key === 'ArrowDown' && inHead) heads?.more && openMenu(cell, headItems(key, col));
    else if (e.altKey) return;
    else if (line && !t && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      if (!!line.g.folded === (e.key === 'ArrowRight')) line.g.fold?.();
    } else if (e.key === 'ArrowDown') to(ctrl ? lines.length - 1 : row + 1);
    else if (e.key === 'ArrowUp') to(ctrl ? 0 : row - 1);
    else if (e.key === 'ArrowRight') to(row, ctrl ? last : col + 1);
    else if (e.key === 'ArrowLeft') to(row, ctrl ? 0 : col - 1);
    else if (e.key === 'Home') to(ctrl ? 0 : row, 0);
    else if (e.key === 'End') to(ctrl ? lines.length - 1 : row, last);
    else if (e.key === 'PageDown') to(Math.min(lines.length - 1, row + page));
    else if (e.key === 'PageUp') to(Math.max(0, row - page));
    else if (e.key === 'Tab') {
      // Along the row, then on to the next thing on the page.
      if (e.shiftKey ? col === 0 : col === last) return;
      to(row, col + (e.shiftKey ? -1 : 1));
    } else if (inHead && isEnterKey(e)) heads?.sort(key);
    else if (inFoot && (isEnterKey(e) || e.key === ' ')) totalMenu && openMenu(cell, totalMenu(key));
    else if (!t) {
      if (!line || (!isEnterKey(e) && e.key !== ' ')) return;
      line.g.fold?.();
    } else if (isEnterKey(e)) {
      if (ctrl) cell.querySelector<HTMLElement>('button, a')?.click();
      else if (!col || !edit(row, col, null)) book.open(t, e);
    } else if (e.key === ' ') col && book.kind(key) === 'bool' ? edit(row, col, null) : pick(row, e.shiftKey);
    else if (e.key === 'F2' || (!col && !ctrl && e.key.toLowerCase() === 'e')) edit(row, col, null);
    else if (e.key === 'Delete' || e.key === 'Backspace') {
      if (picked?.size) {
        book.bin(ofAll(groups).filter((x) => picked.has(book.id(x))));
        onPick?.(new Set());
      }
      else if (!col) book.owns(t) && book.bin([t]);
      else if (book.can(t, key) && book.words(t, key)) book.set(t, key, null);
    } else if (e.key === 'Escape' && picked?.size) onPick?.(new Set());
    // The clipboard's own events go to where words were last selected, which is not where the keys are.
    else if (ctrl && e.key.toLowerCase() === 'c' && getSelection()?.isCollapsed) void navigator.clipboard.writeText(col ? book.words(t, key) : book.name(t));
    else if (ctrl && e.key.toLowerCase() === 'v') return void (col && book.kind(key) !== 'bool' && edit(row, col, ''));
    else if (col && !ctrl && (e.key.length === 1 || e.key === 'Process') && book.kind(key) !== 'bool') {
      if (!edit(row, col, e.key === 'Process' ? '' : e.key)) return;
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const finish = useCallback(
    (next: string | null | undefined, how?: Go) => {
      const { lines: these, at: { row, col } } = latest.current;
      const t = these[row]?.t;
      if (t && next !== undefined) book.set(t, all[col], next);
      const down = how === 'down' && these[row + 1]?.t ? 1 : 0;
      const over = how === 'right' ? 1 : how === 'left' ? -1 : 0;
      goTo.current = !!how;
      put(row + down, Math.max(0, Math.min(all.length - 1, col + over)));
    },
    [all, book, put],
  );
  const press = useCallback((row: number, col: number, again: boolean) => {
    const { t } = latest.current.lines[row] ?? {};
    if (!t) return;
    if (!again) go(row, col);
    else latest.current.edit(row, col, null) || book.open(t);
  }, [book, go]);
  const onPickRow = useCallback((row: number, through: boolean) => latest.current.pick(row, through), []);

  const over = room > 0 && plan.sum - HANG > room + 1;
  useOwnBar(box, over);

  return (
    <div ref={box} className="rc-grid-box" data-sideways="" data-over={over || undefined} style={{ '--hang': `${HANG}px` } as CSSProperties}>
      <table
        ref={table}
        role="grid"
        className="rc-grid"
        aria-label={name}
        aria-rowcount={lines.length + 2}
        aria-multiselectable={onPick ? true : undefined}
        data-picking={!!picked?.size || undefined}
        style={{ width: plan.sum }}
        onKeyDown={onKeyDown}
        onFocus={(e) => {
          // Where the keys go is where the focus is, a box left open elsewhere or not.
          inside.current = true;
          const cell = e.target.closest<HTMLElement>('[data-col]');
          if (!cell) return;
          const [row, col] = placeOf(cell);
          if (row !== at.row || col !== at.col) put(row, col);
          const t = lines[row]?.t;
          if (t) book.near?.(t);
        }}
        onBlur={() => (inside.current = false)}
        {...ontoAny(book, (id) => lines[rowOf.get(id) ?? -1]?.t)}
      >
        <colgroup>
          {plan.each.map((w, i) => <col key={all[i]} style={{ width: w }} />)}
          <col style={{ width: END }} />
        </colgroup>
        <thead>
          <tr data-row={-1} aria-rowindex={1}>
            {all.map((c, i) => (
              <th
                key={c}
                scope="col"
                data-col={i}
                data-n={NUMERIC.has(book.kind(c)) || undefined}
                data-mark={mark === i - 1 ? 'before' : mark === i && i === all.length - 1 ? 'after' : undefined}
                tabIndex={at.row === -1 && at.col === i ? 0 : -1}
                aria-sort={sort?.col === c ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                onContextMenu={(e) => heads?.more && (e.preventDefault(), openMenu(e, headItems(c, i)))}
              >
                {heads ? (
                  <span className="rc-head">
                    <button type="button" tabIndex={-1} title={`Sort by ${book.label(c).toLowerCase()}`} onPointerDown={carry(i)} onClick={() => heads.sort(c)}>{book.label(c)}</button>
                    {heads.more && <Tool icon="more" size={14} name={`More for ${book.label(c)}`} tabIndex={-1} onClick={(e) => openMenu(e.currentTarget, headItems(c, i))} />}
                  </span>
                ) : book.label(c)}
                <i className="rc-edge" title="Drag for its width, press twice for the usual" onPointerDown={size(c, i)} onDoubleClick={() => fit(c)} />
              </th>
            ))}
            <th className="rc-end">{heads?.more && <Tool icon="plus" name="Add a column" onClick={(e) => openMenu(e.currentTarget, heads.more!.add())} />}</th>
          </tr>
        </thead>
        {batches.map((batch, i) => (
          <Batch key={i} first={i * BATCH} batch={batch} open={i < 3} book={book} cols={all} at={at.row >= i * BATCH && at.row < (i + 1) * BATCH ? at : undefined} picked={picked} canPick={!!onPick} onPick={onPickRow} press={press} finish={finish} />
        ))}
        {total && <tfoot>
          <tr data-row={lines.length} aria-rowindex={lines.length + 2}>
            {all.map((c, i) => {
              const foot = says.get(c);
              return (
                <td key={c} data-col={i} data-n={NUMERIC.has(book.kind(c)) || undefined} tabIndex={at.row === lines.length && at.col === i ? 0 : -1}>
                  {totalMenu ? <button type="button" tabIndex={-1} className="rc-total" data-none={!foot || undefined} aria-label={foot ? undefined : `Sum up ${book.label(c)}`} onClick={(e) => openMenu(e.currentTarget, totalMenu(c))}>{foot || 'Sum up'}</button> : foot}
                </td>
              );
            })}
            <td className="rc-end" />
          </tr>
        </tfoot>}
      </table>
    </div>
  );
}

interface BatchProps<T> {
  first: number;
  batch: Line<T>[];
  open: boolean;
  book: Book<T>;
  cols: string[];
  at?: At<T>;
  picked?: ReadonlySet<string>;
  canPick: boolean;
  onPick(row: number, through: boolean): void;
  press(row: number, col: number, again: boolean): void;
  finish(next: string | null | undefined, how?: Go): void;
}

/** A few lines, drawn while they are near what is in sight and held open at their own height when they are not. */
const Batch = memo(function Batch<T>({ first, batch, open, book, cols, at, picked, canPick, onPick, press, finish }: BatchProps<T>) {
  const ref = useRef<HTMLTableSectionElement>(null);
  const [near, setNear] = useState(open);
  const tall = useRef(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const watch = new IntersectionObserver((seen) => {
      const e = seen[seen.length - 1];
      if (!e.isIntersecting && el.dataset.drawn) tall.current = el.offsetHeight;
      // There is a screenful in hand, so drawing them gives way to the scrolling.
      startTransition(() => setNear(e.isIntersecting));
    }, { scrollMargin: '900px 0px', rootMargin: '900px 0px' } as IntersectionObserverInit);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  if (!near && !at) return <tbody ref={ref} aria-hidden="true"><tr style={{ height: tall.current || batch.length * LINE }}><td colSpan={cols.length + 1} /></tr></tbody>;
  return (
    <tbody ref={ref} data-drawn>
      {batch.map((line, i) => {
        const row = first + i;
        const here = at?.row === row ? at : undefined;
        return line.t ? (
          <GridRow key={book.id(line.t)} row={row} t={line.t} book={book} cols={cols} col={here?.col} seed={here?.edit?.seed} editing={!!here?.edit} picked={!!picked?.has(book.id(line.t))} canPick={canPick} onPick={onPick} press={press} finish={finish} />
        ) : (
          <GroupRow key={`g:${line.g.key}`} row={row} g={line.g} book={book} span={cols.length + 1} here={!!here} />
        );
      })}
    </tbody>
  );
}) as <T>(p: BatchProps<T> & { key?: React.Key }) => ReactNode;

function GroupRow<T>({ row, g, book, span, here }: { row: number; g: Group<T>; book: Book<T>; span: number; here: boolean }) {
  const drop = useDrop(() => {
    const held = book.held();
    return held && g.take ? g.take(held) : null;
  });
  return (
    <tr className="rc-group" data-row={row} aria-rowindex={row + 2} data-over={drop.over || undefined} {...drop.props}>
      <th scope="rowgroup" colSpan={span} data-col={0} tabIndex={here ? 0 : -1} onClick={g.fold} aria-expanded={!g.folded}>
        <span className="rc-group-name">
          <Icon name={g.folded ? 'chevron' : 'chevronDown'} size={13} />
          {g.label}
          <span className="d-count">{g.rows.length}</span>
        </span>
      </th>
    </tr>
  );
}

const GridRow = memo(function GridRow<T>({ row, t, book, cols, col, editing, seed, picked, canPick, onPick, press, finish }: { row: number; t: T; book: Book<T>; cols: string[]; col?: number; editing: boolean; seed?: string | null; picked: boolean; canPick: boolean; onPick: BatchProps<T>['onPick']; press: BatchProps<T>['press']; finish: BatchProps<T>['finish'] }) {
  const name = book.name(t);
  const again = useRef(false);
  return (
    <tr
      data-row={row}
      data-id={book.id(t)}
      aria-rowindex={row + 2}
      aria-selected={canPick ? picked : undefined}
      data-done={book.done(t) || undefined}
      draggable={!editing}
      onDragStart={(e) => book.lift(e, t)}
      onPointerEnter={() => book.near?.(t)}
      onContextMenu={(e) => {
        if ((e.target as HTMLElement).closest('textarea')) return;
        e.preventDefault();
        openMenu(e, [...(canPick && book.owns(t) ? [{ label: picked ? 'Unselect' : 'Select', icon: 'check', hint: 'Space', run: () => onPick(row, false) } satisfies MenuItem, { separator: true } as const] : []), ...book.menu(t)]);
      }}
    >
      {cols.map((c, i) => {
        const here = col === i;
        const kind = book.kind(c);
        const can = book.can(t, c);
        const Cell = i ? 'td' : 'th';
        return (
          <Cell
            key={c}
            scope={i ? undefined : 'row'}
            role={i ? 'gridcell' : 'rowheader'}
            data-col={i}
            data-kind={i ? kind : 'name'}
            data-n={NUMERIC.has(kind) || undefined}
            data-fixed={!can || undefined}
            tabIndex={here ? 0 : -1}
            onPointerDown={(e) => void (again.current = document.activeElement === e.currentTarget)}
            onClick={(e) => !(e.target as HTMLElement).closest('button, a, textarea, input') && press(row, i, again.current)}
            onDoubleClick={(e) => !(e.target as HTMLElement).closest('button, a, textarea, input') && press(row, i, true)}
          >
            {i === 0 && canPick && book.owns(t) && <span className="rc-pick" onClickCapture={(e) => e.shiftKey && (e.stopPropagation(), onPick(row, true))}><Tick on={picked} name={`Select ${name}`} onChange={() => onPick(row, false)} /></span>}
            {here && editing ? (
              <CellBox kind={i ? kind : 'text'} start={book.words(t, c)} seed={seed ?? null} used={i ? book.used(c, t) : []} tint={i && book.tint ? (w) => book.tint!(c, w) : undefined} name={`${book.label(c)} of ${name}`} done={finish} />
            ) : i ? (
              kind === 'bool' && can ? <Tick on={!!book.words(t, c)} name={`${book.label(c)}, ${name}`} onChange={(v) => book.set(t, c, v)} /> : book.draw(t, c)
            ) : (
              <span className="rc-name">
                {book.lead?.(t)}
                <button type="button" tabIndex={-1} onClick={(e) => (e.shiftKey && canPick ? onPick(row, true) : book.open(t, e))} onAuxClick={(e) => e.button === 1 && book.open(t, e)}>{bared(name)}</button>
              </span>
            )}
          </Cell>
        );
      })}
      <td className="rc-end"><Tool icon="more" name={`More for ${name}`} tabIndex={-1} onClick={(e) => openMenu(e.currentTarget, book.menu(t))} /></td>
    </tr>
  );
}) as <T>(p: { row: number; t: T; book: Book<T>; cols: string[]; col?: number; editing: boolean; seed?: string | null; picked: boolean; canPick: boolean; onPick: BatchProps<T>['onPick']; press: BatchProps<T>['press']; finish: BatchProps<T>['finish'] } & { key?: React.Key }) => ReactNode;
