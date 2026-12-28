// A ```query block drawn live (3.1 wave B, #1; src/shared/query-block.ts reads its words, main/query-block.ts finds
// the rows). The same drawing in Live Preview (editor/queryBlock.ts) and Reading (lib/hydrate.ts): a head with the
// count and the query in words, then a table, a list, a board or a month calendar. A task's box ticks it in its note,
// a name opens its note at its line. Nothing is copied into the note: the block's words stay its query.

import { taskDraggable } from './taskCards';
import type { AiField, QueryResult, QueryRow } from '../../../shared/query-block';
import { cellWords, rowValue } from '../../../shared/query-block';
import { rowDay } from '../../../shared/task-query';
import { plural } from '../../../shared/words';
import { dayWords } from '../desk/words';
import { openAtLine, openPath } from '../state/actions';
import { getState, showError, toast } from '../state/store';
/* wave B2 */ import { setNoteProp } from '../../../shared/views';
/* wave B2 */ import { docs } from '../state/docs';
/* wave B2 */ import { errorMessage } from './errors';

type Result = QueryResult & { today: string };

let kept: { at: number; source: string; res: Promise<Result> }[] = [];
function run(source: string, fresh: boolean): Promise<Result> {
  const now = Date.now();
  kept = kept.filter((k) => now - k.at < 4000);
  const had = !fresh && kept.find((k) => k.source === source);
  if (had) return had.res;
  const res = window.nv.waveB.query(source);
  // A fresh answer takes the old one's place, so the next draw never goes back to rows from before a tick.
  kept = kept.filter((k) => k.source !== source);
  kept.push({ at: now, source, res });
  res.catch(() => (kept = kept.filter((k) => k.res !== res)));
  return res;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] => {
  const n = document.createElement(tag);
  n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
const stop = (e: Event) => e.stopPropagation();
const KIND_WORDS: Record<string, string> = { notes: 'Notes', tasks: 'Tasks', lines: 'Lines' };
const groupWords = (name: string, n: number) => [el('span', 'qb-group-name', name), el('span', 'qb-n', String(n))];
const heading = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/[_-]/g, ' ');

function nameButton(r: QueryRow): HTMLButtonElement {
  const b = el('button', `qb-name is-${r.kind}`, r.title);
  b.type = 'button';
  b.title = r.kind === 'note' ? `Open ${r.title}` : `Open where it is written (${r.path.replace(/\.md$/i, '')})`;
  b.addEventListener('mousedown', stop);
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    if (r.line !== undefined) openAtLine(r.path, r.line);
    else openPath(r.path);
  });
  return b;
}

function taskBox(r: QueryRow, box: HTMLElement, source: string): HTMLInputElement {
  const c = el('input', 'qb-check');
  c.type = 'checkbox';
  c.checked = !!r.done;
  c.disabled = !getState().canEdit;
  c.setAttribute('aria-label', `${r.done ? 'Not done' : 'Done'}: ${r.title}`);
  c.addEventListener('mousedown', stop);
  c.addEventListener('click', (e) => {
    e.stopPropagation();
    c.disabled = true;
    void window.nv.tasks
      .tick(r.path, r.line ?? 0, r.text ?? '', c.checked)
      .then((x) => {
        toast(x.words);
        return fillQueryBlock(box, source, true);
      })
      .catch((err) => {
        c.checked = !c.checked;
        c.disabled = false;
        showError(err);
      });
  });
  return c;
}

/** A row's lead: its box (a task) or its kind's mark, then its name. */
function lead(r: QueryRow, box: HTMLElement, source: string): HTMLElement {
  const cell = el('span', 'qb-lead');
  if (r.kind === 'task') cell.append(taskBox(r, box, source));
  // 3.1 links3: a task row dragged onto a canvas becomes a live task card there.
  if (r.kind === 'task' && r.line !== undefined) taskDraggable(cell, { path: r.path, line: r.line, text: r.text ?? '', words: r.title, done: !!r.done });
  else cell.append(el('span', `qb-kind is-${r.kind}`, r.kind === 'line' ? cellWords(r.fields.type) || 'line' : ''));
  cell.append(nameButton(r));
  return cell;
}

/** A value in words: a day as a day, and how late when it is the day something is due. */
function valueWords(r: QueryRow, col: string, today: string): string {
  const v = rowValue(r, col);
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return cellWords(v);
  return !r.done && (col === 'due' || col === 'by') ? rowDay(v, today).words : dayWords(v);
}

function valueCell(r: QueryRow, col: string, today: string): HTMLElement {
  const v = rowValue(r, col);
  const cell = el('span', 'qb-val');
  if ((col === 'due' || col === 'by') && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const d = rowDay(v, today);
    cell.append(el('span', `qb-day is-${r.done ? 'none' : d.tone}`, d.words));
    return cell;
  }
  if (col === 'tags' && Array.isArray(v)) {
    for (const t of v.slice(0, 4)) cell.append(el('span', 'qb-tag', `#${String(t)}`));
    return cell;
  }
  cell.textContent = valueWords(r, col, today);
  return cell;
}

// ── AI fields (3.1 wave B2; src/main/ai-fields.ts) ──────────────────────────────────────────────────────────────
// "ai summary: summary in 12 words" in a block: a column the chosen model fills, only when asked (a cell's Fill, the
// head's Fill all with its count and Stop). The value is kept in the note's properties through the editor's guarded
// save, so it shows again for free; a note it couldn't fill says why.

const aiKey = (path: string, field: string) => `${path}\n${field}`;
const aiFailed = new Map<string, string>();
/** What was kept from the model for a value it filled, said on that value. */
const aiLeft = new Map<string, string>();
const aiBusy = new Set<string>();
const aiRuns = new Map<string, { done: number; total: number; failed: number; stopped: boolean }>();
const isEmpty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);

async function fillOne(path: string, a: AiField): Promise<boolean> {
  const key = aiKey(path, a.field);
  aiBusy.add(key);
  aiFailed.delete(key);
  try {
    const r = await window.nv.waveB2.aiFill(path, a.field, a.instruction);
    if (!r.ok) {
      aiFailed.set(key, r.words);
      return false;
    }
    r.left ? aiLeft.set(key, r.left.words) : aiLeft.delete(key);
    const before = await docs.readThrough(path);
    await docs.writeThrough(path, setNoteProp(before, a.field, r.value), 'ai-field', { quietSync: true });
    return true;
  } catch (err) {
    aiFailed.set(key, errorMessage(err));
    return false;
  } finally {
    aiBusy.delete(key);
  }
}

function aiCell(r: QueryRow, a: AiField, box: HTMLElement, source: string): HTMLElement {
  const cell = el('span', 'qb-val qb-ai');
  if (r.kind !== 'note') {
    cell.append(el('span', 'qb-ai-none', '—'));
    return cell;
  }
  const key = aiKey(r.path, a.field);
  const v = rowValue(r, a.field);
  const button = (words: string, label: string) => {
    const b = el('button', 'qb-ai-fill', words);
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.disabled = !getState().canEdit || aiBusy.has(key) || aiRuns.has(source);
    b.addEventListener('mousedown', stop);
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      b.disabled = true;
      cell.replaceChildren(el('span', 'qb-ai-busy', 'Filling…'));
      void fillOne(r.path, a).then(() => fillQueryBlock(box, source, true));
    });
    return b;
  };
  if (aiBusy.has(key)) cell.append(el('span', 'qb-ai-busy', 'Filling…'));
  else if (aiFailed.has(key)) {
    const f = el('span', 'qb-ai-failed', 'Couldn’t fill');
    f.title = aiFailed.get(key)!;
    cell.append(f, el('span', 'qb-ai-why', aiFailed.get(key)!), button('Try again', `Fill ${a.field} for ${r.title} again`));
  } else if (isEmpty(v)) cell.append(el('span', 'qb-ai-empty', 'Not filled'), button('Fill', `Fill ${a.field} for ${r.title}`));
  else {
    const value = el('span', 'qb-ai-value', cellWords(v));
    if (aiLeft.has(key)) value.title = aiLeft.get(key)!;
    cell.append(value);
    const again = button('Refill', `Fill ${a.field} for ${r.title} again`);
    again.classList.add('is-quiet');
    cell.append(again);
  }
  return cell;
}

const noteRows = (res: Result): QueryRow[] => res.rows.filter((r) => r.kind === 'note');

/** Blocks whose Fill all is being asked about (a second press while the question is coming waits for it). */
const aiAsking = new Set<string>();

async function fillAll(res: Result, a: AiField, box: HTMLElement, source: string): Promise<void> {
  const rows = noteRows(res).filter((r) => isEmpty(rowValue(r, a.field)));
  if (!rows.length || aiRuns.has(source) || aiAsking.has(source)) return;
  aiAsking.add(source);
  try {
    await askAndFill(rows, a, box, source);
  } finally {
    aiAsking.delete(source);
  }
}

async function askAndFill(rows: QueryRow[], a: AiField, box: HTMLElement, source: string): Promise<void> {
  const model = await window.nv.waveB2.aiModel().catch(() => ({ name: null, ready: false }));
  if (!model.ready) {
    toast('Choose an AI model in Settings › AI first.');
    return;
  }
  const { confirm } = await import('../components/Dialogs');
  const n = rows.length;
  const ok = await confirm(`Fill “${heading(a.field)}” for ${n} ${n === 1 ? 'note' : 'notes'}?`, {
    message: `Each note’s words go to ${model.name ?? 'your AI model'}, one note at a time, with “${a.instruction}”. Private notes and notes the assistant isn’t allowed to read are skipped. You can stop at any point.`,
    ok: `Fill ${n}`,
  });
  if (!ok) return;
  const run = { done: 0, total: n, failed: 0, stopped: false };
  aiRuns.set(source, run);
  void fillQueryBlock(box, source, true);
  try {
    for (const r of rows) {
      if (run.stopped) break;
      if (!(await fillOne(r.path, a))) run.failed++;
      run.done++;
      void fillQueryBlock(box, source, true);
    }
  } finally {
    aiRuns.delete(source);
  }
  const filled = run.done - run.failed;
  toast(run.stopped ? `Stopped. ${filled} of ${n} filled.` : run.failed ? `${filled} of ${n} filled. ${run.failed} couldn’t be: each says why.` : `Filled ${n} ${n === 1 ? 'note' : 'notes'}.`);
  await fillQueryBlock(box, source, true);
}

/** The head's AI controls: each field's Fill all with how many are empty, or the run's progress and Stop. */
function aiHead(res: Result, box: HTMLElement, source: string): HTMLElement | null {
  if (!res.ai?.length) return null;
  const bar = el('span', 'qb-ai-bar');
  const run = aiRuns.get(source);
  if (run) {
    bar.append(el('span', 'qb-ai-progress', `Filling ${Math.min(run.done + 1, run.total)} of ${run.total}`));
    const s = el('button', 'qb-ai-stop', run.stopped ? 'Stopping…' : 'Stop');
    s.type = 'button';
    s.disabled = run.stopped;
    s.addEventListener('mousedown', stop);
    s.addEventListener('click', (e) => {
      e.stopPropagation();
      run.stopped = true;
      s.disabled = true;
      s.textContent = 'Stopping…';
      void window.nv.waveB2.aiFillCancel().catch(() => undefined);
    });
    bar.append(s);
    return bar;
  }
  for (const a of res.ai) {
    const empty = noteRows(res).filter((r) => isEmpty(rowValue(r, a.field))).length;
    const b = el('button', 'qb-ai-all', empty ? `Fill ${heading(a.field).toLowerCase()} for ${plural(empty, 'note')}` : `${heading(a.field)} filled`);
    b.type = 'button';
    b.title = `AI field: ${a.instruction}`;
    b.disabled = !empty || !getState().canEdit;
    b.addEventListener('mousedown', stop);
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      void fillAll(res, a, box, source).catch(showError);
    });
    bar.append(b);
  }
  return bar;
}

function drawTable(res: Result, box: HTMLElement, source: string): HTMLElement {
  const wrap = el('div', 'qb-table-wrap');
  const t = el('table', 'qb-table');
  const head = el('tr', '');
  const aiOf = (c: string) => res.ai?.find((a) => a.field === c);
  head.append(
    el('th', '', 'Name'),
    ...res.columns.map((c) => {
      const th = el('th', aiOf(c) ? 'is-ai' : '', heading(c));
      if (aiOf(c)) th.title = `AI field: ${aiOf(c)!.instruction}`;
      return th;
    }),
  );
  const thead = el('thead', '');
  thead.append(head);
  const body = el('tbody', '');
  const add = (rows: QueryRow[], group?: string) => {
    if (group !== undefined) {
      const g = el('tr', 'qb-group-row');
      const td = el('td', '');
      td.append(...groupWords(group, rows.length));
      td.colSpan = res.columns.length + 1;
      g.append(td);
      body.append(g);
    }
    for (const r of rows) {
      const tr = el('tr', r.done ? 'is-done' : '');
      const first = el('td', '');
      first.append(lead(r, box, source));
      tr.append(first);
      for (const c of res.columns) {
        const td = el('td', '');
        const a = aiOf(c);
        td.append(a ? aiCell(r, a, box, source) : valueCell(r, c, res.today));
        tr.append(td);
      }
      body.append(tr);
    }
  };
  if (res.groups) for (const g of res.groups) add(g.rows, g.name);
  else add(res.rows);
  t.append(thead, body);
  wrap.append(t);
  return wrap;
}

function drawList(res: Result, box: HTMLElement, source: string): HTMLElement {
  const out = el('div', 'qb-listwrap');
  const one = (rows: QueryRow[], group?: string) => {
    if (group !== undefined) {
      const g = el('div', 'qb-group');
      g.append(...groupWords(group, rows.length));
      out.append(g);
    }
    const ul = el('ul', 'qb-list');
    for (const r of rows) {
      const li = el('li', `qb-li${r.done ? ' is-done' : ''}`);
      li.append(lead(r, box, source));
      const sub = res.columns.map((c) => valueWords(r, c, res.today)).filter(Boolean).slice(0, 3).join(', ');
      if (sub) li.append(el('span', 'qb-sub', sub));
      ul.append(li);
    }
    out.append(ul);
  };
  if (res.groups) for (const g of res.groups) one(g.rows, g.name);
  else one(res.rows);
  return out;
}

function drawBoard(res: Result, box: HTMLElement, source: string): HTMLElement {
  const board = el('div', 'qb-board');
  for (const g of res.groups ?? [{ name: 'All', rows: res.rows }]) {
    const col = el('section', 'qb-col');
    const h = el('div', 'qb-col-head');
    h.append(el('span', 'qb-col-name', g.name), el('span', 'qb-col-n', String(g.rows.length)));
    col.append(h);
    for (const r of g.rows) {
      const card = el('div', `qb-card${r.done ? ' is-done' : ''}`);
      card.append(lead(r, box, source));
      const sub = res.columns.filter((c) => !['status', 'type', 'modified', 'tags', 'text', 'note', res.groups ? '' : 'x'].includes(c)).map((c) => valueWords(r, c, res.today)).filter(Boolean).slice(0, 2).join(', ');
      if (sub) card.append(el('span', 'qb-sub', sub));
      col.append(card);
    }
    board.append(col);
  }
  return board;
}

function drawCalendar(res: Result, box: HTMLElement, source: string, month: string): HTMLElement {
  const field = res.dateField ?? 'modified';
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const start = new Date(y, m - 1, 1 - ((first.getDay() + 6) % 7));
  const wrap = el('div', 'qb-cal');
  const head = el('div', 'qb-cal-head');
  const prev = el('button', 'd-btn qb-cal-move', '‹');
  const next = el('button', 'd-btn qb-cal-move', '›');
  prev.setAttribute('aria-label', 'The month before');
  next.setAttribute('aria-label', 'The month after');
  const shiftMonth = (n: number) => {
    const d = new Date(y, m - 1 + n, 1);
    box.dataset.month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    void fillQueryBlock(box, source);
  };
  for (const [b, n] of [[prev, -1], [next, 1]] as const) {
    b.type = 'button';
    b.dataset.kind = 'quiet';
    b.addEventListener('mousedown', stop);
    b.addEventListener('click', (e) => (e.stopPropagation(), shiftMonth(n)));
  }
  head.append(prev, el('span', 'qb-cal-title', first.toLocaleDateString('en-AU', { month: 'long', year: 'numeric' })), next, el('span', 'qb-cal-by', `by ${field}`));
  wrap.append(head);
  const grid = el('div', 'qb-cal-grid');
  for (const d of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) grid.append(el('span', 'qb-cal-dow', d));
  const byDay = new Map<string, QueryRow[]>();
  for (const r of res.rows) {
    const v = String(rowValue(r, field) ?? '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) continue;
    if (!byDay.has(v)) byDay.set(v, []);
    byDay.get(v)!.push(r);
  }
  for (let i = 0; i < 42; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const cell = el('div', `qb-cal-day${d.getMonth() !== m - 1 ? ' is-out' : ''}${iso === res.today ? ' is-today' : ''}`);
    cell.append(el('span', 'qb-cal-n', String(d.getDate())));
    for (const r of (byDay.get(iso) ?? []).slice(0, 3)) {
      const b = nameButton(r);
      b.classList.add('qb-cal-item');
      if (r.done) b.classList.add('is-done');
      cell.append(b);
    }
    const more = (byDay.get(iso) ?? []).length - 3;
    if (more > 0) cell.append(el('span', 'qb-cal-more', `${more} more`));
    grid.append(cell);
    if (i === 34 && d.getMonth() !== m - 1) break;
  }
  wrap.append(grid);
  return wrap;
}

/** Fills a box with the block's rows. */
export async function fillQueryBlock(box: HTMLElement, source: string, fresh = false): Promise<void> {
  box.classList.add('qb-block');
  box.dataset.src = source;
  // Draws can overlap (a tick, then a fill): only the latest one asked for is drawn, whichever answers first.
  const seq = String(Number(box.dataset.seq ?? 0) + 1);
  box.dataset.seq = seq;
  let res: Result;
  try {
    res = await run(source, fresh);
  } catch {
    if (box.dataset.seq === seq) box.replaceChildren(el('p', 'qb-none', 'The query couldn’t be read just now.'));
    return;
  }
  if (box.dataset.src !== source || box.dataset.seq !== seq) return;
  const head = el('div', 'qb-head');
  const what = res.from.map((f) => KIND_WORDS[f] ?? heading(`${f}s`)).join(' and ');
  head.append(el('span', 'qb-title', what), el('span', 'qb-count', String(res.total)));
  const said = source
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('//') && !/^(from|show)\b/i.test(l))
    .join(', ');
  if (said) head.append(el('span', 'qb-query', said));
  /* wave B2 */ const aiBar = aiHead(res, box, source);
  if (aiBar) head.append(aiBar);
  head.append(el('span', 'qb-view', heading(res.view)));
  const out: HTMLElement[] = [head];
  if (!res.rows.length) out.push(el('p', 'qb-none', res.total ? 'Nothing to show.' : 'Nothing matches yet.'));
  else if (res.view === 'list') out.push(drawList(res, box, source));
  else if (res.view === 'board') out.push(drawBoard(res, box, source));
  else if (res.view === 'calendar') out.push(drawCalendar(res, box, source, box.dataset.month ?? res.today.slice(0, 7)));
  else out.push(drawTable(res, box, source));
  if (res.total > res.rows.length) out.push(el('p', 'qb-more', `${res.total - res.rows.length} more not shown. Add “limit 100” to see more.`));
  if (res.unread.length) out.push(el('p', 'qb-unread', `Not understood: ${res.unread.join(', ')}. Try “from ideas”, “where status is active”, “sort by modified desc”, “group by status” or “show board”.`));
  box.replaceChildren(...out);
}
