// A table that answers: the bar over it while it is filtered, and the rows put away and in order as it says. It works on
// a table already drawn, in the page being written and in the page being read, and never on the note.

import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { asksRows, answer, NO_ASKS, readRows, type AskRows, type Asks } from '../../../../shared/table-asks';
import { AskBar } from './AskBar';
import { askedOf } from './asked';

export interface AskHost {
  path: string;
  /** Its name among the note's tables: its heading, and which of those with the same one it is. */
  key: string;
  /** Where the bar goes: before this. */
  under: HTMLElement;
  /** The table as it is drawn now, each row's place in the file in its data-row, the heading 0. */
  table(): HTMLTableElement;
  /** The heading, then every row but the totals. */
  rows(): string[][];
  /** The columns the table adds up itself. */
  totals(): number[];
  /** Which rows show now, by their place in the file and without the heading; null for all as written. */
  laid(rows: number[] | null): void;
  /** The bar has been drawn: what stands by the table may have moved. */
  drawn?(): void;
  /** The row being written in. */
  busy?(): number | null;
  /** The rows put in this order in the note itself. */
  sort?(col: number, down: boolean): void;
  /** The bar has gone: the keys go back to the table. */
  shut(): void;
}

/** The columns keep the widths they have with every row there, or each letter typed would shift them all. */
function steady(table: HTMLTableElement, on: boolean): void {
  const names = [...(table.tHead?.rows[0]?.cells ?? [])];
  if (on === 'steady' in table.dataset || table.classList.contains('has-widths')) return;
  if (on && !names[0]?.offsetWidth) return;
  const widths = names.map((th) => th.getBoundingClientRect().width);
  names.forEach((th, i) => (th.style.width = on ? `${widths[i]}px` : ''));
  if (on) table.dataset.steady = '';
  else delete table.dataset.steady;
}
/** The rows in their places: what doesn't fit is put away, the rest glide to where they now stand. */
function lay(table: HTMLTableElement, order: readonly number[] | null, heads: ReadonlySet<number>): void {
  const body = table.tBodies[0];
  if (!body) return;
  const rows = [...body.rows];
  const at = (tr: HTMLTableRowElement) => Number(tr.dataset.row);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches || rows.length > 120;
  const was = new Map(calm ? [] : rows.filter((tr) => !tr.hidden).map((tr) => [tr, tr.getBoundingClientRect().top]));
  steady(table, !!order);
  const place = new Map((order ?? []).map((row, i) => [row, i]));
  const totals = 'totals' in table.dataset ? rows.reduce((a, b) => (at(a) > at(b) ? a : b)) : null;
  const next = rows.toSorted((a, b) => (order ? (place.get(at(a)) ?? Infinity) - (place.get(at(b)) ?? Infinity) || at(a) - at(b) : at(a) - at(b)));
  if (next.some((tr, i) => tr !== rows[i])) body.append(...next);
  if (totals) body.append(totals);
  for (const tr of next) tr.hidden = !!order && (tr === totals ? order.length < rows.length - 1 : !place.has(at(tr)));
  table.toggleAttribute('data-asked', !!order);
  [...(table.tHead?.rows[0]?.cells ?? [])].forEach((th, col) => th.toggleAttribute('data-asks', heads.has(col)));
  for (const tr of calm ? [] : next) {
    if (tr.hidden) continue;
    const from = was.get(tr);
    const by = from === undefined ? null : from - tr.getBoundingClientRect().top;
    if (by === null) tr.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 });
    else if (Math.abs(by) > 1) tr.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.2, .7, .2, 1)' });
  }
}

export class Asking {
  private readonly bar = document.createElement('div');
  private readonly root: Root;
  private asks: Asks;
  private rows!: AskRows;
  private head: string[] = [];
  /** Rows that stay whatever is asked: the ones written in since it was asked. */
  private kept = new Set<number>();
  /** The rows that show, from 0, as they stand. */
  private fits: number[] = [];
  private open: { col: number; at: HTMLElement } | null = null;

  constructor(private readonly host: AskHost, fresh: boolean) {
    this.asks = askedOf(host.under, host.path).get(host.key) ?? NO_ASKS;
    this.bar.className = 'x-make-asks';
    this.bar.contentEditable = 'false';
    this.root = createRoot(this.bar);
    host.under.before(this.bar);
    this.again();
    if (fresh) requestAnimationFrame(() => this.bar.querySelector('input')?.focus());
  }

  /** The table has changed, or been drawn again. Rows keep their numbers unless `moved`. */
  again(changed: readonly number[] = [], moved = false): void {
    const [head, ...body] = this.host.rows();
    this.head = head;
    this.rows = readRows(body, head.length);
    if (moved) this.kept.clear();
    for (const row of changed) this.kept.add(row);
    this.lay();
  }
  /** A row brought into sight: somebody is writing in it, or Find has found something there. */
  keep(row: number): void {
    if (this.kept.has(row)) return;
    this.kept.add(row);
    this.lay();
  }
  /** A press on a column's name. */
  column(col: number, at: HTMLElement): void {
    this.open = { col, at };
    this.draw();
  }
  focus(): void {
    this.bar.querySelector('input')?.focus();
  }
  /** Every row again, and the bar gone. */
  end(): void {
    askedOf(this.host.under, this.host.path).delete(this.host.key);
    lay(this.host.table(), null, new Set());
    this.host.laid(null);
    this.gone();
    this.host.shut();
  }
  gone(): void {
    this.bar.remove();
    // Not while React may be drawing something else.
    setTimeout(() => this.root.unmount(), 0);
  }

  private ask(next: Asks): void {
    this.asks = next;
    this.kept.clear();
    askedOf(this.host.under, this.host.path).set(this.host.key, next);
    this.lay();
  }
  private lay(): void {
    const busy = this.host.busy?.();
    if (busy) this.kept.add(busy);
    const some = asksRows(this.rows, this.asks) || !!this.asks.order;
    const order = some ? answer(this.rows, this.asks, new Set([...this.kept].map((r) => r - 1))).map((r) => r + 1) : null;
    lay(this.host.table(), order, new Set([...Object.keys(this.asks.columns).map(Number), ...(this.asks.order ? [this.asks.order.col] : [])]));
    // The names can be pressed whether or not a row is put away.
    this.host.table().toggleAttribute('data-asked', true);
    this.host.laid(order);
    this.fits = order?.map((r) => r - 1) ?? this.rows.cells.map((_, i) => i);
    this.draw();
  }
  private draw(): void {
    const bar = (
      <AskBar
        head={this.head}
        rows={this.rows}
        asks={this.asks}
        shown={this.fits}
        totals={this.host.totals()}
        open={this.open}
        onOpen={(open) => ((this.open = open), this.draw())}
        onAsk={(next) => this.ask(next)}
        onKeep={this.host.sort && (() => {
          const { order } = this.asks;
          if (!order) return;
          this.ask({ ...this.asks, order: null });
          this.host.sort!(order.col, order.down);
        })}
        onEnd={() => this.end()}
      />
    );
    // Drawn at once when it can be, so the bar never stands empty for a frame.
    queueMicrotask(() => {
      if (!this.bar.isConnected) return;
      flushSync(() => this.root.render(bar));
      this.host.drawn?.();
    });
  }
}
