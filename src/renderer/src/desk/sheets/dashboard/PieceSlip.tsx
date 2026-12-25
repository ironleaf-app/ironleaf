// Making a piece, or changing one: what it is, what it counts, and the piece itself beside the form, already filled with
// your own notes and tasks.

import { useMemo, useState, type ReactNode } from 'react';
import { availablePropsForSource, resolveWidgetDataset } from '../../../../../shared/dash-query';
import { createDefaultWidget, EMPTY_DASH_FILTERS, newWidgetId, WIDGET_KIND_INFO, type DashboardWidget, type DashChartType, type DashFilterBarState, type DashMeasureOp, type WidgetButtonAction, type WidgetDataConfig, type WidgetKind } from '../../../../../shared/dash-widgets';
import { isViewPath, viewName } from '../../../../../shared/views';
import { pickFile } from '../../../components/Pickers';
import { isImage } from '../../../lib/resolve';
import * as A from '../../../state/actions';
import { useDashSnapshot } from '../../../state/dashState';
import { useApp, usePrefs } from '../../../state/store';
import { Btn, Field, PickOne, Slip, Switch, Tool } from '../../kit/parts';
import type { FieldOf } from '../view/Bar';
import { Columns } from '../view/Columns';
import { Filters } from '../view/Filters';
import { usedIn } from '../view/notes';
import { Pieces } from './Pieces';

const KINDS: [string, [WidgetKind, string][]][] = [
  ['Figures', [['number', 'A figure'], ['goal', 'A goal'], ['progress', 'How far along'], ['countdown', 'Days to go']]],
  ['Laid out', [['chart', 'A chart'], ['table', 'A table'], ['board', 'A board'], ['calendar', 'A calendar'], ['timeline', 'A timeline']]],
  ['Work', [['tasks', 'Tasks'], ['workload', 'Who has what'], ['upcoming', 'Coming up'], ['recent', 'Changed lately']]],
  ['Words', [['text', 'Words'], ['note', 'A note'], ['picture', 'A picture'], ['heading', 'A heading'], ['divider', 'A rule']]],
  ['To press', [['capture', 'A line to write on'], ['buttons', 'Buttons']]],
];
const CHARTS: [DashChartType, string][] = [['bar', 'Bars'], ['stacked', 'Stacked bars'], ['line', 'A line'], ['area', 'A filled line'], ['donut', 'A ring']];
const MEASURES: [DashMeasureOp, string][] = [['count', 'How many there are'], ['sum', 'What a value adds up to'], ['average', 'What it is on average'], ['min', 'The smallest'], ['max', 'The largest']];
const WHICH = [['open', 'Still open'], ['done', 'Done'], ['all', 'All of them']] as const;
const WHEN = [['any', 'Any time'], ['today', 'Today'], ['overdue', 'Late'], ['week', 'This week'], ['upcoming', 'Coming up']] as const;
const DOES: [WidgetButtonAction['action'], string][] = [['new-note', 'Makes a note in'], ['capture-flow', 'Runs the saved action'], ['open-path', 'Opens']];

/** One of many, in the machine's own list. `none` is the way to choose nothing. */
function Choose({ name, value, of, none, onChange }: { name: string; value?: string; of: readonly (readonly [id: string, label: string])[]; none?: string; onChange(next: string | undefined): void }) {
  return (
    <Field name={name}>
      <select className="d-box" value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
        {none !== undefined && <option value="">{none}</option>}
        {of.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        {value && !of.some(([id]) => id === value) && <option value={value}>{value}</option>}
      </select>
    </Field>
  );
}
const Yes = ({ name, on, onChange }: { name: string; on: boolean; onChange(next: boolean): void }) => <div className="rc-yes" data-wide><span>{name}</span><Switch on={on} name={name} onChange={onChange} /></div>;

/** What it would be called if nobody named it: "Late tasks by project". */
function nameFor(w: DashboardWidget, label: (key?: string) => string): string {
  const d = w.data;
  const last = (p?: string) => p?.split('/').pop() || 'all notes';
  const of = !d ? '' : d.source === 'tasks'
    ? { any: { open: 'open tasks', done: 'tasks done', all: 'tasks' }[d.taskStatus ?? 'open'], today: 'tasks for today', overdue: 'late tasks', week: 'tasks for this week', upcoming: 'tasks coming up' }[d.taskWhen ?? 'any']
    : d.source === 'projects' ? 'projects' : d.source === 'view' ? (d.viewPath ? viewName(d.viewPath) : 'a saved view') : d.noteSource?.kind === 'tag' ? `#${d.noteSource.value}` : last(d.noteSource?.value);
  const by = d?.groupBy ? ` by ${label(d.groupBy).toLowerCase()}` : '';
  const measure = d?.measure && d.measure !== 'count' && d.measureProp ? `${label(d.measureProp)}, ` : '';
  const words = { number: measure + of, goal: measure + of, progress: `How far along${by}`, countdown: w.targetLabel || 'Days to go', chart: `${measure}${of}${by}`, table: of, board: `${of}${by}`, calendar: of, timeline: of, tasks: of, workload: 'Who has what', upcoming: 'Coming up', recent: 'Changed lately', text: '', note: w.notePath ? A.titleOf(w.notePath) : 'A note', picture: '', heading: 'A heading', divider: '', capture: 'Write it down', buttons: '' }[w.kind];
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : WIDGET_KIND_INFO[w.kind].label;
}

export function PieceSlip({ piece, from, filters, onKeep, onClose }: { piece?: DashboardWidget; from: string; filters: DashFilterBarState; onKeep(w: DashboardWidget): void; onClose(): void }) {
  const [w, setW] = useState<DashboardWidget>(() => piece ?? createDefaultWidget('number', { id: newWidgetId(), title: '' }));
  const files = useApp((s) => s.files);
  const flows = usePrefs().captureFlows;
  const { snapshot, cache, loading } = useDashSnapshot(useMemo(() => (w.data?.viewPath ? [w.data.viewPath] : []), [w.data?.viewPath]));
  const [columns, setColumns] = useState(false);
  const info = WIDGET_KIND_INFO[w.kind];
  const d: WidgetDataConfig = w.data ?? { source: 'tasks' };
  const set = (more: Partial<DashboardWidget>) => setW((x) => ({ ...x, ...more }));
  const put = (more: Partial<WidgetDataConfig>) => setW((x) => ({ ...x, data: { ...(x.data ?? { source: 'tasks' }), ...more } }));

  const props = useMemo(() => availablePropsForSource(d.source, snapshot, d.noteSource, d.viewPath), [d.source, d.noteSource, d.viewPath, snapshot]);
  const label = (key?: string) => props.find((p) => p.key === key)?.label ?? key ?? '';
  const of = (test: (kind: string) => boolean) => props.filter((p) => test(p.kind)).map((p) => [p.key, p.label] as const);
  const numbers = of((k) => k === 'number' || k === 'currency' || k === 'percent');
  const days = of((k) => k === 'date' || k === 'datetime');
  const all = of(() => true);
  // What the filters offer comes from everything it could count, before they narrow it.
  const fields = useMemo<FieldOf[]>(() => {
    const rows = info.dataBacked ? resolveWidgetDataset({ ...w, data: { ...d, filters: [] } }, snapshot, EMPTY_DASH_FILTERS).rows : [];
    return props.map((p) => ({ key: p.key, label: p.label, kind: p.kind === 'date' || p.kind === 'datetime' ? 'date' : p.kind === 'number' ? 'number' : 'text', get values() { return usedIn(rows, p.key); } }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props, w.kind, d.taskStatus, d.taskWhen]);
  const views = files.filter((f) => isViewPath(f.rel) || /\.base$/i.test(f.rel)).map((f) => [f.rel, viewName(f.rel)] as const);
  const named = nameFor(w, label);
  const shown = { ...w, title: w.title.trim() || named };

  /** Another kind keeps what was chosen so far, when it counts things too. */
  const turn = (kind: WidgetKind) => {
    const next = createDefaultWidget(kind, { id: w.id, title: w.title, ...(kind === 'text' ? { markdown: '' } : {}), ...(kind === 'countdown' ? { targetLabel: undefined } : {}) });
    const { source, noteSource, viewPath, filters: only } = d;
    setW(next.data && w.data && source !== 'tasks' ? { ...next, data: { ...next.data, source, noteSource, viewPath, filters: only } } : next);
  };
  const choose = async (key: 'notePath' | 'picturePath') => {
    const paths = files.map((f) => f.rel).filter((p) => (key === 'notePath' ? /\.md$/i.test(p) : isImage(p)));
    const path = await pickFile(key === 'notePath' ? 'Which note?' : 'Which picture?', paths, A.titleOf);
    if (path) set({ [key]: path });
  };
  const button = (i: number, more: Partial<WidgetButtonAction>) => set({ buttons: w.buttons!.map((b, j) => (j === i ? { ...b, ...more } : b)) });
  const keep = () => {
    const { needsSetup: _, setupHint: __, ...rest } = shown;
    onKeep(rest as DashboardWidget);
  };
  const chosen = (path: string | undefined, none: string, go: () => void): ReactNode => <button type="button" className="d-box rc-chosen" autoFocus={!path} onClick={go}>{path ? A.titleOf(path) : none}</button>;

  return (
    <Slip wide onClose={onClose} name={piece ? `Change ${piece.title}` : 'Add to this page'} className="rc-maker">
      <form className="d-slip-in" data-new={!piece || undefined} onSubmit={(e) => (e.preventDefault(), keep())}>
        <h2>{piece ? piece.title : 'Add to this page'}</h2>
        {!piece && (
          <div className="rc-kinds" role="radiogroup" aria-label="What to add">
            {KINDS.map(([group, kinds]) => (
              <div key={group}>
                <h3>{group}</h3>
                {kinds.map(([kind, name]) => <label key={kind}><input type="radio" name="kind" checked={w.kind === kind} autoFocus={kind === 'number'} onChange={() => turn(kind)} />{name}</label>)}
              </div>
            ))}
          </div>
        )}
        <div className="d-form">
          {info.dataBacked && (
            <>
              <div data-wide><PickOne name="What it counts" value={d.source} onChange={(source) => put({ source, filters: [], groupBy: undefined, stackBy: undefined, measureProp: undefined, measure: 'count', columns: undefined, viewPath: source === 'view' ? views[0]?.[0] : undefined })} of={[{ id: 'tasks', label: 'Tasks' }, { id: 'notes', label: 'Notes' }, { id: 'projects', label: 'Projects' }, ...(views.length || d.source === 'view' ? [{ id: 'view' as const, label: 'A saved view' }] : [])]} /></div>
              {d.source === 'tasks' && <Choose name="Which" value={d.taskStatus ?? 'open'} of={WHICH} onChange={(v) => put({ taskStatus: v as 'open' })} />}
              {d.source === 'tasks' && <Choose name="Due" value={d.taskWhen ?? 'any'} of={WHEN} onChange={(v) => put({ taskWhen: v as 'any' })} />}
              {d.source === 'notes' && (
                <Field name="From">
                  <select className="d-box" value={d.noteSource && d.noteSource.kind !== 'all' ? `${d.noteSource.kind}:${d.noteSource.value}` : ''} onChange={(e) => put({ noteSource: e.target.value ? { kind: e.target.value.split(':')[0] as 'folder', value: e.target.value.slice(e.target.value.indexOf(':') + 1) } : { kind: 'all' } })}>
                    <option value="">Every note</option>
                    <optgroup label="A folder">{snapshot.folderOptions.map((f) => <option key={f} value={`folder:${f}`}>{f.replaceAll('/', ' / ')}</option>)}</optgroup>
                    <optgroup label="A tag">{snapshot.tagOptions.map((t) => <option key={t} value={`tag:${t}`}>#{t}</option>)}</optgroup>
                  </select>
                </Field>
              )}
              {d.source === 'view' && <Choose name="Which view" value={d.viewPath} of={views} onChange={(viewPath) => put({ viewPath })} />}
            </>
          )}
          {w.kind === 'chart' && <Choose name="Drawn as" value={w.chartType ?? 'bar'} of={CHARTS} onChange={(v) => set({ chartType: v as DashChartType })} />}
          {w.kind === 'progress' && <Choose name="Drawn as" value={w.progressStyle ?? 'bars'} of={[['bars', 'Lines'], ['rings', 'Rings']]} onChange={(v) => set({ progressStyle: v as 'rings' })} />}
          {(w.kind === 'chart' || w.kind === 'board' || w.kind === 'progress') && <Choose name={w.kind === 'board' ? 'A column for each' : 'One for each'} value={d.groupBy ?? (w.kind === 'progress' ? undefined : d.source === 'tasks' && w.kind !== 'board' ? 'project' : 'status')} none={w.kind === 'progress' ? 'Nothing, all of it as one' : undefined} of={all} onChange={(groupBy) => put({ groupBy })} />}
          {w.kind === 'chart' && w.chartType === 'stacked' && <Choose name="Split by" value={d.stackBy ?? (d.source === 'tasks' ? 'status' : 'priority')} of={all} onChange={(stackBy) => put({ stackBy })} />}
          {(w.kind === 'number' || w.kind === 'goal' || w.kind === 'chart') && (numbers.length > 0 || (d.measure ?? 'count') !== 'count') && (
            <>
              <Choose name="What it says" value={d.measure ?? 'count'} of={MEASURES} onChange={(v) => put({ measure: v as DashMeasureOp, measureProp: v === 'count' ? undefined : d.measureProp ?? numbers[0]?.[0] })} />
              {(d.measure ?? 'count') !== 'count' && <Choose name="Of" value={d.measureProp} of={numbers} onChange={(measureProp) => put({ measureProp })} />}
            </>
          )}
          {(w.kind === 'number' || w.kind === 'goal') && (
            <>
              <Field name="Aim for"><input className="d-box" type="number" value={w.target ?? ''} placeholder="No target" onChange={(e) => set({ target: e.target.value === '' ? undefined : Number(e.target.value) })} /></Field>
              <div className="rc-two">
                <Field name="Before it"><input className="d-box" value={w.prefix ?? ''} placeholder="$" onChange={(e) => set({ prefix: e.target.value || undefined })} /></Field>
                <Field name="After it"><input className="d-box" value={w.unit ?? ''} placeholder="kg" onChange={(e) => set({ unit: e.target.value || undefined })} /></Field>
              </div>
            </>
          )}
          {(w.kind === 'calendar' || w.kind === 'timeline' || w.kind === 'upcoming') && <Choose name={w.kind === 'timeline' ? 'From its' : 'Its day'} value={d.dateProp ?? 'due'} of={days} onChange={(dateProp) => put({ dateProp })} />}
          {w.kind === 'timeline' && <Choose name="To its" value={d.endProp} none="Nothing, it is one day" of={days} onChange={(endProp) => put({ endProp })} />}
          {w.kind === 'table' && <Field name="Columns"><button type="button" className="d-box rc-chosen" onClick={() => setColumns(true)}>{(d.columns ?? []).map(label).join(', ') || 'As the notes have them'}</button></Field>}
          {w.kind === 'text' && <div data-wide><Field name="Words" help="A line starting with # is a heading, one starting with - is a point."><textarea className="d-box" rows={7} autoFocus={!!piece} value={w.markdown ?? ''} onChange={(e) => set({ markdown: e.target.value })} /></Field></div>}
          {w.kind === 'note' && <Field name="Note">{chosen(w.notePath, 'Choose a note', () => void choose('notePath'))}</Field>}
          {w.kind === 'picture' && (
            <>
              <Field name="Picture">{chosen(w.picturePath, 'Choose a picture', () => void choose('picturePath'))}</Field>
              <Choose name="Shown" value={w.pictureFit ?? 'contain'} of={[['contain', 'All of it'], ['cover', 'Filling its space']]} onChange={(v) => set({ pictureFit: v as 'cover' })} />
              <Field name="Under it"><input className="d-box" value={w.pictureCaption ?? ''} placeholder="A few words, if it needs them" onChange={(e) => set({ pictureCaption: e.target.value || undefined })} /></Field>
            </>
          )}
          {w.kind === 'countdown' && (
            <>
              <Field name="The day"><input className="d-box" type="date" value={w.targetDate ?? ''} onChange={(e) => set({ targetDate: e.target.value || undefined })} /></Field>
              <Field name="Counting from"><input className="d-box" type="date" value={w.startDate ?? ''} onChange={(e) => set({ startDate: e.target.value || undefined })} /></Field>
              <Field name="What happens then"><input className="d-box" value={w.targetLabel ?? ''} placeholder="The cafe opens" onChange={(e) => set({ targetLabel: e.target.value || undefined })} /></Field>
            </>
          )}
          {w.kind === 'capture' && (
            <>
              <Choose name="It makes" value={w.captureKind ?? 'task'} of={[['task', 'A task'], ['note', 'A note']]} onChange={(v) => set({ captureKind: v as 'note' })} />
              <Choose name="In" value={w.captureProject} none="The inbox" of={snapshot.projectOptions.map((p) => [p.path, p.name] as const)} onChange={(captureProject) => set({ captureProject })} />
            </>
          )}
          {w.kind === 'buttons' && (
            <div data-wide className="rc-buttons">
              {(w.buttons ?? []).map((b, i) => (
                <div key={b.id}>
                  <input className="d-box" aria-label="What it says" value={b.label} onChange={(e) => button(i, { label: e.target.value })} />
                  <select className="d-box" aria-label="What it does" value={b.action} onChange={(e) => button(i, { action: e.target.value as 'new-note', target: '' })}>{DOES.map(([id, words]) => <option key={id} value={id}>{words}</option>)}{!DOES.some(([id]) => id === b.action) && <option value={b.action}>{b.action === 'pack-action' ? 'Runs a pack’s tool' : 'Runs a command'}</option>}</select>
                  {b.action === 'open-path' ? (
                    <button type="button" className="d-box rc-chosen" onClick={() => void pickFile('What should it open?', files.map((f) => f.rel), A.titleOf).then((target) => target && button(i, { target }))}>{b.target ? A.titleOf(b.target) : 'Choose'}</button>
                  ) : b.action === 'new-note' || b.action === 'capture-flow' ? (
                    <select className="d-box" aria-label="Which" value={b.target ?? ''} onChange={(e) => button(i, { target: e.target.value })}>
                      <option value="">{b.action === 'new-note' ? 'The usual folder' : flows.length ? 'Choose' : 'None saved yet'}</option>
                      {b.action === 'new-note' ? snapshot.folderOptions.map((f) => <option key={f} value={f}>{f.replaceAll('/', ' / ')}</option>) : flows.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                    </select>
                  ) : <span className="d-said">{b.target}</span>}
                  <Tool icon="close" name={`Take off ${b.label}`} onClick={() => set({ buttons: w.buttons!.filter((_, j) => j !== i) })} />
                </div>
              ))}
              <Btn onClick={() => set({ buttons: [...(w.buttons ?? []), { id: newWidgetId('btn'), label: 'New note', action: 'new-note' }] })}>{w.buttons?.length ? 'Another button' : 'Add a button'}</Btn>
            </div>
          )}
          {w.kind !== 'divider' && <Field name={w.kind === 'heading' ? 'Heading' : 'Name'}><input className="d-box" value={w.title} placeholder={named === info.label ? 'No name' : named} onChange={(e) => set({ title: e.target.value })} /></Field>}
          {w.kind === 'heading' && <Field name="Under it"><input className="d-box" value={w.markdown ?? ''} placeholder="A line about this part" onChange={(e) => set({ markdown: e.target.value || undefined })} /></Field>}
          {(w.kind === 'number' || w.kind === 'goal') && <Yes name="Fewer is better" on={!!w.lowerIsBetter} onChange={(on) => set({ lowerIsBetter: on || undefined })} />}
          {w.kind === 'number' && <Yes name="A line for the week" on={w.showSparkline !== false} onChange={(on) => set({ showSparkline: on })} />}
          {info.dataBacked && <Yes name="Follow the words at the top of the page" on={!w.ignoreFilters} onChange={(on) => set({ ignoreFilters: on ? undefined : true })} />}
          {info.dataBacked && <div data-wide><Filters filters={d.filters ?? []} fields={fields} what={d.source === 'tasks' ? 'tasks' : d.source === 'projects' ? 'projects' : 'notes'} onChange={(next) => put({ filters: next })} /></div>}
        </div>
        <div className="rc-try" aria-label="How it will look" inert>
          {!loading && <Pieces widgets={[{ ...shown, x: 0, y: 0, w: 12 }]} from={from} snapshot={snapshot} cache={cache} filters={filters} onFound={() => {}} onChanged={() => {}} />}
        </div>
        <div className="d-slip-acts">
          <Btn kind="quiet" onClick={onClose}>Cancel</Btn>
          <button type="submit" className="d-btn" data-kind="main">{piece ? 'Keep the change' : 'Put it on the page'}</button>
        </div>
      </form>
      {columns && <Columns say="Ticked ones are the table’s columns, in this order." all={props.map((p) => ({ key: p.key, label: p.label }))} shown={d.columns ?? []} onChange={(next) => put({ columns: next })} onClose={() => setColumns(false)} />}
    </Slip>
  );
}
