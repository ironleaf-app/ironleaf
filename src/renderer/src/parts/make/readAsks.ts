// The tables on the page being read: a quiet Filter by each, and what it was left asking for.

import { iconMarkup } from '../../components/Icon';
import { anyAsked, askedOf } from './asked';
import type { Asking } from './asking';

const asking = new WeakMap<HTMLTableElement, Asking | 'coming'>();

const wordsIn = (cell: HTMLTableCellElement): string => {
  const tick = cell.querySelector<HTMLInputElement>('input.cm-nv-checkbox');
  const words = (cell.textContent ?? '').trim();
  return tick ? `[${tick.checked ? 'x' : ' '}] ${words}` : words;
};
const headOf = (table: HTMLTableElement) => [...(table.tHead?.rows[0]?.cells ?? [])].map(wordsIn);
const key = (page: Element, table: HTMLTableElement): string => {
  const name = headOf(table).join('|');
  const alike = [...page.querySelectorAll<HTMLTableElement>('.markdown table[data-line]')].filter((t) => headOf(t).join('|') === name);
  return `${name}\n${alike.indexOf(table)}`;
};

export async function askReadTable(page: Element, table: HTMLTableElement, path: string, fresh = true): Promise<void> {
  const now = asking.get(table);
  if (now) return void (now !== 'coming' && now.focus());
  asking.set(table, 'coming');
  const { Asking } = await import('./asking');
  if (!table.isConnected) return;
  const under = table.closest<HTMLElement>('.nv-wordy, .nv-wide') ?? table;
  const rows = [...(table.tBodies[0]?.rows ?? [])];
  const totals = 'totals' in table.dataset ? [...(rows.at(-1)?.cells ?? [])].flatMap((c, i) => (/\d/.test(c.textContent ?? '') ? [i] : [])) : [];
  const words = [headOf(table), ...(totals.length || 'totals' in table.dataset ? rows.slice(0, -1) : rows).map((r) => [...r.cells].map(wordsIn))];
  const mine: Asking = new Asking({ path, key: key(page, table), under, table: () => table, rows: () => words, totals: () => totals, laid: () => undefined, shut: () => (asking.delete(table), under.previousElementSibling?.querySelector('button')?.focus()) }, fresh);
  asking.set(table, mine);
}

/** Gives every table on a page its Filter. Its rows know their place in the file before any is moved. */
export function readAsks(page: HTMLElement, path: string): void {
  for (const table of page.querySelectorAll<HTMLTableElement>('.reading-body table[data-line]')) {
    if (table.dataset.askable !== undefined || (table.tBodies[0]?.rows.length ?? 0) < 2) continue;
    table.dataset.askable = '';
    [...table.tBodies[0].rows].forEach((tr, i) => (tr.dataset.row = String(i + 1)));
    const under = table.closest<HTMLElement>('.nv-wordy, .nv-wide') ?? table;
    const by = document.createElement('div');
    by.className = 'x-make-askable';
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'd-tool', title: 'Filter the table', innerHTML: iconMarkup('filter', 15) });
    b.setAttribute('aria-label', 'Filter the table');
    b.addEventListener('click', () => void askReadTable(page, table, path));
    by.append(b);
    under.before(by);
    // At the table's own corner, which may be short of the page's edge.
    const stand = () => (b.style.left = `${Math.max(0, Math.min(table.offsetWidth, under.offsetWidth) - 30)}px`);
    under.addEventListener('pointerenter', stand);
    b.addEventListener('focus', stand);
    table.tHead?.addEventListener('click', (e) => {
      const th = (e.target as HTMLElement).closest('th');
      const now = asking.get(table);
      if (th && now && now !== 'coming') now.column(th.cellIndex, th);
    });
    if (anyAsked(page, path) && askedOf(page, path).has(key(page, table))) void askReadTable(page, table, path, false);
  }
}
/** The table in sight, or the one the keys are in, for the find box. */
export function askInSight(page: HTMLElement, path: string): boolean {
  const { top, bottom } = page.getBoundingClientRect();
  const all = [...page.querySelectorAll<HTMLTableElement>('table[data-askable]')].filter((t) => t.offsetHeight);
  const table = all.find((t) => t.contains(document.activeElement)) ?? all.find((t) => t.getBoundingClientRect().bottom > top + 80 && t.getBoundingClientRect().top < bottom - 40);
  if (table) void askReadTable(page, table, path);
  return !!table;
}
