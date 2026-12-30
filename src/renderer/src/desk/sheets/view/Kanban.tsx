// A board of its own folder's notes (rules in shared/board.ts): it keeps its columns, empty or not, and the order its
// cards were put in; each column takes new cards at its foot; the last twenty changes can be undone.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type MutableRefObject, type ReactNode } from 'react';
import { addColumn, BOARD_COLOURS, columnTotal, dropIndex, filterCards, groupLanes, isDoneKey, isMoneyProp, laneFolder, laneOf, lanePropKey, laneWriteValue, moveCard, moveColumn, newCardText, numberPropKeys, orderCards, overLimit, pickCards, removeColumn, renameColumn, setColumnColour, setColumnLimit, undoWrites, type BoardCard, type BoardConfig, type BoardFilter, type BoardUndoCard, type BoardUndoSnapshot, type LaneBy } from '../../../../../shared/board';
import { isoDay } from '../../../../../shared/days';
import { isFinished } from '../../../../../shared/finished';
import type { PropValue } from '../../../../../shared/frontmatter';
import { fitTypedName } from '../../../../../shared/paths';
import { groupBoard, isField, movedValue, valueOf, valueText, type BoardGroup, type ViewDef, type ViewRow } from '../../../../../shared/views';
import { prompt } from '../../../components/Dialogs';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { pick } from '../../../components/Pickers';
import { todayData } from '../../../lib/todayData';
import * as A from '../../../state/actions';
import { docs } from '../../../state/docs';
import { loadFiles, showError, toast, useApp } from '../../../state/store';
import { Btn, Find, Meter, None, Pick } from '../../kit/parts';
import { folderTemplate, noteFrom } from '../../../state/startFrom';
import type { Book } from './book';
import { ChoiceChip } from './Choice';
import { Cover } from './Cover';
import { LaneRow, Lanes, Quick, type Lane } from './Lanes';
import type { Notes } from './useNotes';

const SHOWS = { owner: 'Owner', due: 'Day due', priority: 'Priority', labels: 'Labels', tasks: 'How many tasks are done', comments: 'Comments', cover: 'Its picture' };
const COLOURS: Record<string, string> = { coral: 'Red', amber: 'Orange', leaf: 'Green', sky: 'Blue', grape: 'Black', stone: 'Grey' };
const ROWS: Record<LaneBy, string> = { owner: 'Owner', priority: 'Priority', label: 'Label', project: 'Project' };
const raw = (r: ViewRow, key: string) => (valueOf(r, key) as PropValue | undefined) ?? null;
const boards = () => import('../../../state/bizBoards');

export function Kanban({ def, notes, book, path, change, add, laidOut, find, items }: { def: ViewDef; notes: Notes; book: Book<ViewRow>; path: string; change(patch: Partial<ViewDef>): void; add(values: Record<string, PropValue>): void; laidOut: ReactNode; find: React.RefObject<HTMLInputElement | null>; items: MutableRefObject<() => MenuItem[]> }) {
  const { rows, write } = notes;
  const prop = def.groupBy!;
  const folder = def.source.value ?? '';
  const config: BoardConfig = { ...def.board, colors: def.board?.colors ?? {}, limits: def.board?.limits ?? {}, order: def.board?.order ?? {} };
  const by = (config.lanesBy ?? '') as LaneBy | '';
  const laneKey = lanePropKey(by);
  const shows = config.cardFields ?? Object.keys(SHOWS);
  const fixed = !notes.canEdit || isField(prop);
  const [show, setShow] = useState<BoardFilter>({});
  const [picked, setPicked] = useState<string[]>([]);
  const [folded, setFolded] = useState<string[]>([]);
  const [me, setMe] = useState('');
  const [tasks, setTasks] = useState(new Map<string, { done: number; open: { line: number; text: string }[] }>());
  const [talk, setTalk] = useState<Record<string, number>>({});
  const past = useRef<BoardUndoSnapshot[]>([]);
  const last = useRef('');
  const revision = useApp((s) => s.revision);

  useEffect(() => void todayData().then((d) => setMe(d.me ?? ''), () => {}), []);
  useEffect(() => {
    let live = true;
    void window.nv.tasks.view().then((v) => {
      const of: typeof tasks = new Map();
      for (const t of v.tasks) {
        const at = of.get(t.path) ?? { done: 0, open: [] };
        if (t.done) at.done++;
        else at.open.push({ line: t.line, text: t.text });
        of.set(t.path, at);
      }
      if (live) setTasks(of);
    }, () => {});
    return () => void (live = false);
  }, [revision]);
  useEffect(() => {
    if (!shows.includes('comments')) return;
    let live = true;
    void (async () => {
      for (const r of rows) {
        if (!live) return;
        const n = await window.nv.comments.read(r.path).then((c) => c.threads.length, () => 0);
        if (live && n) setTalk((t) => (t[r.path] === n ? t : { ...t, [r.path]: n }));
      }
    })();
    return () => void (live = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows.length, shows.includes('comments')]);

  // ── Cards, columns, rows ──
  const cards = useMemo(() => new Map(rows.map((r): [string, BoardCard] => {
    const one = (key: string) => valueText(valueOf(r, key)) || undefined;
    return [r.path, { path: r.path, title: r.title, status: one('status') ?? '', owner: one('owner'), due: one('due'), priority: one('priority'), labels: [valueOf(r, 'labels')].flat(3).map(valueText).filter(Boolean) }];
  })), [rows]);
  const byPath = useMemo(() => new Map(rows.map((r) => [r.path, r])), [rows]);
  const found = useMemo(() => filterCards([...cards.values()], show), [cards, show]);
  const columns = useMemo(() => groupBoard(found.map((c) => byPath.get(c.path)!), def), [found, byPath, def]);
  const seen = columns.filter((g) => !g.hidden && (g.key || g.rows.length));
  const lastKey = seen.filter((g) => g.key).at(-1)?.key ?? '';
  const colOf = (r: ViewRow) => columns.find((g) => g.rows.includes(r))?.key ?? '';
  const inOrder = (g: BoardGroup, only?: ReadonlySet<string>) => orderCards(g.rows.filter((r) => !only || only.has(r.path)).map((r) => cards.get(r.path)!), config.order[g.key]).map((c) => byPath.get(c.path)!);
  const held = (r: ViewRow) => (picked.includes(r.path) ? picked : [r.path]);

  // ── What is done to it, and undone ──
  const commit = (label: string, patch: Partial<ViewDef>, touched: BoardUndoCard[] = []) => {
    const entry: BoardUndoSnapshot = { label, groupKey: prop, def: structuredClone({ groupOrder: def.groupOrder, hiddenGroups: def.hiddenGroups, collapsedGroups: def.collapsedGroups, board: def.board && config }), cards: touched };
    past.current = [...past.current, entry].slice(-20);
    change(patch);
    return entry;
  };
  const set = (label: string, patch: Partial<BoardConfig>) => commit(label, { board: { ...config, ...patch } });
  const undo = async (entry = past.current.at(-1)) => {
    if (!entry) return;
    try {
      const moved = entry.cards.filter((c) => c.movedTo);
      for (const c of moved) await window.nv.files.move(c.movedTo!, c.movedFrom!, false);
      if (moved.length) await loadFiles();
      for (const c of entry.cards) if (c.oldText !== undefined) await docs.writeThrough(c.path, c.oldText, 'board-undo', { quietSync: true });
      for (const w of undoWrites(entry)) write(w.path, w.key, w.value);
    } catch (err) {
      showError(err);
    }
    change(entry.def);
    past.current = past.current.filter((e) => e !== entry);
    toast(`Undone: ${entry.label}.`);
  };
  const was = (r: ViewRow): BoardUndoCard => ({ path: r.path, group: raw(r, prop), laneKey, lane: laneKey && raw(r, laneKey), done: raw(r, 'done') });

  /** Cards to a column (and a row), at a place in its order. Work landing in Done gets its day, and loses it on leaving. */
  const move = async (paths: string[], to: BoardGroup, { at, lane }: { at?: number; lane?: string } = {}) => {
    const these = paths.flatMap((p) => byPath.get(p) ?? []);
    if (fixed || !these.length) return;
    const into = isDoneKey(to.key, lastKey);
    const writes: Parameters<Notes['write']>[] = [];
    const touched = these.map(was);
    for (const [i, r] of these.entries()) {
      const from = colOf(r);
      const row = laneOf(cards.get(r.path)!, by);
      const next = lane ?? row;
      const stamped = !!valueText(valueOf(r, 'done'));
      if (from !== to.key) writes.push([r.path, prop, movedValue(valueOf(r, prop), from, to.value)]);
      if (laneKey && next !== row) writes.push([r.path, laneKey, by === 'label' ? movedValue(valueOf(r, laneKey), row.toLowerCase(), laneWriteValue(by, next)) : laneWriteValue(by, next)]);
      if (by === 'project' && next !== row) Object.assign(touched[i], { movedFrom: r.path, movedTo: `${laneFolder(folder, next)}/${r.path.split('/').pop()}` });
      if (into && !stamped) writes.push([r.path, 'done', isoDay(new Date())]);
      else if (stamped && isDoneKey(from, lastKey) && !into && !isFinished(to.label)) writes.push([r.path, 'done', null]);
    }
    const order = moveCard(config.order, colOf(these[0]), to.key, paths, at);
    if (!writes.length && !touched.some((t) => t.movedTo) && JSON.stringify(order) === JSON.stringify(config.order)) return;
    try {
      if (into && config.doneTick) for (const t of touched) {
        const { open } = tasks.get(t.path) ?? {};
        if (!open?.length) continue;
        t.oldText = await docs.readThrough(t.path);
        for (const o of open) await window.nv.tasks.tick(t.path, o.line, o.text, true).catch(() => {});
      }
      for (const w of writes) write(...w);
      const files = touched.filter((t) => t.movedTo && t.movedTo !== t.path);
      for (const t of files) await window.nv.files.move(t.path, t.movedTo!, false);
      if (files.length) await loadFiles();
    } catch (err) {
      showError(err);
    }
    const said = paths.length === 1 ? `Moved to ${to.label}` : `${paths.length} cards moved to ${to.label}`;
    const entry = commit(said, { board: { ...config, order } }, touched);
    setPicked([]);
    if (colOf(these[0]) !== to.key || lane) toast(`${said}.`, { label: 'Undo', run: () => void undo(entry) });
  };
  const elsewhere = async (paths: string[]) => {
    const { pickBoard, moveCardsToBoard } = await boards();
    const to = await pickBoard(folder);
    if (!to) return;
    await moveCardsToBoard(paths, to.folder);
    setPicked([]);
    change({ board: { ...config, order: Object.fromEntries(Object.entries(config.order).map(([k, v]) => [k, v.filter((p) => !paths.includes(p))])) } });
  };
  const make = async (col: BoardGroup, lane: string | undefined, titles: string[]) => {
    const made: string[] = [];
    try {
      const extra = laneKey && lane ? { [laneKey]: ((v) => (v && by === 'label' ? [v as string] : v))(laneWriteValue(by, lane)) } : {};
      const into = by === 'project' && lane ? laneFolder(folder, lane) : folder;
      const from = def.template ?? folderTemplate(into);
      for (const title of titles) {
        const path = from && (await noteFrom(from, { folder: into, title: fitTypedName(title).name || 'Untitled card', open: false, values: { ...(col.value === null ? {} : { [prop]: String(col.value) }), ...extra } as Record<string, PropValue> }));
        if (path === null) return titles.slice(made.length);
        if (path) made.push(path);
        else made.push(await window.nv.files.create(into, fitTypedName(title).name || 'Untitled card', '.md', newCardText(title, col.value === null ? '' : String(col.value), extra, prop)));
      }
    } catch (err) {
      showError(err);
    }
    await loadFiles();
    if (made.length > 1) toast(`${made.length} cards added to ${col.label}.`, { label: 'Undo', run: () => void Promise.all(made.map((p) => window.nv.files.trash(p))).then(() => loadFiles(), showError) });
    return titles.slice(made.length);
  };

  // ── Columns ──
  const cols = () => (def.groupOrder.length ? def.groupOrder : columns.filter((g) => g.key).map((g) => g.label));
  const attempt = (run: () => void) => {
    try {
      run();
    } catch (err) {
      showError(err);
    }
  };
  const newColumn = async () => {
    const name = await prompt('A new column', { placeholder: 'Checking', ok: 'Add it' });
    if (name?.trim()) attempt(() => commit(`${name.trim()} added`, { groupOrder: addColumn(cols(), name) }));
  };
  const rename = async (g: BoardGroup) => {
    const name = (await prompt(`Rename ${g.label}`, { value: g.label, ok: 'Rename' }))?.trim();
    if (!name || name === g.label) return;
    attempt(() => {
      const groupOrder = renameColumn(cols(), g.label, name);
      const all = rows.filter((r) => valueText(valueOf(r, prop)).toLowerCase() === g.key);
      for (const r of all) write(r.path, prop, name);
      commit(`${g.label} renamed`, { groupOrder }, all.map(was));
    });
  };
  const remove = async (g: BoardGroup) => {
    const all = rows.filter((r) => valueText(valueOf(r, prop)).toLowerCase() === g.key);
    const others = columns.filter((c) => c.key && c !== g);
    const id = all.length ? await pick({ placeholder: `Where do its ${all.length === 1 ? 'card' : `${all.length} cards`} go?`, items: (q) => others.filter((c) => c.label.toLowerCase().includes(q.trim().toLowerCase())).map((c) => ({ id: c.key, label: c.label })) }) : null;
    const to = others.find((c) => c.key === id);
    if (all.length && !to) return;
    for (const r of all) write(r.path, prop, to!.value);
    commit(`${g.label} removed`, { groupOrder: removeColumn(cols(), g.label, to?.label).order, hiddenGroups: def.hiddenGroups.filter((k) => k !== g.key), collapsedGroups: def.collapsedGroups.filter((k) => k !== g.key) }, all.map(was));
  };
  const limit = async (g: BoardGroup) => {
    const said = await prompt(`The most cards in ${g.label}`, { value: String(config.limits[g.key] ?? ''), placeholder: '5', ok: 'Keep', message: 'The column says so when there are more. Leave it empty for no limit.' });
    if (said === null) return;
    const n = Number(said);
    if (said.trim() && !(n >= 1)) return showError(new Error('A limit is a whole number of 1 or more.'));
    set(`Limit on ${g.label}`, { limits: setColumnLimit(config.limits, g.label, said.trim() ? n : null) });
  };
  const fold = (g: BoardGroup) => change({ collapsedGroups: g.collapsed ? def.collapsedGroups.filter((k) => k !== g.key) : [...def.collapsedGroups, g.key] });
  const columnMenu = (g: BoardGroup): MenuItem[] => [
    { label: 'Move left', icon: 'back', disabled: !g.key || seen[0] === g, run: () => commit(`${g.label} moved`, { groupOrder: moveColumn(cols(), g.label, -1) }) },
    { label: 'Move right', icon: 'forward', disabled: !g.key || lastKey === g.key, run: () => commit(`${g.label} moved`, { groupOrder: moveColumn(cols(), g.label, 1) }) },
    { label: 'Fold it', icon: 'chevronDown', run: () => fold(g) },
    { label: 'Hide it', icon: 'eye', run: () => commit(`${g.label} hidden`, { hiddenGroups: [...def.hiddenGroups, g.key] }) },
    ...(g.key && !fixed ? [
      { separator: true as const },
      { label: 'Rename it', icon: 'pencil' as const, run: () => void rename(g) },
      { label: 'Colour', icon: 'palette' as const, submenu: ['', ...BOARD_COLOURS].map((c) => ({ label: COLOURS[c] ?? 'None', checked: (config.colors[g.key] ?? '') === c, run: () => void set(`Colour of ${g.label}`, { colors: setColumnColour(config.colors, g.label, c || null) }) })) },
      { label: 'The most cards it takes', icon: 'task' as const, hint: config.limits[g.key] ? String(config.limits[g.key]) : undefined, run: () => void limit(g) },
      { label: 'New note here', icon: 'filePlus' as const, run: () => add({ [prop]: g.label }) },
      { separator: true as const },
      { label: 'Remove the column', icon: 'trash' as const, danger: true, run: () => void remove(g) },
    ] : []),
  ];

  // ── The page's menu ──
  const hidden = columns.filter((g) => g.hidden && (g.key || g.rows.length));
  items.current = () => [
    ...(past.current.length ? [{ label: 'Undo', icon: 'undo' as const, hint: past.current.at(-1)!.label, run: () => void undo() }] : []),
    { label: 'New column', icon: 'plus', disabled: fixed, run: () => void newColumn() },
    ...(hidden.length ? [{ label: 'Hidden columns', icon: 'eye' as const, submenu: hidden.map((g) => ({ label: `Show ${g.label}`, run: () => void commit(`${g.label} shown`, { hiddenGroups: def.hiddenGroups.filter((k) => k !== g.key) }) })) }] : []),
    { label: 'What each card shows', icon: 'text', submenu: Object.entries(SHOWS).map(([k, label]) => ({ label, checked: shows.includes(k), run: () => void set('What cards show', { cardFields: shows.includes(k) ? shows.filter((x) => x !== k) : [...shows, k] }) })) },
    { label: 'Add up each column', icon: 'chart', submenu: ['', ...numberPropKeys(rows)].map((k) => ({ label: k ? book.label(k) : 'Nothing', checked: (config.totalProp ?? '') === k, run: () => void set('What columns add up', { totalProp: k || undefined }) })) },
    { label: 'Tick a card’s tasks when it is done', checked: !!config.doneTick, run: () => void set('Ticking tasks', { doneTick: !config.doneTick }) },
    { separator: true },
    { label: 'Copy this board', icon: 'copy', disabled: fixed, run: () => void boards().then((m) => m.duplicateBoard(path, folder)) },
    { label: 'Archive this board', icon: 'files', disabled: fixed, run: () => void boards().then((m) => m.archiveBoard(path, folder)) },
  ];

  // ── Drawn ──
  const mine: Book<ViewRow> = {
    ...book,
    open: (r, e) => A.openPath(r.path, { where: e?.ctrlKey || e?.metaKey || e?.button === 1 ? 'beside' : 'tab' }),
    menu: (r) => [
      { label: 'Move to', icon: 'forward', submenu: columns.filter((g) => g.key).map((g) => ({ label: g.label, checked: colOf(r) === g.key, run: () => void move(held(r), g) })) },
      { label: 'Move to another board', icon: 'board', disabled: fixed, run: () => void elsewhere(held(r)) },
      { label: picked.includes(r.path) ? 'Take it out of the selection' : 'Select it', icon: 'check', hint: 'Ctrl and a press', run: () => setPicked((p) => pickCards(p, r.path, { toggle: true })) },
      { separator: true },
      ...book.menu(r),
    ],
  };
  const press = (r: ViewRow, e: MouseEvent): boolean => {
    if (e.shiftKey) {
      const drawn = [...(e.currentTarget.closest('.rc')?.querySelectorAll<HTMLElement>('.rc-ticket') ?? [])].map((x) => x.dataset.id!);
      const [a, b] = [Math.max(0, drawn.indexOf(last.current)), drawn.indexOf(r.path)].sort((x, y) => x - y);
      setPicked((p) => pickCards(p, r.path, { range: drawn.slice(a, b + 1) }));
    } else if (e.ctrlKey || e.metaKey || picked.length) setPicked((p) => pickCards(p, r.path, { toggle: true }));
    last.current = r.path;
    return e.shiftKey || e.ctrlKey || e.metaKey || picked.length > 0;
  };
  const lanesOf = (lane?: { lane: string; cards: BoardCard[] }): Lane<ViewRow>[] => {
    const only = lane && new Set(lane.cards.map((c) => c.path));
    return seen.map((g, i) => {
      const own = inOrder(g, only);
      const sum = config.totalProp ? columnTotal(own.map((r) => cards.get(r.path)!), config.totalProp, Object.fromEntries(own.map((r) => [r.path, valueOf(r, config.totalProp!)]))).total : null;
      const over = overLimit(g.rows.length, g.label, config.limits);
      const go = (paths: string[], at?: number) => void move(paths, g, { at, lane: lane?.lane });
      return {
        key: g.key,
        // A colour given to the column itself wins over the one its choice has.
        label: !g.key ? `No ${book.label(prop).toLowerCase()}` : ((c) => (c && !config.colors[g.key] ? <ChoiceChip words={g.label} colour={c} /> : g.label))(book.tint?.(prop, g.label)),
        rows: own,
        folded: g.collapsed,
        fold: () => fold(g),
        menu: () => columnMenu(g),
        mark: config.colors[g.key],
        say: (sum !== null || (over && !lane)) && <>{sum !== null && (isMoneyProp(config.totalProp!) ? sum.toLocaleString('en-AU', { style: 'currency', currency: 'AUD', minimumFractionDigits: 0 }) : sum.toLocaleString('en-AU'))}{over && !lane && <span className="d-late">{sum !== null && ' '}Over its limit of {config.limits[g.key]}</span>}</>,
        take: (r) => (fixed ? null : { words: held(r).length > 1 ? `Move ${held(r).length} cards to ${g.label}` : `Move to ${g.label}`, run: () => go(held(r)) }),
        place: fixed ? undefined : (r, beside, after) => ({ words: after ? `Put it after ${beside.title}` : `Put it before ${beside.title}`, run: () => go(held(r), dropIndex(own.map((x) => x.path), held(r), beside.path, after)) }),
        put: fixed ? undefined : (r) => go(held(r)),
        step: fixed ? undefined : (r, by) => ((at) => at >= 0 && at < own.length && go([r.path], at))(own.indexOf(r) + by),
        foot: fixed || !g.key ? undefined : <Quick key={g.key} hint="New card" name={`A new card in ${g.label}${lane ? `, ${lane.lane}` : ''}`} first={!i && !lane ? path : undefined} onAdd={(titles) => make(g, lane?.lane, titles)} />,
      };
    });
  };
  const board = (lane?: { lane: string; cards: BoardCard[] }) => (
    <Lanes
      book={mine}
      name={lane ? lane.lane : 'The board'}
      lanes={lanesOf(lane)}
      cols={['due', 'priority', 'owner', 'labels'].filter((c) => shows.includes(c))}
      picked={new Set(picked)}
      onPress={press}
      top={(r) => shows.includes('cover') && valueOf(r, def.cover ?? 'cover') ? <Cover row={r} prop={def.cover ?? 'cover'} /> : null}
      more={(r) => {
        const t = shows.includes('tasks') ? tasks.get(r.path) : undefined;
        const n = shows.includes('comments') ? talk[r.path] : 0;
        return (t || n) && <>{t && <Meter done={t.done} of={t.done + t.open.length} say={`${t.done} of ${t.done + t.open.length} done`} />}{!!n && <span>{n === 1 ? 'One comment' : `${n} comments`}</span>}</>;
      }}
    />
  );
  const many = (key: 'owner' | 'label') => [...new Set([...cards.values()].flatMap((c) => (key === 'owner' ? (c.owner ?? []) : c.labels)))].sort((a, b) => a.localeCompare(b));
  const on = [show.mine ? 'mine' : show.owner, show.due === 'late' ? 'late' : show.due === 'week' ? 'due this week' : '', show.label].filter(Boolean).join(', ');

  return (
    <div onKeyDown={(e: KeyboardEvent) => (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !(e.target as HTMLElement).closest('input, textarea') ? (e.preventDefault(), void undo()) : e.key === 'Escape' && picked.length > 0 && setPicked([])}>
      {picked.length ? (
        <div className="d-bar rc-bar" role="toolbar" aria-label={`${picked.length} selected`} data-picked>
          <b>{picked.length} selected</b>
          <Btn kind="quiet" onClick={(e) => openMenu(e.currentTarget, columns.filter((g) => g.key).map((g) => ({ label: g.label, run: () => void move(picked, g) })))}>Move to</Btn>
          <Btn kind="quiet" onClick={() => void elsewhere(picked)}>To another board</Btn>
          <Btn kind="quiet" onClick={() => (void A.trashPaths(picked), setPicked([]))}>Delete</Btn>
          <span className="d-gap" />
          <Btn kind="quiet" onClick={() => setPicked([])}>None</Btn>
        </div>
      ) : (
        <div className="d-bar rc-bar">
          <Find value={show.search ?? ''} onChange={(search) => setShow((s) => ({ ...s, search }))} box={find} placeholder="Find a card" />
          <span className="d-gap" />
          {laidOut}
          <Pick
            name="Show"
            menu={() => [
              { label: 'Everyone’s', checked: !show.mine && !show.owner, run: () => setShow((s) => ({ ...s, mine: undefined, owner: undefined })) },
              { label: 'Just mine', disabled: !me, checked: !!show.mine, run: () => setShow((s) => ({ ...s, mine: me, owner: undefined })) },
              ...many('owner').map((owner) => ({ label: owner, checked: show.owner === owner, run: () => setShow((s) => ({ ...s, owner, mine: undefined })) })),
              { heading: 'Due' },
              ...([['', 'Any day'], ['late', 'Late'], ['week', 'This week']] as const).map(([due, label]) => ({ label, checked: (show.due ?? '') === due, run: () => setShow((s) => ({ ...s, due })) })),
              ...(many('label').length ? [{ heading: 'Label' }, { label: 'Any label', checked: !show.label, run: () => setShow((s) => ({ ...s, label: undefined })) }, ...many('label').map((label) => ({ label, checked: show.label === label, run: () => setShow((s) => ({ ...s, label })) }))] : []),
            ]}
          >{on ? `Show: ${on}` : 'Show'}</Pick>
          <Pick name="Rows" menu={() => [{ label: 'One row', checked: !by, run: () => void set('One row', { lanesBy: undefined }) }, { heading: 'A row for each' }, ...Object.entries(ROWS).map(([k, label]) => ({ label, checked: by === k, run: () => void set(`A row for each ${label.toLowerCase()}`, { lanesBy: k }) }))]}>{by ? `Rows: ${ROWS[by].toLowerCase()}` : 'Rows'}</Pick>
          {!fixed && <Btn kind="main" onClick={() => add(seen[0]?.key ? { [prop]: seen[0].value } : {})}>New</Btn>}
        </div>
      )}
      {!seen.length ? (
        <None title={hidden.length ? 'Every column is hidden' : 'No columns yet'} act={hidden.length ? <Btn onClick={() => commit('Columns shown', { hiddenGroups: [] })}>Show them</Btn> : !fixed && <Btn kind="main" onClick={() => void newColumn()}>Add the first</Btn>}>{hidden.length ? undefined : 'Columns are the steps work goes through, such as To do, Doing and Done.'}</None>
      ) : by ? (
        groupLanes(found, by).map((l) => <LaneRow key={l.lane} book={mine} name={l.lane} count={l.cards.length} folded={folded.includes(l.lane)} onFold={() => setFolded((f) => (f.includes(l.lane) ? f.filter((x) => x !== l.lane) : [...f, l.lane]))} onDrop={fixed ? undefined : (r) => void Promise.all(columns.map((g) => move(held(r).filter((p) => colOf(byPath.get(p)!) === g.key), g, { lane: l.lane })))}>{board(l)}</LaneRow>)
      ) : board()}
    </div>
  );
}
