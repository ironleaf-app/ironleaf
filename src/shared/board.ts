// Boards over notes (business release): pure logic for a proper kanban board.
// A board is a saved view with layout "board" over a folder Boards/<name>.
// Each card is one note with status, owner, due, priority and labels.
// This file is pure: no files, no window. The window (views/saved/board/BizBoard.tsx,
// state/bizBoards.ts) and the tests share it.

import { changeProps, type PropValue } from './frontmatter';
import { isFinished } from './finished';

export interface BoardPreset {
  id: string;
  name: string;
  detail: string;
  columns: string[];
}

export const BOARD_PRESETS: BoardPreset[] = [
  { id: 'todo', name: 'To do / Doing / Done', detail: 'Work moving across three steps', columns: ['To do', 'Doing', 'Done'] },
  { id: 'pipeline', name: 'Pipeline', detail: 'Lead, Talking, Quoted, Won, Lost', columns: ['Lead', 'Talking', 'Quoted', 'Won', 'Lost'] },
  { id: 'content', name: 'Content', detail: 'Ideas becoming published pieces', columns: ['Ideas', 'Drafting', 'Review', 'Scheduled', 'Published'] },
  { id: 'hiring', name: 'Hiring', detail: 'People moving through hiring', columns: ['Applied', 'Screening', 'Interview', 'Offer', 'Hired'] },
  { id: 'job', name: 'Job tracker', detail: 'Roles chased to signed offer', columns: ['Saved', 'Applied', 'Interview', 'Offer', 'Accepted'] },
  { id: 'blank', name: 'Blank', detail: 'Start with three empty columns', columns: ['Backlog', 'Doing', 'Done'] },
];

export function boardPresetById(id: string | undefined): BoardPreset {
  return BOARD_PRESETS.find((p) => p.id === id) ?? BOARD_PRESETS[0];
}

/** A board's name as typed, cleaned for a folder and a file. Null when there is nothing to make. */
export function cleanBoardName(raw: string): string | null {
  const name = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!name) return null;
  if (/[\\/:*?"<>|#]/.test(name)) return null;
  if (/^(?:\.|\.\.|con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name)) return null;
  return name;
}

/** The folder a board's cards live in: Boards/<name>. */
export function boardFolder(name: string): string {
  return `Boards/${name}`;
}

/** A board name no other board uses: the name itself, else "name 2", "name 3"… Matched without
 *  regard to case. `taken` holds the names already kept (folder ends and view names together). */
export function uniqueBoardName(base: string, taken: string[]): string {
  const lower = new Set(taken.map((t) => String(t ?? '').split('/').pop()!.toLowerCase()));
  if (!lower.has(base.toLowerCase())) return base;
  let n = 2;
  while (lower.has(`${base} ${n}`.toLowerCase())) n++;
  return `${base} ${n}`;
}

/** A board's view file with its source folder rewritten (a duplicate or an archive): the same file
 *  otherwise — unknown fields kept as they were. Unreadable text comes back unchanged. */
export function rewriteBoardViewFolder(viewText: string, folder: string): string {
  try {
    const parsed = JSON.parse(viewText) as { source?: { kind?: unknown; value?: unknown } } | null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return viewText;
    if (!parsed.source || typeof parsed.source !== 'object' || Array.isArray(parsed.source)) return viewText;
    parsed.source.kind = 'folder';
    parsed.source.value = folder;
    return `${JSON.stringify(parsed, null, '\t')}\n`;
  } catch {
    return viewText;
  }
}

/** The saved view that shows the board. Kept beside the boards, named for the board. */
export function boardViewPath(name: string): string {
  return `Views/Boards/${name}.view.json`;
}

/** The smallest view definition a board needs. The window fills in the rest. */
export interface BoardViewDef {
  source: { kind: 'folder'; value: string };
  layout: 'board';
  groupBy: string;
  groupOrder: string[];
  columns: string[];
  cardProps: string[];
  board?: BoardConfig;
}

export function defaultBoardView(name: string, presetId: string): BoardViewDef {
  const preset = boardPresetById(presetId);
  return {
    source: { kind: 'folder', value: boardFolder(name) },
    layout: 'board',
    groupBy: 'status',
    groupOrder: [...preset.columns],
    columns: ['status', 'owner', 'due', 'priority', 'labels'],
    cardProps: ['owner', 'due'],
    board: { colors: {}, limits: {}, order: {}, totalProp: '', cardFields: ['owner', 'due', 'priority', 'labels', 'tasks', 'comments', 'cover'], lanesBy: '', doneTick: false },
  };
}

/**
 * A new card's note text: its status (and any further values) written through the YAML writer, so a
 * value with a colon in it ("Won: yes") reads back whole — never joined by hand. The heading keeps the
 * whole title (the file name may be shortened instead, by the caller).
 */
export function newCardText(title: string, status: string, extra?: Record<string, PropValue | null | undefined>, groupBy = 'status'): string {
  const heading = String(title ?? '').replace(/\s+/g, ' ').trim() || 'Untitled card';
  const state = String(status ?? '').replace(/\s+/g, ' ').trim();
  const text = changeProps('', (doc) => {
    if (state) doc.set(groupBy, state);
    for (const [k, v] of Object.entries(extra ?? {})) {
      if (v === null || v === undefined) continue;
      if (typeof v === 'string' && !v.trim()) continue;
      if (Array.isArray(v) && !v.length) continue;
      if (String(k).trim()) doc.set(String(k).trim(), v);
    }
  });
  return `${text}# ${heading}\n`;
}

// ── Columns ─────────────────────────────────────────────────────────────────

export interface BoardConfig {
  colors: Record<string, string>;
  limits: Record<string, number>;
  order: Record<string, string[]>;
  totalProp?: string;
  cardFields?: string[];
  lanesBy?: string;
  doneTick?: boolean;
}

export const BOARD_COLOURS = ['coral', 'amber', 'leaf', 'sky', 'grape', 'stone'] as const;
export type BoardColour = (typeof BOARD_COLOURS)[number];

const keyOf = (name: string): string => String(name ?? '').trim().toLowerCase();

/** Columns in the order the person set, then any new values A to Z, with empty columns kept. */
export function orderColumns(values: string[], groupOrder: string[]): string[] {
  const seen = new Map<string, string>();
  for (const v of values) {
    const k = keyOf(v);
    if (k && !seen.has(k)) seen.set(k, String(v));
  }
  const out: string[] = [];
  for (const name of groupOrder) {
    const k = keyOf(name);
    if (!k || out.some((o) => keyOf(o) === k)) continue;
    out.push(seen.get(k) ?? String(name).trim());
    seen.delete(k);
  }
  const rest = [...seen.values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true }));
  return [...out, ...rest];
}

/** A column added. Throws in plain words when the name is empty or already there. */
export function addColumn(order: string[], name: string): string[] {
  const clean = String(name ?? '').trim().slice(0, 60);
  if (!clean) throw new Error('A column needs a name.');
  if (order.some((o) => keyOf(o) === keyOf(clean))) throw new Error(`There is already a column called “${clean}”.`);
  if (order.length >= 30) throw new Error('This board already has the most columns it can hold.');
  return [...order, clean];
}

/** A column renamed. Cards follow because cards read the column name as their status. */
export function renameColumn(order: string[], from: string, to: string): string[] {
  const clean = String(to ?? '').trim().slice(0, 60);
  if (!clean) throw new Error('A column needs a name.');
  const at = order.findIndex((o) => keyOf(o) === keyOf(from));
  if (at < 0) return [...order];
  if (order.some((o, i) => i !== at && keyOf(o) === keyOf(clean))) throw new Error(`There is already a column called “${clean}”.`);
  return order.map((o, i) => (i === at ? clean : o));
}

/** A column moved by one step. Out of range stays where it is. */
export function moveColumn(order: string[], name: string, by: number): string[] {
  const at = order.findIndex((o) => keyOf(o) === keyOf(name));
  if (at < 0) return [...order];
  const to = at + (by < 0 ? -1 : 1);
  if (to < 0 || to >= order.length) return [...order];
  const next = [...order];
  const [one] = next.splice(at, 1);
  next.splice(to, 0, one);
  return next;
}

/** A column taken away. Returns the new order and where its cards should go. */
export function removeColumn(order: string[], name: string, fallback?: string): { order: string[]; moveTo: string | null } {
  const at = order.findIndex((o) => keyOf(o) === keyOf(name));
  if (at < 0) return { order: [...order], moveTo: null };
  const next = order.filter((_, i) => i !== at);
  const want = fallback ? next.find((o) => keyOf(o) === keyOf(fallback)) ?? null : null;
  const moveTo = want ?? next[Math.min(at, next.length - 1)] ?? null;
  return { order: next, moveTo };
}

export function setColumnColour(colors: Record<string, string>, name: string, colour: string | null): Record<string, string> {
  const next = { ...colors };
  const k = keyOf(name);
  if (!colour) delete next[k];
  else if ((BOARD_COLOURS as readonly string[]).includes(colour)) next[k] = colour;
  return next;
}

export function setColumnLimit(limits: Record<string, number>, name: string, limit: number | null): Record<string, number> {
  const next = { ...limits };
  const k = keyOf(name);
  if (limit === null || limit === undefined || !Number.isFinite(limit) || limit < 1) delete next[k];
  else next[k] = Math.min(999, Math.floor(limit));
  return next;
}

/** True when the column holds more cards than its limit. */
export function overLimit(count: number, name: string, limits: Record<string, number>): boolean {
  const limit = limits[keyOf(name)];
  return typeof limit === 'number' && limit > 0 && count > limit;
}

// ── Cards ───────────────────────────────────────────────────────────────────

export interface BoardCard {
  path: string;
  title: string;
  status: string;
  owner?: string;
  due?: string;
  priority?: string;
  labels: string[];
  done?: boolean;
  tasksTotal?: number;
  tasksDone?: number;
  commentCount?: number;
  cover?: string;
}

const PRIORITY_RANK: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };

/** Cards in a column, in the saved order first, then by friendly day, then by name. */
export function orderCards(cards: BoardCard[], saved: string[] | undefined): BoardCard[] {
  const rank = new Map((saved ?? []).map((p, i) => [p, i]));
  return [...cards].sort((a, b) => {
    const ra = rank.has(a.path) ? rank.get(a.path)! : Infinity;
    const rb = rank.has(b.path) ? rank.get(b.path)! : Infinity;
    if (ra !== rb) return ra - rb;
    const pa = PRIORITY_RANK[String(a.priority ?? '').toLowerCase()] ?? 9;
    const pb = PRIORITY_RANK[String(b.priority ?? '').toLowerCase()] ?? 9;
    if (pa !== pb) return pa - pb;
    return String(a.due ?? '').localeCompare(String(b.due ?? '')) || a.title.localeCompare(b.title);
  });
}

/** A card moved within or between columns. Order saved per column. */
export function moveCard(order: Record<string, string[]>, from: string, to: string, paths: string[], at?: number): Record<string, string[]> {
  const next: Record<string, string[]> = Object.fromEntries(Object.entries(order).map(([k, v]) => [k, [...v]]));
  const fk = keyOf(from);
  const tk = keyOf(to);
  const moving = [...paths];
  for (const list of Object.values(next)) {
    for (let i = list.length - 1; i >= 0; i--) if (moving.includes(list[i])) list.splice(i, 1);
  }
  const list = next[tk] ?? (next[tk] = []);
  const pos = at === undefined || at < 0 || at > list.length ? list.length : at;
  list.splice(pos, 0, ...moving.filter((p) => !list.includes(p)));
  if (fk !== tk && next[fk] && !next[fk].length) delete next[fk];
  return next;
}

/**
 * Where a dropped card lands in its column's drawn order: the position of the card it was dropped
 * on (or after it), counted after the moving cards are taken out, so a move within the same column
 * lands where the line was shown. Past the end when the target card is gone.
 */
export function dropIndex(list: string[], moving: string[], target: string, after: boolean): number {
  const rest = list.filter((p) => !moving.includes(p));
  const at = rest.indexOf(target);
  if (at < 0) return rest.length;
  return after ? at + 1 : at;
}

/** Several cards picked with Ctrl or Shift: toggling one, or ranging from the anchor. */
export function pickCards(selected: string[], path: string, opts: { toggle?: boolean; range?: string[] } = {}): string[] {
  if (opts.range?.length) {
    const set = new Set(selected);
    for (const p of opts.range) set.add(p);
    return [...set];
  }
  if (opts.toggle) return selected.includes(path) ? selected.filter((p) => p !== path) : [...selected, path];
  return [path];
}

/** Lines pasted into quick add become one card each. Blank lines are left out. */
export function parseQuickAdd(text: string): string[] {
  return String(text ?? '')
    .split(/\r?\n/)
    .map((line) => line.replace(/^[\s*\-•\d.)\]}>]+/, '').trim().slice(0, 120))
    .filter(Boolean)
    .slice(0, 100);
}

// ── Friendly days ───────────────────────────────────────────────────────────

const DAY = 86400000;

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** A due day in friendly words, with whether it is late. Never the raw date. */
export function friendlyDue(due: string | undefined, now: Date = new Date()): { words: string; late: boolean; today: boolean } {
  if (!due || !due.trim()) return { words: '', late: false, today: false };
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(due.trim());
  if (!m) return { words: due.trim(), late: false, today: false };
  const ms = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  if (Number.isNaN(ms)) return { words: due.trim(), late: false, today: false };
  const diff = Math.round((startOfDay(new Date(ms)) - startOfDay(now)) / DAY);
  if (diff < 0) return { words: -diff === 1 ? '1 day late' : `${-diff} days late`, late: true, today: false };
  if (diff === 0) return { words: 'Today', late: false, today: true };
  if (diff === 1) return { words: 'Tomorrow', late: false, today: false };
  const d = new Date(ms);
  const words = d.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' });
  return { words, late: false, today: false };
}

/** True when a due day falls in this week (Monday to Sunday). */
export function isThisWeek(due: string | undefined, now: Date = new Date()): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(due ?? '').trim());
  if (!m) return false;
  const ms = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  if (Number.isNaN(ms)) return false;
  const cur = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const monday = new Date(cur);
  monday.setDate(cur.getDate() - ((cur.getDay() + 6) % 7));
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return ms >= monday.getTime() && ms <= new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate(), 23, 59).getTime();
}

// ── Filter and lanes ────────────────────────────────────────────────────────

export interface BoardFilter {
  search?: string;
  owner?: string;
  label?: string;
  due?: 'late' | 'week' | '' ;
  mine?: string;
}

/** Cards matching the filter bar. Search reads title, owner and labels. */
export function filterCards(cards: BoardCard[], filter: BoardFilter, now: Date = new Date()): BoardCard[] {
  const q = String(filter.search ?? '').trim().toLowerCase();
  const owner = String(filter.owner ?? '').trim().toLowerCase();
  const label = String(filter.label ?? '').trim().toLowerCase();
  const mine = String(filter.mine ?? '').trim().toLowerCase();
  return cards.filter((c) => {
    if (mine && String(c.owner ?? '').toLowerCase() !== mine) return false;
    if (owner && String(c.owner ?? '').toLowerCase() !== owner) return false;
    if (label && !c.labels.some((l) => String(l).toLowerCase() === label)) return false;
    if (filter.due === 'late' && !friendlyDue(c.due, now).late) return false;
    if (filter.due === 'week' && !(friendlyDue(c.due, now).today || isThisWeek(c.due, now))) return false;
    if (!q) return true;
    const hay = `${c.title} ${c.owner ?? ''} ${c.labels.join(' ')}`.toLowerCase();
    return q.split(/\s+/).every((w) => hay.includes(w));
  });
}

export type LaneBy = 'owner' | 'priority' | 'label' | 'project';

/** Lanes across the board by owner, priority, label or project. Empty lanes are left out. */
export function laneOf(card: BoardCard, by: LaneBy | '' | undefined): string {
  if (!by) return '';
  if (by === 'owner') return card.owner?.trim() || 'No owner';
  if (by === 'priority') return card.priority?.trim() || 'No priority';
  if (by === 'project') {
    const folder = card.path.includes('/') ? card.path.slice(0, card.path.lastIndexOf('/')) : '';
    const parts = folder.split('/').filter(Boolean);
    return parts.length > 1 ? parts[1] : parts[0] || 'This board';
  }
  const first = card.labels[0]?.trim();
  return first || 'No label';
}

/** The property a lane drop writes: owner, priority or labels. A project lane moves the file instead. */
export function lanePropKey(by: LaneBy | '' | undefined): 'owner' | 'priority' | 'labels' | null {
  if (by === 'owner' || by === 'priority') return by;
  if (by === 'label') return 'labels';
  return null;
}

/** The value a lane drop writes for its lane: nothing for the "No …" lane, the lane's name otherwise. */
export function laneWriteValue(by: LaneBy | '' | undefined, lane: string): PropValue | null {
  if (!by) return null;
  return lane === 'No owner' || lane === 'No priority' || lane === 'No label' ? null : lane;
}

/** The folder a card dropped on a project lane belongs in: the lane's own part under the board's
 *  folder, or the board's folder itself for the board's own lane. */
export function laneFolder(boardFolderPath: string, lane: string): string {
  const base = String(boardFolderPath ?? '').replace(/\/+$/, '');
  const last = base.split('/').pop() ?? '';
  if (!lane || lane === 'This board' || lane === last) return base;
  return `${base}/${lane}`;
}

/** The column a card's done day is stamped in: the "Done" column, or the last column when work ends
 *  finished there ("Shipped"). `lastKey` is the board's last column key. */
export function isDoneKey(key: string, lastKey: string): boolean {
  if (String(key ?? '').trim().toLowerCase() === 'done') return true;
  return !!lastKey && key === lastKey && isFinished(key);
}

export function groupLanes(cards: BoardCard[], by: LaneBy | '' | undefined): { lane: string; cards: BoardCard[] }[] {
  if (!by) return [{ lane: '', cards }];
  const groups = new Map<string, BoardCard[]>();
  for (const c of cards) {
    const lane = laneOf(c, by);
    if (!groups.has(lane)) groups.set(lane, []);
    groups.get(lane)!.push(c);
  }
  return [...groups.entries()]
    .map(([lane, laneCards]) => ({ lane, cards: laneCards }))
    .sort((a, b) => (a.lane === 'No owner' || a.lane === 'No label' || a.lane === 'No priority' ? 1 : 0) - (b.lane === 'No owner' || b.lane === 'No label' || b.lane === 'No priority' ? 1 : 0) || b.cards.length - a.cards.length || a.lane.localeCompare(b.lane));
}

/** A column's cards counted, and a number property added up where one is chosen. */
export function columnTotal(cards: BoardCard[], prop: string | undefined, values: Record<string, unknown>): { count: number; total: number | null } {
  const count = cards.length;
  if (!prop) return { count, total: null };
  let total = 0;
  let found = false;
  for (const c of cards) {
    const v = values[c.path];
    const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/,/g, ''));
    if (Number.isFinite(n)) {
      total += n;
      found = true;
    }
  }
  return { count, total: found ? Math.round(total * 100) / 100 : null };
}

const MONEY_WORDS = ['cost', 'price', 'amount', 'budget', 'fee', 'revenue', 'expense', 'spend', 'salary', 'payment', 'charge', 'total'];

/** True when a property holds money (shown in A$): its name says cost, price, budget… */
export function isMoneyProp(key: string): boolean {
  return String(key ?? '')
    .toLowerCase()
    .split(/[^a-z]+/)
    .some((w) => MONEY_WORDS.includes(w));
}

/** The number properties the cards really have (numbers, or words that read as numbers), first
 *  spelling kept, at most twenty — what "Total by" may offer. */
export function numberPropKeys(rows: readonly { props: Record<string, unknown> }[]): string[] {
  const seen = new Map<string, string>();
  for (const r of rows) {
    for (const [k, v] of Object.entries(r.props ?? {})) {
      const lower = k.toLowerCase();
      if (seen.has(lower)) continue;
      const vals = Array.isArray(v) ? v : [v];
      const numeric = vals.some((x) => typeof x === 'number' || (typeof x === 'string' && !!x.trim() && Number.isFinite(Number(x.trim().replace(/,/g, '')))));
      if (numeric) seen.set(lower, k);
      if (seen.size >= 20) return [...seen.values()];
    }
  }
  return [...seen.values()];
}

/** Initials for an owner's face: the first letters of the first two words. */
export function ownerInitials(owner: string | undefined): string {
  const parts = String(owner ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '';
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return `${parts[0][0].toUpperCase()}${parts[parts.length - 1][0].toUpperCase()}`;
}

// ── Undo ────────────────────────────────────────────────────────────────────

export interface BoardUndo {
  label: string;
  order?: string[];
  config?: BoardConfig;
  moved?: { path: string; from: string; to: string }[];
}

/** Undo entries stack latest first, at most twenty. */
export function pushUndo(stack: BoardUndo[], entry: BoardUndo): BoardUndo[] {
  return [entry, ...stack].slice(0, 20);
}

/** One card's exact values before a board change, so Undo puts them back whole: its grouping
 *  value, its lane value (with the lane's property), its done day, and — when the note's own
 *  words were touched (ticked tasks) — the words themselves, which restore everything at once. */
export interface BoardUndoCard {
  path: string;
  group: PropValue | null;
  laneKey: string | null;
  lane: PropValue | null;
  done: PropValue | null;
  oldText?: string;
  ticked?: { line: number; text: string }[];
  movedFrom?: string;
  movedTo?: string;
}

/** The board's look before a change: one combined patch restores it in a single write. */
export interface BoardUndoDef {
  groupOrder: string[];
  hiddenGroups: string[];
  collapsedGroups: string[];
  board: BoardConfig | undefined;
}

/** One undoable board change: the view's old look, and every card's exact old values. */
export interface BoardUndoSnapshot {
  label: string;
  groupKey: string;
  def: BoardUndoDef;
  cards: BoardUndoCard[];
}

/**
 * The property writes that restore every touched card's exact old values (status, done day, lane
 * property). Cards whose words were captured (`oldText`) restore wholesale instead, and file moves
 * are undone by moving back — both handled by the caller, never here.
 */
export function undoWrites(snap: BoardUndoSnapshot): { path: string; key: string; value: PropValue | null }[] {
  const out: { path: string; key: string; value: PropValue | null }[] = [];
  const group = snap.groupKey.toLowerCase();
  for (const c of snap.cards) {
    if (c.oldText !== undefined) continue;
    out.push({ path: c.path, key: snap.groupKey, value: c.group });
    if (c.laneKey && c.laneKey.toLowerCase() !== group) out.push({ path: c.path, key: c.laneKey, value: c.lane });
    if (group !== 'done') out.push({ path: c.path, key: 'done', value: c.done });
  }
  return out;
}
