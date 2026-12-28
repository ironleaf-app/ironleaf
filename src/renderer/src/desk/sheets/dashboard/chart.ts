// What a chart on a dashboard shows: its points in order, the sentence it is titled with, and its figures in a table.

import { computeChartWidget, formatFigure, friendlyDate, type DashChartResult, type DashQueryCache, type DashSnapshot } from '../../../../../shared/dash-query';
import type { DashboardWidget, DashFilterBarState } from '../../../../../shared/dash-widgets';
import { isoDay, todayDay } from '../../../../../shared/timeline';
import { monthWords, shiftIso } from '../../../../../shared/views';
import { sayChart } from '../view/say';
import type { Found } from './Found';

const NONE = '__empty__';

/** What has no day is no part of a run of days or months: it is said under them. */
function undated(data: DashChartResult): DashChartResult {
  const at = data.isTimeAxis ? data.points.findIndex((p) => p.key === NONE) : -1;
  if (at < 0) return data;
  const without = <T,>(all: T[]) => all.filter((_, i) => i !== at);
  const { items } = data.points[at];
  return { ...data, points: without(data.points), categories: without(data.categories), series: data.series.map((s) => ({ ...s, values: without(s.values), itemsByPoint: without(s.itemsByPoint) })), undatedCount: data.undatedCount + items.length, undatedItems: [...data.undatedItems, ...items] };
}

/** Days and months run on, those with nothing on them too, so a gap is as wide as it was; the rest go from most to least. */
function inOrder(data: DashChartResult): DashChartResult {
  const at = new Map(data.points.map((p, i) => [p.key, i]));
  const none = (key: string) => Number(key === NONE);
  if (!data.isTimeAxis) return arranged(data.points.toSorted((a, b) => none(a.key) - none(b.key) || b.value - a.value).map((p) => p.key));
  const dated = data.points.map((p) => p.key).filter((k) => /^\d{4}-\d{2}/.test(k));
  const month = dated[0]?.length === 7;
  const keys: string[] = [];
  for (let k = dated[0]; k && k <= dated[dated.length - 1] && keys.length < 120; k = month ? shiftIso(`${k}-28`, 7).slice(0, 7) : shiftIso(k, 1)) keys.push(k);
  if (keys.length < 2 || keys.length === 120) return data;
  return arranged(keys, (k) => (month ? `${monthWords(0, Number(k.slice(5)) - 1).slice(0, 3)} ${k.slice(2, 4)}` : friendlyDate(k)));

  function arranged(order: string[], label: (key: string) => string = String): DashChartResult {
    const points = order.map((key) => data.points[at.get(key) ?? -1] ?? { key, label: label(key), value: 0, items: [] });
    return { ...data, points, categories: points.map((p) => p.label), series: data.series.map((s) => ({ ...s, values: order.map((k) => s.values[at.get(k) ?? -1] ?? 0), itemsByPoint: order.map((k) => s.itemsByPoint[at.get(k) ?? -1] ?? []) })) };
  }
}

export interface Counting {
  piece: DashboardWidget;
  snapshot: DashSnapshot;
  cache: DashQueryCache;
  filters: DashFilterBarState;
}

export function chartOf({ piece: w, snapshot, cache, filters }: Counting) {
  const how = w.data?.measure ?? 'count';
  const avg = how !== 'count' && how !== 'sum';
  const plain = undated(computeChartWidget(w, cache.dataset(w, snapshot, filters), snapshot));
  const data = plain.isTimeAxis && avg ? plain : inOrder(plain);
  const fmt = (n: number) => formatFigure(n, { prefix: w.prefix, unit: w.unit });
  const end = data.points.at(-1)?.key ?? '';
  const ahead = data.isTimeAxis && end > isoDay(todayDay()).slice(0, end.length);
  const says = sayChart({ points: data.points, time: data.isTimeAxis, ahead, avg, fmt, of: data.measureLabel.toLowerCase(), count: how === 'count' });
  return { data, fmt, says };
}

export function figuresOf(w: DashboardWidget, { data, fmt }: ReturnType<typeof chartOf>): Found {
  return { name: w.title, items: data.points.flatMap((p) => p.items), figures: { heads: [data.groupLabel, ...data.series.map((s) => s.name)], lines: data.points.flatMap((p, i) => (p.items.length ? [{ label: p.label, cells: data.series.map((s) => fmt(s.values[i])), items: p.items }] : [])) } };
}
