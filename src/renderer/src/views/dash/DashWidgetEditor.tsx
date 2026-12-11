// Native <dialog> widget builder (with visual gallery + live preview) and side-by-side live
// inspector for editing existing widgets directly beside the dashboard grid.

import { useEffect, useMemo, useRef, useState } from 'react';
import { availablePropsForSource, DashQueryCache, type DashSnapshot } from '../../../../shared/dash-query';
import {
  createDefaultWidget,
  DASH_CHART_WORDS,
  DASH_MEASURE_WORDS,
  newWidgetId,
  WIDGET_KIND_INFO,
  type DashboardWidget,
  type DashChartType,
  type DashDataSourceKind,
  type DashFilterBarState,
  type DashMeasureOp,
  type WidgetButtonAction,
  type WidgetDataConfig,
  type WidgetKind,
} from '../../../../shared/dash-widgets';
import { FILTER_OPS, FILTER_WORDS, isViewPath, noValueOp, viewName, type FilterOp, type ViewFilter } from '../../../../shared/views';
import { Icon } from '../../components/Icon';
import { isImage } from '../../lib/resolve';
import { useApp, usePrefs } from '../../state/store';
import { DashWidgetBody } from './DashWidgets';

const WIDGET_GROUPS: { title: string; kinds: WidgetKind[] }[] = [
  { title: 'Numbers and goals', kinds: ['number', 'goal', 'progress', 'countdown'] },
  { title: 'Charts and views', kinds: ['chart', 'table', 'board', 'calendar', 'timeline'] },
  { title: 'Work and people', kinds: ['tasks', 'workload', 'upcoming', 'recent'] },
  { title: 'Content and layout', kinds: ['capture', 'buttons', 'text', 'note', 'picture', 'heading', 'divider'] },
];

function WidgetKindThumb({ kind }: { kind: WidgetKind }) {
  return (
    <svg className="biz-dash-kind-thumb" viewBox="0 0 64 34" width="64" height="34" aria-hidden="true">
      {kind === 'number' && (
        <>
          <rect x="4" y="4" width="24" height="4" rx="2" fill="currentColor" opacity="0.35" />
          <rect x="4" y="13" width="22" height="10" rx="2" fill="currentColor" opacity="0.85" />
          <polyline points="32,24 40,20 48,22 54,14 60,12" fill="none" stroke="var(--accent)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {kind === 'goal' && (
        <>
          <path d="M12 28 A20 20 0 0 1 52 28" fill="none" stroke="currentColor" opacity="0.2" strokeWidth="5" strokeLinecap="round" />
          <path d="M12 28 A20 20 0 0 1 46 13" fill="none" stroke="var(--accent)" strokeWidth="5" strokeLinecap="round" />
          <rect x="24" y="21" width="16" height="5" rx="2" fill="currentColor" opacity="0.75" />
        </>
      )}
      {kind === 'progress' && (
        <>
          <circle cx="16" cy="17" r="10" fill="none" stroke="currentColor" opacity="0.18" strokeWidth="3.5" />
          <circle cx="16" cy="17" r="10" fill="none" stroke="var(--accent)" strokeWidth="3.5" strokeDasharray="44 63" strokeLinecap="round" transform="rotate(-90 16 17)" />
          <rect x="33" y="9" width="26" height="4" rx="2" fill="currentColor" opacity="0.2" />
          <rect x="33" y="9" width="18" height="4" rx="2" fill="var(--accent)" />
          <rect x="33" y="20" width="26" height="4" rx="2" fill="currentColor" opacity="0.2" />
          <rect x="33" y="20" width="12" height="4" rx="2" fill="var(--accent)" opacity="0.75" />
        </>
      )}
      {kind === 'countdown' && (
        <>
          <rect x="14" y="6" width="36" height="12" rx="2" fill="var(--accent)" opacity="0.85" />
          <rect x="8" y="23" width="48" height="4" rx="2" fill="currentColor" opacity="0.2" />
          <rect x="8" y="23" width="30" height="4" rx="2" fill="var(--accent)" />
        </>
      )}
      {kind === 'chart' && (
        <>
          <rect x="8" y="18" width="9" height="12" rx="2" fill="var(--accent)" opacity="0.65" />
          <rect x="21" y="10" width="9" height="20" rx="2" fill="var(--accent)" />
          <rect x="34" y="14" width="9" height="16" rx="2" fill="var(--accent)" opacity="0.8" />
          <rect x="47" y="7" width="9" height="23" rx="2" fill="var(--accent)" />
        </>
      )}
      {kind === 'table' && (
        <>
          <rect x="4" y="5" width="56" height="5" rx="1.5" fill="currentColor" opacity="0.25" />
          <rect x="4" y="13" width="56" height="4" rx="1.5" fill="currentColor" opacity="0.14" />
          <rect x="4" y="20" width="56" height="4" rx="1.5" fill="currentColor" opacity="0.14" />
          <rect x="4" y="27" width="40" height="4" rx="1.5" fill="currentColor" opacity="0.14" />
        </>
      )}
      {kind === 'board' && (
        <>
          <rect x="4" y="5" width="16" height="24" rx="2" fill="currentColor" opacity="0.14" />
          <rect x="24" y="5" width="16" height="24" rx="2" fill="currentColor" opacity="0.14" />
          <rect x="44" y="5" width="16" height="24" rx="2" fill="currentColor" opacity="0.14" />
          <rect x="6" y="8" width="12" height="5" rx="1.5" fill="var(--accent)" opacity="0.8" />
          <rect x="26" y="8" width="12" height="5" rx="1.5" fill="currentColor" opacity="0.4" />
          <rect x="46" y="8" width="12" height="5" rx="1.5" fill="currentColor" opacity="0.4" />
        </>
      )}
      {kind === 'calendar' && (
        <>
          {[0, 1, 2, 3, 4].map((c) =>
            [0, 1, 2].map((r) => (
              <rect
                key={`${c}-${r}`}
                x={6 + c * 11}
                y={5 + r * 9}
                width="8"
                height="6"
                rx="1.5"
                fill={c === 2 && r === 1 ? 'var(--accent)' : 'currentColor'}
                opacity={c === 2 && r === 1 ? 0.9 : 0.2}
              />
            )),
          )}
        </>
      )}
      {kind === 'timeline' && (
        <>
          <rect x="6" y="7" width="26" height="5" rx="2" fill="var(--accent)" />
          <rect x="20" y="15" width="32" height="5" rx="2" fill="var(--accent)" opacity="0.7" />
          <rect x="12" y="23" width="22" height="5" rx="2" fill="var(--accent)" opacity="0.5" />
          <line x1="34" y1="4" x2="34" y2="30" stroke="var(--danger)" strokeWidth="1.5" />
        </>
      )}
      {kind === 'tasks' && (
        <>
          {[7, 16, 25].map((y, i) => (
            <g key={y}>
              <rect x="6" y={y - 2} width="6" height="6" rx="1.5" fill={i === 0 ? 'var(--accent)' : 'none'} stroke="currentColor" opacity={i === 0 ? 0.9 : 0.45} strokeWidth="1.4" />
              <rect x="16" y={y - 1} width={i === 1 ? 34 : 40} height="4" rx="2" fill="currentColor" opacity="0.3" />
            </g>
          ))}
        </>
      )}
      {kind === 'workload' && (
        <>
          {[8, 17, 26].map((y, i) => (
            <g key={y}>
              <circle cx="10" cy={y} r="3.5" fill="var(--accent)" opacity="0.75" />
              <rect x="18" y={y - 2} width={38 - i * 8} height="4" rx="2" fill="var(--accent)" opacity={0.85 - i * 0.2} />
            </g>
          ))}
        </>
      )}
      {kind === 'upcoming' && (
        <>
          {[7, 16, 25].map((y) => (
            <g key={y}>
              <rect x="6" y={y - 2} width="12" height="5" rx="1.5" fill="var(--accent)" opacity="0.65" />
              <rect x="22" y={y - 1.5} width="34" height="4" rx="2" fill="currentColor" opacity="0.28" />
            </g>
          ))}
        </>
      )}
      {kind === 'recent' && (
        <>
          {[8, 17, 26].map((y, i) => (
            <g key={y}>
              <circle cx="9" cy={y} r="2.2" fill="currentColor" opacity="0.45" />
              <rect x="15" y={y - 2} width={36 - i * 6} height="4" rx="2" fill="currentColor" opacity="0.28" />
            </g>
          ))}
        </>
      )}
      {kind === 'capture' && (
        <>
          <rect x="6" y="7" width="18" height="5" rx="2" fill="var(--accent)" opacity="0.45" />
          <rect x="6" y="16" width="38" height="10" rx="2" fill="none" stroke="currentColor" opacity="0.35" strokeWidth="1.5" />
          <rect x="47" y="16" width="11" height="10" rx="2" fill="var(--accent)" />
        </>
      )}
      {kind === 'buttons' && (
        <>
          <rect x="6" y="11" width="24" height="12" rx="3" fill="var(--accent)" opacity="0.85" />
          <rect x="34" y="11" width="24" height="12" rx="3" fill="currentColor" opacity="0.2" />
        </>
      )}
      {kind === 'text' && (
        <>
          <rect x="6" y="7" width="30" height="4.5" rx="2" fill="currentColor" opacity="0.55" />
          <rect x="6" y="15" width="52" height="3.5" rx="1.5" fill="currentColor" opacity="0.25" />
          <rect x="6" y="22" width="44" height="3.5" rx="1.5" fill="currentColor" opacity="0.25" />
        </>
      )}
      {kind === 'note' && (
        <>
          <rect x="8" y="4" width="48" height="26" rx="2" fill="none" stroke="currentColor" opacity="0.25" strokeWidth="1.4" />
          <rect x="13" y="9" width="22" height="4" rx="1.5" fill="currentColor" opacity="0.5" />
          <rect x="13" y="16" width="36" height="3" rx="1.5" fill="currentColor" opacity="0.25" />
          <rect x="13" y="22" width="28" height="3" rx="1.5" fill="currentColor" opacity="0.25" />
        </>
      )}
      {kind === 'picture' && (
        <>
          <rect x="6" y="5" width="52" height="24" rx="2" fill="currentColor" opacity="0.12" />
          <circle cx="18" cy="13" r="3" fill="var(--accent)" opacity="0.7" />
          <polyline points="10,27 25,16 36,23 45,14 55,27" fill="none" stroke="currentColor" opacity="0.45" strokeWidth="1.8" strokeLinejoin="round" />
        </>
      )}
      {kind === 'heading' && (
        <>
          <rect x="6" y="10" width="36" height="6" rx="2" fill="currentColor" opacity="0.75" />
          <rect x="6" y="20" width="48" height="3.5" rx="1.5" fill="currentColor" opacity="0.28" />
        </>
      )}
      {kind === 'divider' && (
        <line x1="6" y1="17" x2="58" y2="17" stroke="currentColor" opacity="0.4" strokeWidth="2" strokeLinecap="round" />
      )}
    </svg>
  );
}

export function DashWidgetEditor({
  initial,
  isNew,
  mode = 'dialog',
  boardPath,
  snapshot,
  filters,
  onLiveChange,
  onSave,
  onClose,
}: {
  initial: DashboardWidget;
  isNew: boolean;
  mode?: 'dialog' | 'inspector';
  boardPath: string;
  snapshot: DashSnapshot;
  filters: DashFilterBarState;
  onLiveChange?(widget: DashboardWidget): void;
  onSave(widget: DashboardWidget): void;
  onClose(): void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<DashboardWidget>(() => {
    const copy = structuredClone(initial);
    // While editing in the picker, show live data preview immediately instead of the setup gate.
    delete copy.needsSetup;
    delete copy.setupHint;
    return copy;
  });

  // Reset draft when switching selected widget in inspector mode
  useEffect(() => {
    const copy = structuredClone(initial);
    delete copy.needsSetup;
    delete copy.setupHint;
    setDraft(copy);
  }, [initial.id]);

  const files = useApp((s) => s.files);
  const captureFlows = usePrefs().captureFlows;
  const previewCache = useMemo(() => new DashQueryCache(), []);

  useEffect(() => {
    if (mode !== 'dialog') return;
    const el = dialogRef.current;
    if (el && !el.open) el.showModal();
  }, [mode]);

  const info = WIDGET_KIND_INFO[draft.kind];
  const data: WidgetDataConfig = draft.data ?? { source: 'tasks', taskStatus: 'open', measure: 'count' };

  const savedViews = useMemo(() => files.filter((f) => isViewPath(f.rel)).map((f) => ({ path: f.rel, name: viewName(f.rel) })), [files]);
  const images = useMemo(() => files.filter((f) => isImage(f.rel)).map((f) => f.rel), [files]);
  const noteOptions = useMemo(() => snapshot.notes.slice(0, 300), [snapshot.notes]);

  const propsForSource = useMemo(
    () => (info.dataBacked ? availablePropsForSource(data.source, snapshot, data.noteSource, data.viewPath) : []),
    [info.dataBacked, data.source, data.noteSource, data.viewPath, snapshot],
  );
  const numericProps = useMemo(() => propsForSource.filter((p) => p.kind === 'number'), [propsForSource]);
  const dateProps = useMemo(() => propsForSource.filter((p) => p.kind === 'date' || p.kind === 'datetime'), [propsForSource]);

  function applyDraft(updater: (prev: DashboardWidget) => DashboardWidget) {
    setDraft((prev) => {
      const next = updater(prev);
      if (mode === 'inspector' && onLiveChange) {
        onLiveChange(next);
      }
      return next;
    });
  }

  function patchDraft(patch: Partial<DashboardWidget>) {
    applyDraft((prev) => ({ ...prev, ...patch }));
  }

  function patchData(patch: Partial<WidgetDataConfig>) {
    applyDraft((prev) => ({
      ...prev,
      data: { ...(prev.data ?? { source: 'tasks' }), ...patch },
    }));
  }

  function switchKind(kind: WidgetKind) {
    const fresh = createDefaultWidget(kind, {
      id: draft.id,
      x: draft.x,
      y: draft.y,
      title: draft.title === WIDGET_KIND_INFO[draft.kind].label ? WIDGET_KIND_INFO[kind].label : draft.title,
    });
    applyDraft(() => fresh);
  }

  function addFilter() {
    const firstProp = propsForSource[0]?.key ?? 'status';
    const next: ViewFilter[] = [...(data.filters ?? []), { prop: firstProp, op: 'is', value: '' }];
    patchData({ filters: next });
  }

  function updateFilter(index: number, patch: Partial<ViewFilter>) {
    const next = (data.filters ?? []).map((f, i) => (i === index ? { ...f, ...patch } : f));
    patchData({ filters: next });
  }

  function removeFilter(index: number) {
    patchData({ filters: (data.filters ?? []).filter((_, i) => i !== index) });
  }

  function addButton() {
    const next: WidgetButtonAction[] = [
      ...(draft.buttons ?? []),
      { id: newWidgetId('btn'), label: 'New note', action: 'new-note' },
    ];
    patchDraft({ buttons: next });
  }

  function updateButton(index: number, patch: Partial<WidgetButtonAction>) {
    patchDraft({ buttons: (draft.buttons ?? []).map((b, i) => (i === index ? { ...b, ...patch } : b)) });
  }

  function removeButton(index: number) {
    patchDraft({ buttons: (draft.buttons ?? []).filter((_, i) => i !== index) });
  }

  const formContent = (
    <div className="biz-dash-editor-form">
      {isNew && (
        <fieldset className="biz-dash-ed-section">
          <legend>Widget type</legend>
          <div className="biz-dash-kind-groups">
            {WIDGET_GROUPS.map((group) => (
              <div key={group.title} className="biz-dash-kind-group">
                <span className="biz-dash-kind-group-title">{group.title}</span>
                <div className="biz-dash-kind-grid">
                  {group.kinds.map((k) => (
                    <button
                      key={k}
                      type="button"
                      className={`biz-dash-kind-btn${draft.kind === k ? ' is-active' : ''}`}
                      aria-pressed={draft.kind === k}
                      onClick={() => switchKind(k)}
                    >
                      <WidgetKindThumb kind={k} />
                      <span className="biz-dash-kind-copy">
                        <strong>{WIDGET_KIND_INFO[k].label}</strong>
                        <small>{WIDGET_KIND_INFO[k].summary}</small>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </fieldset>
      )}

      {draft.kind !== 'divider' && (
        <div className="biz-dash-ed-section">
          <label className="biz-dash-field">
            <span>{draft.kind === 'heading' ? 'Heading text' : 'Title'}</span>
            <input
              type="text"
              className="input"
              value={draft.title}
              onChange={(e) => patchDraft({ title: e.currentTarget.value })}
            />
          </label>
          {draft.kind === 'heading' && (
            <label className="biz-dash-field">
              <span>Supporting line (optional)</span>
              <input
                type="text"
                className="input"
                placeholder="Short context under the section title"
                value={draft.markdown ?? ''}
                onChange={(e) => patchDraft({ markdown: e.currentTarget.value || undefined })}
              />
            </label>
          )}
          {info.dataBacked && (
            <label className="biz-dash-toggle-row">
              <input
                type="checkbox"
                checked={!!draft.ignoreFilters}
                onChange={(e) => patchDraft({ ignoreFilters: e.currentTarget.checked || undefined })}
              />
              <span>Ignore whole-dashboard filters</span>
            </label>
          )}
        </div>
      )}

      {draft.kind === 'countdown' && (
        <div className="biz-dash-ed-section">
          <h3>Milestone dates</h3>
          <div className="biz-dash-row-2">
            <label className="biz-dash-field">
              <span>Target date</span>
              <input
                type="date"
                className="input"
                value={draft.targetDate ?? ''}
                onChange={(e) => patchDraft({ targetDate: e.currentTarget.value || undefined })}
              />
            </label>
            <label className="biz-dash-field">
              <span>Start date (optional)</span>
              <input
                type="date"
                className="input"
                value={draft.startDate ?? ''}
                onChange={(e) => patchDraft({ startDate: e.currentTarget.value || undefined })}
              />
            </label>
          </div>
          <label className="biz-dash-field">
            <span>Label</span>
            <input
              type="text"
              className="input"
              placeholder="e.g. Launch day, Handover"
              value={draft.targetLabel ?? ''}
              onChange={(e) => patchDraft({ targetLabel: e.currentTarget.value || undefined })}
            />
          </label>
        </div>
      )}

      {info.dataBacked && (
        <>
          <div className="biz-dash-ed-section">
            <h3>1. Source</h3>
            <div className="biz-dash-seg" role="group" aria-label="Data source">
              {([
                ['tasks', 'Tasks'],
                ['notes', 'Notes'],
                ['projects', 'Projects'],
                ['view', 'Saved view'],
              ] as [DashDataSourceKind, string][]).map(([src, label]) => (
                <button
                  key={src}
                  type="button"
                  className="chip"
                  aria-pressed={data.source === src}
                  onClick={() => patchData({ source: src, filters: [], groupBy: undefined, measureProp: undefined })}
                >
                  {label}
                </button>
              ))}
            </div>

            {data.source === 'tasks' && (
              <div className="biz-dash-row-2">
                <label className="biz-dash-field">
                  <span>Status</span>
                  <select
                    className="select"
                    value={data.taskStatus ?? 'open'}
                    onChange={(e) => patchData({ taskStatus: e.currentTarget.value as WidgetDataConfig['taskStatus'] })}
                  >
                    <option value="open">Open tasks</option>
                    <option value="done">Completed tasks</option>
                    <option value="all">All tasks</option>
                  </select>
                </label>
                <label className="biz-dash-field">
                  <span>When due</span>
                  <select
                    className="select"
                    value={data.taskWhen ?? 'any'}
                    onChange={(e) => patchData({ taskWhen: e.currentTarget.value as WidgetDataConfig['taskWhen'] })}
                  >
                    <option value="any">Any time</option>
                    <option value="today">Today</option>
                    <option value="overdue">Overdue</option>
                    <option value="week">This week</option>
                    <option value="upcoming">Upcoming</option>
                  </select>
                </label>
              </div>
            )}

            {data.source === 'notes' && (
              <div className="biz-dash-row-2">
                <label className="biz-dash-field">
                  <span>Which notes</span>
                  <select
                    className="select"
                    value={data.noteSource?.kind ?? 'all'}
                    onChange={(e) => {
                      const kind = e.currentTarget.value as 'all' | 'folder' | 'tag';
                      patchData({ noteSource: kind === 'all' ? { kind: 'all' } : { kind, value: '' } });
                    }}
                  >
                    <option value="all">All notes</option>
                    <option value="folder">Notes in a folder</option>
                    <option value="tag">Notes with a tag</option>
                  </select>
                </label>
                {data.noteSource?.kind === 'folder' && (
                  <label className="biz-dash-field">
                    <span>Folder</span>
                    <select
                      className="select"
                      value={data.noteSource.value ?? ''}
                      onChange={(e) => patchData({ noteSource: { kind: 'folder', value: e.currentTarget.value } })}
                    >
                      <option value="">Choose a folder…</option>
                      {snapshot.folderOptions.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {data.noteSource?.kind === 'tag' && (
                  <label className="biz-dash-field">
                    <span>Tag</span>
                    <select
                      className="select"
                      value={data.noteSource.value ?? ''}
                      onChange={(e) => patchData({ noteSource: { kind: 'tag', value: e.currentTarget.value } })}
                    >
                      <option value="">Choose a tag…</option>
                      {snapshot.tagOptions.map((t) => (
                        <option key={t} value={t}>
                          #{t}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            )}

            {data.source === 'view' && (
              <label className="biz-dash-field">
                <span>Saved view</span>
                <select
                  className="select"
                  value={data.viewPath ?? ''}
                  onChange={(e) => patchData({ viewPath: e.currentTarget.value || undefined })}
                >
                  <option value="">Choose a saved view…</option>
                  {savedViews.map((v) => (
                    <option key={v.path} value={v.path}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <div className="biz-dash-ed-section">
            <div className="biz-dash-ed-rowhead">
              <h3>2. Filters</h3>
              <button type="button" className="btn" onClick={addFilter}>
                <Icon name="plus" size={14} /> Add filter
              </button>
            </div>
            {(data.filters ?? []).map((f, idx) => (
              <div key={idx} className="biz-dash-filter-edit">
                <select
                  className="select"
                  aria-label="Filter property"
                  value={f.prop}
                  onChange={(e) => updateFilter(idx, { prop: e.currentTarget.value })}
                >
                  {propsForSource.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <select
                  className="select"
                  aria-label="Filter operator"
                  value={f.op}
                  onChange={(e) => updateFilter(idx, { op: e.currentTarget.value as FilterOp })}
                >
                  {FILTER_OPS.filter((op) => op !== 'matches').map((op) => (
                    <option key={op} value={op}>
                      {FILTER_WORDS[op]}
                    </option>
                  ))}
                </select>
                {!noValueOp(f.op) && (
                  <input
                    type="text"
                    className="input"
                    aria-label="Filter value"
                    placeholder="Value"
                    value={f.value ?? ''}
                    onChange={(e) => updateFilter(idx, { value: e.currentTarget.value })}
                  />
                )}
                <button type="button" className="icon-button" aria-label="Remove filter" onClick={() => removeFilter(idx)}>
                  <Icon name="close" size={14} />
                </button>
              </div>
            ))}
          </div>

          {(draft.kind === 'chart' || draft.kind === 'board' || draft.kind === 'progress') && (
            <div className="biz-dash-ed-section">
              <h3>3. Group by</h3>
              <div className="biz-dash-row-2">
                <label className="biz-dash-field">
                  <span>Group by</span>
                  <select
                    className="select"
                    value={data.groupBy ?? ''}
                    onChange={(e) => patchData({ groupBy: e.currentTarget.value || undefined })}
                  >
                    <option value="">None</option>
                    {propsForSource.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>
                {draft.kind === 'chart' && (
                  <label className="biz-dash-field">
                    <span>Chart style</span>
                    <select
                      className="select"
                      value={draft.chartType ?? 'bar'}
                      onChange={(e) => patchDraft({ chartType: e.currentTarget.value as DashChartType })}
                    >
                      {(Object.keys(DASH_CHART_WORDS) as DashChartType[]).map((ct) => (
                        <option key={ct} value={ct}>
                          {DASH_CHART_WORDS[ct]}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {draft.kind === 'progress' && (
                  <label className="biz-dash-field">
                    <span>Display style</span>
                    <select
                      className="select"
                      value={draft.progressStyle ?? 'bars'}
                      onChange={(e) => patchDraft({ progressStyle: e.currentTarget.value as 'bars' | 'rings' })}
                    >
                      <option value="bars">Progress bars</option>
                      <option value="rings">Progress rings</option>
                    </select>
                  </label>
                )}
              </div>
              {draft.kind === 'chart' && draft.chartType === 'stacked' && (
                <label className="biz-dash-field">
                  <span>Stack by</span>
                  <select
                    className="select"
                    value={data.stackBy ?? ''}
                    onChange={(e) => patchData({ stackBy: e.currentTarget.value || undefined })}
                  >
                    <option value="">Choose a second field…</option>
                    {propsForSource.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}

          {(draft.kind === 'number' || draft.kind === 'goal' || draft.kind === 'chart') && (
            <div className="biz-dash-ed-section">
              <h3>{draft.kind === 'chart' ? '4. Measure' : '3. Measure'}</h3>
              <div className="biz-dash-row-2">
                <label className="biz-dash-field">
                  <span>Measure</span>
                  <select
                    className="select"
                    value={data.measure ?? 'count'}
                    onChange={(e) => {
                      const nextM = e.currentTarget.value as DashMeasureOp;
                      patchData({
                        measure: nextM,
                        measureProp: nextM === 'count' ? undefined : (data.measureProp ?? numericProps[0]?.key ?? propsForSource[0]?.key),
                      });
                    }}
                  >
                    {(Object.keys(DASH_MEASURE_WORDS) as DashMeasureOp[]).map((m) => (
                      <option key={m} value={m}>
                        {DASH_MEASURE_WORDS[m]}
                      </option>
                    ))}
                  </select>
                </label>
                {data.measure && data.measure !== 'count' && (
                  <label className="biz-dash-field">
                    <span>Property</span>
                    <select
                      className="select"
                      value={data.measureProp ?? ''}
                      onChange={(e) => patchData({ measureProp: e.currentTarget.value || undefined })}
                    >
                      <option value="">Choose a property…</option>
                      {(numericProps.length ? numericProps : propsForSource).map((p) => (
                        <option key={p.key} value={p.key}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              {(draft.kind === 'number' || draft.kind === 'goal') && (
                <>
                  <div className="biz-dash-row-3">
                    <label className="biz-dash-field">
                      <span>Target</span>
                      <input
                        type="number"
                        className="input"
                        placeholder={draft.kind === 'goal' ? '10' : 'Optional'}
                        value={draft.target ?? ''}
                        onChange={(e) => patchDraft({ target: e.currentTarget.value === '' ? undefined : Number(e.currentTarget.value) })}
                      />
                    </label>
                    <label className="biz-dash-field">
                      <span>Prefix</span>
                      <input
                        type="text"
                        className="input"
                        placeholder="$"
                        value={draft.prefix ?? ''}
                        onChange={(e) => patchDraft({ prefix: e.currentTarget.value || undefined })}
                      />
                    </label>
                    <label className="biz-dash-field">
                      <span>Unit</span>
                      <input
                        type="text"
                        className="input"
                        placeholder="hrs, %"
                        value={draft.unit ?? ''}
                        onChange={(e) => patchDraft({ unit: e.currentTarget.value || undefined })}
                      />
                    </label>
                  </div>
                  {draft.kind === 'number' && (
                    <label className="biz-dash-toggle-row">
                      <input
                        type="checkbox"
                        checked={draft.showSparkline !== false}
                        onChange={(e) => patchDraft({ showSparkline: e.currentTarget.checked })}
                      />
                      <span>Show 7-day trend line</span>
                    </label>
                  )}
                </>
              )}
            </div>
          )}

          {(draft.kind === 'calendar' || draft.kind === 'timeline' || draft.kind === 'upcoming') && (
            <div className="biz-dash-ed-section">
              <h3>Date fields</h3>
              <div className="biz-dash-row-2">
                <label className="biz-dash-field">
                  <span>Date property</span>
                  <select
                    className="select"
                    value={data.dateProp ?? 'due'}
                    onChange={(e) => patchData({ dateProp: e.currentTarget.value || undefined })}
                  >
                    <option value="due">due</option>
                    {(dateProps.length ? dateProps : propsForSource).map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>
                {draft.kind === 'timeline' && (
                  <label className="biz-dash-field">
                    <span>End date (optional)</span>
                    <select
                      className="select"
                      value={data.endProp ?? ''}
                      onChange={(e) => patchData({ endProp: e.currentTarget.value || undefined })}
                    >
                      <option value="">None (single day)</option>
                      {(dateProps.length ? dateProps : propsForSource).map((p) => (
                        <option key={p.key} value={p.key}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            </div>
          )}

          {draft.kind === 'table' && (
            <div className="biz-dash-ed-section">
              <h3>Columns</h3>
              <div className="biz-dash-col-chips">
                {propsForSource.slice(0, 16).map((p) => {
                  const chosen = (data.columns ?? []).includes(p.key);
                  return (
                    <button
                      key={p.key}
                      type="button"
                      className="chip"
                      aria-pressed={chosen}
                      onClick={() => {
                        const current = data.columns ?? [];
                        patchData({ columns: chosen ? current.filter((c) => c !== p.key) : [...current, p.key] });
                      }}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {draft.kind === 'text' && (
        <div className="biz-dash-ed-section">
          <label className="biz-dash-field">
            <span>Markdown content</span>
            <textarea
              className="biz-dash-md-edit"
              rows={6}
              value={draft.markdown ?? ''}
              onChange={(e) => patchDraft({ markdown: e.currentTarget.value })}
            />
          </label>
        </div>
      )}

      {draft.kind === 'note' && (
        <div className="biz-dash-ed-section">
          <label className="biz-dash-field">
            <span>Note to show live</span>
            <select
              className="select"
              value={draft.notePath ?? ''}
              onChange={(e) => patchDraft({ notePath: e.currentTarget.value })}
            >
              <option value="">Choose a note…</option>
              {noteOptions.map((n) => (
                <option key={n.path} value={n.path}>
                  {n.label || n.title} ({n.path})
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {draft.kind === 'picture' && (
        <div className="biz-dash-ed-section">
          <label className="biz-dash-field">
            <span>Picture from vault</span>
            <select
              className="select"
              value={draft.picturePath ?? ''}
              onChange={(e) => patchDraft({ picturePath: e.currentTarget.value })}
            >
              <option value="">Choose an image…</option>
              {images.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>
          <div className="biz-dash-row-2">
            <label className="biz-dash-field">
              <span>Caption</span>
              <input
                type="text"
                className="input"
                value={draft.pictureCaption ?? ''}
                onChange={(e) => patchDraft({ pictureCaption: e.currentTarget.value || undefined })}
              />
            </label>
            <label className="biz-dash-field">
              <span>Fit</span>
              <select
                className="select"
                value={draft.pictureFit ?? 'contain'}
                onChange={(e) => patchDraft({ pictureFit: e.currentTarget.value as 'contain' | 'cover' })}
              >
                <option value="contain">Fit whole picture</option>
                <option value="cover">Fill frame</option>
              </select>
            </label>
          </div>
        </div>
      )}

      {draft.kind === 'buttons' && (
        <div className="biz-dash-ed-section">
          <div className="biz-dash-ed-rowhead">
            <h3>Buttons</h3>
            <button type="button" className="btn" onClick={addButton}>
              <Icon name="plus" size={14} /> Add button
            </button>
          </div>
          {(draft.buttons ?? []).map((btn, idx) => (
            <div key={btn.id} className="biz-dash-btn-edit">
              <input
                type="text"
                className="input"
                aria-label="Button label"
                value={btn.label}
                placeholder="Label"
                onChange={(e) => updateButton(idx, { label: e.currentTarget.value })}
              />
              <select
                className="select"
                aria-label="Button action"
                value={btn.action}
                onChange={(e) => updateButton(idx, { action: e.currentTarget.value as WidgetButtonAction['action'], target: '' })}
              >
                <option value="new-note">Make a note</option>
                <option value="capture-flow">Start a saved action</option>
                <option value="open-path">Open a note</option>
              </select>
              {btn.action === 'new-note' && (
                <select
                  className="select"
                  aria-label="Folder for new note"
                  value={btn.target ?? ''}
                  onChange={(e) => updateButton(idx, { target: e.currentTarget.value })}
                >
                  <option value="">Default folder</option>
                  {snapshot.folderOptions.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              )}
              {btn.action === 'capture-flow' && (
                <select
                  className="select"
                  aria-label="Saved action"
                  value={btn.target ?? ''}
                  onChange={(e) => updateButton(idx, { target: e.currentTarget.value })}
                >
                  <option value="">Choose a saved action…</option>
                  {captureFlows.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              )}
              {btn.action === 'open-path' && (
                <select
                  className="select"
                  aria-label="Note to open"
                  value={btn.target ?? ''}
                  onChange={(e) => updateButton(idx, { target: e.currentTarget.value })}
                >
                  <option value="">Choose a note…</option>
                  {noteOptions.map((n) => (
                    <option key={n.path} value={n.path}>
                      {n.label || n.title}
                    </option>
                  ))}
                </select>
              )}
              <button type="button" className="icon-button" aria-label="Remove button" onClick={() => removeButton(idx)}>
                <Icon name="close" size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      {draft.kind === 'capture' && (
        <div className="biz-dash-ed-section">
          <div className="biz-dash-row-2">
            <label className="biz-dash-field">
              <span>Default type</span>
              <select
                className="select"
                value={draft.captureKind ?? 'task'}
                onChange={(e) => patchDraft({ captureKind: e.currentTarget.value as 'task' | 'note' })}
              >
                <option value="task">Task</option>
                <option value="note">Note</option>
              </select>
            </label>
            <label className="biz-dash-field">
              <span>Default project</span>
              <select
                className="select"
                value={draft.captureProject ?? ''}
                onChange={(e) => patchDraft({ captureProject: e.currentTarget.value || undefined })}
              >
                <option value="">Inbox</option>
                {snapshot.projectOptions.map((p) => (
                  <option key={p.path} value={p.path}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      )}
    </div>
  );

  if (mode === 'inspector') {
    return (
      <aside className="biz-dash-inspector" aria-label={`Edit ${draft.title || info.label}`}>
        <header className="biz-dash-inspector-head">
          <div>
            <h2>{draft.title || info.label}</h2>
            <p className="biz-dash-inspector-sub">{info.label} · updates live</p>
          </div>
          <button type="button" className="icon-button" aria-label="Close widget settings" onClick={onClose}>
            <Icon name="close" size={16} />
          </button>
        </header>
        <div className="biz-dash-inspector-body">{formContent}</div>
        <footer className="biz-dash-inspector-foot">
          <button
            type="button"
            className="btn pri"
            onClick={() => {
              const cleaned = { ...draft, title: draft.title.trim() || info.label };
              delete cleaned.needsSetup;
              delete cleaned.setupHint;
              onSave(cleaned);
            }}
          >
            Done
          </button>
        </footer>
      </aside>
    );
  }

  return (
    <dialog
      ref={dialogRef}
      className="biz-dash-editor"
      aria-labelledby="biz-dash-ed-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      <div className="biz-dash-editor-shell">
        <header className="biz-dash-editor-head">
          <h2 id="biz-dash-ed-title">{isNew ? 'Add widget' : `Edit ${draft.title}`}</h2>
          <button type="button" className="icon-button" aria-label="Close widget editor" onClick={onClose}>
            <Icon name="close" size={16} />
          </button>
        </header>

        <div className="biz-dash-editor-body">
          {formContent}

          <aside className="biz-dash-editor-preview" aria-label="Live widget preview">
            <div className="biz-dash-preview-label">Live preview</div>
            <div className="biz-dash-preview-card">
              {draft.kind !== 'number' && draft.kind !== 'heading' && draft.kind !== 'divider' && (
                <header className="biz-dash-w-head">
                  <h3>{draft.title || info.label}</h3>
                  {draft.ignoreFilters && <span className="biz-dash-own-badge">Own filters</span>}
                </header>
              )}
              <div className="biz-dash-w-body">
                <DashWidgetBody
                  widget={draft}
                  boardPath={boardPath}
                  snapshot={snapshot}
                  cache={previewCache}
                  filters={filters}
                  editing={false}
                  onDrill={() => {}}
                  onTaskChanged={() => {}}
                />
              </div>
            </div>
          </aside>
        </div>

        <footer className="biz-dash-editor-foot">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn pri"
            onClick={() => {
              const cleaned = { ...draft, title: draft.title.trim() || info.label };
              delete cleaned.needsSetup;
              delete cleaned.setupHint;
              onSave(cleaned);
            }}
          >
            {isNew ? 'Add to dashboard' : 'Save changes'}
          </button>
        </footer>
      </div>
    </dialog>
  );
}
