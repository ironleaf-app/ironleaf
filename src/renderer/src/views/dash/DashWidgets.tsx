// Renderers for all 16 dashboard widget types on the 12-column grid.
// Every figure agrees with its drill-down drawer, every date is friendly ("4 Nov"),
// and interactive controls (ticking tasks, moving board cards, quick capture, action buttons)
// save straight to disk with Undo.

import { useEffect, useMemo, useState } from 'react';
import { isoDay } from '../../../../shared/days';
import {
  computeBoardWidget,
  computeCalendarWidget,
  computeChartWidget,
  computeCountdownWidget,
  computeNumberWidget,
  computeProgressWidget,
  computeRecentWidget,
  computeTimelineWidget,
  computeUpcomingAll,
  computeWorkloadWidget,
  formatFigure,
  friendlyDate,
  friendlyRelativeDate,
  type DashDrillItem,
  type DashQueryCache,
  type DashSnapshot,
  type DashTask,
  type WidgetDataset,
} from '../../../../shared/dash-query';
import type { DashboardWidget, DashFilterBarState, WidgetButtonAction } from '../../../../shared/dash-widgets';
import { columnLabel, isField, monthGrid, monthWords, readDate, setNoteProp, valueOf, valueText } from '../../../../shared/views';
import { plural } from '../../../../shared/words';
import { Icon } from '../../components/Icon';
import { hashTint, initials } from '../../lib/projectLook';
import { renderMarkdown, wikilinkFromClick } from '../../lib/markdownRender';
import { fileUrl } from '../../lib/resolve';
import { newNote, openLink, openPath, titleOf, whereNow, whereOf } from '../../state/actions';
import { runCommand } from '../../state/commands';
import { docs } from '../../state/docs';
import { openModal } from '../../state/modals';
import { openModule } from '../../state/modules';
import { setProp } from '../../state/savedViews';
import { getState, loadFiles, loadNotes, showError, toast, useApp, usePrefs } from '../../state/store';
import { DashChart } from './DashChart';
import type { DrillRequest } from './DashDrillDrawer';

export interface WidgetRenderProps {
  widget: DashboardWidget;
  boardPath: string;
  snapshot: DashSnapshot;
  cache: DashQueryCache;
  filters: DashFilterBarState;
  editing: boolean;
  onDrill(req: DrillRequest): void;
  onTaskChanged(): void;
  onUpdateWidget?(patch: Partial<DashboardWidget>): void;
  onConfigure?(): void;
}

const stripFrontmatter = (text: string) => text.replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/, '');

function formatCellValue(raw: unknown, now: Date): string {
  if (raw === null || raw === undefined || raw === '') return '—';
  if (typeof raw === 'boolean') return raw ? 'Yes' : 'No';
  if (typeof raw === 'number') return formatFigure(raw);
  const parsed = readDate(raw, now);
  if (parsed) return friendlyDate(parsed.iso, now);
  return valueText(raw) || '—';
}

// ── 1. Number widget ────────────────────────────────────────────────────────────────────────────────────────────────

function SparklineSvg({ points, tone }: { points: number[]; tone: 'good' | 'bad' | 'flat' }) {
  if (points.length < 2) return null;
  const max = Math.max(1, ...points);
  const min = Math.min(0, ...points);
  const span = Math.max(1, max - min);
  const w = 96;
  const h = 30;
  const step = w / Math.max(1, points.length - 1);
  const coords = points.map((v, i) => `${(i * step).toFixed(1)},${(h - 3 - ((v - min) / span) * (h - 6)).toFixed(1)}`);
  const linePath = `M ${coords.join(' L ')}`;
  const areaPath = `${linePath} L ${w},${h} L 0,${h} Z`;
  const stroke = tone === 'bad' ? 'var(--danger)' : 'var(--accent)';
  return (
    <svg className="biz-dash-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={areaPath} fill={stroke} fillOpacity="0.14" />
      <path d={linePath} fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function NumberWidget({
  widget,
  dataset,
  snapshot,
  filters,
  editing,
  onDrill,
}: {
  widget: DashboardWidget;
  dataset: WidgetDataset;
  snapshot: DashSnapshot;
  filters: DashFilterBarState;
  editing: boolean;
  onDrill(req: DrillRequest): void;
}) {
  const res = useMemo(() => computeNumberWidget(widget, dataset, snapshot, filters), [widget, dataset, snapshot, filters]);
  const targetWidth = res.targetPercent !== undefined ? Math.min(100, Math.max(0, res.targetPercent)) : 0;
  const alertValue = res.lowerIsBetter && res.value > 0;

  return (
    <button
      type="button"
      className={`biz-dash-number-btn${alertValue ? ' is-alert' : ''}`}
      onClick={() =>
        onDrill({
          heading: widget.title,
          totalText: res.formatted,
          items: res.items,
        })
      }
      title="Open the items behind this figure"
    >
      {!editing && (
        <span className="biz-dash-number-top">
          <span className="biz-dash-number-title">{widget.title}</span>
          {widget.ignoreFilters && <span className="biz-dash-own-badge">Own filters</span>}
        </span>
      )}
      <span className="biz-dash-number-main">
        <span className="biz-dash-number-row">
          <span className={`biz-dash-number-val${alertValue ? ' is-late' : ''}`}>{res.formatted}</span>
          {res.deltaLabel && (
            <span className={`biz-dash-delta is-${res.deltaTone}`}>{res.deltaLabel}</span>
          )}
        </span>
        {res.sparkline.length >= 2 && (
          <SparklineSvg points={res.sparkline} tone={alertValue ? 'bad' : res.deltaTone} />
        )}
      </span>
      {res.target !== undefined && res.target > 0 && (
        <span className="biz-dash-target">
          <span className="biz-dash-target-label">
            Target {formatFigure(res.target, { prefix: widget.prefix, unit: widget.unit })} ({res.targetPercent}%)
          </span>
          <span className="biz-dash-bar-track" aria-hidden="true">
            <span className="biz-dash-bar-fill" style={{ width: `${targetWidth}%` }} />
          </span>
        </span>
      )}
      {widget.subtitle && <span className="biz-dash-number-sub">{widget.subtitle}</span>}
    </button>
  );
}

// ── 2. Chart widget ─────────────────────────────────────────────────────────────────────────────────────────────────

function ChartWidget({ widget, dataset, snapshot, onDrill }: { widget: DashboardWidget; dataset: WidgetDataset; snapshot: DashSnapshot; onDrill(req: DrillRequest): void }) {
  const result = useMemo(() => computeChartWidget(widget, dataset, snapshot), [widget, dataset, snapshot]);
  return (
    <DashChart
      chartType={widget.chartType ?? 'bar'}
      result={result}
      title={widget.title}
      prefix={widget.prefix}
      unit={widget.unit}
      onDrill={(label, items, totalText) =>
        onDrill({
          heading: `${widget.title}: ${label}`,
          totalText,
          items,
        })
      }
    />
  );
}

// ── 3. Table widget ─────────────────────────────────────────────────────────────────────────────────────────────────

function TableWidget({ widget, dataset, snapshot, onDrill }: { widget: DashboardWidget; dataset: WidgetDataset; snapshot: DashSnapshot; onDrill(req: DrillRequest): void }) {
  const [sortCol, setSortCol] = useState<string>(widget.data?.sortBy ?? '');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(widget.data?.sortDir ?? 'asc');
  const limit = widget.data?.limit ?? 15;
  const cols = useMemo(() => {
    const raw = widget.data?.columns?.length ? widget.data.columns : dataset.viewDef.columns;
    return raw.filter((c) => c && c !== 'file.title').slice(0, 6);
  }, [widget.data?.columns, dataset.viewDef.columns]);

  const rows = useMemo(() => {
    const list = [...dataset.rows];
    if (sortCol) {
      list.sort((a, b) => {
        const va = valueText(valueOf(a, sortCol));
        const vb = valueText(valueOf(b, sortCol));
        const cmp = va.localeCompare(vb, undefined, { numeric: true, sensitivity: 'base' });
        return sortDir === 'desc' ? -cmp : cmp;
      });
    }
    return list;
  }, [dataset.rows, sortCol, sortDir]);

  if (!rows.length) {
    return <p className="biz-dash-empty">No matching rows yet. Add matching notes or adjust the widget’s filters.</p>;
  }

  function toggleSort(col: string) {
    if (sortCol === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortCol(col);
      setSortDir('asc');
    }
  }

  return (
    <div className="biz-dash-table-wrap" role="region" aria-label={widget.title} tabIndex={0}>
      <table className="biz-dash-table">
        <thead>
          <tr>
            <th scope="col">
              <button type="button" className="biz-dash-th-btn" onClick={() => toggleSort('file.title')}>
                Name {sortCol === 'file.title' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
              </button>
            </th>
            {cols.map((col) => (
              <th key={col} scope="col">
                <button type="button" className="biz-dash-th-btn" onClick={() => toggleSort(col)}>
                  {columnLabel(dataset.viewDef, col)} {sortCol === col ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, limit).map((row) => {
            const task = dataset.taskByKey.get(row.path);
            return (
              <tr key={row.path}>
                <th scope="row">
                  <button
                    type="button"
                    className="biz-dash-row-link"
                    onClick={(e) =>
                      openPath(task ? task.path : row.path, {
                        where: whereOf(e),
                        ...(task ? { line: task.line } : {}),
                        reuse: true,
                      })
                    }
                  >
                    {row.title}
                  </button>
                </th>
                {cols.map((col) => (
                  <td key={col}>{formatCellValue(valueOf(row, col), snapshot.now)}</td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length > limit && (
        <button
          type="button"
          className="biz-dash-more-btn"
          onClick={() =>
            onDrill({
              heading: widget.title,
              totalText: plural(rows.length, 'row'),
              items: dataset.items,
            })
          }
        >
          and {rows.length - limit} more
        </button>
      )}
    </div>
  );
}

// ── 4. Task list widget ─────────────────────────────────────────────────────────────────────────────────────────────

function TasksWidget({
  widget,
  dataset,
  snapshot,
  onDrill,
  onTaskChanged,
}: {
  widget: DashboardWidget;
  dataset: WidgetDataset;
  snapshot: DashSnapshot;
  onDrill(req: DrillRequest): void;
  onTaskChanged(): void;
}) {
  const canEdit = useApp((s) => s.canEdit);
  const limit = widget.data?.limit ?? 15;
  const tasks = dataset.tasks;

  async function toggle(task: DashTask) {
    if (!canEdit) return;
    const nextDone = !task.done;
    try {
      await window.nv.tasks.tick(task.path, task.line, task.text, nextDone);
      onTaskChanged();
      toast(nextDone ? `Ticked “${task.cleanTitle}”.` : `Reopened “${task.cleanTitle}”.`, {
        label: 'Undo',
        run: () => {
          void window.nv.tasks.tick(task.path, task.line, task.text, !nextDone).then(() => onTaskChanged(), showError);
        },
      });
    } catch (err) {
      showError(err);
    }
  }

  if (!tasks.length) {
    return <p className="biz-dash-empty">No matching tasks. Add a tick-box line in any note or use Quick capture.</p>;
  }

  const remaining = tasks.length - limit;

  return (
    <div className="biz-dash-list-wrap">
      <ul className="biz-dash-task-list">
        {tasks.slice(0, limit).map((task) => {
          const dueLabel = task.due ? friendlyRelativeDate(task.due, snapshot.now) : '';
          const where = task.projectName || task.title;
          const isToday = dueLabel === 'Today';
          return (
            <li key={task.key} className={`biz-dash-task-row${task.overdue ? ' is-late' : ''}${task.done ? ' is-done' : ''}`}>
              <button
                type="button"
                className={`check biz-dash-check-btn${task.done ? ' done' : ''}`}
                role="checkbox"
                aria-checked={task.done}
                disabled={!canEdit}
                aria-label={`Mark ${task.cleanTitle} ${task.done ? 'open' : 'done'}`}
                onClick={() => void toggle(task)}
              >
                {task.done ? <Icon name="check" size={11} /> : null}
              </button>
              <button
                type="button"
                className="biz-dash-task-open"
                onClick={(e) => openPath(task.path, { where: whereOf(e), line: task.line, reuse: true })}
              >
                <span className="biz-dash-task-title">{task.cleanTitle}</span>
                <span className="biz-dash-task-meta">
                  {dueLabel && (
                    <span className={task.overdue ? 'biz-dash-late-tag' : isToday ? 'biz-dash-today-tag' : 'biz-dash-meta-date'}>
                      {task.overdue ? `Late, ${dueLabel}` : dueLabel}
                    </span>
                  )}
                  {where && <span className="biz-dash-meta-project">{where}</span>}
                </span>
              </button>
              {task.owner && (
                <span className={`biz-dash-face ${hashTint(task.owner)}`} title={task.owner} aria-label={task.owner}>
                  {initials(task.owner)}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {remaining > 0 && (
        <button
          type="button"
          className="biz-dash-more-btn"
          onClick={() =>
            onDrill({
              heading: widget.title,
              totalText: plural(tasks.length, 'task'),
              items: dataset.items,
            })
          }
        >
          and {remaining} more
        </button>
      )}
    </div>
  );
}

// ── 5. Board widget ─────────────────────────────────────────────────────────────────────────────────────────────────

function BoardWidget({ widget, dataset, snapshot, onTaskChanged }: { widget: DashboardWidget; dataset: WidgetDataset; snapshot: DashSnapshot; onTaskChanged(): void }) {
  const canEdit = useApp((s) => s.canEdit);
  const isTasks = (widget.data?.source ?? 'tasks') === 'tasks';
  const groupBy = widget.data?.groupBy || 'status';
  const groups = useMemo(() => computeBoardWidget(widget, dataset).filter((g) => !g.hidden), [widget, dataset]);

  async function moveTaskLane(task: DashTask, lane: 'todo' | 'doing' | 'done') {
    if (!canEdit) return;
    const mark = lane === 'done' ? 'x' : lane === 'doing' ? '/' : ' ';
    const prevMark = task.done ? 'x' : task.lane === 'doing' ? '/' : ' ';
    try {
      await window.nv.tasks.mark(task.path, task.line, task.text, mark);
      onTaskChanged();
      toast(`Moved “${task.cleanTitle}” to ${lane === 'todo' ? 'To do' : lane === 'doing' ? 'Doing' : 'Done'}.`, {
        label: 'Undo',
        run: () => {
          void window.nv.tasks.mark(task.path, task.line, task.text, prevMark).then(() => onTaskChanged(), showError);
        },
      });
    } catch (err) {
      showError(err);
    }
  }

  if (!dataset.rows.length) {
    return <p className="biz-dash-empty">No items on this board yet. Add notes with a “{groupBy}” property or tasks.</p>;
  }

  return (
    <div className="biz-dash-board" role="list" aria-label={widget.title}>
      {groups.slice(0, 6).map((g) => (
        <section key={g.key || '__none__'} role="listitem" className="biz-dash-board-col">
          <header className="biz-dash-board-col-head">
            <span>{g.label}</span>
            <span className="biz-dash-count-badge">{g.rows.length}</span>
          </header>
          <ul className="biz-dash-board-cards">
            {g.rows.slice(0, 8).map((row) => {
              const task = dataset.taskByKey.get(row.path);
              const due = task ? task.due : readDate(valueOf(row, 'due') ?? valueOf(row, 'date'), snapshot.now)?.iso ?? null;
              return (
                <li key={row.path} className="biz-dash-board-card">
                  <button
                    type="button"
                    className="biz-dash-board-card-open"
                    onClick={(e) => openPath(task ? task.path : row.path, { where: whereOf(e), ...(task ? { line: task.line } : {}), reuse: true })}
                  >
                    <strong>{row.title}</strong>
                    {due && <small>{friendlyRelativeDate(due, snapshot.now)}</small>}
                  </button>
                  {canEdit && isTasks && task && (
                    <div className="biz-dash-board-moves">
                      {task.lane !== 'doing' && (
                        <button type="button" className="biz-dash-mini-btn" onClick={() => void moveTaskLane(task, 'doing')}>
                          Doing
                        </button>
                      )}
                      {task.lane !== 'done' && (
                        <button type="button" className="biz-dash-mini-btn" onClick={() => void moveTaskLane(task, 'done')}>
                          Done
                        </button>
                      )}
                    </div>
                  )}
                  {canEdit && !isTasks && !isField(groupBy) && groups.length > 1 && (
                    <select
                      className="biz-dash-board-select"
                      aria-label={`Move ${row.title}`}
                      value={g.label}
                      onChange={(e) => {
                        const chosen = groups.find((col) => col.label === e.currentTarget.value);
                        if (chosen) void setProp(row.path, groupBy, chosen.value);
                      }}
                    >
                      {groups.map((col) => (
                        <option key={col.key || '__none__'} value={col.label}>
                          {col.label}
                        </option>
                      ))}
                    </select>
                  )}
                </li>
              );
            })}
            {g.rows.length > 8 && <li className="biz-dash-more-note">+{g.rows.length - 8} more</li>}
          </ul>
        </section>
      ))}
    </div>
  );
}

// ── 6. Calendar widget ──────────────────────────────────────────────────────────────────────────────────────────────

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function CalendarWidget({ widget, dataset, snapshot, onDrill }: { widget: DashboardWidget; dataset: WidgetDataset; snapshot: DashSnapshot; onDrill(req: DrillRequest): void }) {
  const todayIso = isoDay(snapshot.now);
  const [cursor, setCursor] = useState(() => ({ y: snapshot.now.getFullYear(), m: snapshot.now.getMonth() }));
  const weeks = useMemo(() => monthGrid(cursor.y, cursor.m, todayIso), [cursor.y, cursor.m, todayIso]);
  const { byDay } = useMemo(() => computeCalendarWidget(widget, dataset, snapshot), [widget, dataset, snapshot]);

  const step = (delta: number) =>
    setCursor(({ y, m }) => {
      const nextM = m + delta;
      if (nextM < 0) return { y: y - 1, m: 11 };
      if (nextM > 11) return { y: y + 1, m: 0 };
      return { y, m: nextM };
    });

  return (
    <div className="biz-dash-cal">
      <div className="biz-dash-cal-head">
        <strong>{monthWords(cursor.y, cursor.m)}</strong>
        <div className="biz-dash-cal-nav">
          <button type="button" className="icon-button" aria-label="Previous month" onClick={() => step(-1)}>
            <Icon name="back" size={14} />
          </button>
          <button type="button" className="btn" onClick={() => setCursor({ y: snapshot.now.getFullYear(), m: snapshot.now.getMonth() })}>
            Today
          </button>
          <button type="button" className="icon-button" aria-label="Next month" onClick={() => step(1)}>
            <Icon name="forward" size={14} />
          </button>
        </div>
      </div>
      <div className="biz-dash-cal-grid" role="grid" aria-label={monthWords(cursor.y, cursor.m)}>
        <div className="biz-dash-cal-row is-head" role="row">
          {WEEKDAYS.map((day) => (
            <span key={day} role="columnheader">
              {day}
            </span>
          ))}
        </div>
        {weeks.map((week) => (
          <div key={week[0].iso} className="biz-dash-cal-row" role="row">
            {week.map((day) => {
              const dayRows = byDay.get(day.iso) ?? [];
              const items: DashDrillItem[] = dayRows.map((r) => {
                const t = dataset.taskByKey.get(r.path);
                return t
                  ? { id: t.key, kind: 'task', title: t.cleanTitle, path: t.path, line: t.line, taskText: t.text, done: t.done, owner: t.owner || undefined, project: t.projectName || undefined, due: t.due }
                  : { id: r.path, kind: 'note', title: r.title, path: r.path, due: day.iso };
              });
              const busyLevel = dayRows.length >= 4 ? 3 : dayRows.length >= 2 ? 2 : dayRows.length === 1 ? 1 : 0;
              return (
                <div
                  key={day.iso}
                  role="gridcell"
                  data-busy={busyLevel || undefined}
                  className={`biz-dash-cal-cell${day.inMonth ? '' : ' is-out'}${day.today ? ' is-today' : ''}`}
                >
                  <div className="biz-dash-cal-cell-top">
                    <span className="biz-dash-cal-num">{day.date}</span>
                    {dayRows.length > 0 && (
                      <button
                        type="button"
                        className="biz-dash-cal-count"
                        aria-label={`${friendlyDate(day.iso, snapshot.now)}: ${plural(dayRows.length, 'item')}`}
                        onClick={() => onDrill({ heading: friendlyDate(day.iso, snapshot.now), items })}
                      >
                        {dayRows.length}
                      </button>
                    )}
                  </div>
                  {dayRows.slice(0, 2).map((r) => {
                    const t = dataset.taskByKey.get(r.path);
                    return (
                      <button
                        key={r.path}
                        type="button"
                        className="biz-dash-cal-item"
                        onClick={(e) => openPath(t ? t.path : r.path, { where: whereOf(e), ...(t ? { line: t.line } : {}), reuse: true })}
                      >
                        {r.title}
                      </button>
                    );
                  })}
                  {dayRows.length > 2 && (
                    <button
                      type="button"
                      className="biz-dash-cal-more"
                      onClick={() => onDrill({ heading: friendlyDate(day.iso, snapshot.now), items })}
                    >
                      +{dayRows.length - 2} more
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

// ── 7. Timeline widget ──────────────────────────────────────────────────────────────────────────────────────────────

function TimelineWidget({ widget, dataset, snapshot }: { widget: DashboardWidget; dataset: WidgetDataset; snapshot: DashSnapshot }) {
  const { spans } = useMemo(() => computeTimelineWidget(widget, dataset, snapshot), [widget, dataset, snapshot]);
  if (!spans.length) {
    return <p className="biz-dash-empty">No dated items for this timeline yet. Add a due or start date property.</p>;
  }
  const toMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
  const todayIso = isoDay(snapshot.now);
  const allDays = spans.flatMap((s) => [toMs(s.start), toMs(s.end)]);
  const minMs = Math.min(toMs(todayIso), ...allDays);
  const maxMs = Math.max(toMs(todayIso), ...allDays);
  const rangeMs = Math.max(86_400_000 * 7, maxMs - minMs);
  const pct = (iso: string) => Math.max(0, Math.min(100, ((toMs(iso) - minMs) / rangeMs) * 100));
  const todayPct = pct(todayIso);

  return (
    <div className="biz-dash-timeline">
      <div className="biz-dash-timeline-axis">
        <span>{friendlyDate(new Date(minMs), snapshot.now)}</span>
        <span>Today ({friendlyDate(todayIso, snapshot.now)})</span>
        <span>{friendlyDate(new Date(maxMs), snapshot.now)}</span>
      </div>
      <ul className="biz-dash-timeline-list">
        {spans.slice(0, 12).map((span) => {
          const left = pct(span.start);
          const right = pct(span.end);
          const width = Math.max(4, right - left);
          const task = dataset.taskByKey.get(span.row.path);
          return (
            <li key={span.row.path} className="biz-dash-timeline-row">
              <button
                type="button"
                className="biz-dash-timeline-label"
                onClick={(e) => openPath(task ? task.path : span.row.path, { where: whereOf(e), ...(task ? { line: task.line } : {}), reuse: true })}
              >
                <span>{span.row.title}</span>
                <small>{span.start === span.end ? friendlyDate(span.start, snapshot.now) : `${friendlyDate(span.start, snapshot.now)} – ${friendlyDate(span.end, snapshot.now)}`}</small>
              </button>
              <div className="biz-dash-timeline-track">
                <span className="biz-dash-timeline-today" style={{ left: `${todayPct}%` }} aria-hidden="true" />
                <button
                  type="button"
                  className="biz-dash-timeline-bar"
                  style={{ left: `${Math.min(94, left)}%`, width: `${Math.min(100 - Math.min(94, left), width)}%` }}
                  aria-label={`${span.row.title}: ${friendlyDate(span.start, snapshot.now)}`}
                  onClick={(e) => openPath(task ? task.path : span.row.path, { where: whereOf(e), ...(task ? { line: task.line } : {}), reuse: true })}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ── 8. Progress widget ──────────────────────────────────────────────────────────────────────────────────────────────

function ProgressRingSvg({ percent, size = 56 }: { percent: number; size?: number }) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const r = 22;
  const c = 2 * Math.PI * r;
  const dash = (clamped / 100) * c;
  return (
    <span className="biz-dash-ring" style={{ inlineSize: size, blockSize: size }}>
      <svg viewBox="0 0 56 56" width={size} height={size} aria-hidden="true">
        <circle cx="28" cy="28" r={r} fill="none" stroke="var(--bg-hover)" strokeWidth="5.5" />
        <circle
          cx="28"
          cy="28"
          r={r}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="5.5"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${c}`}
          transform="rotate(-90 28 28)"
        />
      </svg>
      <span className="biz-dash-ring-pct">{clamped}%</span>
    </span>
  );
}

function ProgressWidget({ widget, dataset, onDrill }: { widget: DashboardWidget; dataset: WidgetDataset; onDrill(req: DrillRequest): void }) {
  const { overall, groups } = useMemo(() => computeProgressWidget(widget, dataset), [widget, dataset]);

  if (!overall.total) {
    return <p className="biz-dash-empty">Nothing to measure yet.</p>;
  }

  const rows = groups.length ? groups.slice(0, 8) : [overall];
  const remaining = groups.length > 8 ? groups.length - 8 : 0;
  const asRings = widget.progressStyle === 'rings' || (!groups.length && widget.h <= 3);

  if (asRings) {
    return (
      <div className={`biz-dash-rings${rows.length === 1 ? ' is-single' : ''}`}>
        {rows.map((row) => (
          <button
            key={row.key}
            type="button"
            className="biz-dash-ring-card"
            onClick={() =>
              onDrill({
                heading: `${widget.title}: ${row.label}`,
                totalText: `${row.percent}% (${row.done} of ${row.total})`,
                items: row.items,
              })
            }
          >
            <ProgressRingSvg percent={row.percent} size={rows.length === 1 ? 64 : 52} />
            <span className="biz-dash-ring-info">
              <strong>{rows.length === 1 ? `${row.done} of ${row.total} done` : row.label}</strong>
              <small>{rows.length === 1 ? `${row.total - row.done} remaining` : `${row.done} of ${row.total}`}</small>
            </span>
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className="biz-dash-list-wrap">
      <ul className="biz-dash-progress-list">
        {rows.map((row) => (
          <li key={row.key}>
            <button
              type="button"
              className="biz-dash-progress-row"
              onClick={() =>
                onDrill({
                  heading: `${widget.title}: ${row.label}`,
                  totalText: `${row.percent}% (${row.done} of ${row.total})`,
                  items: row.items,
                })
              }
            >
              <span className="biz-dash-progress-head">
                <strong>{row.label}</strong>
                <span>{row.percent}% ({row.done} of {row.total})</span>
              </span>
              <span className="biz-dash-bar-track" aria-hidden="true">
                <span className="biz-dash-bar-fill" style={{ width: `${row.percent}%` }} />
              </span>
            </button>
          </li>
        ))}
      </ul>
      {remaining > 0 && (
        <button
          type="button"
          className="biz-dash-more-btn"
          onClick={() =>
            onDrill({
              heading: widget.title,
              totalText: `${overall.percent}% (${overall.done} of ${overall.total})`,
              items: overall.items,
            })
          }
        >
          and {remaining} more
        </button>
      )}
    </div>
  );
}

// ── 9. People and workload widget ───────────────────────────────────────────────────────────────────────────────────

function WorkloadWidget({ widget, dataset, snapshot, onDrill }: { widget: DashboardWidget; dataset: WidgetDataset; snapshot: DashSnapshot; onDrill(req: DrillRequest): void }) {
  const { people, totalItems, totalLate } = useMemo(() => computeWorkloadWidget(dataset, snapshot), [dataset, snapshot]);
  if (!people.length) {
    return <p className="biz-dash-empty">No assigned work matching these filters.</p>;
  }
  const peak = Math.max(1, ...people.map((p) => p.total));
  const shownLimit = 10;
  const remaining = people.length - shownLimit;

  return (
    <div className="biz-dash-list-wrap">
      <div className="biz-dash-workload-legend" aria-hidden="true">
        <span className="biz-dash-wl-key"><span className="biz-dash-wl-dot is-late" />Late</span>
        <span className="biz-dash-wl-key"><span className="biz-dash-wl-dot is-week" />This week</span>
        <span className="biz-dash-wl-key"><span className="biz-dash-wl-dot is-later" />Later</span>
      </div>
      <ul className="biz-dash-workload-list">
        {people.slice(0, shownLimit).map((person) => {
          const lateW = (person.late / peak) * 100;
          const weekW = (person.thisWeek / peak) * 100;
          const laterW = (person.later / peak) * 100;
          return (
            <li key={person.name}>
              <button
                type="button"
                className="biz-dash-workload-row"
                onClick={() =>
                  onDrill({
                    heading: `${person.name}’s workload`,
                    totalText: person.late > 0 ? `${plural(person.total, 'item')}, ${person.late} late` : plural(person.total, 'item'),
                    items: person.items,
                  })
                }
              >
                <span className={`biz-dash-avatar${person.name === 'Unassigned' ? ' is-unassigned' : ` ${hashTint(person.name)}`}`} aria-hidden="true">
                  {person.initials}
                </span>
                <span className="biz-dash-workload-main">
                  <span className="biz-dash-workload-head">
                    <strong>{person.name}</strong>
                    <span className="biz-dash-workload-counts">
                      {person.late > 0 && <span className="biz-dash-late-pill">{person.late} late</span>}
                      {person.thisWeek > 0 && <span>{person.thisWeek} this week</span>}
                      {person.later > 0 && <span>{person.later} later</span>}
                      <strong className="biz-dash-workload-total">{person.total}</strong>
                    </span>
                  </span>
                  <span className="biz-dash-workload-bar" aria-hidden="true">
                    {person.late > 0 && <span className="biz-dash-workload-late" style={{ width: `${lateW}%` }} />}
                    {person.thisWeek > 0 && <span className="biz-dash-workload-week" style={{ width: `${weekW}%` }} />}
                    {person.later > 0 && <span className="biz-dash-workload-later" style={{ width: `${laterW}%` }} />}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {remaining > 0 && (
        <button
          type="button"
          className="biz-dash-more-btn"
          onClick={() =>
            onDrill({
              heading: widget.title,
              totalText: totalLate > 0 ? `${plural(totalItems, 'item')}, ${totalLate} late` : plural(totalItems, 'item'),
              items: dataset.items,
            })
          }
        >
          and {remaining} more people
        </button>
      )}
    </div>
  );
}

// ── 10. Upcoming dates widget ───────────────────────────────────────────────────────────────────────────────────────

function UpcomingWidget({ widget, dataset, snapshot, onDrill }: { widget: DashboardWidget; dataset: WidgetDataset; snapshot: DashSnapshot; onDrill(req: DrillRequest): void }) {
  const limit = widget.data?.limit ?? 12;
  const allEntries = useMemo(() => computeUpcomingAll(widget, dataset, snapshot), [widget, dataset, snapshot]);
  if (!allEntries.length) {
    return <p className="biz-dash-empty">No upcoming dates recorded.</p>;
  }
  const remaining = allEntries.length - limit;
  const drillItems: DashDrillItem[] = allEntries.map((e) => ({
    id: e.id,
    kind: e.kind,
    title: e.title,
    path: e.path,
    line: e.line,
    owner: e.owner,
    project: e.project,
    due: e.iso,
  }));

  return (
    <div className="biz-dash-list-wrap">
      <ul className="biz-dash-upcoming-list">
        {allEntries.slice(0, limit).map((entry) => (
          <li key={entry.id}>
            <button
              type="button"
              className={`biz-dash-upcoming-row${entry.overdue ? ' is-late' : ''}`}
              onClick={(e) => openPath(entry.path, { where: whereOf(e), ...(entry.line !== undefined ? { line: entry.line } : {}), reuse: true })}
            >
              <span className={`biz-dash-date-badge${entry.overdue ? ' is-late' : ''}`}>{entry.dateLabel}</span>
              <span className="biz-dash-upcoming-info">
                <strong>{entry.title}</strong>
                {(entry.owner || entry.project) && <small>{[entry.project, entry.owner].filter(Boolean).join(' · ')}</small>}
              </span>
              {entry.owner && (
                <span className={`biz-dash-face ${hashTint(entry.owner)}`} title={entry.owner} aria-hidden="true">
                  {initials(entry.owner)}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
      {remaining > 0 && (
        <button
          type="button"
          className="biz-dash-more-btn"
          onClick={() =>
            onDrill({
              heading: widget.title,
              totalText: plural(allEntries.length, 'item'),
              items: drillItems,
            })
          }
        >
          and {remaining} more
        </button>
      )}
    </div>
  );
}

// ── 11. Recent changes widget ───────────────────────────────────────────────────────────────────────────────────────

function RecentWidget({ widget, dataset, snapshot, onDrill }: { widget: DashboardWidget; dataset: WidgetDataset; snapshot: DashSnapshot; onDrill(req: DrillRequest): void }) {
  const items = useMemo(() => computeRecentWidget(widget, dataset, snapshot), [widget, dataset, snapshot]);
  if (!items.length) {
    return <p className="biz-dash-empty">No recent changes match these filters.</p>;
  }
  const remaining = dataset.rows.length - items.length;
  return (
    <div className="biz-dash-list-wrap">
      <ul className="biz-dash-recent-list">
        {items.map((item) => (
          <li key={item.path}>
            <button
              type="button"
              className="biz-dash-recent-row"
              onClick={(e) => openPath(item.path, { where: whereOf(e), reuse: true })}
            >
              <Icon name="notes" size={14} />
              <span className="biz-dash-recent-main">
                <strong>{item.title}</strong>
                {item.folder && <small>{item.folder}</small>}
              </span>
              <span className="biz-dash-recent-date">{item.dateLabel}</span>
            </button>
          </li>
        ))}
      </ul>
      {remaining > 0 && (
        <button
          type="button"
          className="biz-dash-more-btn"
          onClick={() =>
            onDrill({
              heading: widget.title,
              totalText: plural(dataset.rows.length, 'note'),
              items: dataset.items,
            })
          }
        >
          and {remaining} more
        </button>
      )}
    </div>
  );
}

// ── 12. Text (Markdown) widget ──────────────────────────────────────────────────────────────────────────────────────

function TextWidget({
  widget,
  boardPath,
  editing,
  onUpdateWidget,
}: {
  widget: DashboardWidget;
  boardPath: string;
  editing: boolean;
  onUpdateWidget?(patch: Partial<DashboardWidget>): void;
}) {
  const md = widget.markdown ?? '';
  const html = useMemo(() => renderMarkdown(md, { from: boardPath }), [md, boardPath]);

  if (editing && onUpdateWidget) {
    return (
      <textarea
        className="biz-dash-md-edit"
        aria-label={`${widget.title} Markdown text`}
        value={md}
        placeholder="Write Markdown, headings, links or checklists…"
        onChange={(e) => onUpdateWidget({ markdown: e.currentTarget.value })}
      />
    );
  }

  return (
    <article
      className="markdown biz-dash-md"
      onClick={(e) => {
        const target = wikilinkFromClick(e);
        if (target !== null) {
          e.preventDefault();
          void openLink(target, boardPath, whereNow());
        }
      }}
      dangerouslySetInnerHTML={{ __html: html || '<p>Empty text widget.</p>' }}
    />
  );
}

// ── 13. Live Note widget ────────────────────────────────────────────────────────────────────────────────────────────

function NoteWidget({ widget }: { widget: DashboardWidget }) {
  const path = widget.notePath ?? '';
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    if (!path) {
      setText(null);
      return;
    }
    let alive = true;
    let release = () => {};
    void docs
      .acquire(path)
      .then((t) => {
        if (!alive) {
          docs.release(path);
          return;
        }
        setText(t);
        const unsub = docs.subscribe(path, (next) => alive && setText(next));
        release = () => {
          unsub();
          docs.release(path);
        };
      })
      .catch(() => {
        if (alive) setText('');
      });
    return () => {
      alive = false;
      release();
    };
  }, [path]);

  const html = useMemo(() => (text ? renderMarkdown(stripFrontmatter(text), { from: path }) : ''), [text, path]);

  if (!path) {
    return <p className="biz-dash-empty">Choose a note in this widget’s settings to show it live here.</p>;
  }
  if (text === null) return <p className="biz-dash-empty">Opening note…</p>;

  return (
    <div className="biz-dash-note-wrap">
      <div className="biz-dash-note-bar">
        <span>{titleOf(path)}</span>
        <button type="button" className="text-button" onClick={(e) => openPath(path, { where: whereOf(e), reuse: true })}>
          Open note <Icon name="external" size={13} />
        </button>
      </div>
      <article
        className="markdown biz-dash-md"
        onClick={(e) => {
          const target = wikilinkFromClick(e);
          if (target !== null) {
            e.preventDefault();
            void openLink(target, path, whereNow());
          }
        }}
        dangerouslySetInnerHTML={{ __html: html || '<p>This note is empty.</p>' }}
      />
    </div>
  );
}

// ── 14. Picture widget ──────────────────────────────────────────────────────────────────────────────────────────────

function PictureWidget({ widget }: { widget: DashboardWidget }) {
  const path = widget.picturePath ?? '';
  if (!path) {
    return <p className="biz-dash-empty">Choose an image from your vault in this widget’s settings.</p>;
  }
  const src = fileUrl(path);
  return (
    <figure className="biz-dash-picture">
      <img src={src} alt={widget.pictureCaption || widget.title} className={widget.pictureFit === 'cover' ? 'is-cover' : 'is-contain'} />
      {widget.pictureCaption && <figcaption>{widget.pictureCaption}</figcaption>}
    </figure>
  );
}

// ── 15. Buttons widget ──────────────────────────────────────────────────────────────────────────────────────────────

function ButtonsWidget({ widget }: { widget: DashboardWidget }) {
  const canEdit = useApp((s) => s.canEdit);
  const captureFlows = usePrefs().captureFlows;
  const buttons = widget.buttons ?? [];

  async function runButton(btn: WidgetButtonAction) {
    try {
      if (btn.action === 'new-note') {
        if (!canEdit) return;
        let content = '';
        if (btn.template) {
          content = await window.nv.notes.read(btn.template).catch(() => '');
        }
        if (btn.tags?.length) {
          content = setNoteProp(content, 'tags', btn.tags);
        }
        await newNote(btn.target || undefined, 'tab', content);
        return;
      }
      if (btn.action === 'capture-flow') {
        if (!canEdit) return;
        const flow = captureFlows.find((f) => f.id === btn.target) ?? captureFlows[0];
        if (!flow) {
          toast('No saved capture flow found.');
          return;
        }
        const res = await window.nv.captureFlows.add(flow.id, btn.label);
        await Promise.all([loadNotes(), loadFiles()]);
        toast(res.words || `Ran “${flow.name}”.`, { label: 'Open', run: () => openPath(res.path, { where: 'tab' }) });
        return;
      }
      if (btn.action === 'pack-action' && btn.target) {
        const [pack, name] = btn.target.split(':');
        if (pack && name) openModal({ kind: 'dashboard-action', request: { kind: 'run', pack, name } });
        return;
      }
      if (btn.action === 'open-path' && btn.target) {
        openPath(btn.target, { where: 'tab', reuse: true });
        return;
      }
      if (btn.action === 'command' && btn.target) {
        if (btn.target.startsWith('open-pack:')) {
          openModule(btn.target.slice(10), undefined, 'tab');
        } else {
          runCommand(btn.target);
        }
      }
    } catch (err) {
      showError(err);
    }
  }

  if (!buttons.length) {
    return <p className="biz-dash-empty">Add buttons in this widget’s settings.</p>;
  }

  return (
    <div className="biz-dash-buttons" role="group" aria-label={widget.title}>
      {buttons.map((btn) => (
        <button
          key={btn.id}
          type="button"
          className={btn.tone === 'primary' ? 'btn pri' : 'btn'}
          disabled={!canEdit && (btn.action === 'new-note' || btn.action === 'capture-flow')}
          onClick={() => void runButton(btn)}
        >
          <Icon name={btn.action === 'new-note' ? 'filePlus' : btn.action === 'open-path' ? 'external' : 'bolt'} size={15} />
          <span>{btn.label}</span>
        </button>
      ))}
    </div>
  );
}

// ── 16. Quick capture widget ────────────────────────────────────────────────────────────────────────────────────────

function CaptureWidget({ widget, snapshot, onTaskChanged }: { widget: DashboardWidget; snapshot: DashSnapshot; onTaskChanged(): void }) {
  const canEdit = useApp((s) => s.canEdit);
  const [kind, setKind] = useState<'task' | 'note'>(widget.captureKind ?? 'task');
  const [project, setProject] = useState<string>(widget.captureProject ?? '');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    const clean = text.trim();
    if (!clean || busy || !canEdit) return;
    setBusy(true);
    try {
      const saved = await window.nv.capture.save({
        kind,
        text: clean,
        project: project || null,
        pictures: [],
        files: [],
        toAssets: false,
      });
      setText('');
      await Promise.all([loadNotes(), loadFiles()]);
      onTaskChanged();
      toast(saved.words || `Saved ${kind}.`, {
        label: 'Undo',
        run: () => {
          void window.nv.capture.undo(saved.undo).then(async (msg) => {
            await Promise.all([loadNotes(), loadFiles()]);
            onTaskChanged();
            toast(msg || 'Capture undone.');
          }, showError);
        },
      });
    } catch {
      // Fallback if quick capture host is not running: add task or create note directly.
      try {
        if (kind === 'task') {
          const targetPath = project || null;
          await window.nv.waveB.addTask(clean, targetPath);
          setText('');
          await loadNotes();
          onTaskChanged();
          toast(`Added task “${clean}”.`);
        } else {
          const folder = getState().settings?.prefs.newNoteFolder || '';
          const created = await window.nv.files.create(folder, clean.slice(0, 60), '.md', `# ${clean}\n\n`);
          setText('');
          await Promise.all([loadNotes(), loadFiles()]);
          toast(`Created note “${clean}”.`, { label: 'Open', run: () => openPath(created, { where: 'tab' }) });
        }
      } catch (fallbackErr) {
        showError(fallbackErr);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="biz-dash-capture">
      <div className="biz-dash-capture-top">
        <div className="biz-dash-seg" role="group" aria-label="Capture type">
          <button type="button" className="chip" aria-pressed={kind === 'task'} onClick={() => setKind('task')}>
            Task
          </button>
          <button type="button" className="chip" aria-pressed={kind === 'note'} onClick={() => setKind('note')}>
            Note
          </button>
        </div>
        {snapshot.projectOptions.length > 0 && (
          <select
            className="select"
            aria-label="Project for capture"
            value={project}
            onChange={(e) => setProject(e.currentTarget.value)}
          >
            <option value="">Inbox</option>
            {snapshot.projectOptions.map((p) => (
              <option key={p.path} value={p.path}>
                {p.name}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="biz-dash-capture-row">
        <input
          type="text"
          className="input"
          disabled={!canEdit || busy}
          aria-label={kind === 'task' ? 'New task' : 'New note'}
          placeholder={kind === 'task' ? 'Add a task (e.g. Call supplier by Fri)…' : 'Capture a quick note…'}
          value={text}
          onChange={(e) => setText(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void submit();
            }
          }}
        />
        <button type="button" className={text.trim() ? 'btn pri' : 'btn'} disabled={!canEdit || busy || !text.trim()} onClick={() => void submit()}>
          Add
        </button>
      </div>
    </div>
  );
}

// ── 17. Countdown widget ────────────────────────────────────────────────────────────────────────────────────────────

function CountdownWidget({ widget, snapshot }: { widget: DashboardWidget; snapshot: DashSnapshot }) {
  const cd = useMemo(() => computeCountdownWidget(widget, snapshot), [widget, snapshot]);
  return (
    <div className={`biz-dash-countdown is-${cd.tone}`}>
      <span className="biz-dash-countdown-val">{cd.headline}</span>
      <span className="biz-dash-countdown-meta">
        <strong>{cd.targetLabel}</strong>
        <span>{cd.subline}</span>
      </span>
      {cd.progressPercent !== null && (
        <span className="biz-dash-bar-track" aria-hidden="true">
          <span className="biz-dash-bar-fill" style={{ width: `${cd.progressPercent}%` }} />
        </span>
      )}
    </div>
  );
}

// ── 18. Goal meter widget ───────────────────────────────────────────────────────────────────────────────────────────

function GoalWidget({
  widget,
  dataset,
  snapshot,
  filters,
  onDrill,
}: {
  widget: DashboardWidget;
  dataset: WidgetDataset;
  snapshot: DashSnapshot;
  filters: DashFilterBarState;
  onDrill(req: DrillRequest): void;
}) {
  const res = useMemo(() => computeNumberWidget(widget, dataset, snapshot, filters), [widget, dataset, snapshot, filters]);
  const target = typeof widget.target === 'number' && widget.target > 0 ? widget.target : Math.max(10, res.value || 10);
  const pct = Math.max(0, Math.min(100, Math.round((res.value / target) * 100)));
  const r = 46;
  const semi = Math.PI * r;
  const filled = (pct / 100) * semi;
  return (
    <button
      type="button"
      className="biz-dash-goal"
      onClick={() => onDrill({ heading: widget.title, totalText: `${res.formatted} of ${formatFigure(target, { prefix: widget.prefix, unit: widget.unit })}`, items: res.items })}
      title="Open items contributing to this goal"
    >
      <svg viewBox="0 0 120 70" className="biz-dash-goal-svg" aria-hidden="true">
        <path d="M 14 60 A 46 46 0 0 1 106 60" fill="none" stroke="var(--bg-hover)" strokeWidth="10" strokeLinecap="round" />
        <path
          d="M 14 60 A 46 46 0 0 1 106 60"
          fill="none"
          stroke="var(--accent)"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={`${filled} ${semi}`}
        />
      </svg>
      <span className="biz-dash-goal-pct">{pct}%</span>
      <span className="biz-dash-goal-sub">
        <strong>{res.formatted}</strong> of {formatFigure(target, { prefix: widget.prefix, unit: widget.unit })}
      </span>
    </button>
  );
}

// ── 19. Section heading & 20. Divider widgets ───────────────────────────────────────────────────────────────────────

function HeadingWidget({ widget }: { widget: DashboardWidget }) {
  return (
    <div className="biz-dash-sec-heading">
      <h2>{widget.title}</h2>
      {widget.subtitle && <p>{widget.subtitle}</p>}
    </div>
  );
}

function DividerWidget() {
  return <hr className="biz-dash-sec-divider" />;
}

// ── Main widget dispatcher ──────────────────────────────────────────────────────────────────────────────────────────

export function DashWidgetBody({
  widget,
  boardPath,
  snapshot,
  cache,
  filters,
  editing,
  onDrill,
  onTaskChanged,
  onUpdateWidget,
  onConfigure,
}: WidgetRenderProps) {
  const dataset = useMemo(
    () => (widget.needsSetup ? null : cache.dataset(widget, snapshot, filters)),
    [cache, widget, snapshot, filters],
  );

  if (widget.kind === 'countdown') return <CountdownWidget widget={widget} snapshot={snapshot} />;
  if (widget.kind === 'heading') return <HeadingWidget widget={widget} />;
  if (widget.kind === 'divider') return <DividerWidget />;

  if (widget.needsSetup || !dataset) {
    const compact = widget.kind === 'number';
    return (
      <div className={`biz-dash-setup${compact ? ' is-compact' : ''}`}>
        {compact && !editing && <span className="biz-dash-number-title">{widget.title}</span>}
        <div className="biz-dash-setup-row">
          <p className="biz-dash-setup-msg">Choose what to count</p>
          {onConfigure && (
            <button type="button" className="btn" onClick={onConfigure}>
              Pick data
            </button>
          )}
        </div>
        {widget.setupHint && !compact && <p className="biz-dash-setup-hint">{widget.setupHint}</p>}
      </div>
    );
  }

  switch (widget.kind) {
    case 'number':
      return <NumberWidget widget={widget} dataset={dataset} snapshot={snapshot} filters={filters} editing={editing} onDrill={onDrill} />;
    case 'chart':
      return <ChartWidget widget={widget} dataset={dataset} snapshot={snapshot} onDrill={onDrill} />;
    case 'table':
      return <TableWidget widget={widget} dataset={dataset} snapshot={snapshot} onDrill={onDrill} />;
    case 'tasks':
      return <TasksWidget widget={widget} dataset={dataset} snapshot={snapshot} onDrill={onDrill} onTaskChanged={onTaskChanged} />;
    case 'board':
      return <BoardWidget widget={widget} dataset={dataset} snapshot={snapshot} onTaskChanged={onTaskChanged} />;
    case 'calendar':
      return <CalendarWidget widget={widget} dataset={dataset} snapshot={snapshot} onDrill={onDrill} />;
    case 'timeline':
      return <TimelineWidget widget={widget} dataset={dataset} snapshot={snapshot} />;
    case 'progress':
      return <ProgressWidget widget={widget} dataset={dataset} onDrill={onDrill} />;
    case 'workload':
      return <WorkloadWidget widget={widget} dataset={dataset} snapshot={snapshot} onDrill={onDrill} />;
    case 'upcoming':
      return <UpcomingWidget widget={widget} dataset={dataset} snapshot={snapshot} onDrill={onDrill} />;
    case 'recent':
      return <RecentWidget widget={widget} dataset={dataset} snapshot={snapshot} onDrill={onDrill} />;
    case 'text':
      return <TextWidget widget={widget} boardPath={boardPath} editing={editing} onUpdateWidget={onUpdateWidget} />;
    case 'note':
      return <NoteWidget widget={widget} />;
    case 'picture':
      return <PictureWidget widget={widget} />;
    case 'buttons':
      return <ButtonsWidget widget={widget} />;
    case 'goal':
      return <GoalWidget widget={widget} dataset={dataset} snapshot={snapshot} filters={filters} onDrill={onDrill} />;
    case 'capture':
      return <CaptureWidget widget={widget} snapshot={snapshot} onTaskChanged={onTaskChanged} />;
    default:
      return null;
  }
}
