// A proper kanban board (business release): columns in the saved order including
// empty ones, rich cards, quick add, drag and keyboard moves, filters, lanes,
// limits, totals, and board upkeep. Pure rules live in src/shared/board.ts.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { PropValue } from '../../../../../shared/frontmatter';
import {
  addColumn,
  columnTotal,
  dropIndex,
  filterCards,
  groupLanes,
  isDoneKey,
  isMoneyProp,
  laneFolder,
  laneOf,
  lanePropKey,
  laneWriteValue,
  moveCard,
  moveColumn,
  newCardText,
  numberPropKeys,
  orderCards,
  orderColumns,
  overLimit,
  parseQuickAdd,
  pickCards,
  removeColumn,
  renameColumn,
  setColumnColour,
  setColumnLimit,
  undoWrites,
  type BoardCard,
  type BoardConfig,
  type BoardFilter,
  type BoardUndoSnapshot,
  type LaneBy,
} from '../../../../../shared/board';
import { columnLabel, groupBoard, isField, movedValue, valueOf, valueText, type BoardGroup, type ViewDef, type ViewRow } from '../../../../../shared/views';
import { findAllTasks } from '../../../../../shared/tasks';
import { readCover } from '../../../../../shared/note-page';
import { fitTypedName } from '../../../../../shared/paths';
import { isFinished as isFinishedStatus } from '../../../../../shared/finished';
import { Icon } from '../../../components/Icon';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { prompt } from '../../../components/Dialogs';
import { pick } from '../../../components/Pickers';
import * as A from '../../../state/actions';
import { docs } from '../../../state/docs';
import { loadFiles, showError, toast, useApp } from '../../../state/store';
import { exportViewCsv } from '../../../state/savedViews';
import { peek } from '../../../state/peek';
import { todayData } from '../../../lib/todayData';
import { fileUrl, resolveFile } from '../../../lib/resolve';
import { BOARD_FOCUS_KEY } from '../../../state/bizBoards';
import { FIRST, isNoteDrag, readDragged, DRAG_MIME, type WriteProp } from '../common';
import { CardButton, type CardCover } from './CardButton';

interface Props {
  def: ViewDef;
  viewPath: string;
  folder: string;
  rows: ViewRow[];
  canEdit: boolean;
  change(patch: Partial<ViewDef>): void;
  write: WriteProp;
  newNote(values: Record<string, PropValue>): void;
}

const CARD_CHOICES = ['owner', 'due', 'priority', 'labels', 'tasks', 'comments', 'cover'] as const;
const DEFAULT_FIELDS = [...CARD_CHOICES];
const CHOICE_WORDS: Record<string, string> = { owner: 'Owner', due: 'Due', priority: 'Priority', labels: 'Labels', tasks: 'Tasks', comments: 'Comments', cover: 'Cover' };
const MONEY_FMT = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 2 });
const NUM_FMT = new Intl.NumberFormat('en-AU', { maximumFractionDigits: 2 });

function rowToCard(row: ViewRow, coverKey: string): BoardCard {
  const owner = valueText(valueOf(row, 'owner'));
  const due = valueText(valueOf(row, 'due'));
  const priority = valueText(valueOf(row, 'priority'));
  const rawLabels = valueOf(row, 'labels');
  const labels = Array.isArray(rawLabels) ? rawLabels.map((l) => valueText(l)).filter(Boolean) : rawLabels ? [valueText(rawLabels)] : [];
  const cover = valueText(valueOf(row, coverKey));
  return { path: row.path, title: row.title, status: valueText(valueOf(row, 'status')), owner: owner || undefined, due: due || undefined, priority: priority || undefined, labels, cover: cover || undefined };
}

const todayIso = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const asProp = (v: unknown): PropValue | null => (v === undefined ? null : (v as PropValue | null));

export function BizBoard({ def, viewPath, folder, rows, canEdit, change, write, newNote }: Props) {
  const prop = def.groupBy || 'status';
  const readOnly = !canEdit || isField(prop);
  const board = def.board;
  const lanesBy = (board?.lanesBy as LaneBy | undefined) ?? '';
  const laneKey = lanePropKey(lanesBy);
  const fields = board?.cardFields ?? DEFAULT_FIELDS;
  const totalProp = board?.totalProp ?? '';
  const doneTickOn = board?.doneTick === true;
  const coverKey = def.cover ?? 'cover';

  const [filter, setFilter] = useState<BoardFilter>({});
  const [me, setMe] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [drop, setDrop] = useState<{ col: string; lane: string | null; path: string | null; after: boolean } | null>(null);
  const [quick, setQuick] = useState<Record<string, string>>({});
  const [undo, setUndo] = useState<BoardUndoSnapshot[]>([]);
  const [progress, setProgress] = useState<Map<string, { done: number; total: number }>>(new Map());
  const [openTasks, setOpenTasks] = useState<Map<string, { line: number; text: string }[]>>(new Map());
  const [commentCounts, setCommentCounts] = useState<Record<string, number>>({});
  const [shownCounts, setShownCounts] = useState<Record<string, number>>({});
  const [foldedLanes, setFoldedLanes] = useState<string[]>([]);
  const [focusQuick, setFocusQuick] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<string | null>(null);
  const revision = useApp((s) => s.revision);

  // Who "me" is: the same name the Tasks page uses (its Just mine reads it too).
  useEffect(() => {
    let alive = true;
    void todayData().then(
      (d) => alive && setMe(d.me),
      () => undefined,
    );
    return () => void (alive = false);
  }, []);

  // A new board opens with its first column's add box focused.
  useEffect(() => {
    try {
      if (sessionStorage.getItem(BOARD_FOCUS_KEY) === viewPath) {
        sessionStorage.removeItem(BOARD_FOCUS_KEY);
        setFocusQuick(true);
      }
    } catch {
      // Focusing the add box is a convenience.
    }
  }, [viewPath]);
  useEffect(() => {
    if (!focusQuick) return;
    const el = scrollRef.current?.querySelector('input[data-quick-first="true"]') as HTMLElement | null;
    if (el) {
      el.focus({ preventScroll: true });
      setFocusQuick(false);
    }
  });

  // Every card's task progress, from the tasks the app already indexed (the Tasks view's own
  // reading, grouped by note) — never only the notes already open.
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const v = await window.nv.tasks.view();
        if (!alive) return;
        const prog = new Map<string, { done: number; total: number }>();
        const open = new Map<string, { line: number; text: string }[]>();
        for (const t of v.tasks) {
          let e = prog.get(t.path);
          if (!e) prog.set(t.path, (e = { done: 0, total: 0 }));
          e.total += 1;
          if (t.done) e.done += 1;
          else {
            let l = open.get(t.path);
            if (!l) open.set(t.path, (l = []));
            l.push({ line: t.line, text: t.text });
          }
        }
        setProgress(prog);
        setOpenTasks(open);
      } catch {
        // The bridge missed: fall back to the notes already open, parsed the same way.
        if (!alive) return;
        const prog = new Map<string, { done: number; total: number }>();
        const open = new Map<string, { line: number; text: string }[]>();
        for (const r of rows) {
          const text = docs.text(r.path);
          if (typeof text !== 'string') continue;
          const found = findAllTasks(text);
          if (!found.length) continue;
          prog.set(r.path, { done: found.filter((t) => t.done).length, total: found.length });
          const stillOpen = found.filter((t) => !t.done).map((t) => ({ line: 0, text: t.text }));
          if (stillOpen.length) open.set(r.path, stillOpen);
        }
        setProgress(prog);
        setOpenTasks(open);
      }
    })();
    return () => void (alive = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision]);

  const cards = useMemo(() => rows.map((r) => rowToCard(r, coverKey)), [rows, coverKey]);
  const byPath = useMemo(() => new Map(rows.map((r) => [r.path, r])), [rows]);
  const mine = filter.mine ? (me ?? undefined) : undefined;
  const shown = useMemo(() => filterCards(cards, { ...filter, mine }), [cards, filter, me]);
  const shownSet = useMemo(() => new Set(shown.map((c) => c.path)), [shown]);
  const groups = useMemo(() => {
    const fakeRows = shown.map((c) => byPath.get(c.path)!).filter(Boolean);
    return groupBoard(fakeRows, { ...def, groupBy: prop });
  }, [shown, byPath, def, prop]);

  const orderedKeys = useMemo(() => orderColumns(groups.map((g) => g.label), def.groupOrder), [groups, def.groupOrder]);
  const orderedCols = useMemo<BoardGroup[]>(() => {
    const found = new Map(groups.map((g) => [g.key, g]));
    return orderedKeys.map(
      (label) =>
        found.get(label.toLowerCase()) ?? {
          key: label.toLowerCase(),
          label,
          value: label,
          rows: [],
          hidden: def.hiddenGroups.includes(label.toLowerCase()),
          collapsed: def.collapsedGroups.includes(label.toLowerCase()),
        },
    );
  }, [groups, orderedKeys, def.hiddenGroups, def.collapsedGroups]);

  const visible = useMemo(() => orderedCols.filter((g) => !g.hidden && (g.rows.length > 0 || (!!g.value && !/^no /i.test(g.label)))), [orderedCols]);
  const hiddenCols = useMemo(() => orderedCols.filter((g) => g.hidden), [orderedCols]);
  const lastKey = visible.length ? visible[visible.length - 1].key : '';

  const lanes = useMemo(() => (lanesBy ? groupLanes(shown, lanesBy) : []), [shown, lanesBy]);
  const laneSets = useMemo(() => new Map(lanes.map((l) => [l.lane, new Set(l.cards.map((c) => c.path))])), [lanes]);

  const owners = useMemo(() => [...new Set(cards.map((c) => c.owner).filter(Boolean) as string[])].sort(), [cards]);
  const labels = useMemo(() => [...new Set(cards.flatMap((c) => c.labels))].sort(), [cards]);
  const numberProps = useMemo(() => numberPropKeys(rows), [rows]);

  // Comment counts for every card on show, fetched quietly behind the list.
  const shownKey = useMemo(() => shown.map((c) => c.path).join('\n'), [shown]);
  useEffect(() => {
    const paths = [...new Set(shownKey.split('\n').filter(Boolean))].filter((p) => commentCounts[p] === undefined);
    if (!paths.length) return;
    let alive = true;
    void (async () => {
      for (const p of paths) {
        try {
          const data = await window.nv.comments.read(p);
          if (!alive) return;
          const n = data?.threads?.length ?? 0;
          setCommentCounts((m) => (m[p] === n ? m : { ...m, [p]: n }));
        } catch {
          if (alive) setCommentCounts((m) => ({ ...m, [p]: 0 }));
        }
      }
    })();
    return () => void (alive = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownKey]);

  // ── Undo: one stack, exact old values, one combined patch back ─────────────

  const snapDef = (): BoardUndoSnapshot['def'] => ({
    groupOrder: [...def.groupOrder],
    hiddenGroups: [...def.hiddenGroups],
    collapsedGroups: [...def.collapsedGroups],
    board: def.board ? structuredClone({ ...boardBase(), ...def.board }) : undefined,
  });

  /** A view change remembered, with the cards it touches: Undo restores both. */
  const commit = (label: string, patch: Partial<ViewDef>, touched: BoardUndoSnapshot['cards'] = []): BoardUndoSnapshot => {
    const entry: BoardUndoSnapshot = { label, groupKey: prop, def: snapDef(), cards: touched };
    setUndo((u) => [...u, entry].slice(-20));
    change(patch);
    return entry;
  };

  const applyUndo = async (entry: BoardUndoSnapshot): Promise<void> => {
    for (const c of entry.cards) {
      if (c.movedFrom && c.movedTo && c.movedTo !== c.movedFrom) {
        try {
          await window.nv.files.move(c.movedTo, c.movedFrom, false);
        } catch (e) {
          showError(e);
        }
      }
    }
    if (entry.cards.some((c) => c.movedFrom && c.movedTo)) await loadFiles();
    for (const c of entry.cards) {
      if (c.oldText !== undefined) {
        try {
          await docs.writeThrough(c.path, c.oldText, 'board-undo', { quietSync: true });
        } catch (e) {
          showError(e);
        }
      }
    }
    for (const c of entry.cards) {
      if (c.oldText === undefined && c.ticked?.length) {
        for (const t of c.ticked) {
          try {
            await window.nv.tasks.tick(c.path, t.line, t.text, false);
          } catch (e) {
            showError(e);
          }
        }
      }
    }
    for (const w of undoWrites(entry)) write(w.path, w.key, w.value);
    change({ groupOrder: [...entry.def.groupOrder], hiddenGroups: [...entry.def.hiddenGroups], collapsedGroups: [...entry.def.collapsedGroups], board: entry.def.board });
    setUndo((u) => u.filter((e) => e !== entry));
    toast(`Undid: ${entry.label}.`);
  };

  const undoLast = (): void => {
    const last = undo[undo.length - 1];
    if (!last) {
      toast('Nothing to undo.');
      return;
    }
    void applyUndo(last);
  };

  // ── Moving cards ────────────────────────────────────────────────────────────

  const colKeyOf = (path: string): string | null => {
    for (const g of orderedCols) if (g.rows.some((r) => r.path === path)) return g.key;
    return null;
  };

  const cardsByPath = useMemo(() => new Map(cards.map((c) => [c.path, c])), [cards]);

  /** The drawn order of one column (or one lane's cell of it): the saved order first. */
  const colCards = (col: BoardGroup, laneName: string | null): string[] => {
    let cell = col.rows;
    if (laneName !== null) {
      const set = laneSets.get(laneName);
      cell = set ? cell.filter((r) => set.has(r.path)) : [];
    }
    const saved = def.board?.order?.[col.key];
    return orderCards(cell.map((r) => rowToCard(r, coverKey)), saved)
      .filter((c) => shownSet.has(c.path))
      .map((c) => c.path);
  };

  const flatDrawn = useMemo(() => {
    const out: string[] = [];
    if (lanesBy) {
      for (const l of lanes) for (const col of visible) out.push(...colCards(col, l.lane));
    } else {
      for (const col of visible) out.push(...colCards(col, null));
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lanes, visible, laneSets, shownSet, def.board, coverKey, rows]);

  const boardBase = (): BoardConfig => ({ colors: {}, limits: {}, order: {}, ...def.board });

  const moveCards = async (paths: string[], to: BoardGroup, opts: { at?: number; laneName?: string | null } = {}): Promise<void> => {
    if (readOnly) return;
    const targets = paths.filter((p) => byPath.has(p));
    if (!targets.length) return;
    const oldOrder = def.board?.order ?? {};
    const groupVals = new Map<string, PropValue | null>();
    const laneVals = new Map<string, PropValue | null>();
    const laneChanged = new Map<string, boolean>();
    const doneVals = new Map<string, PropValue | null>();
    const snaps: BoardUndoSnapshot['cards'] = [];
    let groupChange = false;
    let laneChange = false;
    let doneChange = false;
    for (const p of targets) {
      const row = byPath.get(p)!;
      const card = cardsByPath.get(p);
      const fromKey = colKeyOf(p) ?? '';
      const fromLane = lanesBy && card ? laneOf(card, lanesBy) : '';
      const wantLane = opts.laneName === undefined ? fromLane : (opts.laneName ?? '');
      snaps.push({ path: p, group: asProp(valueOf(row, prop)), laneKey, lane: laneKey ? asProp(valueOf(row, laneKey)) : null, done: asProp(valueOf(row, 'done')) });
      const gv = movedValue(valueOf(row, prop), fromKey, to.value ?? to.label);
      groupVals.set(p, gv);
      if (fromKey !== to.key) groupChange = true;
      if (laneKey) {
        const lv = laneKey === 'labels' ? movedValue(valueOf(row, laneKey), fromLane.toLowerCase(), laneWriteValue(lanesBy, wantLane)) : laneWriteValue(lanesBy, wantLane);
        laneVals.set(p, lv);
        if (wantLane !== fromLane) laneChanged.set(p, true);
      }
      if (lanesBy === 'project' && wantLane !== fromLane) {
        const targetFolder = laneFolder(folder, wantLane);
        const base = p.split('/').pop() ?? 'card.md';
        if (`${targetFolder}/${base}` !== p) {
          const snap = snaps[snaps.length - 1];
          snap.movedFrom = p;
          snap.movedTo = `${targetFolder}/${base}`;
          laneChanged.set(p, true);
        }
      }
      if (laneChanged.get(p)) laneChange = true;
      const entering = isDoneKey(to.key, lastKey);
      const leaving = isDoneKey(fromKey, lastKey) && !entering && !isFinishedStatus(to.label);
      const hadDone = valueText(valueOf(row, 'done'));
      if (entering && !hadDone) {
        doneVals.set(p, todayIso());
        doneChange = true;
      } else if (leaving && hadDone) {
        doneVals.set(p, null);
        doneChange = true;
      }
    }
    const nextOrder = moveCard(oldOrder, colKeyOf(targets[0]) ?? to.key, to.key, targets, opts.at);
    const orderEqual = JSON.stringify(nextOrder) === JSON.stringify(oldOrder);
    // Ticking the note's task boxes when a card lands done: only while the board says so.
    let tickedAny = false;
    if (isDoneKey(to.key, lastKey) && doneTickOn) {
      for (const p of targets) {
        const open = openTasks.get(p);
        if (!open?.length) continue;
        const oldText = await docs.readThrough(p).catch((e) => {
          showError(e);
          return null;
        });
        if (oldText === null) continue;
        const snap = snaps.find((s) => s.path === p)!;
        snap.oldText = oldText;
        snap.ticked = open.map((o) => ({ ...o }));
        tickedAny = true;
      }
      for (const snap of snaps) {
        if (!snap.ticked?.length) continue;
        for (const t of snap.ticked) {
          try {
            await window.nv.tasks.tick(snap.path, t.line, t.text, true);
          } catch {
            // One box that will not tick stops no other.
          }
        }
      }
    }
    if (!groupChange && !laneChange && !doneChange && orderEqual && !tickedAny) return;
    for (const p of targets) {
      if (groupChange) write(p, prop, groupVals.get(p) ?? null);
      if (laneChanged.get(p) && laneKey) write(p, laneKey, laneVals.get(p) ?? null);
      if (doneVals.has(p)) write(p, 'done', doneVals.get(p) ?? null);
    }
    for (const snap of snaps) {
      if (snap.movedFrom && snap.movedTo && snap.movedTo !== snap.movedFrom) {
        try {
          await window.nv.files.move(snap.movedFrom, snap.movedTo, false);
        } catch (e) {
          showError(e);
        }
      }
    }
    if (snaps.some((s) => s.movedFrom && s.movedTo)) await loadFiles();
    const entry = commit(targets.length === 1 ? `Move to ${to.label}` : `Move ${targets.length} cards to ${to.label}`, { board: { ...boardBase(), order: nextOrder } }, snaps);
    setSelected([]);
    toast(targets.length === 1 ? `Moved to ${to.label}.` : `${targets.length} cards moved to ${to.label}.`, { label: 'Undo', run: () => void applyUndo(entry) });
  };

  // ── Columns: add, rename, move, remove, colour, limit, fold, hide ──────────

  const baseOrder = (): string[] => (def.groupOrder.length ? def.groupOrder : orderedKeys);

  const toggle = (list: 'hiddenGroups' | 'collapsedGroups', key: string, on: boolean): void => {
    const hiding = list === 'hiddenGroups';
    commit(on ? (hiding ? 'Hide a column' : 'Fold a column') : hiding ? 'Show a column' : 'Unfold a column', {
      [list]: on ? [...new Set([...def[list], key])] : def[list].filter((k) => k !== key),
    } as Partial<ViewDef>);
  };

  const onAddColumn = async (): Promise<void> => {
    const name = await prompt('New column', { value: '', placeholder: 'For example: Review', ok: 'Add the column' });
    if (!name?.trim()) return;
    try {
      commit('Add a column', { groupOrder: addColumn(baseOrder(), name.trim()) });
    } catch (e) {
      showError(e);
    }
  };

  const onRenameColumn = async (label: string): Promise<void> => {
    const name = await prompt(`Rename “${label}”`, { value: label, ok: 'Rename' });
    if (!name?.trim() || name.trim() === label) return;
    try {
      const next = renameColumn(baseOrder(), label, name.trim());
      const snaps: BoardUndoSnapshot['cards'] = rows
        .filter((r) => valueText(valueOf(r, prop)).toLowerCase() === label.toLowerCase())
        .map((r) => ({ path: r.path, group: asProp(valueOf(r, prop)), laneKey, lane: laneKey ? asProp(valueOf(r, laneKey)) : null, done: asProp(valueOf(r, 'done')) }));
      for (const s of snaps) write(s.path, prop, name.trim());
      commit('Rename a column', { groupOrder: next }, snaps);
    } catch (e) {
      showError(e);
    }
  };

  const onRemoveColumn = async (label: string, count: number): Promise<void> => {
    const keys = orderedKeys.filter((o) => o.toLowerCase() !== label.toLowerCase());
    const where = count
      ? await pick({
          placeholder: `Where should the ${count} ${count === 1 ? 'card' : 'cards'} in “${label}” go?`,
          items: (q) => keys.filter((k) => k.toLowerCase().includes(q.trim().toLowerCase())).map((k) => ({ id: k, label: k })),
          footer: '↑↓ to move · Enter to choose · Esc to cancel',
        })
      : null;
    if (count && !where) return;
    const { order } = removeColumn(baseOrder(), label, where ?? undefined);
    const snaps: BoardUndoSnapshot['cards'] = [];
    if (count && where) {
      const to = orderedCols.find((g) => g.label === where);
      for (const r of rows) {
        if (valueText(valueOf(r, prop)).toLowerCase() === label.toLowerCase()) {
          snaps.push({ path: r.path, group: asProp(valueOf(r, prop)), laneKey, lane: laneKey ? asProp(valueOf(r, laneKey)) : null, done: asProp(valueOf(r, 'done')) });
          write(r.path, prop, to ? (to.value ?? to.label) : where);
        }
      }
    }
    commit('Remove a column', { groupOrder: order, hiddenGroups: def.hiddenGroups.filter((k) => k !== label.toLowerCase()), collapsedGroups: def.collapsedGroups.filter((k) => k !== label.toLowerCase()) }, snaps);
  };

  const COLOUR_WORDS: Record<string, string> = { coral: 'Coral', amber: 'Amber', leaf: 'Leaf', sky: 'Sky', grape: 'Grape', stone: 'Stone' };
  const pickColour = async (label: string, current: string): Promise<void> => {
    const id = await pick({
      placeholder: `Colour for “${label}”`,
      items: () => [...(current ? [{ id: '', label: 'No colour' }] : []), ...(['coral', 'amber', 'leaf', 'sky', 'grape', 'stone'] as const).filter((c) => c !== current).map((c) => ({ id: c, label: COLOUR_WORDS[c] }))],
      footer: '↑↓ to move · Enter to choose · Esc to cancel',
    });
    if (id === undefined || id === null) return;
    commit('Colour a column', { board: { ...boardBase(), colors: setColumnColour(boardBase().colors ?? {}, label, id || null) } });
  };

  const pickLimit = async (label: string, current?: number): Promise<void> => {
    const raw = await prompt(`Cards allowed in “${label}”`, { value: current ? String(current) : '', placeholder: 'For example: 5', ok: 'Set the limit' });
    if (raw === null || raw === undefined) return;
    const n = raw.trim() ? Number(raw.trim()) : null;
    if (raw.trim() && (!Number.isFinite(n) || (n as number) < 1)) {
      showError(new Error('A limit is a whole number of 1 or more, or empty for none.'));
      return;
    }
    commit('Limit a column', { board: { ...boardBase(), limits: setColumnLimit(boardBase().limits ?? {}, label, n) } });
  };

  const columnMenu = (label: string, key: string, count: number, el: HTMLElement): void => {
    const colour = board?.colors?.[key] ?? '';
    const limit = board?.limits?.[key];
    const items: MenuItem[] = [
      { label: def.collapsedGroups.includes(key) ? 'Unfold the column' : 'Fold the column', icon: 'collapse', run: () => toggle('collapsedGroups', key, !def.collapsedGroups.includes(key)) },
      { label: 'Hide the column', icon: 'eye', run: () => toggle('hiddenGroups', key, true) },
      { separator: true } as const,
      { label: 'Move left', icon: 'back', run: () => commit('Move a column', { groupOrder: moveColumn(baseOrder(), label, -1) }) },
      { label: 'Move right', icon: 'forward', run: () => commit('Move a column', { groupOrder: moveColumn(baseOrder(), label, 1) }) },
      { separator: true } as const,
      { label: 'Rename the column', icon: 'edit', run: () => void onRenameColumn(label) },
      { label: colour ? `Colour: ${colour} (take off)` : 'Set a colour', icon: 'palette', run: () => void pickColour(label, colour) },
      { label: limit ? `Limit: ${limit} (take off)` : 'Set a limit', icon: 'task', run: () => void pickLimit(label, limit) },
      { separator: true } as const,
      { label: `New card in ${label}`, icon: 'filePlus', disabled: readOnly, run: () => newNote({ [prop]: label }) },
      { label: 'Remove the column…', icon: 'trash', danger: true, disabled: readOnly, run: () => void onRemoveColumn(label, count) },
    ];
    openMenu(el, items);
  };

  // ── Quick add ─────────────────────────────────────────────────────────────

  const submitQuick = async (labelText: string, laneName: string | null, titles: string[]): Promise<void> => {
    if (!titles.length || readOnly) return;
    const col = orderedCols.find((g) => g.label === labelText);
    try {
      const created: string[] = [];
      for (const raw of titles) {
        const title = raw.replace(/\s+/g, ' ').trim() || 'Untitled card';
        const fit = fitTypedName(title);
        const extra: Record<string, PropValue | null> = {};
        if (laneKey && laneName) {
          const v = laneWriteValue(lanesBy, laneName);
          if (v !== null) extra[laneKey] = laneKey === 'labels' ? [v] : v;
        }
        const targetFolder = lanesBy === 'project' && laneName ? laneFolder(folder, laneName) : folder;
        const made = await window.nv.files.create(targetFolder, fit.name || 'Untitled card', '.md', newCardText(title, col && col.value !== null ? String(col.value) : '', extra, prop));
        created.push(made);
      }
      await loadFiles();
      setQuick((q) => {
        const next = { ...q };
        delete next[`${laneName ?? ''}\n${labelText}`];
        return next;
      });
      toast(
        created.length === 1 ? `Added card to ${labelText}.` : `${created.length} cards added to ${labelText}.`,
        {
          label: 'Undo',
          run: () =>
            void (async () => {
              try {
                for (const p of created) await window.nv.files.trash(p);
                await loadFiles();
                toast(created.length === 1 ? 'Card removed.' : `${created.length} cards removed.`);
              } catch (err) {
                showError(err);
              }
            })(),
        },
      );
    } catch (e) {
      showError(e);
    }
  };

  const quickBox = (labelText: string, laneName: string | null, first: boolean) => {
    const key = `${laneName ?? ''}\n${labelText}`;
    return (
      <div className="biz-quick">
        <input
          aria-label={laneName ? `Add a card in ${labelText}, ${laneName}` : `Add a card in ${labelText}`}
          placeholder="Add a card"
          data-quick-first={first && focusQuick ? 'true' : undefined}
          value={quick[key] ?? ''}
          onChange={(e) => setQuick((q) => ({ ...q, [key]: e.target.value }))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void submitQuick(labelText, laneName, parseQuickAdd(quick[key] ?? ''));
            }
          }}
          onPaste={(e) => {
            const text = e.clipboardData.getData('text/plain');
            if (text && text.includes('\n')) {
              e.preventDefault();
              void submitQuick(labelText, laneName, parseQuickAdd(text));
            }
          }}
        />
      </div>
    );
  };

  // ── Cards: open, pick, menu, keys ──────────────────────────────────────────

  const openCard = (path: string): void => {
    peek({ path }, { where: 'right' });
  };

  const moveToBoard = async (paths: string[]): Promise<void> => {
    const { pickBoard, moveCardsToBoard } = await import('../../../state/bizBoards');
    const picked = await pickBoard(folder);
    if (!picked) return;
    await moveCardsToBoard(paths, picked.folder);
    setSelected([]);
    const order: Record<string, string[]> = Object.fromEntries(Object.entries(boardBase().order ?? {}).map(([k, v]) => [k, [...v]]));
    let touched = false;
    for (const list of Object.values(order)) {
      for (let i = list.length - 1; i >= 0; i--) {
        if (paths.includes(list[i])) {
          list.splice(i, 1);
          touched = true;
        }
      }
    }
    // No Undo entry: the files moved, so restoring the order alone would mislead.
    if (touched) change({ board: { ...boardBase(), order } });
  };

  const pickRange = (path: string): void => {
    const anchor = anchorRef.current && flatDrawn.includes(anchorRef.current) ? anchorRef.current : path;
    const [a, b] = [flatDrawn.indexOf(anchor), flatDrawn.indexOf(path)].sort((x, y) => x - y);
    setSelected((s) => pickCards(s, path, { range: a < 0 || b < 0 ? [path] : flatDrawn.slice(a, b + 1) }));
    anchorRef.current = path;
  };

  const cardKeys = (path: string, colKey: string, laneName: string | null, list: string[]) => (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      const at = visible.findIndex((g) => g.key === colKey);
      const next = visible[at + (e.key === 'ArrowLeft' ? -1 : 1)];
      if (next && !readOnly) void moveCards([path], next, {});
      return;
    }
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      const at = list.indexOf(path);
      const want = at + (e.key === 'ArrowUp' ? -1 : 1);
      if (at < 0 || want < 0 || want >= list.length || readOnly) return;
      const col = orderedCols.find((g) => g.key === colKey);
      if (col) void moveCards([path], col, { at: want, laneName: laneName ?? undefined });
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === ' ') {
      e.preventDefault();
      setSelected((s) => pickCards(s, path, { toggle: true }));
      anchorRef.current = path;
    }
  };

  const cardCover = (card: BoardCard): CardCover => {
    if (!fields.includes('cover') || !card.cover) return null;
    const cover = readCover(card.cover);
    if (!cover) return null;
    if (cover.kind === 'picture') {
      const rel = resolveFile(cover.path, card.path) ?? cover.path;
      return { kind: 'picture', src: fileUrl(rel) };
    }
    return { kind: 'colour', colour: cover.colour };
  };

  const renderCard = (path: string, colKey: string, laneName: string | null, list: string[]) => {
    const card = cardsByPath.get(path);
    if (!card) return null;
    const dropLine = drop && drop.col === colKey && drop.lane === laneName && drop.path === path ? (drop.after ? 'after' : 'before') : null;
    const picked = selected.includes(path);
    const groupPaths = picked && selected.length > 1 ? [...selected] : [path];
    return (
      <CardButton
        key={path}
        card={card}
        fields={fields}
        cover={cardCover(card)}
        progress={fields.includes('tasks') ? (progress.get(path) ?? null) : null}
        commentCount={fields.includes('comments') ? commentCounts[path] : undefined}
        selected={picked}
        draggable={!readOnly}
        dropLine={dropLine}
        columns={orderedCols.filter((g) => !g.hidden)}
        colKey={colKey}
        onOpen={() => {
        anchorRef.current = path;
        openCard(path);
      }}
        onOpenTab={() => A.openPath(path, { where: 'tab' })}
        onTogglePick={() => {
          setSelected((s) => pickCards(s, path, { toggle: true }));
          anchorRef.current = path;
        }}
        onRangePick={() => pickRange(path)}
        onKeys={cardKeys(path, colKey, laneName, list)}
        onMoveTo={(to) => void moveCards(groupPaths, to, { laneName: laneName ?? undefined })}
        onMoveBoard={() => void moveToBoard(groupPaths)}
        onRemove={() => {
          if (readOnly) return;
          anchorRef.current = null;
          setSelected((s) => s.filter((p) => p !== path));
          void A.trashPath(path);
        }}
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG_MIME, JSON.stringify({ path, from: colKey }));
          e.dataTransfer.setData('text/plain', card.title);
          e.dataTransfer.effectAllowed = 'move';
          e.currentTarget.classList.add('is-dragging');
        }}
        onDragEnd={(e) => {
          setDrop(null);
          e.currentTarget.classList.remove('is-dragging');
        }}
        onDragOverCard={(e) => {
          if (readOnly || !isNoteDrag(e)) return;
          e.preventDefault();
          e.stopPropagation();
          const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
          const after = e.clientY > rect.top + rect.height / 2;
          setDrop((d) => (d && d.col === colKey && d.lane === laneName && d.path === path && d.after === after ? d : { col: colKey, lane: laneName, path, after }));
          edgeScroll(e);
        }}
        onDropCard={(e) => {
          e.preventDefault();
          e.stopPropagation();
          const d = readDragged(e);
          setDrop(null);
          if (!d || readOnly) return;
          const moving = selected.includes(d.path) && selected.length > 1 ? [...selected] : [d.path];
          const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
          const after = e.clientY > rect.top + rect.height / 2;
          const at = dropIndex(list, moving, path, after);
          const col = orderedCols.find((g) => g.key === colKey);
          if (!col) return;
          setSelected([]);
          void moveCards(moving, col, { at, laneName: laneName ?? undefined });
        }}
      />
    );
  };

  // ── Drag and drop across columns ────────────────────────────────────────────

  const edgeScroll = (e: React.DragEvent): void => {
    const el = scrollRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (e.clientX < r.left + 56) el.scrollLeft -= 16;
    else if (e.clientX > r.right - 56) el.scrollLeft += 16;
    if (e.clientY < r.top + 56) el.scrollTop -= 16;
    else if (e.clientY > r.bottom - 56) el.scrollTop += 16;
  };

  const onColumnDragOver = (colKey: string, laneName: string | null) => (e: React.DragEvent) => {
    if (readOnly || !isNoteDrag(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDrop((d) => (d && d.col === colKey && d.lane === laneName && d.path === null ? d : { col: colKey, lane: laneName, path: null, after: false }));
    edgeScroll(e);
  };

  const onColumnDragLeave = (colKey: string) => (e: React.DragEvent) => {
    if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setDrop((d) => (d && d.col === colKey && d.path === null ? null : d));
  };

  const onColumnDrop = (col: BoardGroup, laneName: string | null) => (e: React.DragEvent) => {
    const d = readDragged(e);
    setDrop(null);
    if (!d || readOnly) return;
    e.preventDefault();
    const moving = selected.includes(d.path) && selected.length > 1 ? [...selected] : [d.path];
    setSelected([]);
    void moveCards(moving, col, { laneName: laneName ?? undefined });
  };

  const onLaneHeaderDrop = (laneName: string) => (e: React.DragEvent) => {
    const d = readDragged(e);
    setDrop(null);
    if (!d || readOnly) return;
    e.preventDefault();
    const moving = selected.includes(d.path) && selected.length > 1 ? [...selected] : [d.path];
    // Lane changes keep each card's own column: grouped, one move each.
    const byCol = new Map<string, string[]>();
    for (const p of moving) {
      const from = colKeyOf(p);
      if (!from) continue;
      const list = byCol.get(from) ?? [];
      list.push(p);
      byCol.set(from, list);
    }
    setSelected([]);
    void (async () => {
      for (const [fromKey, group] of byCol) {
        const col = orderedCols.find((g) => g.key === fromKey);
        if (col) await moveCards(group, col, { laneName });
      }
    })();
  };

  // ── The board's own menu ────────────────────────────────────────────────────

  const boardMenu = (el: HTMLElement): void => {
    const items: MenuItem[] = [
      { heading: 'Cards show' },
      ...CARD_CHOICES.filter((c) => c !== 'cover' || def.cover).map(
        (c): MenuItem => ({
          label: CHOICE_WORDS[c],
          checked: fields.includes(c),
          run: () => {
            const next = fields.includes(c) ? fields.filter((x) => x !== c) : [...fields, c];
            commit(`Cards show ${CHOICE_WORDS[c].toLowerCase()}`, { board: { ...boardBase(), cardFields: next } });
          },
        }),
      ),
      { separator: true } as const,
      { heading: 'Total by' },
      { label: 'Nothing', checked: !totalProp, run: () => commit('Total by nothing', { board: { ...boardBase(), totalProp: undefined } }) },
      ...numberProps.map(
        (k): MenuItem => ({
          label: columnLabel(def, k),
          checked: totalProp === k,
          run: () => commit(`Total by ${columnLabel(def, k).toLowerCase()}`, { board: { ...boardBase(), totalProp: k } }),
        }),
      ),
      { separator: true } as const,
      {
        label: 'Tick a card’s tasks when it is done',
        checked: doneTickOn,
        run: () => commit(doneTickOn ? 'Leave tasks alone when a card is done' : 'Tick tasks when a card is done', { board: { ...boardBase(), doneTick: !doneTickOn } }),
      },
      { label: 'Add a column', icon: 'plus', disabled: readOnly, run: () => void onAddColumn() },
      { label: 'Export as a spreadsheet', icon: 'download', run: () => void exportViewCsv(A.titleOf(viewPath), def, rows) },
      { label: 'Undo', icon: 'undo', disabled: !undo.length, run: () => undoLast() },
      { separator: true } as const,
      { label: 'Duplicate the board', icon: 'copy', run: () => void import('../../../state/bizBoards').then((m) => m.duplicateBoard(viewPath, folder)) },
      { label: 'Archive the board', icon: 'trash', danger: true, run: () => void import('../../../state/bizBoards').then((m) => m.archiveBoard(viewPath, folder)) },
    ];
    if (hiddenCols.length) {
      items.push({ separator: true } as const, { heading: 'Hidden columns' });
      for (const g of hiddenCols) items.push({ label: `Show ${g.label}`, icon: 'eye', run: () => toggle('hiddenGroups', g.key, false) });
    }
    openMenu(el, items);
  };

  // ── Render ────────────────────────────────────────────────────────────────

  const renderColumnCells = (col: BoardGroup, laneName: string | null, firstQuick: boolean) => {
    const list = colCards(col, laneName);
    const limit = shownCounts[col.key] ?? FIRST.column;
    const laneSet = laneName !== null ? laneSets.get(laneName) : undefined;
    const cellRows = laneSet ? col.rows.filter((r) => laneSet.has(r.path)) : col.rows;
    const total =
      totalProp && cellRows.length
        ? columnTotal(cellRows.map((r) => rowToCard(r, coverKey)), totalProp, Object.fromEntries(rows.map((r) => [r.path, valueOf(r, totalProp)])))
        : null;
    const limitOn = overLimit(cellRows.length, col.label, board?.limits ?? {});
    const colour = board?.colors?.[col.key];
    const folded = def.collapsedGroups.includes(col.key);
    const isOver = drop?.col === col.key && drop.lane === laneName && drop.path === null;
    if (folded) {
      return (
        <button key={col.key} type="button" className="biz-folded" aria-expanded={false} title={`Unfold ${col.label}`} onClick={() => toggle('collapsedGroups', col.key, false)}>
          <span className="biz-fold-label">{col.label}</span>
          <span className="biz-count">{col.rows.length}</span>
        </button>
      );
    }
    return (
      <section
        key={col.key}
        aria-label={`${col.label}, ${list.length} ${list.length === 1 ? 'card' : 'cards'}${laneName ? `, ${laneName}` : ''}`}
        className={`biz-col${colour ? ` is-${colour}` : ''}${isOver ? ' is-over' : ''}${limitOn ? ' is-over-limit' : ''}`}
        onDragOver={onColumnDragOver(col.key, laneName)}
        onDragLeave={onColumnDragLeave(col.key)}
        onDrop={onColumnDrop(col, laneName)}
      >
        {laneName === null && (
          <header className="biz-col-head">
            <button type="button" className="biz-col-fold" aria-label={`Fold ${col.label}`} title="Fold the column" aria-expanded={!folded} onClick={() => toggle('collapsedGroups', col.key, true)}>
              <Icon name="chevronDown" size={12} />
            </button>
            <span className="biz-col-name">{col.label}</span>
            <span className="biz-count">{col.rows.length}</span>
            {total?.total !== null && total?.total !== undefined && (
              <span className="biz-total" title={`Total ${columnLabel(def, totalProp)}`}>
                {isMoneyProp(totalProp) ? MONEY_FMT.format(total.total) : NUM_FMT.format(total.total)}
              </span>
            )}
            {limitOn && <span className="biz-limit" role="note">Over the limit</span>}
            <span className="biz-grow" />
            <button type="button" className="biz-col-more" aria-label={`${col.label}: more`} onClick={(e) => columnMenu(col.label, col.key, col.rows.length, e.currentTarget)}>
              <Icon name="more" size={13} />
            </button>
          </header>
        )}
        <div className="biz-cards">
          {list.slice(0, limit).map((p) => renderCard(p, col.key, laneName, list))}
          {!list.length && <p className="biz-empty">{readOnly ? 'Nothing here' : 'Drag a card here'}</p>}
          {list.length > limit && (
            <button type="button" className="biz-more" onClick={() => setShownCounts((m) => ({ ...m, [col.key]: list.length }))}>
              Show the rest ({list.length - limit})
            </button>
          )}
        </div>
        {!readOnly && quickBox(col.label, laneName, firstQuick)}
      </section>
    );
  };

  const firstVisible = visible[0]?.key ?? '';
  return (
    <div
      className="biz-board"
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !e.nativeEvent.isComposing) {
          const t = e.target as HTMLElement | null;
          if (t && (t.matches?.('input, textarea, select') || t.isContentEditable)) return;
          e.preventDefault();
          undoLast();
        }
      }}
    >
      <div className="biz-tools" role="toolbar" aria-label="Filter and shape the board">
        <input className="biz-search" type="search" placeholder="Search cards" aria-label="Search cards" value={filter.search ?? ''} onChange={(e) => setFilter((f) => ({ ...f, search: e.target.value }))} />
        <select aria-label="Owner" value={filter.owner ?? ''} onChange={(e) => setFilter((f) => ({ ...f, owner: e.target.value || undefined }))}>
          <option value="">Every owner</option>
          {owners.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
        <select aria-label="Label" value={filter.label ?? ''} onChange={(e) => setFilter((f) => ({ ...f, label: e.target.value || undefined }))}>
          <option value="">Every label</option>
          {labels.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
        <select aria-label="Due" value={filter.due ?? ''} onChange={(e) => setFilter((f) => ({ ...f, due: (e.target.value || undefined) as BoardFilter['due'] }))}>
          <option value="">Any time</option>
          <option value="late">Late</option>
          <option value="week">This week</option>
        </select>
        <button
          type="button"
          className={filter.mine ? 'biz-toggle on' : 'biz-toggle'}
          aria-pressed={!!filter.mine}
          disabled={!me}
          title={me ? 'Show only my cards' : 'The board does not know who you are yet'}
          onClick={() =>
            setFilter((f) => {
              if (f.mine) return { ...f, mine: undefined };
              return me ? { ...f, mine: me } : f;
            })
          }
        >
          Just mine
        </button>
        <select
          aria-label="Lanes"
          value={lanesBy}
          onChange={(e) => {
            const v = e.target.value as LaneBy | '';
            commit(v ? `Lanes by ${v}` : 'No lanes', { board: { ...boardBase(), lanesBy: v || undefined } });
          }}
        >
          <option value="">No lanes</option>
          <option value="owner">Lanes by owner</option>
          <option value="priority">Lanes by priority</option>
          <option value="label">Lanes by label</option>
          <option value="project">Lanes by project</option>
        </select>
        <button type="button" className="biz-tool" aria-label="More for this board" title="More for this board" onClick={(e) => boardMenu(e.currentTarget)}>
          <Icon name="more" size={14} />
        </button>
      </div>

      <div className="biz-scroll" ref={scrollRef} tabIndex={-1}>
        {visible.length === 0 && hiddenCols.length === 0 ? (
          <div className="biz-empty-board">
            <p>Nothing here yet.</p>
            {!readOnly && (
              <button type="button" className="biz-tool" onClick={() => void onAddColumn()}>
                <Icon name="plus" size={13} /> Add a column
              </button>
            )}
          </div>
        ) : lanesBy ? (
          <div className="biz-lanes">
            <div className="biz-lane-head" style={{ '--biz-cols': visible.filter((c) => !def.collapsedGroups.includes(c.key)).length || 1 } as React.CSSProperties}>
              {visible
                .filter((c) => !def.collapsedGroups.includes(c.key))
                .map((c) => (
                  <span key={c.key} className="biz-lane-colname">
                    {c.label} <span className="biz-count">{c.rows.length}</span>
                  </span>
                ))}
            </div>
            {visible.some((c) => def.collapsedGroups.includes(c.key)) && (
              <div className="biz-folded-tray" aria-label="Folded columns">
                {visible
                  .filter((c) => def.collapsedGroups.includes(c.key))
                  .map((c) => (
                    <button key={c.key} type="button" className="biz-folded" aria-expanded={false} title={`Unfold ${c.label}`} onClick={() => toggle('collapsedGroups', c.key, false)}>
                      <span className="biz-fold-label">{c.label}</span>
                      <span className="biz-count">{c.rows.length}</span>
                    </button>
                  ))}
              </div>
            )}
            {lanes.map((l) => {
              const folded = foldedLanes.includes(l.lane);
              return (
                <section key={l.lane} aria-label={`${l.lane}, ${l.cards.length} ${l.cards.length === 1 ? 'card' : 'cards'}`} className="biz-lane">
                  <button
                    type="button"
                    className="biz-lane-head-row"
                    aria-expanded={!folded}
                    title={folded ? `Unfold ${l.lane}` : `Fold ${l.lane}`}
                    onClick={() => setFoldedLanes((f) => (folded ? f.filter((x) => x !== l.lane) : [...f, l.lane]))}
                    onDragOver={(e) => {
                      if (readOnly || !isNoteDrag(e)) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                    }}
                    onDrop={onLaneHeaderDrop(l.lane)}
                  >
                    <Icon name={folded ? 'chevron' : 'chevronDown'} size={12} />
                    <span className="biz-lane-name">{l.lane}</span>
                    <span className="biz-count">{l.cards.length}</span>
                  </button>
                  {!folded && (
                    <div className="biz-lane-cols" style={{ '--biz-cols': visible.filter((c) => !def.collapsedGroups.includes(c.key)).length || 1 } as React.CSSProperties}>
                      {visible.filter((c) => !def.collapsedGroups.includes(c.key)).map((c) => renderColumnCells(c, l.lane, false))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        ) : (
          <div className="biz-cols">
            {visible.length === 0 && (
              <div className="biz-empty-board">
                <p>Every column is hidden. Bring one back from the board’s menu.</p>
                <button type="button" className="biz-tool" onClick={(e) => boardMenu(e.currentTarget)}>
                  <Icon name="eye" size={13} /> Board menu
                </button>
              </div>
            )}
            {visible.map((c) =>
              def.collapsedGroups.includes(c.key) ? (
                <button key={c.key} type="button" className="biz-folded is-col" aria-expanded={false} title={`Unfold ${c.label}`} onClick={() => toggle('collapsedGroups', c.key, false)}>
                  <span className="biz-fold-label">{c.label}</span>
                  <span className="biz-count">{c.rows.length}</span>
                </button>
              ) : (
                renderColumnCells(c, null, c.key === firstVisible)
              ),
            )}
            {!readOnly && (
              <button type="button" className="biz-add-col" onClick={() => void onAddColumn()} title="Add a column">
                <Icon name="plus" size={13} /> Add
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
