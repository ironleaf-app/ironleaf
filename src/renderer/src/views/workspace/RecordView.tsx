// Records as a table, a board, a list, cards, a timeline, a month or a chart, with one row above them that says what is
// on. Every pack and project draws its records with this; how it all looks is desk/sheets/view.

import { useContext, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { type FieldType, chartData, defaultDateField, defaultFields, noValue, RECORD_FILTER_OPS, RECORD_FILTER_WORDS, RECORD_LAYOUT_WORDS, RECORD_LAYOUTS, recordsAsRows, recordSummaries, runRecordView, suggestChart, type FieldInfo, type RecordFilterOp, type RecordGroup, type RecordLayout, type RecordViewDef } from '../../../../shared/record-views';
import { looksLikeRelation } from '../../../../shared/relation-links';
import { formulaName, isFormulaKey, isRollupKey, rollupName } from '../../../../shared/views';
import { KIND_WORDS, type RecordKind, type WsRecord } from '../../../../shared/workspace-records';
import type { IconName } from '../../components/Icon';
import { openMenu, type MenuItem } from '../../components/Menu';
import { Btn, None, Pick, Tool } from '../../desk/kit/parts';
import { listWords, Pop, Tests, testWords, type FieldOf } from '../../desk/sheets/view/Bar';
import type { Group } from '../../desk/sheets/view/book';
import { Chart, ChartPicks } from '../../desk/sheets/view/Chart';
import { Columns } from '../../desk/sheets/view/Columns';
import { Grid } from '../../desk/sheets/view/Grid';
import { Lanes } from '../../desk/sheets/view/Lanes';
import { Cards, List } from '../../desk/sheets/view/Lines';
import { Month } from '../../desk/sheets/view/Month';
import { Span } from '../../desk/sheets/view/Span';
import { FormulaSlip, RollupSlip, tryFormula, type FormulaAsk, type RollupAsk } from '../../desk/sheets/view/Sums';
import { totalItems, totalWords, wayWords } from '../../desk/sheets/view/totals';
import { lateWord } from '../../desk/sheets/view/values';
import { fileUrl, isImage } from '../../lib/resolve';
import { ModuleFills } from '../../state/moduleFills';
import { useRecordBook } from './recordBook';
import { recordColumnLabel, recordSummaryChoices, withoutRecordFormula, withoutRecordRollup, withRecordFormula, withRecordRollup, withRecordSummary } from './recordColumns';
import { moneyText, useRecords } from './recordParts';

const LAYOUT_ICON: Record<RecordLayout, IconName> = { table: 'table', board: 'board', list: 'list', gallery: 'grid', timeline: 'timeline', calendar: 'calendar', chart: 'chart' };

export interface RecordViewProps {
  def: RecordViewDef;
  /** The records this view can show (the project's, or the vault's). */
  records: WsRecord[];
  onChange(def: RecordViewDef): void;
  /** "Save as…": a section of the project's own, or a view over the whole vault. */
  onSaveAs?(def: RecordViewDef, where: 'section' | 'vault'): void;
  onReset?(): void;
  onRemove?(): void;
  /** A new record of a kind from its first words (true when written). */
  onAdd?(kind: RecordKind, words: string): Promise<boolean>;
  addKinds?: RecordKind[];
  /** Drawn in place of the records' own timeline (a project's Plan). */
  timeline?: ReactNode;
  /** The view's title shows as a heading (a section with several views). */
  titled?: boolean;
  /** The layout alone, for a page that brings its own row (the Meetings calendar's month). */
  bare?: boolean;
  /** The "Fills itself" line stays off (a page with several views says it once, on the first empty one). */
  hideFills?: boolean;
  /** How many things the rows are, when several rows are one thing (a bill on each day it falls: one bill). */
  counted?(rows: WsRecord[]): number;
}

const small = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const asField = (f: FieldInfo): FieldOf => ({ key: f.key, label: f.label, kind: f.type, values: f.values });
const opsOf = (f: FieldOf | undefined): RecordFilterOp[] => (f?.kind === 'date' ? ['is', 'before', 'after', 'empty', 'not-empty'] : f?.kind === 'number' || f?.kind === 'money' ? ['is', 'is-not', 'gt', 'lt', 'empty', 'not-empty'] : RECORD_FILTER_OPS.filter((op) => !['gt', 'lt', 'before', 'after'].includes(op)));
const bare = (op: string) => noValue(op as RecordFilterOp);
const sayOp = (op: string) => RECORD_FILTER_WORDS[op as RecordFilterOp];

export function RecordView({ def: given, records, onChange, onSaveAs, onReset, onRemove, onAdd, addKinds = [], timeline, titled, hideFills, counted, bare: alone }: RecordViewProps) {
  const ctx = useRecords();
  const fills = useContext(ModuleFills)?.fills ?? '';
  const def = useMemo(() => (given.fields.length ? given : { ...given, fields: defaultFields(given.kinds) }), [given]);
  const run = useMemo(() => runRecordView(records, def), [records, def]);
  const book = useRecordBook(ctx, def, run);
  const change = (patch: Partial<RecordViewDef>) => onChange({ ...given, ...patch });
  const [adding, setAdding] = useState<RecordKind | null>(null);
  const [slip, setSlip] = useState<'columns' | FormulaAsk | RollupAsk | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const ofKind = useMemo(() => records.filter((r) => def.kinds.includes(r.kind)), [records, def.kinds]);
  const fields = useMemo(() => ctx.fields.filter((f) => ['due_group', 'kind', 'project'].includes(f.key) || ofKind.some((r) => r.fields[f.key] !== undefined)), [ctx.fields, ofKind]);
  const tests = useMemo(() => fields.map(asField), [fields]);
  const summaries = useMemo(() => recordSummaries(run.rows, def), [run.rows, def]);
  const groupable = fields.filter((f) => f.type === 'status' || f.type === 'person' || f.type === 'bool' || (f.type === 'text' && f.values.length > 1 && f.values.length <= 20));
  const sums = [...Object.keys(def.formulas ?? {}).map((n) => `formula.${n}`), ...Object.keys(def.rollups ?? {}).map((n) => `rollup.${n}`)];
  const words = def.kinds.length === 1 ? KIND_WORDS[def.kinds[0]] : { one: 'Record', many: 'Records' };
  const many = words.many.toLowerCase();
  const cols = useMemo(() => def.fields.filter((f) => f !== def.groupBy), [def.fields, def.groupBy]);
  const { layout } = def;
  const chart = def.chart ?? suggestChart(records, def.kinds);

  // ── Groups ──
  const asGroup = (g: RecordGroup): Group<WsRecord> => {
    const folded = def.collapsed?.includes(g.key);
    const by = def.groupBy!;
    return {
      ...g,
      label: lateWord(g.label),
      folded,
      fold: () => change({ collapsed: folded ? def.collapsed!.filter((k) => k !== g.key) : [...(def.collapsed ?? []), g.key] }),
      take: (r) => {
        if (!def.kinds.includes(r.kind) || !book.can(r, by) || String(r.fields[by] ?? '').toLowerCase() === g.key.toLowerCase()) return null;
        return { words: g.key ? `Set ${small(recordColumnLabel(by))} to ${small(g.label)}` : `Clear ${small(recordColumnLabel(by))}`, run: () => book.set(r, by, g.key || null) };
      },
    };
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const groups = useMemo(() => (def.groupBy ? run.groups.map(asGroup) : [{ key: '', label: '', rows: run.rows }]), [run, given, onChange, book]);
  const lanes = () => {
    // Every value the field has, so a column that empties can still be let go on.
    const has = new Set(run.groups.map((g) => g.key));
    const more = run.groups.length < 8 ? (ctx.fields.find((f) => f.key === def.groupBy)?.values ?? []).filter((v) => !has.has(v) && !/^(overdue|due today)$/i.test(v)).slice(0, Math.max(0, 7 - run.groups.length)) : [];
    return [...run.groups, ...more.map((v) => ({ key: v, label: v, rows: [] as WsRecord[] }))].map(asGroup).map((g) => ({ ...g, put: (r: WsRecord) => g.take?.(r)?.run() }));
  };

  // ── What the row above says and offers ──
  const layoutItems = (): MenuItem[] => RECORD_LAYOUTS.map((l) => ({
    label: RECORD_LAYOUT_WORDS[l],
    icon: LAYOUT_ICON[l],
    checked: l === layout,
    run: () => change({
      layout: l,
      ...(l === 'board' && !def.groupBy ? { groupBy: groupable.find((f) => f.key === 'status')?.key ?? groupable[0]?.key } : {}),
      ...((l === 'timeline' || l === 'calendar') && !def.dateField ? { dateField: defaultDateField(records, def.kinds) } : {}),
      ...(l === 'chart' && !def.chart ? { chart } : {}),
    }),
  }));
  const sortItems = (field: string): MenuItem[] => (['asc', 'desc'] as const).map((dir) => ({ label: wayWords(book.kind(field), dir).replace(/^./, (c) => c.toLocaleUpperCase('en-AU')), checked: def.sort?.field === field && def.sort.dir === dir, run: () => change({ sort: { field, dir } }) }));
  const sortMenu = (): MenuItem[] => [
    { label: 'As written', checked: !def.sort, run: () => change({ sort: undefined }) },
    ...['title', ...fields.filter((f) => f.type !== 'long').map((f) => f.key), ...sums].map((f) => ({ label: recordColumnLabel(f), checked: def.sort?.field === f, submenu: sortItems(f) })),
  ];
  const groupMenu = (): MenuItem[] => [
    { heading: layout === 'board' ? 'A column for each' : 'Under each' },
    ...(layout === 'board' ? [] : [{ label: 'Not grouped', checked: !def.groupBy, run: () => change({ groupBy: undefined }) }]),
    ...[...groupable.map((f) => f.key), ...sums].map((f) => ({ label: recordColumnLabel(f), checked: def.groupBy === f, run: () => change({ groupBy: f, collapsed: [], groupOrder: [] }) })),
  ];
  const dayMenu = (key: 'dateField' | 'endField'): MenuItem[] => [
    ...(key === 'endField' ? [{ label: 'No last day', checked: !def.endField, run: () => change({ endField: undefined }) }] : []),
    ...fields.filter((f) => f.type === 'date').map((f) => ({ label: f.label, checked: def[key] === f.key, run: () => change({ [key]: f.key }) })),
  ];
  const numbers = fields.filter((f) => f.type === 'number' || f.type === 'money');
  const formula = (name?: string) => setSlip({
    name,
    many,
    expr: name ? def.formulas?.[name] ?? '' : '',
    fields: fields.map(({ key, label }) => ({ key, label })),
    others: Object.keys(def.formulas ?? {}).filter((n) => n !== name),
    try: (expr) => tryFormula(recordsAsRows(run.rows.slice(0, 3)), Object.fromEntries(Object.entries(def.formulas ?? {}).filter(([n]) => n !== name)), expr),
    keep: (n, expr) => change(withRecordFormula(def, n, expr, name)),
    drop: name ? () => change(withoutRecordFormula(def, name)) : undefined,
  } satisfies FormulaAsk);
  const rollup = (name?: string) => {
    const joins = (f: FieldInfo) => looksLikeRelation(run.rows.slice(0, 40).map((r) => r.fields[f.key]));
    setSlip({
      name,
      many,
      now: name ? def.rollups?.[name] : undefined,
      relations: [{ key: 'links', label: 'What it links to' }, ...[...fields].sort((a, b) => Number(joins(b)) - Number(joins(a))).map(({ key, label }) => ({ key, label }))],
      fields: [{ key: 'title', label: 'Name' }, ...fields.map(({ key, label }) => ({ key, label }))],
      try: (preview) => {
        const tried = runRecordView(records, { ...def, rollups: { preview } });
        return tried.rows.slice(0, 3).map((r) => ({ name: r.title, value: tried.rolled?.[r.id]?.preview }));
      },
      keep: (n, r) => change(withRecordRollup(def, n, r, name)),
      drop: name ? () => change(withoutRecordRollup(def, name)) : undefined,
    } satisfies RollupAsk);
  };
  const addMenu = (): MenuItem[] => [
    ...fields.filter((f) => !def.fields.includes(f.key)).slice(0, 40).map((f) => ({ label: f.label, run: () => change({ fields: [...def.fields, f.key] }) })),
    ...sums.filter((k) => !def.fields.includes(k)).map((k) => ({ label: recordColumnLabel(k), hint: 'Worked out', run: () => change({ fields: [...def.fields, k] }) })),
    { separator: true },
    { label: 'Work one out with a formula', icon: 'math', run: () => formula() },
    { label: 'Add one up from what each links to', icon: 'link', run: () => rollup() },
  ];
  const headMenu = (col: string): MenuItem[] => [
    ...sortItems(col).map((m) => ({ ...m, icon: 'sort' as const })),
    ...(col === 'title' ? [] : [
      { label: 'Group by this', icon: 'layers' as const, run: () => change({ groupBy: col }) },
      { label: 'Hide this column', icon: 'eye' as const, run: () => change({ fields: def.fields.filter((c) => c !== col) }) },
    ]),
    ...(isFormulaKey(col) ? [{ label: 'Change the formula', icon: 'math' as const, run: () => formula(formulaName(col)) }] : isRollupKey(col) ? [{ label: 'Change the rollup', icon: 'link' as const, run: () => rollup(rollupName(col)) }] : []),
    { label: 'Sum up', icon: 'chart', submenu: totalMenu(col).slice(1) },
  ];
  const totalMenu = (col: string) => {
    const kind = book.kind(col);
    return totalItems(recordSummaryChoices(['number', 'money', 'date', 'status', 'person', 'bool', 'long'].includes(kind) ? (kind as FieldType) : 'text'), def.summaries?.[col], (how) => change(withRecordSummary(def, col, how)));
  };
  const count = counted ? counted(run.rows) : run.rows.length;
  const countWords = `${count} ${(count === 1 ? words.one : words.many).toLowerCase()}`;
  const more = (): MenuItem[] => [
    { label: 'What each one shows', icon: 'eye', run: () => setSlip('columns') },
    { label: 'Show what’s done too', icon: 'check', checked: !!def.showDone, run: () => change({ showDone: !def.showDone }) },
    ...(onSaveAs ? [{ separator: true as const }, { label: 'Save as a section of this project', icon: 'views' as const, run: () => onSaveAs(def, 'section') }, { label: 'Save as a view of every project', icon: 'vault' as const, run: () => onSaveAs(def, 'vault') }] : []),
    ...(onReset || onRemove ? [{ separator: true as const }] : []),
    ...(onReset ? [{ label: 'Back to how it was made', icon: 'undo' as const, run: onReset }] : []),
    ...(onRemove ? [{ label: 'Remove this view', icon: 'trash' as const, danger: true, run: onRemove }] : []),
  ];

  // With nothing here and nothing left out there is nothing to sort or filter: the words below say what to do instead.
  const empty = count === 0 && layout !== 'chart' && !(layout === 'timeline' && timeline);
  const quiet = alone || (count === 0 && run.hidden === 0);
  const chosen = run.rows.filter((r) => picked.has(r.id));
  const canAdd = ctx.canEdit && !!onAdd && addKinds.length > 0;
  const add = (at: HTMLElement) => (addKinds.length === 1 ? setAdding(addKinds[0]) : openMenu(at, addKinds.map((k) => ({ label: `New ${KIND_WORDS[k].one.toLowerCase()}`, run: () => setAdding(k) }))));

  return (
    <section className="rc" aria-label={def.title}>
      {quiet ? titled && !alone && <div className="d-bar rc-bar"><h3 className="d-sub">{def.title}</h3></div> : chosen.length ? (
        <div className="d-bar" role="toolbar" aria-label={`${chosen.length} selected`} data-picked>
          <b>{chosen.length} selected</b>
          <Btn kind="quiet" onClick={() => (book.bin(chosen), setPicked(new Set()))}>Delete</Btn>
          <span className="d-gap" />
          <Btn kind="quiet" onClick={() => setPicked(new Set(run.rows.filter(book.owns).map((r) => r.id)))}>All {run.rows.filter(book.owns).length}</Btn>
          <Btn kind="quiet" onClick={() => setPicked(new Set())}>None</Btn>
        </div>
      ) : (
        <div className="d-bar rc-bar">
          {titled && <h3 className="d-sub">{def.title}</h3>}
          <span className="d-count">{countWords}{run.hidden > 0 && <>, {run.hidden} not shown</>}</span>
          <span className="d-gap" />
          <Pick name="Laid out as" menu={layoutItems}>{RECORD_LAYOUT_WORDS[layout]}</Pick>
          {layout === 'chart' ? (
            <ChartPicks chart={chart} by={[...groupable, ...fields.filter((f) => f.type === 'date')]} numbers={numbers} label={recordColumnLabel} many={many} onChange={(next) => change({ chart: next })} />
          ) : (layout === 'timeline' && timeline) ? null : (
            <>
              {(layout === 'timeline' || layout === 'calendar') && <Pick name="Day" menu={() => dayMenu('dateField')}>{`Day: ${small(recordColumnLabel(def.dateField ?? 'date'))}`}</Pick>}
              {layout === 'timeline' && <Pick name="Last day" menu={() => dayMenu('endField')}>{def.endField ? `Last day: ${small(recordColumnLabel(def.endField))}` : 'Last day'}</Pick>}
            </>
          )}
          {!(layout === 'timeline' && timeline) && (
            <Pop name="Filter" words={def.filters.length ? `Filter: ${listWords(def.filters.map((f) => testWords({ ...f, value: f.value ?? '' }, tests, sayOp, bare)))}` : 'Filter'}>
              <Tests tests={def.filters.map((f) => ({ ...f, value: f.value ?? '' }))} fields={tests} ops={opsOf} words={sayOp} bare={bare} what={many} except={!def.showDone && run.hidden > 0 ? 'what is done' : undefined} onChange={(next) => change({ filters: next.map((t) => ({ field: t.field, op: t.op as RecordFilterOp, ...(t.value ? { value: t.value } : {}) })) })} />
            </Pop>
          )}
          {layout !== 'chart' && layout !== 'calendar' && !(layout === 'timeline' && timeline) && (
            <>
              <Pick name="Sort" menu={sortMenu}>{def.sort ? `Sort: ${small(recordColumnLabel(def.sort.field))}, ${wayWords(book.kind(def.sort.field), def.sort.dir)}` : 'Sort'}</Pick>
              <Pick name="Group" menu={groupMenu}>{def.groupBy ? `Group: ${small(recordColumnLabel(def.groupBy))}` : 'Group'}</Pick>
            </>
          )}
          {canAdd && <Btn onClick={(e) => add(e.currentTarget)}>New</Btn>}
          <Tool icon="more" name="More for this view" onClick={(e) => openMenu(e.currentTarget, more())} />
        </div>
      )}
      {adding && onAdd && <AddLine kind={adding} onAdd={(w) => onAdd(adding, w)} close={() => setAdding(null)} />}
      {empty ? (
        <None
          title={run.hidden && !(def.showDone && def.filters.length) ? `Nothing to show: ${run.hidden === 1 ? 'one is' : `${run.hidden} are`} done or filtered out.` : run.hidden ? `Nothing in ${def.title} yet.` : `No ${listOr(def.kinds.map((k) => KIND_WORDS[k].many.toLowerCase()))} yet.`}
          act={
            run.hidden && !def.showDone ? <Btn onClick={() => change({ showDone: true })}>Show what’s done</Btn>
            : canAdd && !run.hidden && !adding ? <Btn onClick={(e) => add(e.currentTarget)}>{`Add ${/^[aeiou]/i.test(KIND_WORDS[addKinds[0]].one) ? 'an' : 'a'} ${KIND_WORDS[addKinds[0]].one.toLowerCase()}`}</Btn>
            : undefined
          }
        >
          {fills && !hideFills && !run.hidden ? fills : undefined}
        </None>
      ) : layout === 'table' ? (
        <Grid
          book={book}
          name={def.title}
          groups={groups}
          cols={cols}
          sort={def.sort && { col: def.sort.field, dir: def.sort.dir }}
          heads={{
            sort: (col) => change({ sort: def.sort?.field !== col ? { field: col, dir: 'asc' } : def.sort.dir === 'asc' ? { field: col, dir: 'desc' } : undefined }),
            more: { menu: headMenu, add: addMenu, order: (next) => change({ fields: def.groupBy && def.fields.includes(def.groupBy) ? [def.groupBy, ...next] : next }) },
          }}
          total={(col) => (col === 'title' && !def.summaries?.title ? countWords : totalWords(summaries[col], def.summaries?.[col], book.kind(col) === 'money' ? moneyText : undefined))}
          totalMenu={totalMenu}
          widths={`${def.kinds.join('+')}:${def.title}`}
          picked={picked}
          onPick={run.rows.some(book.owns) ? setPicked : undefined}
        />
      ) : layout === 'board' ? (
        def.groupBy ? <Lanes book={book} name={def.title} lanes={lanes()} cols={cols} /> : <None title="A board needs something to make its columns from">Pick a value from Group, such as status, and each gets a column.</None>
      ) : layout === 'list' ? (
        <List book={book} groups={groups} cols={cols} />
      ) : layout === 'gallery' ? (
        <Cards book={book} groups={groups} cols={cols} cover={cover} />
      ) : layout === 'timeline' ? (
        (timeline ?? <Span book={book} groups={groups} col={def.dateField ?? 'date'} endCol={def.endField} />)
      ) : layout === 'calendar' ? (
        <Month book={book} rows={run.rows} col={def.dateField ?? 'date'} />
      ) : (
        <Chart book={book} spec={chart} data={chartData(records, { ...def, chart })} find={(id) => ctx.byId.get(id) ?? records.find((r) => r.id === id)} cols={cols} />
      )}
      {slip === 'columns' ? (
        <Columns
          all={[...fields.map((f) => ({ key: f.key, label: f.label })), ...sums.map((key) => ({ key, label: recordColumnLabel(key), note: 'Worked out' }))]}
          shown={def.fields}
          say="Ticked ones show beside the name, in this order. Drag a line to move it."
          onChange={(next) => change({ fields: next })}
          onClose={() => setSlip(null)}
        />
      ) : slip && 'relations' in slip ? <RollupSlip ask={slip} onClose={() => setSlip(null)} /> : slip && <FormulaSlip ask={slip} onClose={() => setSlip(null)} />}
    </section>
  );
}

const listOr = (all: string[]) => (all.length > 1 ? `${all.slice(0, -1).join(', ')} or ${all[all.length - 1]}` : all[0]);

/** A picture kept in the vault shows itself on its card. */
const cover = (r: WsRecord) => r.kind === 'file' && r.path && isImage(r.path) && !r.ref && <img className="rc-cover" src={fileUrl(r.path)} alt="" loading="lazy" decoding="async" draggable={false} onError={(e) => void (e.currentTarget.hidden = true)} />;

/** One line to write new ones in, one after another. */
function AddLine({ kind, onAdd, close }: { kind: RecordKind; onAdd(words: string): Promise<boolean>; close(): void }) {
  const box = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const noun = KIND_WORDS[kind].one.toLowerCase();
  const add = async (e: FormEvent) => {
    e.preventDefault();
    const words = box.current!.value.trim();
    if (!words || busy) return;
    setBusy(true);
    const ok = await onAdd(words).finally(() => setBusy(false));
    if (ok && box.current) box.current.value = '';
    box.current?.focus();
  };
  return (
    <form className="rc-add" onSubmit={add} onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), close())}>
      <input ref={box} className="d-box" autoFocus placeholder={`New ${noun}: what is it?`} aria-label={`New ${noun}`} />
      <button type="submit" className="d-btn" data-kind="main" disabled={busy}>Add</button>
      <Btn onClick={close}>Done</Btn>
    </form>
  );
}
