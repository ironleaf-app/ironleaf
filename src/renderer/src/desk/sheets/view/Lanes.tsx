// Columns of tickets. A ticket is dragged to another column, or moved there with Alt and an arrow; the arrows walk them.
// A kanban (Kanban.tsx) also keeps their order, limits and colours, and takes several at once.

import { passage } from '../../../../../shared/words';
import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { parseQuickAdd } from '../../../../../shared/board';
import { openMenu } from '../../../components/Menu';
import { isEnterKey } from '../../../lib/enterKey';
import { BOARD_FOCUS_KEY } from '../../../state/bizBoards';
import { Btn, Part, Tool } from '../../kit/parts';
import { bared } from '../../kit/words';
import type { Drop, Group, TicketBook } from './book';
import { ontoAny, useDrop } from './drag';

const FIRST = 40;

export interface Lane<T> extends Group<T> {
  /** Moves a ticket here from another column. */
  put?(t: T, from: string): void;
  /** Where the tickets have an order of their own: letting one go before or after another, or a step up or down. */
  place?(held: T, by: T, after: boolean): Drop | null;
  step?(t: T, by: 1 | -1): void;
  /** A colour its person gave it, what it comes to, and what stands over and under its tickets. */
  mark?: string;
  say?: ReactNode;
  head?: ReactNode;
  foot?: ReactNode;
}
interface Tickets<T> {
  book: TicketBook<T>;
  /** What a ticket says under its name, by the book's own columns. */
  cols?: string[];
  /** Above its name, and after its values. */
  top?(t: T): ReactNode;
  more?(t: T): ReactNode;
  picked?: ReadonlySet<string>;
  /** Its press was taken for something else than opening it. */
  onPress?(t: T, e: MouseEvent): boolean;
  /** Its name while it is being changed, in place of the button. */
  writing?(t: T): ReactNode;
}

export function Lanes<T>({ lanes, name, after, ...tickets }: Tickets<T> & { lanes: Lane<T>[]; name: string; after?: ReactNode }) {
  const { book } = tickets;
  const byId = useMemo(() => new Map(lanes.flatMap((l) => l.rows.map((t) => [book.id(t), t] as const))), [lanes, book]);
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const ticket = (e.target as HTMLElement).closest<HTMLElement>('.rc-ticket');
    if (!ticket || (e.target as HTMLElement).closest('input, textarea')) return;
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('.d-lane')];
    const lane = ticket.closest<HTMLElement>('.d-lane')!;
    const col = all.indexOf(lane);
    const beside = [...lane.querySelectorAll<HTMLElement>('.rc-ticket')];
    const row = beside.indexOf(ticket);
    const t = byId.get(ticket.dataset.id!);
    if (!t) return;
    const side = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    const focus = (el?: HTMLElement | null) => el?.querySelector<HTMLElement>('.rc-open')?.focus();
    const by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if (e.altKey && (side || by)) {
      const to = lanes[col + side];
      if (side ? !to?.put : !to?.step) return;
      if (side) to.put!(t, lanes[col].key);
      else to.step!(t, by as 1 | -1);
      const board = e.currentTarget;
      requestAnimationFrame(() => focus(board.querySelector<HTMLElement>(`[data-id="${CSS.escape(ticket.dataset.id!)}"]`)));
    } else if (side) {
      for (let i = col + side; all[i]; i += side) {
        const there = all[i].querySelectorAll<HTMLElement>('.rc-ticket');
        if (there.length) {
          focus(there[Math.min(row, there.length - 1)]);
          break;
        }
      }
    } else if (by) focus(beside[row + by]);
    else if (e.key === 'Delete' && book.owns?.(t)) book.bin?.([t]);
    else return;
    e.preventDefault();
  };
  return (
    <div className="d-board rc-board" role="group" aria-label={name} onKeyDown={onKeyDown} {...ontoAny(book, (id) => byId.get(id))}>
      {lanes.map((l) => <LaneOf key={l.key} lane={l} {...tickets} />)}
      {after}
    </div>
  );
}

function LaneOf<T>({ lane, ...tickets }: Tickets<T> & { lane: Lane<T> }) {
  const { book } = tickets;
  const [shown, setShown] = useState(FIRST);
  const [beside, setBeside] = useState<{ id: string; after: boolean } | null>(null);
  const drop = useDrop((e: DragEvent) => {
    const held = book.held();
    if (!held) return null;
    const el = lane.place && (e.target as HTMLElement).closest<HTMLElement>('.rc-ticket');
    const by = el && lane.rows.find((t) => book.id(t) === el.dataset.id);
    if (!by) return setBeside(null), lane.take?.(held) ?? null;
    const box = el!.getBoundingClientRect();
    const after = e.clientY > box.top + box.height / 2;
    if (beside?.id !== book.id(by) || beside.after !== after) setBeside({ id: book.id(by), after });
    return lane.place!(held, by, after);
  });
  const more = lane.rows.length - shown;
  return (
    <section className={`d-lane${drop.over && !beside ? ' is-drop' : ''}`} data-folded={lane.folded || undefined} data-bare={!lane.rows.length || undefined} data-mark={lane.mark} {...drop.props}>
      <header onContextMenu={(e) => lane.menu && (e.preventDefault(), openMenu(e, lane.menu()))}>
        <button type="button" className="rc-lane-name" aria-expanded={!lane.folded} title={lane.folded ? 'Unfold the column' : 'Fold the column'} onClick={lane.fold}>
          <b>{lane.label}</b>
          <span className="d-count">{lane.rows.length}</span>
        </button>
        {lane.menu && !lane.folded && <Tool icon="more" name="More for this column" onClick={(e) => openMenu(e.currentTarget, lane.menu!())} />}
        {lane.say && !lane.folded && <p>{lane.say}</p>}
      </header>
      {!lane.folded && (
        <>
          {lane.head}
          {lane.rows.slice(0, shown).map((t) => <Ticket key={book.id(t)} t={t} mark={drop.over && beside?.id === book.id(t) ? (beside.after ? 'after' : 'before') : undefined} {...tickets} />)}
          {more > 0 && <Btn kind="quiet" onClick={() => setShown((n) => n + FIRST)}>Show {Math.min(FIRST, more)} more</Btn>}
          {lane.foot ?? (lane.add && <Btn kind="quiet" className="rc-lane-add" onClick={lane.add}>New here</Btn>)}
        </>
      )}
    </section>
  );
}

/** A thing as a ticket: its name, then what its columns say, each on its own line of facts. */
function Ticket<T>({ book, t, cols = [], top, more, picked, onPress, writing, mark }: Tickets<T> & { t: T; mark?: 'before' | 'after' }) {
  const say = cols.map((c) => ({ c, v: book.draw?.(t, c, true) ?? null })).filter((x) => x.v !== null);
  const also = more?.(t);
  return (
    <article className="d-ticket rc-ticket" data-id={book.id(t)} data-done={book.done(t) || undefined} data-picked={picked?.has(book.id(t)) || undefined} data-mark={mark} draggable onDragStart={(e) => book.lift(e, t)} onPointerEnter={() => book.near?.(t)} onFocus={() => book.near?.(t)} onContextMenu={(e) => (e.preventDefault(), openMenu(e, book.menu(t)))}>
      {top?.(t)}
      <span className="rc-name">
        {book.lead?.(t)}
        {writing?.(t) || <button type="button" className="rc-open" data-movable aria-pressed={picked?.size ? picked.has(book.id(t)) : undefined} onClick={(e) => onPress?.(t, e) || book.open(t, e)} onAuxClick={(e) => e.button === 1 && book.open(t, e)}>{bared(book.name(t))}</button>}
      </span>
      {(say.length > 0 || also) && <span className="rc-says">{say.map(({ c, v }) => <span key={c} data-kind={book.kind?.(c)} title={book.kind?.(c) === 'long' ? book.words?.(t, c) : book.label?.(c)}>{typeof v === 'string' ? passage(v, 200) : v}</span>)}{also}</span>}
    </article>
  );
}

/** One row across a board: everything of one person, priority, label or project. */
export function LaneRow<T>({ book, name, count, folded, onFold, onDrop, children }: { book: Pick<TicketBook<T>, 'held'>; name: string; count: number; folded: boolean; onFold(): void; onDrop?(t: T): void; children: ReactNode }) {
  const drop = useDrop(() => ((t) => (t && onDrop ? { words: `Move to ${name}`, run: () => onDrop(t) } : null))(book.held()));
  return (
    <div className="rc-part" data-over={drop.over || undefined} {...drop.props}>
      <Part name={<button type="button" className="rc-fold" aria-expanded={!folded} onClick={onFold}>{name}</button>} count={count}>{!folded && children}</Part>
    </div>
  );
}

/** New ones typed at the foot of a column: Enter adds one, a pasted list adds one for each of its lines. `onAdd` gives
 *  back any that couldn't be saved. */
export function Quick({ name, hint, first, onAdd }: { name: string; hint: string; first?: string; onAdd(titles: string[]): Promise<readonly string[]> }) {
  const [typed, setTyped] = useState('');
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // A board just made starts here (state/bizBoards.ts).
    if (!first || sessionStorage.getItem(BOARD_FOCUS_KEY) !== first) return;
    sessionStorage.removeItem(BOARD_FOCUS_KEY);
    box.current?.focus({ preventScroll: true });
  }, [first]);
  const go = (titles: string[]) => {
    if (!titles.length) return;
    setTyped('');
    void onAdd(titles).then(([left, ...more]) => left && !more.length && setTyped((now) => now || left));
  };
  return <input ref={box} className="rc-quick" aria-label={name} placeholder={hint} value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => isEnterKey(e) && (e.preventDefault(), go(typed.trim() ? [typed.trim()] : []))} onPaste={(e) => ((text) => text.includes('\n') && (e.preventDefault(), go(parseQuickAdd(text))))(e.clipboardData.getData('text/plain'))} />;
}
