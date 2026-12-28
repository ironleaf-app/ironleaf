// The bar over a table that is filtered: words to look for, a column to ask, what is asked for now, and how many rows that
// leaves and what they add up to.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { plainText } from '../../../../shared/plain-text';
import { boundOf, columnAsks, NO_COLUMN, sayAnswer, valuesOf, type AskRows, type Asks, type ColumnAsk, type ColumnKind } from '../../../../shared/table-asks';
import { cellParts } from '../../../../shared/table-edit';
import { Icon } from '../../components/Icon';
import { Btn, Pick, PickOne, Tick, Tool } from '../../desk/kit/parts';

const nameOf = (head: readonly string[], col: number) => plainText(cellParts(head[col] ?? '').words).trim() || `Column ${col + 1}`;
const ORDERS: Record<ColumnKind, readonly [string, string]> = { number: ['Smallest first', 'Largest first'], day: ['Earliest first', 'Latest first'], words: ['A first', 'Z first'] };
const saidOf = (value: string) => value || 'Nothing written';

/** What a column is asked for, in a few words. */
function sayColumn(name: string, kind: ColumnKind, ask: ColumnAsk, rows: AskRows, col: number): string {
  const says = (key: string) => saidOf(rows.said[rows.low.findIndex((r) => r[col] === key)]?.[col] ?? key);
  const values = ask.values.length > 2 ? `${ask.values.length} of its values` : ask.values.map(says).join(' or ');
  const [least, most] = [ask.least, ask.most].map((t) => (boundOf(kind, t) === null ? '' : t.trim()));
  const range = least && most ? `${least} to ${most}` : least ? (kind === 'day' ? `from ${least}` : `at least ${least}`) : most ? (kind === 'day' ? `up to ${most}` : `at most ${most}`) : '';
  return `${name}: ${[values, range].filter(Boolean).join(', ')}`;
}

interface Bar {
  head: string[];
  rows: AskRows;
  asks: Asks;
  shown: readonly number[];
  totals: number[];
  open: { col: number; at: HTMLElement } | null;
  onOpen(open: { col: number; at: HTMLElement } | null): void;
  onAsk(next: Asks): void;
  onKeep?(): void;
  onEnd(): void;
}
export function AskBar({ head, rows, asks, shown, totals, open, onOpen, onAsk, onKeep, onEnd }: Bar) {
  const by = useRef<HTMLSpanElement>(null);
  // Held here too, so a letter typed in the middle leaves the caret where it is.
  const [words, setWords] = useState(asks.words);
  useEffect(() => setWords(asks.words), [asks.words]);
  const { order } = asks;
  const setColumn = (col: number, next: ColumnAsk) => {
    const columns = { ...asks.columns };
    if (next.values.length || next.least || next.most) columns[col] = next;
    else delete columns[col];
    onAsk({ ...asks, columns });
  };
  const asked = Object.keys(asks.columns).map(Number).filter((c) => columnAsks(rows, asks, c));
  const any = !!asks.words.trim() || asked.length > 0 || !!order;
  const at = () => by.current!;
  return (
    <div role="group" aria-label="Filter the table" onKeyDown={(e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      if (asks.words) onAsk({ ...asks, words: '' });
      else onEnd();
    }}>
      <div className="x-make-asked">
        <span className="d-find">
          <Icon name="search" size={15} />
          <input className="d-box" type="search" value={words} placeholder="Words in a row" aria-label="Show only the rows with these words" spellCheck={false} onChange={(e) => (setWords(e.target.value), onAsk({ ...asks, words: e.target.value }))} />
        </span>
        <span ref={by}>
          <Pick name="Choose a column to filter by" menu={() => head.map((_, col) => ({ label: nameOf(head, col), checked: asked.includes(col) || order?.col === col, run: () => onOpen({ col, at: at() }) }))}>By a column</Pick>
        </span>
        {asked.map((col) => (
          <span key={col} className="x-make-ask-chip">
            <button type="button" onClick={(e) => onOpen({ col, at: e.currentTarget })}>{sayColumn(nameOf(head, col), rows.kinds[col], asks.columns[col], rows, col)}</button>
            <Tool icon="close" name={`Stop asking about ${nameOf(head, col)}`} size={13} onClick={() => setColumn(col, NO_COLUMN)} />
          </span>
        ))}
        <span className="d-gap" />
        <Btn kind="quiet" onClick={onEnd}>{any ? 'Show every row' : 'Done'}</Btn>
      </div>
      <p className="x-make-answer" role="status">
        <span>{sayAnswer(rows, head, shown, totals)}</span>
        {order && (
          <span>
            {`${nameOf(head, order.col)}, ${ORDERS[rows.kinds[order.col]][Number(order.down)].toLowerCase()}, only to look at`}
            <button type="button" className="d-link" onClick={() => onAsk({ ...asks, order: null })}>As written</button>
            {onKeep && <button type="button" className="d-link" title="Put the rows in this order in the note itself" onClick={onKeep}>Keep this order in the note</button>}
          </span>
        )}
      </p>
      {open && open.col < head.length && (
        <ColumnBox key={open.col} col={open.col} name={nameOf(head, open.col)} rows={rows} ask={asks.columns[open.col] ?? NO_COLUMN} order={order?.col === open.col ? order : null} at={open.at} onAsk={(next) => setColumn(open.col, next)} onOrder={(next) => onAsk({ ...asks, order: next })} onClose={() => onOpen(null)} />
      )}
    </div>
  );
}

/** The least or the most, held here too so a figure typed in the middle keeps its caret. */
function Bound({ value, placeholder, bad, onChange }: { value: string; placeholder: string; bad: boolean; onChange(next: string): void }) {
  const [typed, setTyped] = useState(value);
  useEffect(() => setTyped(value), [value]);
  return <input className="d-box" value={typed} placeholder={placeholder} aria-invalid={bad || undefined} onChange={(e) => (setTyped(e.target.value), onChange(e.target.value))} />;
}
/** One column, asked: its order to look at, the least and the most of it, and every value it has with how many rows say it. */
function ColumnBox({ col, name, rows, ask, order, at, onAsk, onOrder, onClose }: { col: number; name: string; rows: AskRows; ask: ColumnAsk; order: Asks['order']; at: HTMLElement; onAsk(next: ColumnAsk): void; onOrder(next: Asks['order']): void; onClose(): void }) {
  const box = useRef<HTMLDivElement>(null);
  const [find, setFind] = useState('');
  const kind = rows.kinds[col];
  const all = useMemo(() => valuesOf(rows, col), [rows, col]);
  const values = all.filter((v) => v.said.toLowerCase().includes(find.trim().toLowerCase()));
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    const el = box.current!;
    el.showPopover();
    const [from, size] = [at.getBoundingClientRect(), el.getBoundingClientRect()];
    const under = from.bottom + 6;
    el.style.left = `${Math.max(8, Math.min(from.left, innerWidth - size.width - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(under, innerHeight - size.height - 8))}px`;
    el.querySelector<HTMLElement>('input, [role=radio][aria-checked=true]')?.focus({ preventScroll: true });
    const toggled = (e: Event) => (e as ToggleEvent).newState === 'closed' && close.current();
    el.addEventListener('toggle', toggled);
    return () => el.removeEventListener('toggle', toggled);
  }, [at]);
  // The page moves under it: it would point at nothing.
  useEffect(() => {
    const moved = (e: Event) => !box.current?.contains(e.target as Node) && close.current();
    window.addEventListener('scroll', moved, true);
    return () => window.removeEventListener('scroll', moved, true);
  }, []);

  const toggle = (key: string) => onAsk({ ...ask, values: ask.values.includes(key) ? ask.values.filter((v) => v !== key) : [...ask.values, key] });
  const sizes = kind === 'words' ? [] : all.filter((v) => v.key && boundOf(kind, v.said) !== null);
  const bad = (typed: string) => !!typed.trim() && boundOf(kind, typed) === null;
  const [first, last] = ORDERS[kind];
  return (
    <div ref={box} className="x-make-column" popover="auto" role="dialog" aria-label={name} onKeyDown={(e) => {
      if (e.key === 'Escape') (e.stopPropagation(), e.preventDefault(), onClose());
      const boxes = [...box.current!.querySelectorAll<HTMLElement>('[role=checkbox]')];
      const nth = boxes.indexOf(e.target as HTMLElement);
      if (e.key === 'ArrowDown' || (e.key === 'ArrowUp' && nth >= 0)) {
        e.preventDefault();
        boxes[nth < 0 ? 0 : Math.max(0, Math.min(boxes.length - 1, nth + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
      }
    }}>
      <h3>{name}</h3>
      <PickOne name="The order to look at it in" value={order ? (order.down ? 'down' : 'up') : 'file'} onChange={(to) => onOrder(to === 'file' ? null : { col, down: to === 'down' })} of={[{ id: 'file', label: 'As written' }, { id: 'up', label: first }, { id: 'down', label: last }]} />
      {sizes.length > 1 && (
        <div className="x-make-range">
          {(['least', 'most'] as const).map((k) => (
            <label key={k}>
              <span>{kind === 'day' ? (k === 'least' ? 'From' : 'Up to') : k === 'least' ? 'At least' : 'At most'}</span>
              <Bound value={ask[k]} placeholder={(k === 'least' ? sizes[0] : sizes.at(-1)!).said} bad={bad(ask[k])} onChange={(next) => onAsk({ ...ask, [k]: next })} />
            </label>
          ))}
          {(bad(ask.least) || bad(ask.most)) && <p role="status">{kind === 'day' ? 'Write a day, like 24 Dec 2026.' : 'Write a number, like 250.'}</p>}
        </div>
      )}
      {all.length > 10 && <input className="d-box" type="search" value={find} placeholder={`Find one of ${all.length}`} aria-label="Find a value" spellCheck={false} onChange={(e) => setFind(e.target.value)} />}
      <ul>
        {values.slice(0, 200).map((v) => (
          <li key={v.key}>
            <Tick on={ask.values.includes(v.key)} name={`${saidOf(v.said)}, ${v.count} ${v.count === 1 ? 'row' : 'rows'}`} onChange={() => toggle(v.key)} />
            <button type="button" tabIndex={-1} onClick={() => toggle(v.key)}>
              <span data-none={!v.key || undefined}>{saidOf(v.said)}</span>
              <small>{v.count}</small>
            </button>
          </li>
        ))}
        {!values.length && <li><p>None says that.</p></li>}
        {values.length > 200 && <li><p>{`${values.length - 200} more. Type to find one.`}</p></li>}
      </ul>
      <footer>
        <Btn kind="quiet" disabled={!ask.values.length && !ask.least && !ask.most} onClick={() => onAsk(NO_COLUMN)}>Show them all</Btn>
        <Btn onClick={onClose}>Done</Btn>
      </footer>
    </div>
  );
}
