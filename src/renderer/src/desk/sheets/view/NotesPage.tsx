// Notes laid out as a view says, on a sheet of their own: one row above them that says what is on, the layout, and the
// slips it opens. A saved view (sheets/View.tsx) and a kind of note (sheets/Kind.tsx) are both this.

import { useDeferredValue, useMemo, useRef, useState, type ReactNode } from 'react';
import { openBeside } from '../../../parts/meets/beside';
import type { PropValue } from '../../../../../shared/frontmatter';
import { choicesFor, propSaid, type PropSort } from '../../../../../shared/prop-book';
import { looksLikeRelation } from '../../../../../shared/relation-links';
import { amountSign, chartData, columnKind, computeRollups, defaultView, FIELD_FOLDER, FIELD_MODIFIED, FIELD_TAGS, FIELD_TITLE, formulaName, groupBoard, isEmpty, isField, isFormulaKey, isKanban, isRollupKey, LAYOUT_WORDS, LAYOUTS, movedValue, primarySortPatch, propWords, rollupName, runView, sectionRows, sortsOf, suggestChart, suggestDisplay, summaryChoices, usesColumns, valueOf, valueText, viewPropertyKind, viewPropertyName, viewRelation, VIEW_PROPERTY_KINDS, withFormula, withoutFormula, withoutRollup, withRollup, withViewProperty, type ViewDef, type ViewLayout, type ViewPropertyKind, type ViewRow } from '../../../../../shared/views';
import { prompt } from '../../../components/Dialogs';
import type { IconName } from '../../../components/Icon';
import type { MenuItem } from '../../../components/Menu';
import { forgetProperty, keepProperty, usePropBook, type ChoiceNow } from '../../../state/propBook';
import { viewExclusions } from '../../../state/savedViews';
import { titleOf } from '../../../state/actions';
import { pickTemplate } from '../../../state/startFrom';
import { getState, showError } from '../../../state/store';
import type { TabState } from '../../../state/workspace';
import { Tally, Ways } from '../../kit/figures';
import { Btn, Find, Keys, None, Pick, SheetPage, Word } from '../../kit/parts';
import { Pop, type FieldOf } from './Bar';
import { ofAll, type Group } from './book';
import { Chart, ChartPicks } from './Chart';
import { ChoiceChip } from './Choice';
import { Columns } from './Columns';
import { useCommon } from './Common';
import { Cover } from './Cover';
import { Filters, filterWords } from './Filters';
import { Grid } from './Grid';
import { Kanban } from './Kanban';
import { Lanes } from './Lanes';
import { Cards, List } from './Lines';
import { Month } from './Month';
import { isSum, orderOfKind, sumsOf, useNoteBook } from './notes';
import { Places } from './Places';
import { PropertySlip, RenameSlip } from './Property';
import { Span } from './Span';
import { FormulaSlip, RollupSlip, tryFormula, type FormulaAsk, type RollupAsk } from './Sums';
import { footOf, totalItems, wayWords } from './totals';
import type { Notes } from './useNotes';

const VIEW_ICON: Record<ViewLayout, IconName> = { table: 'table', board: 'board', calendar: 'calendar', cards: 'grid', list: 'list', gallery: 'image', timeline: 'timeline', chart: 'chart', map: 'pin' };
/** Those every note can be laid out as, then those that need a fact of theirs. */
const IN_ORDER: ViewLayout[] = ['table', 'list', 'cards', 'board', 'calendar', 'timeline', 'chart', 'gallery', 'map'];
const KEYS: Partial<Record<ViewLayout, [string, string][]>> = {
  table: [['↑ ↓ ← →', 'move'], ['Enter', 'change it'], ['Space', 'pick a line']],
  board: [['↑ ↓ ← →', 'move'], ['Alt+← →', 'to the next column'], ['Enter', 'open']],
  calendar: [['← →', 'move'], ['Alt+← →', 'a day over'], ['Enter', 'open']],
  timeline: [['↑ ↓', 'move'], ['Alt+← →', 'a day over'], ['Enter', 'open']],
  list: [['↑ ↓', 'move'], ['Enter', 'open']],
  cards: [['↑ ↓ ← →', 'move'], ['Enter', 'open']],
  gallery: [['↑ ↓ ← →', 'move'], ['Enter', 'open']],
};
/** What a view keeps of what a column holds, for a copy of the app that knows no more than these. */
const SIMPLE: Partial<Record<PropSort, ViewPropertyKind>> = { number: 'number', date: 'date', checkbox: 'checkbox', relation: 'relation', person: 'relation' };
const FILE_FIELDS = [{ key: FIELD_TITLE, label: 'Name' }, { key: FIELD_FOLDER, label: 'Folder' }, { key: FIELD_MODIFIED, label: 'Changed' }, { key: FIELD_TAGS, label: 'Tags' }];
const ofOnce = <T,>(make: () => T) => {
  let made: T | undefined;
  return () => (made ??= make());
};
const small = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
/** The value that put a note in its group, as groups are keyed. */
const groupOf = (r: ViewRow, prop: string): string => {
  const first = [valueOf(r, prop)].flat(3).find((x) => !isEmpty(x));
  return first === undefined ? '' : typeof first === 'boolean' ? String(first) : valueText(first).toLowerCase();
};

export interface NotesPageProps {
  tab: TabState;
  title: string;
  lede: ReactNode;
  /** What they are: "note" and "notes", "book" and "books". */
  words: [one: string, many: string];
  def: ViewDef;
  notes: Notes;
  change(patch: Partial<ViewDef>): void;
  add(values: Record<string, PropValue>): void;
  /** The page's own, after the view's. */
  menu(): MenuItem[];
  /** The several views of one file. */
  names?: ReactNode;
  acts?: ReactNode;
  near?(r: ViewRow): void;
  /** What to say while it is read, when it can't be, or when nothing is in it. */
  instead?: ReactNode;
  /** The kind they all are: what they have in common is drawn at the top. */
  type?: string;
  /** What they are for, said until there is something to say about how they stand. */
  hint?: string;
  children?: ReactNode;
}

const NO_ROWS: ViewRow[] = [];

export function NotesPage({ tab, title, lede, words: [one, many], def, notes, change, add, menu, names, acts, near, instead, type, hint, children }: NotesPageProps) {
  const { rows, source, props, canEdit, write } = notes;
  const { layout } = def;
  const book = useNoteBook(def, notes, near);
  const [query, setQuery] = useState('');
  const typed = useDeferredValue(query.trim().toLowerCase());
  const [slip, setSlip] = useState<'columns' | { property: string } | { rename: string } | FormulaAsk | RollupAsk | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const find = useRef<HTMLInputElement>(null);
  const kanban = isKanban(def) && !!tab.path;
  const boardMenu = useRef<() => MenuItem[]>(() => []);
  const label = (key: string) => book.label(key);
  const sums = sumsOf(def);

  const same = useCommon({ rows: type ? rows : NO_ROWS, words: [one, many], type: type ?? '', label, write });
  const found = useMemo(() => rows.filter((r) => same.fits(r) && (!typed || [r.title, ...[...def.columns, ...def.cardProps].map((c) => valueText(valueOf(r, c)))].join('\n').toLowerCase().includes(typed))), [rows, typed, def.columns, def.cardProps, same.only]);
  const by = layout === 'board' ? def.groupBy : (def.sectionBy?.prop ?? (layout === 'timeline' ? def.groupBy : undefined));
  const cols = useMemo(() => (usesColumns(layout) ? def.columns : def.cardProps).filter((c) => c !== by || layout !== 'table'), [def, layout, by]);
  const fields = useMemo<FieldOf[]>(() => {
    const own = [...props.map((p) => p.key), FIELD_TITLE, FIELD_FOLDER, FIELD_MODIFIED, FIELD_TAGS, ...sums].map((key) => ({ key, label: label(key), kind: book.kind(key), get values() { return key === FIELD_TITLE ? [] : book.used(key); } }));
    return [...own, { key: '', label: 'The note', kind: 'text', values: [] }];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props, book]);

  // ── Groups ──
  const put = (r: ViewRow, value: PropValue | null) => write(r.path, by!, movedValue(valueOf(r, by!), groupOf(r, by!), value));
  const asGroup = (g: { key: string; label: string; rows: ViewRow[]; value?: PropValue | null }): Group<ViewRow> => ({
    ...g,
    label: !g.key ? `No ${small(label(by!))}` : ((c) => (c ? <ChoiceChip words={g.label} colour={c} /> : g.label))(book.tint?.(by!, g.label)),
    folded: folded.has(`${by}:${g.key}`),
    fold: () => setFolded((f) => new Set(f.has(`${by}:${g.key}`) ? [...f].filter((k) => k !== `${by}:${g.key}`) : [...f, `${by}:${g.key}`])),
    take: (r) => {
      if (!canEdit || isField(by!) || groupOf(r, by!) === g.key) return null;
      const value = g.value !== undefined ? g.value : g.key ? g.label : null;
      return { words: g.key ? `Set ${small(label(by!))} to ${g.label}` : `Take its ${small(label(by!))} off`, run: () => put(r, value) };
    },
  });
  const groups = useMemo<Group<ViewRow>[]>(() => {
    const parts = by ? sectionRows(found, { ...def, sectionBy: { prop: by, dir: def.sectionBy?.dir ?? 'asc' } }) : null;
    return parts ? parts.map(asGroup) : [{ key: '', label: '', rows: found }];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [found, def, by, folded, book]);
  const lanes = () => {
    const all = groupBoard(found, def.groupOrder.length ? def : { ...def, groupOrder: orderOfKind(rows, def.groupBy ?? '') });
    const shown = all.filter((g) => !g.hidden && (g.key || g.rows.length));
    const order = (i: number, to: number) => {
      const next = shown.filter((g) => g.key).map((g) => g.label);
      next.splice(to, 0, ...next.splice(i, 1));
      change({ groupOrder: next });
    };
    const fold = (g: (typeof all)[number]) => change({ collapsedGroups: g.collapsed ? def.collapsedGroups.filter((k) => k !== g.key) : [...def.collapsedGroups, g.key] });
    return shown.map((g, i) => ({
      ...asGroup(g),
      folded: g.collapsed,
      fold: () => fold(g),
      put: isField(by!) || !canEdit ? undefined : (r: ViewRow) => put(r, g.value),
      add: canEdit && !isField(by!) ? () => add(g.value === null ? {} : { [by!]: g.value }) : undefined,
      menu: (): MenuItem[] => [
        { label: 'Move left', icon: 'back', disabled: !i || !g.key, run: () => order(i, i - 1) },
        { label: 'Move right', icon: 'forward', disabled: !g.key || i >= shown.filter((x) => x.key).length - 1, run: () => order(i, i + 1) },
        { label: g.collapsed ? 'Unfold it' : 'Fold it', icon: 'chevronDown', run: () => fold(g) },
        { label: 'Hide it', icon: 'eye', run: () => change({ hiddenGroups: [...def.hiddenGroups, g.key] }) },
      ],
    }));
  };

  // ── What the row above says and offers ──
  const sort = sortsOf(def)[0];
  // Worked out from every note, so only when it is wanted.
  const usual = useMemo(() => ofOnce(() => suggestDisplay(source)), [source]);
  const chart = useMemo(() => (layout === 'chart' ? (def.chart ?? suggestChart(source)) : null), [layout, def.chart, source]);
  const cover = def.cover ?? (layout === 'gallery' ? usual().cover : undefined);
  const groupable = props.filter((p) => !p.list && !['date', 'long', 'links', 'file', 'url', 'email', 'phone'].includes(book.kind(p.key)) && p.distinct > 0);
  const days = fields.filter((f) => f.kind === 'date');
  const pick = (key: string, on: boolean, patch: Partial<ViewDef>): MenuItem => ({ label: label(key), checked: on, run: () => change(patch) });
  const sortItems = (prop: string): MenuItem[] => (['asc', 'desc'] as const).map((dir) => ({ label: wayWords(book.kind(prop), dir).replace(/^./, (c) => c.toLocaleUpperCase('en-AU')), icon: 'sort', checked: sort?.prop === prop && sort.dir === dir, run: () => change(primarySortPatch(def, { prop, dir })) }));
  const sortMenu = (): MenuItem[] => [
    { label: 'By name', checked: !sort, run: () => change({ sort: undefined, sorts: undefined }) },
    ...[FIELD_MODIFIED, FIELD_FOLDER, ...props.map((p) => p.key), ...sums].map((k) => ({ label: label(k), checked: sort?.prop === k, submenu: sortItems(k) })),
  ];
  const groupMenu = (): MenuItem[] => {
    const board = layout === 'board';
    const hidden = board ? groupBoard(found, def).filter((g) => g.hidden) : [];
    return [
      { heading: board ? 'A column for each' : 'Under each' },
      ...(board ? [] : [{ label: 'Not grouped', checked: !by, run: () => change({ sectionBy: undefined }) }]),
      ...[...groupable.map((p) => p.key), FIELD_FOLDER, ...sums].map((k) => pick(k, by === k, board ? { groupBy: k, groupOrder: [], hiddenGroups: [], collapsedGroups: [] } : { sectionBy: { prop: k, dir: 'asc' } })),
      ...(!board && def.sectionBy ? [{ separator: true as const }, { label: 'The other way round', checked: def.sectionBy.dir === 'desc', run: () => change({ sectionBy: { prop: by!, dir: def.sectionBy!.dir === 'desc' ? 'asc' : 'desc' } }) }] : []),
      ...(hidden.length ? [{ heading: 'Hidden' }, ...hidden.map((g) => ({ label: g.label, icon: 'eye' as const, run: () => change({ hiddenGroups: def.hiddenGroups.filter((k) => k !== g.key) }) }))] : []),
    ];
  };

  // ── The slips ──
  const formula = (name?: string) => {
    const others = Object.fromEntries(Object.entries(def.formulas).filter(([n]) => n !== name));
    setSlip({
      name,
      many,
      expr: name ? def.formulas[name] : '',
      fields: [...FILE_FIELDS, ...props.map((p) => ({ key: p.key, label: label(p.key) }))],
      others: Object.keys(others),
      try: (expr) => tryFormula(rows.slice(0, 3), others, expr),
      keep: (n, expr) => change(withFormula(def, n, expr, name)),
      drop: name ? () => change(withoutFormula(def, name)) : undefined,
    } satisfies FormulaAsk);
  };
  const rollup = (name?: string) => {
    const joins = (key: string) => Number(viewRelation(def, key, source) || looksLikeRelation(source.slice(0, 40).map((r) => valueOf(r, key))));
    const all = runView(defaultView(), getState().notes, { exclude: viewExclusions() });
    setSlip({
      name,
      many,
      now: name ? def.rollups?.[name] : undefined,
      relations: props.map((p) => ({ key: p.key, label: label(p.key) })).sort((a, b) => joins(b.key) - joins(a.key)),
      fields: [{ key: FIELD_TITLE, label: 'Name' }, ...[...new Set(all.flatMap((r) => Object.keys(r.props)))].sort().map((key) => ({ key, label: propWords(key) }))],
      try: (r) => rows.slice(0, 3).map((row) => ({ name: row.title, value: computeRollups(row, { it: r }, all).it })),
      keep: (n, r) => change(withRollup(def, n, r, name)),
      drop: name ? () => change(withoutRollup(def, name)) : undefined,
    } satisfies RollupAsk);
  };
  const heading = (key: string, said: string) => {
    const { [key]: _, ...labels } = def.labels;
    const next = said.trim().slice(0, 120);
    change({ labels: next && next !== (isSum(key) ? key.slice(key.indexOf('.') + 1) : propWords(key)) ? { ...labels, [key]: next } : labels });
  };
  const rename = async (key: string) => {
    const said = await prompt('Rename the heading', { value: label(key), ok: 'Rename', message: 'Only the heading changes. The notes keep what they have.' });
    if (said !== null) heading(key, said);
  };
  const held = usePropBook();
  const inferred = (key: string): PropSort => {
    const said = propSaid(held, key)?.kind;
    if (said) return said;
    const as = book.kind(key);
    if (as === 'status') return 'choice';
    const known = notes.known.get(key.toLowerCase())?.kind as ViewPropertyKind;
    return viewPropertyKind(def, key) ?? (viewRelation(def, key, source) ? 'relation' : VIEW_PROPERTY_KINDS.includes(known) ? known : 'text');
  };

  /** The choices a column has, or could start from: what its notes say now, when they say few things. */
  const startChoices = (key: string): ChoiceNow[] => {
    if (!key) return [];
    const used = ['number', 'date', 'bool', 'long'].includes(book.kind(key)) ? [] : book.used(key).filter((w) => w.length <= 40);
    return choicesFor(held, key, used.length <= 20 ? used : []).map((c) => ({ ...c, was: c.name }));
  };

  // ── The table's columns ──
  const hide = (key: string) => change({ columns: def.columns.filter((c) => c !== key), ...(sort?.prop === key ? { sort: undefined, sorts: undefined } : {}) });
  const headMenu = (key: string): MenuItem[] => [
    ...sortItems(key),
    ...(key === FIELD_TITLE ? [] : [
      ...(groupable.some((p) => p.key === key) || isSum(key) ? [{ label: 'Group by this', icon: 'layers' as const, run: () => change({ sectionBy: { prop: key, dir: 'asc' as const } }) }] : []),
      { label: 'Hide this column', icon: 'eye' as const, run: () => hide(key) },
      { label: 'Rename', icon: 'pencil' as const, run: () => (canEdit && viewPropertyName(key) && !isSum(key) ? setSlip({ rename: key }) : void rename(key)) },
      ...(canEdit && viewPropertyName(key) && !isSum(key) ? [{ label: 'What it holds', icon: 'text' as const, run: () => setSlip({ property: key }) }] : []),
      ...(isFormulaKey(key) ? [{ label: 'Change the formula', icon: 'math' as const, run: () => formula(formulaName(key)) }] : isRollupKey(key) ? [{ label: 'Change the rollup', icon: 'link' as const, run: () => rollup(rollupName(key)) }] : []),
    ]),
    { label: 'Sum up', icon: 'chart', submenu: totalMenu(key).slice(1) },
  ];
  const totalMenu = (key: string) => totalItems(summaryChoices(key === FIELD_TITLE ? 'text' : amountSign(rows, key) ? 'number' : (notes.known.get(key.toLowerCase())?.kind ?? columnKind(rows, key))), def.summaries[key], (how) => {
    const { [key]: _, ...rest } = def.summaries;
    change({ summaries: how ? { ...rest, [key]: how } : rest });
  });
  const offer = [...props.filter((p) => !def.columns.some((c) => c.toLowerCase() === p.key.toLowerCase())).map((p) => ({ key: p.key, hint: p.count ? String(p.count) : 'None yet' })), ...[FIELD_FOLDER, FIELD_MODIFIED].map((key) => ({ key, hint: '' })), ...sums.map((key) => ({ key, hint: 'Worked out' }))].filter((x) => !def.columns.includes(x.key));
  const addMenu = (): MenuItem[] => [
    ...offer.slice(0, 40).map(({ key, hint }) => ({ label: label(key), hint, run: () => change({ columns: [...def.columns, key] }) })),
    { separator: true },
    ...(canEdit ? [{ label: 'New column', icon: 'plus' as const, run: () => setSlip({ property: '' }) }] : []),
    { label: 'Work one out with a formula', icon: 'math', run: () => formula() },
    { label: 'Add one up from what each links to', icon: 'link', run: () => rollup() },
  ];

  const n = (list: unknown[]) => list.length.toLocaleString('en-AU');
  const count = `${found.length < rows.length ? `${n(found)} of ` : ''}${n(rows)} ${rows.length === 1 ? one : many}`;
  const needs = layout === 'board' && !def.groupBy ? 'groupBy' : (layout === 'calendar' || layout === 'timeline') && !def.dateProp ? 'dateProp' : null;
  const chosen = found.filter((r) => picked.has(r.path));
  const grouped = usesColumns(layout) || layout === 'board' || layout === 'timeline';
  const layAs = (l: ViewLayout) => change({ layout: l, ...(l === 'board' && !def.groupBy ? { groupBy: usual().groupBy } : {}), ...((l === 'calendar' || l === 'timeline') && !def.dateProp ? { dateProp: usual().dateProp } : {}), ...(l === 'map' && !def.placeProp ? { placeProp: usual().placeProp } : {}) });
  // The ways these notes can be seen are in sight. One that needs a fact none of them has is in the page’s menu.
  const could = (l: ViewLayout): boolean => {
    if (l === layout || l === 'table' || l === 'list' || l === 'cards') return true;
    const u = usual();
    return !!(l === 'board' ? (def.groupBy ?? u.groupBy) : l === 'chart' ? groupable.length : l === 'gallery' ? (def.cover ?? u.cover) : l === 'map' ? (def.placeProp ?? u.placeProp) : (def.dateProp ?? u.dateProp));
  };
  const ways = instead ? [] : IN_ORDER.filter(could);
  const laidOut = <Ways<ViewLayout> name="Laid out as" value={layout} onChange={layAs} of={ways.map((id) => ({ id, label: LAYOUT_WORDS[id], icon: VIEW_ICON[id] }))} />;
  const others = LAYOUTS.filter((l) => !ways.includes(l));
  const startFrom = async () => {
    const chosen = await pickTemplate(`New ${many} here start from`, def.template);
    if (chosen !== undefined) change({ template: chosen ?? undefined });
  };
  const starts: MenuItem[] = canEdit ? [{ label: `New ${many} start from`, icon: 'template', hint: def.template ? titleOf(def.template) : 'Empty', run: () => void startFrom().catch(showError) }] : [];
  const own = (): MenuItem[] => kanban ? [...boardMenu.current(), ...starts, { separator: true }, ...menu()] : [
    { label: 'What each one shows', icon: 'eye', run: () => setSlip('columns') },
    ...(others.length ? [{ label: 'Laid out another way', icon: 'views' as const, submenu: others.map((l) => ({ label: LAYOUT_WORDS[l], icon: VIEW_ICON[l], run: () => layAs(l) })) }] : []),
    ...(canEdit ? [{ label: 'New column', icon: 'plus' as const, run: () => setSlip({ property: '' }) }] : []),
    { label: 'New column worked out by a formula', icon: 'math', run: () => formula() },
    { label: 'New column added up from links', icon: 'link', run: () => rollup() },
    { separator: true },
    ...starts,
    ...menu(),
  ];

  const laid = (): ReactNode => {
    if (needs) {
      const use = usual()[needs];
      return (
        <None title={needs === 'groupBy' ? 'What makes the columns?' : 'Which day does each go on?'} act={use && <Btn kind="main" onClick={() => change({ [needs]: use })}>Use {small(label(use))}</Btn>}>
          {needs === 'groupBy' ? 'A board has a column for each value of one property, such as status. Pick one from Group above.' : `${many.replace(/^./, (c) => c.toLocaleUpperCase('en-AU'))} stand on the day one of their properties says, such as due. Pick one from Day above.`}
        </None>
      );
    }
    if (!found.length && layout !== 'calendar' && same.only.by !== 'all') return <None title={`None of these ${many} ${typed ? `has “${query.trim()}”` : 'is that any more'}.`} act={<Btn onClick={() => (setQuery(''), same.setOnly({ by: 'all' }))}>Show them all</Btn>} />;
    if (!found.length && layout !== 'calendar') return typed ? <None title={`Nothing here has “${query.trim()}”.`} act={<Btn onClick={() => setQuery('')}>Show them all</Btn>} /> : <None title={`None of the ${source.length} ${many} fits the filter.`} act={<Btn onClick={() => change({ filters: [] })}>Show every one</Btn>} />;
    switch (layout) {
      case 'board':
        return <Lanes book={book} name={title} lanes={lanes()} cols={cols.filter((c) => c.toLowerCase() !== by?.toLowerCase())} />;
      case 'calendar':
        return <Month book={book} rows={found} col={def.dateProp!} none={canEdit ? 'Drag one to a day to give it that day.' : ''} add={canEdit ? (iso) => add({ [def.dateProp!]: iso }) : undefined} />;
      case 'timeline':
        return <Span book={book} groups={groups} col={def.dateProp!} endCol={def.endProp} none="These have no day yet." />;
      case 'chart':
        return <Chart book={book} spec={chart!} data={chartData(found, chart!, def)} find={(id) => rows.find((r) => r.path === id)} cols={def.columns} />;
      case 'map':
        return <Places book={book} rows={found} place={def.placeProp ?? usual().placeProp} cols={def.columns} />;
      case 'list':
        return <List book={book} groups={groups} cols={cols} />;
      case 'cards':
      case 'gallery':
        return <Cards book={book} groups={groups} cols={cols.filter((c) => c !== cover)} big={layout === 'gallery'} cover={cover ? (r) => <Cover row={r} prop={cover} /> : undefined} />;
      default:
        return (
          <Grid
            book={book}
            name={title}
            groups={groups}
            cols={cols}
            sort={sort && { col: sort.prop, dir: sort.dir }}
            heads={{
              sort: (col) => change(primarySortPatch(def, sort?.prop !== col ? { prop: col, dir: 'asc' } : sort.dir === 'asc' ? { prop: col, dir: 'desc' } : undefined)),
              more: { menu: headMenu, add: addMenu, order: (next) => change({ columns: by && def.columns.includes(by) ? [by, ...next] : next }) },
            }}
            total={(col) => (col === FIELD_TITLE && !def.summaries[col] ? count : footOf(found, col, def.summaries[col]))}
            totalMenu={totalMenu}
            widths={tab.path ?? title}
            picked={picked}
            onPick={canEdit ? setPicked : undefined}
          />
        );
    }
  };

  return (
    <SheetPage tab={tab} room="wide" title={title} lede={<>{lede}{same.says || hint}</>} menu={own} acts={canEdit && !instead && !kanban ? <>{acts}<Btn kind="main" onClick={() => add({})}>New {one}</Btn></> : acts}>
      <div className="rc" onKeyDown={(e) => e.key === '/' && !(e.target as HTMLElement).closest('input, textarea, select') && (e.preventDefault(), find.current?.focus())}>
        {children}
        {!instead && !kanban && same.sums.length > 2 && <Tally name={`These ${many} in numbers`} value={same.only.by === 'stage' || same.only.by === 'step' || same.only.by === 'all' ? undefined : same.only.by} onChange={(id) => same.setOnly({ by: same.only.by === id ? 'all' : id })} of={same.sums} />}
        {!instead && !kanban && same.band}
        {instead ?? (kanban ? <Kanban def={def} notes={notes} book={book} path={tab.path!} change={change} add={add} laidOut={laidOut} find={find} items={boardMenu} /> : chosen.length ? (
          <div className="d-bar rc-bar" role="toolbar" aria-label={`${chosen.length} selected`} data-picked>
            <b>{chosen.length} selected</b>
            {chosen.length === 2 && <Btn kind="quiet" title="Only what differs between them" onClick={() => openBeside(chosen[0].path, chosen[1].path)}>Side by side</Btn>}
            <Btn kind="quiet" onClick={() => (book.bin(chosen), setPicked(new Set()))}>Delete</Btn>
            <span className="d-gap" />
            <Btn kind="quiet" onClick={() => setPicked(new Set(ofAll(groups).map((r) => r.path)))}>All {n(found)}</Btn>
            <Btn kind="quiet" onClick={() => setPicked(new Set())}>None</Btn>
          </div>
        ) : (
          <div className="d-bar rc-bar" data-many={ways.length > 5 || undefined}>
            {names}
            <Find value={query} onChange={setQuery} box={find} placeholder={`Find in these ${many}`} />
            {chart && <ChartPicks chart={chart} by={[...groupable.map((p) => ({ key: p.key, label: label(p.key) })), ...days]} numbers={fields.filter((f) => f.kind === 'number')} label={label} many={many} onChange={(next) => change({ chart: next })} />}
            {(layout === 'calendar' || layout === 'timeline') && <Pick name="Day" menu={() => days.map((f) => pick(f.key, def.dateProp === f.key, { dateProp: f.key }))}>{def.dateProp ? `Day: ${small(label(def.dateProp))}` : 'Day'}</Pick>}
            {layout === 'timeline' && <Pick name="Last day" menu={() => [{ label: 'No last day', checked: !def.endProp, run: () => change({ endProp: undefined }) }, ...days.map((f) => pick(f.key, def.endProp === f.key, { endProp: f.key }))]}>{def.endProp ? `Last day: ${small(label(def.endProp))}` : 'Last day'}</Pick>}
            {layout === 'map' && <Pick name="Place" menu={() => props.filter((p) => p.kind === 'text').map((p) => pick(p.key, def.placeProp === p.key, { placeProp: p.key }))}>{def.placeProp ? `Place: ${small(label(def.placeProp))}` : 'Place'}</Pick>}
            {(layout === 'gallery' || layout === 'cards') && <Pick name="Picture" menu={() => [{ label: 'No picture', checked: !def.cover, run: () => change({ cover: undefined }) }, ...props.filter((p) => p.kind === 'text').map((p) => pick(p.key, def.cover === p.key, { cover: p.key }))]}>{def.cover ? `Picture: ${small(label(def.cover))}` : 'Picture'}</Pick>}
            <Pop name="Filter" words={filterWords(def.filters, fields)}><Filters filters={def.filters} fields={fields} what={many} onChange={(filters) => change({ filters })} /></Pop>
            {layout !== 'chart' && layout !== 'calendar' && layout !== 'map' && <Pick name="Sort" menu={sortMenu}>{sort ? `Sort: ${small(label(sort.prop))}, ${wayWords(book.kind(sort.prop), sort.dir)}${sortsOf(def).slice(1).map((s) => `, then ${small(label(s.prop))}`).join('')}` : 'Sort'}</Pick>}
            {grouped && <Pick name="Group" menu={groupMenu}>{by ? `Group: ${small(label(by))}` : 'Group'}</Pick>}
            {laidOut}
          </div>
        ))}
        {!instead && !kanban && same.only.by !== 'all' && found.length > 0 && <p className="lb-now" role="status">{n(found)} of {n(rows)} {many}, {same.said}. <Word onClick={() => same.setOnly({ by: 'all' })}>Show them all</Word></p>}
        {!instead && !kanban && laid()}
        {!instead && !kanban && KEYS[layout] && found.length > 0 && <Keys of={[...KEYS[layout], ['/', 'find'], ['Right click', 'everything else']]} />}
      </div>
      {slip === 'columns' ? (
        <Columns
          all={[...props.map((p) => ({ key: p.key, label: label(p.key), note: p.count ? `${p.count} have it` : undefined })), { key: FIELD_FOLDER, label: 'Folder' }, { key: FIELD_MODIFIED, label: 'Changed' }, ...sums.map((key) => ({ key, label: label(key), note: 'Worked out' }))]}
          shown={usesColumns(layout) ? def.columns : def.cardProps}
          say={usesColumns(layout) ? 'Ticked ones show beside the name, in this order. Drag a line to move it.' : 'Up to two show under the name.'}
          onChange={(next) => change(usesColumns(layout) ? { columns: next } : { cardProps: next.slice(-2) })}
          onClose={() => setSlip(null)}
        />
      ) : slip && 'property' in slip ? (
        <PropertySlip
          name={slip.property}
          kind={slip.property ? inferred(slip.property) : 'text'}
          choices={startChoices(slip.property)}
          taken={[...def.columns, ...notes.known.keys()]}
          onKeep={async (key, answer) => {
            await keepProperty(key, answer);
            // The view keeps it too: a column nobody has filled in yet is still a column.
            change(withViewProperty(def, key, SIMPLE[answer.kind] ?? 'text'));
          }}
          onReset={slip.property && (viewPropertyKind(def, slip.property) || propSaid(held, slip.property)) ? () => {
            void forgetProperty(slip.property).catch(showError);
            if (viewPropertyKind(def, slip.property)) change({ properties: Object.fromEntries(Object.entries(def.properties ?? {}).filter(([k]) => k.toLowerCase() !== slip.property.toLowerCase())) });
          } : undefined}
          onClose={() => setSlip(null)}
        />
      ) : slip && 'rename' in slip ? (
        <RenameSlip name={slip.rename} heading={label(slip.rename)} onHeading={(next) => heading(slip.rename, next)} onClose={() => setSlip(null)} />
      ) : slip && 'relations' in slip ? <RollupSlip ask={slip} onClose={() => setSlip(null)} /> : slip && <FormulaSlip ask={slip} onClose={() => setSlip(null)} />}
    </SheetPage>
  );
}
