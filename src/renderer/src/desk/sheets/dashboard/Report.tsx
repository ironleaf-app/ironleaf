// A dashboard, read like a printed report: when it stood so, the words that narrow it, then its pieces on the page.
// Every change is kept as it is made, and Ctrl+Z takes it back.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { addWidgetToGrid, createHistory, duplicateWidgetInGrid, moveWidget, pushHistory, redoHistory, removeWidgetFromGrid, resizeWidget, undoHistory, type DashHistory } from '../../../../../shared/dash-grid';
import type { DashSnapshot } from '../../../../../shared/dash-query';
import { DASH_DATE_PRESETS, EMPTY_DASH_FILTERS, readDashboardV2, WIDGET_KIND_INFO, writeDashboardV2, type DashboardV2, type DashboardWidget, type DashFilterBarState } from '../../../../../shared/dash-widgets';
import type { CanvasBoard } from '../../../../../shared/project-canvas';
import type { MenuItem } from '../../../components/Menu';
import { pick } from '../../../components/Pickers';
import { fuzzyFilter } from '../../../lib/fuzzy';
import * as A from '../../../state/actions';
import { isDashboardPinned, setStartDashboard, togglePinDashboard, useDashPrefs, useDashSnapshot } from '../../../state/dashState';
import { docs } from '../../../state/docs';
import { fileMenu } from '../../../state/menus';
import { showError, toast, useApp } from '../../../state/store';
import type { TabState } from '../../../state/workspace';
import { Btn, Keys, None, Pick, SheetPage, Wait } from '../../kit/parts';
import { chartOf, figuresOf } from './chart';
import { FoundSlip, type Found } from './Found';
import { PieceSlip } from './PieceSlip';
import { Pieces } from './Pieces';
import { Show } from './Show';

const WIDTHS = [['A quarter', 3], ['A third', 4], ['Half', 6], ['Two thirds', 8], ['All the way across', 12]] as const;

/** A dashboard's pieces with the way back: ours to change here, and followed when the file changes elsewhere. */
function useKept(path: string, board: CanvasBoard, v2: DashboardV2) {
  const [history, setHistory] = useState<DashHistory<DashboardV2>>(() => createHistory(v2));
  // What this page wrote itself comes back as a change to the file, and is no news.
  const ours = useRef(new Set<string>());
  useEffect(() => {
    const came = JSON.stringify(v2);
    if (!ours.current.has(came)) setHistory((h) => (JSON.stringify(h.present) === came ? h : createHistory(v2)));
  }, [v2]);
  const keep = useCallback((next: DashHistory<DashboardV2>) => {
    const text = JSON.stringify(writeDashboardV2(board, next.present), null, 2);
    ours.current.add(JSON.stringify(readDashboardV2(JSON.parse(text) as CanvasBoard)));
    setHistory(next);
    void docs.writeThrough(path, text, 'dashboard-v2').catch(showError);
  }, [board, path]);
  return { history, keep };
}

/** As wide as asked, moved left when it would run off the page. */
function widen(all: DashboardWidget[], w: DashboardWidget, to: number): DashboardWidget[] {
  return resizeWidget(w.x + to > 12 ? moveWidget(all.map((x) => (x.id === w.id ? { ...x, w: to } : x)), w.id, 12 - to, w.y) : all, w.id, to, w.h);
}

/** "This month for Mia Tran, as it stood at 3:42 pm." */
export function standing(snapshot: DashSnapshot, f: DashFilterBarState, dated = false): string {
  const at = snapshot.now.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }) + (dated ? ` on ${snapshot.now.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}` : '');
  const when = f.datePreset === 'all' || f.datePreset === 'custom' ? '' : DASH_DATE_PRESETS.find((p) => p.id === f.datePreset)!.label.replace(/ \(.*/, '');
  const only = [when, f.person && `${when ? 'for' : 'For'} ${f.person}`, f.tag && `${when || f.person ? 'tagged' : 'Tagged'} #${f.tag}`].filter(Boolean).join(' ');
  return only ? `${only}, as it stood at ${at}.` : `As it stood at ${at}.`;
}

/** The words of one filter: everything, the first dozen, or a look for another. */
function choices(all: { id: string; label: string }[], now: string | undefined, every: string, set: (id?: string) => void): MenuItem[] {
  const some = all.slice(0, 12);
  const on = all.find((o) => o.id === now);
  return [
    { label: every, checked: !now, run: () => set() },
    { separator: true },
    ...(on && !some.includes(on) ? [on, ...some] : some).map((o) => ({ label: o.label, checked: o.id === now, run: () => set(o.id) })),
    ...(all.length > some.length ? [{ separator: true as const }, { label: 'Look for another', icon: 'search' as const, run: () => void pick({ placeholder: every, items: (q) => fuzzyFilter(all, q, (o) => o.label).map((o) => ({ id: o.id, label: o.label })) }).then((id) => id && set(id)) }] : []),
  ];
}

/** "This month, Mia Tran": what narrows every piece, each in its own word. */
export function Narrow({ filters, snapshot, onChange }: { filters: DashFilterBarState; snapshot: DashSnapshot; onChange(next: DashFilterBarState): void }) {
  const set = (more: Partial<DashFilterBarState>) => onChange({ ...filters, ...more });
  const project = snapshot.projectOptions.find((p) => p.path === filters.project);
  const own = filters.datePreset === 'custom';
  const some = filters.datePreset !== 'all' || filters.person || filters.project || filters.tag;
  return (
    <div className="d-bar rc-narrow">
      <Pick name="Dates" menu={() => DASH_DATE_PRESETS.map((p) => ({ label: p.id === 'custom' ? 'Between two days' : p.label, checked: filters.datePreset === p.id, run: () => set({ datePreset: p.id, ...(p.id === 'custom' ? {} : { dateFrom: undefined, dateTo: undefined }) }) }))}>{own ? 'Between two days' : DASH_DATE_PRESETS.find((p) => p.id === filters.datePreset)!.label}</Pick>
      {own && <><input type="date" className="d-box" aria-label="From" value={filters.dateFrom ?? ''} onChange={(e) => set({ dateFrom: e.target.value || undefined })} /><input type="date" className="d-box" aria-label="To" value={filters.dateTo ?? ''} onChange={(e) => set({ dateTo: e.target.value || undefined })} /></>}
      <Pick name="Whose" menu={() => choices(snapshot.peopleOptions.map((p) => ({ id: p, label: p })), filters.person, 'Everyone', (person) => set({ person }))}>{filters.person || 'Everyone'}</Pick>
      <Pick name="Project" menu={() => choices(snapshot.projectOptions.map((p) => ({ id: p.path, label: p.name })), filters.project, 'Every project', (id) => set({ project: id }))}>{project?.name ?? (filters.project ? 'A project that’s gone' : 'Every project')}</Pick>
      <Pick name="Tag" menu={() => choices(snapshot.tagOptions.map((t) => ({ id: t, label: `#${t}` })), filters.tag, 'Any tag', (tag) => set({ tag }))}>{filters.tag ? `#${filters.tag}` : 'Any tag'}</Pick>
      {some && <Btn kind="quiet" onClick={() => onChange(EMPTY_DASH_FILTERS)}>Show everything</Btn>}
    </div>
  );
}

export function Report({ tab, path, board, v2, onCanvas }: { tab: TabState; path: string; board: CanvasBoard; v2: DashboardV2; onCanvas?(): void }) {
  const canEdit = useApp((s) => s.canEdit);
  const prefs = useDashPrefs();
  const { history, keep } = useKept(path, board, v2);
  const now = history.present;
  const filters = now.filters ?? EMPTY_DASH_FILTERS;
  const { snapshot, cache, loading, refresh } = useDashSnapshot(useMemo(() => now.widgets.flatMap((w) => w.data?.viewPath ?? []), [now.widgets]));
  const [found, setFound] = useState<Found | null>(null);
  const [slip, setSlip] = useState<DashboardWidget | 'new' | null>(null);
  const [showing, setShowing] = useState(false);
  const page = useRef<HTMLDivElement>(null);
  const title = A.titleOf(path);

  const commit = (widgets: DashboardWidget[]) => keep(pushHistory(history, { ...now, widgets }));
  const back = () => history.past.length && keep(undoHistory(history));
  const again = () => history.future.length && keep(redoHistory(history));
  // A toast's Undo works on the page as it is when it is pressed.
  const latest = useRef(back);
  latest.current = back;
  const undo = { label: 'Undo', run: () => void latest.current() };
  const change = (w: DashboardWidget, more: Partial<DashboardWidget>) => commit(now.widgets.map((x) => (x.id === w.id ? { ...x, ...more } : x)));
  /** After a piece arrives or moves, the keys carry on from it. */
  const goTo = (id: string) => requestAnimationFrame(() => page.current?.querySelector<HTMLElement>(`[data-grip="${id}"]`)?.focus());

  const menu = (w: DashboardWidget): MenuItem[] => {
    const counted = WIDGET_KIND_INFO[w.kind].dataBacked;
    return [
      ...(w.kind !== 'divider' ? [{ label: 'Change it', icon: 'pencil' as const, run: () => setSlip(w) }] : []),
      ...(w.kind === 'chart' && !w.needsSetup ? [{ label: 'See the figures', icon: 'table' as const, run: () => setFound(figuresOf(w, chartOf({ piece: w, snapshot, cache, filters }))) }] : counted && !w.needsSetup ? [{ label: 'See what it counts', icon: 'list' as const, run: () => setFound({ name: w.title, items: cache.dataset(w, snapshot, filters).items }) }] : []),
      { separator: true },
      { heading: 'How wide' },
      ...WIDTHS.map(([label, n]) => ({ label, checked: w.w === n, disabled: n < WIDGET_KIND_INFO[w.kind].minW, run: () => commit(widen(now.widgets, w, n)) })),
      ...(counted ? [{ separator: true as const }, { label: 'Follow the words at the top', checked: !w.ignoreFilters, run: () => change(w, { ignoreFilters: w.ignoreFilters ? undefined : true }) }] : []),
      { separator: true },
      { label: 'Make a copy', icon: 'copy', run: () => { const { widgets, created } = duplicateWidgetInGrid(now.widgets, w.id); commit(widgets); if (created) goTo(created.id); } },
      { label: 'Take it off', icon: 'trash', danger: true, run: () => (commit(removeWidgetFromGrid(now.widgets, w.id)), toast(`Took off “${w.title}”.`, undo)) },
    ];
  };

  const save = async (as: 'printPage' | 'savePicture') => {
    try {
      const saved = await (await import('./paper'))[as](page.current!, title, standing(snapshot, filters, true));
      if (saved) toast(`Saved ${saved.split(/[\\/]/).pop()}.`, { label: 'Show it', run: () => void window.nv.exports.reveal(saved) });
    } catch (err) {
      showError(err);
    }
  };
  const own = (): MenuItem[] => [
    { label: 'Undo', icon: 'undo', hotkey: 'Ctrl+Z', disabled: !history.past.length, run: back },
    { label: 'Redo', hotkey: 'Ctrl+Shift+Z', disabled: !history.future.length, run: again },
    { separator: true },
    { label: 'Show on a big screen', icon: 'present', run: () => setShowing(true) },
    { label: 'Save as a picture', icon: 'image', disabled: loading || !now.widgets.length, run: () => void save('savePicture') },
    { label: 'Print or save as a PDF', icon: 'download', run: () => void save('printPage') },
    { separator: true },
    { label: isDashboardPinned(path) ? 'Unpin it' : 'Pin it', icon: 'pin', run: () => togglePinDashboard(path) },
    { label: 'Open the app on this page', checked: prefs.startPage === path, run: () => setStartDashboard(prefs.startPage === path ? null : path) },
    ...(onCanvas ? [{ label: 'Open its cards on a canvas', icon: 'canvas' as const, run: onCanvas }] : []),
    { separator: true },
    ...fileMenu(path),
  ];

  return (
    <SheetPage tab={tab} room="wide" className="rc" title={title} lede={now.widgets.length ? standing(snapshot, filters) : undefined} acts={canEdit && now.widgets.length > 0 && <Btn kind="main" onClick={() => setSlip('new')}>Add</Btn>} menu={own}>
      <div
        ref={page}
        onKeyDown={(e) => {
          if (!(e.ctrlKey || e.metaKey) || (e.target as HTMLElement).closest('input, textarea, select')) return;
          const k = e.key.toLowerCase();
          if (k !== 'z' && k !== 'y') return;
          e.preventDefault();
          e.stopPropagation();
          void (k === 'y' || e.shiftKey ? again() : back());
        }}
      >
        {now.widgets.length > 0 ? (
          <>
            <Narrow filters={filters} snapshot={snapshot} onChange={(next) => keep({ ...history, present: { ...now, filters: next } })} />
            {loading ? <Wait lines={9} name="Counting it up" /> : <div className="rc">
              <Pieces widgets={now.widgets} from={path} snapshot={snapshot} cache={cache} filters={filters} onFound={setFound} onChanged={refresh} edit={canEdit ? { move: commit, set: setSlip, menu } : undefined} />
            </div>}
            {canEdit && <Keys of={[['← → ↑ ↓', 'move the piece you are on'], ['Shift+arrows', 'size it'], ['Enter', 'what can be done'], ['Ctrl+Z', 'take it back']]} />}
          </>
        ) : (
          <None title="An empty page" act={canEdit && <Btn kind="main" onClick={() => setSlip('new')}>Add the first piece</Btn>}>Put a figure, a chart or a list on it, and it stays up to date with your notes and tasks.</None>
        )}
      </div>
      {found && <FoundSlip found={found} onClose={() => setFound(null)} onChanged={refresh} />}
      {slip && (
        <PieceSlip
          piece={slip === 'new' ? undefined : slip}
          from={path}
          filters={filters}
          onClose={() => setSlip(null)}
          onKeep={(w) => {
            const isNew = slip === 'new';
            setSlip(null);
            commit(isNew ? addWidgetToGrid(now.widgets, w) : now.widgets.map((x) => (x.id === w.id ? w : x)));
            goTo(w.id);
          }}
        />
      )}
      {showing && <Show first={path} v2={now} onKeep={(showMode) => canEdit && keep({ ...history, present: { ...now, showMode } })} onClose={() => setShowing(false)} />}
    </SheetPage>
  );
}
