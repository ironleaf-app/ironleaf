// The pieces of a dashboard that are a figure: a number, a goal, how far along, who has what, a chart, the days ahead.
// Each is drawn as the rest of the desk draws it (kit/figures.tsx), and pressed for what it counts.

import { createContext, type ReactNode, useContext, useMemo } from 'react';
import { fitOnLine } from '../../../../../shared/area-sums';
import { computeCountdownWidget, computeNumberWidget, computeProgressWidget, computeWorkloadWidget, type DashDrillItem, type DashQueryCache, type DashSnapshot, formatFigure, type UpcomingEntry, type WidgetDataset } from '../../../../../shared/dash-query';
import type { DashboardWidget, DashFilterBarState } from '../../../../../shared/dash-widgets';
import { isFinished } from '../../../../../shared/finished';
import { longDay } from '../../../../../shared/hub';
import { isoDay, todayDay } from '../../../../../shared/timeline';
import { Bars, Dates, Days, EachDay, Lines, Load, Ring, Run, useWidth } from '../../kit/figures';
import { saidTitle } from '../../work/notes';
import { Plot } from '../view/Plot';
import { keyOf } from '../view/say';
import { chartOf, figuresOf } from './chart';
import type { Found } from './Found';
import { Word } from '../../kit/parts';

export interface PieceProps {
  piece: DashboardWidget;
  /** The dashboard's own path, for links in its words. */
  from: string;
  snapshot: DashSnapshot;
  cache: DashQueryCache;
  filters: DashFilterBarState;
  onFound(found: Found): void;
  onChanged(): void;
  /** Its settings, where it can be changed. */
  onSet?(): void;
}
export type Own = PieceProps & { set: WidgetDataset };

/** How many lines of a height fit the size it was given. */
export const fit = (w: DashboardWidget, line: number, head = 56): number => Math.max(3, Math.floor((w.h * 64 - head) / line));
export const More = ({ n, onClick }: { n: number; onClick(): void }) => (n > 0 ? <button type="button" className="d-link rc-more" onClick={onClick}>and {n} more</button> : null);
export const Nothing = ({ children }: { children: ReactNode }) => <p className="rc-nothing">{children}</p>;

/** How far all of it is, on its own and as a ring: a figure like a number is, with its name under it. */
const isWhole = (w: DashboardWidget): boolean => w.kind === 'progress' && w.progressStyle === 'rings' && !w.data?.groupBy;
export const saysItsName = (w: DashboardWidget): boolean => !w.needsSetup && (['number', 'goal', 'countdown'].includes(w.kind) || isWhole(w));

export function Figure({ piece: w, set, snapshot, filters, onFound }: Own) {
  const r = useMemo(() => computeNumberWidget(w, set, snapshot, filters), [w, set, snapshot, filters]);
  const goal = w.target && w.target > 0 ? w.target : undefined;
  const fmt = (n: number) => formatFigure(n, { prefix: w.prefix, unit: w.unit });
  const by = r.delta ?? 0;
  const { source, taskStatus, taskWhen } = w.data ?? { source: 'tasks' };
  const late = source === 'tasks' && taskWhen === 'overdue';
  return (
    <button type="button" className="rc-figure" data-ring={!!goal || undefined} title="See what it counts" onClick={() => onFound({ name: w.title, items: r.items })}>
      {goal && <Ring part={r.value / goal} tone={!w.lowerIsBetter ? 'ok' : r.value > goal ? 'bad' : 'none'} size={64} name={`${Math.round((r.value / goal) * 100)}% of ${fmt(goal)}`} />}
      <b data-tone={late && r.value > 0 ? 'late' : undefined}>{goal ? formatFigure(r.value, { prefix: w.prefix }) : r.formatted}{goal && <small> of {fmt(goal)}</small>}</b>
      {!goal && r.sparkline.length > 1 && <EachDay of={r.sparkline.map((n) => ({ n }))} name={w.title} ahead={source === 'tasks' && taskStatus !== 'done' && !late} say={fmt} />}
      <strong>{w.title}</strong>
      {!goal && w.kind === 'goal' && <span>No target set yet.</span>}
      {r.deltaLabel && <span data-tone={r.deltaTone === 'bad' ? 'late' : undefined}>{by ? `${formatFigure(Math.abs(by), { prefix: w.prefix, unit: w.unit })} ${by > 0 ? 'more' : w.prefix || w.unit ? 'less' : 'fewer'} than last week` : 'The same as last week'}</span>}
      {w.subtitle && <span>{w.subtitle}</span>}
      {w.ignoreFilters && <span>Not narrowed by the words above</span>}
    </button>
  );
}

export function Countdown({ piece: w, snapshot, onSet }: PieceProps) {
  const c = computeCountdownWidget(w, snapshot);
  if (!c.targetIso) return <Nothing>{w.title}: no day chosen yet. {onSet && <Word onClick={onSet}>Choose one</Word>}</Nothing>;
  return (
    <div className="rc-figure">
      <b data-tone={c.tone === 'late' ? 'late' : undefined}>{c.headline}</b>
      <strong>{w.title}</strong>
      <span data-tone={c.tone === 'late' ? 'late' : undefined}>{c.targetLabel === w.title ? '' : `${c.targetLabel}, `}{c.subline}</span>
      {c.progressPercent !== null && <><Run part={c.progressPercent / 100} name="How much of the time has gone" /><span>{c.progressPercent}% of the time gone</span></>}
    </div>
  );
}

/** Up to here each point is a column with its name under it. */
const COLUMNS = 14;

export function ChartPiece(p: Own) {
  const { piece: w, snapshot, onFound } = p;
  const chart = useMemo(() => chartOf(p), [w, snapshot, p.cache, p.filters]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data, fmt } = chart;
  const { points, isTimeAxis: time } = data;
  const type = w.chartType ?? 'bar';
  const flat = !time && (type === 'bar' || type === 'stacked');
  const n = flat && points.length > fit(w, 38, 90) ? fit(w, 38, 90) : points.length;
  // A tag is said as it is written, and a month has its capital.
  const cap = (label: string) => (time || /tags$/i.test(w.data?.groupBy ?? '') ? label : label.charAt(0).toLocaleUpperCase('en-AU') + label.slice(1));
  const cats = useMemo(() => data.categories.slice(0, n).map(cap), [data, n]); // eslint-disable-line react-hooks/exhaustive-deps
  const series = useMemo(() => data.series.map((s) => ({ name: s.name, values: s.values.slice(0, n) })), [data, n]);
  // One bar is a number, and its title has said it already.
  if (points.length < 2) return points.length ? null : <Nothing>Nothing matches yet.</Nothing>;
  // The one that matters is what is finished, where that is one of them.
  const done = points.findIndex((x) => isFinished(x.label));
  const found = (i: number) => onFound({ name: points[i].label, items: points[i].items });
  const press = (id: string) => found(points.findIndex((x) => x.key === id));
  const now = isoDay(todayDay());
  return (
    <>
      {type === 'bar' && !time ? (
        <Lines name={w.title} onPick={press} of={points.slice(0, n).map((x) => ({ id: x.key, name: cap(x.label), n: x.value, say: fmt(x.value), tone: isFinished(x.label) ? 'ok' : undefined }))} />
      ) : type === 'bar' && points.length <= COLUMNS ? (
        <Bars name={w.title} say={fmt} onPick={press} height={Math.max(96, w.h * 64 - 150)} of={points.map((x) => ({ id: x.key, label: x.label, n: x.value, part: now.startsWith(x.key) }))} />
      ) : (
        <div style={flat || type === 'donut' ? undefined : { height: Math.max(150, w.h * 64 - 96) }}>
          <Plot type={type} cats={cats} series={series} time={time} at={done < 0 ? keyOf(points, time) : done} fmt={fmt} name={w.title} fill={!flat && type !== 'donut'} onPick={(i, s) => (data.stacked ? onFound({ name: `${points[i].label}, ${data.series[s]?.name ?? ''}`, items: data.series[s]?.itemsByPoint[i] ?? points[i].items }) : found(i))} />
        </div>
      )}
      <More n={points.length - n} onClick={() => onFound(figuresOf(w, chart))} />
      {data.undatedCount > 0 && <button type="button" className="d-link rc-more" onClick={() => onFound({ name: 'No date yet', items: data.undatedItems })}>{data.undatedCount} {data.undatedCount === 1 ? 'has' : 'have'} no date</button>}
    </>
  );
}

export function Progress({ piece: w, set, onFound }: Own) {
  const { overall, groups } = useMemo(() => computeProgressWidget(w, set), [w, set]);
  if (!overall.total) return <Nothing>Nothing to measure yet.</Nothing>;
  const rings = w.progressStyle === 'rings';
  const say = (g: typeof overall) => (g.total > 1 ? `${g.done} of ${g.total}` : `${g.percent}%`);
  if (isWhole(w)) {
    return (
      <button type="button" className="rc-figure" data-ring title="See what it counts" onClick={() => onFound({ name: w.title, items: overall.items })}>
        <Ring part={overall.percent / 100} tone="ok" size={64} />
        <b>{overall.done}<small> of {overall.total}</small></b>
        <strong>{w.title}</strong>
      </button>
    );
  }
  const lines = groups.length ? groups : [overall];
  const n = rings ? Math.max(3, Math.floor((w.h * 64 - 56) / 120) * Math.max(1, Math.floor(w.w * 0.85))) : fit(w, 44);
  return (
    <>
      <ul className={rings ? 'rc-rings' : 'rc-bars'}>
        {lines.slice(0, n).map((g) => (
          <li key={g.key}>
            <button type="button" onClick={() => onFound({ name: g.label === 'Overall' ? w.title : g.label, items: g.items })}>
              {rings && <Ring part={g.percent / 100} tone="ok" size={58} />}
              <b>{g.label === 'Overall' ? 'All of it' : g.label}</b>
              {!rings && <Run part={g.percent / 100} tone="ok" name={g.label} />}
              <span>{say(g)}</span>
            </button>
          </li>
        ))}
      </ul>
      <More n={lines.length - n} onClick={() => onFound({ name: w.title, items: overall.items })} />
    </>
  );
}

export function Workload({ piece: w, set, snapshot, onFound }: Own) {
  const { people } = useMemo(() => computeWorkloadWidget(set, snapshot), [set, snapshot]);
  if (!people.length) return <Nothing>Nobody has anything here yet.</Nothing>;
  const n = fit(w, 44);
  const nameOf = (p: (typeof people)[number]) => (p.name === 'Unassigned' ? 'Nobody’s yet' : p.name);
  return (
    <>
      <Load
        name={w.title}
        of={people.slice(0, n).map((p) => ({ id: p.name, name: nameOf(p), late: p.late, open: p.total - p.late, say: [p.late && `${p.late} late`, p.thisWeek && `${p.thisWeek} this week`, p.later && `${p.later} later`].filter(Boolean).join(', ') }))}
        onPick={(id) => { const p = people.find((x) => x.name === id)!; onFound({ name: nameOf(p), items: p.items }); }}
      />
      <More n={people.length - n} onClick={() => onFound({ name: w.title, items: set.items })} />
    </>
  );
}

/** Inside a small picture of a dashboard. A line of days measures itself on the screen, so it would be drawn as narrow as it
 *  looks there: it is left out. */
export const AsPicture = createContext(false);

/** The days ahead of a list of dates, where it is wide and tall enough for them: work as a week of bricks, the last days of
 *  projects on a line. */
export const hasDays = (w: DashboardWidget, all: readonly UpcomingEntry[]): boolean => w.w >= 5 && w.h >= 5 && all.length > 2;
export function Ahead({ piece: w, all, onFound, onOpen }: { piece: DashboardWidget; all: readonly UpcomingEntry[]; onFound(found: Found): void; onOpen(e: UpcomingEntry): void }) {
  const [box, width] = useWidth<HTMLDivElement>();
  const small = useContext(AsPicture);
  const day = todayDay();
  const today = isoDay(day);
  if (w.data?.source === 'tasks') {
    const week = Array.from({ length: 7 }, (_, i) => isoDay(day + i));
    const heaps: Record<string, readonly [string, UpcomingEntry[]]> = {
      late: ['Late', all.filter((e) => e.iso < today)],
      later: ['Later', all.filter((e) => e.iso > week[6])],
    };
    const heap = (id: string) => (heaps[id][1].length ? [{ id, label: heaps[id][0], n: heaps[id][1].length, late: id === 'late' }] : []);
    const items = (some: readonly UpcomingEntry[]) => some.map((e): DashDrillItem => ({ ...e, due: e.iso }));
    return <Days name={w.title} today={today} before={heap('late')} after={heap('later')} of={week.map((iso) => ({ iso, open: all.filter((e) => e.iso === iso).length }))} onPick={(id) => onFound(heaps[id] ? { name: heaps[id][0], items: items(heaps[id][1]) } : { name: longDay(id, today), items: items(all.filter((e) => e.iso === id)) })} />;
  }
  const dates = all.map((e) => ({ id: e.id, path: e.path, iso: e.iso, name: saidTitle(e.title), is: e.overdue ? ('late' as const) : ('end' as const) }));
  const shown = width && !small ? fitOnLine(dates, day, width) : [];
  return <div ref={box} className="rc-band-line">{shown.length > 1 && <Dates name={w.title} today={today} of={shown} onOpen={(id) => onOpen(all.find((e) => e.id === id)!)} />}</div>;
}
