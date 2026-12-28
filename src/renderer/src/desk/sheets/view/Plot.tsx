// A chart in the desk's own ink, drawn with ECharts: greys for the run of it, the leaf for the one that matters. Words
// lie down as bars, time stands up as columns or a line. Each point is a real button for the keys and a screen reader.

import { onWorn } from '../../../lib/wear';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { BarChart, LineChart, PieChart, ScatterChart } from 'echarts/charts';
import { GridComponent, TooltipComponent } from 'echarts/components';
import * as echarts from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import { sharePercents } from '../../../../../shared/views';
import { plural } from '../../../../../shared/words';

echarts.use([BarChart, LineChart, PieChart, ScatterChart, GridComponent, TooltipComponent, CanvasRenderer]);

export type PlotType = 'bar' | 'line' | 'area' | 'donut' | 'stacked';
export interface PlotProps {
  type: PlotType;
  cats: string[];
  series: { name: string; values: number[] }[];
  /** What each bar is measured against, marked across it. */
  targets?: (number | undefined)[];
  /** The categories are days or months in order. */
  time?: boolean;
  /** The one that matters. */
  at: number;
  fmt(n: number): string;
  name: string;
  onPick?(i: number, series: number): void;
  /** It fills the box it is in, rather than taking the height it needs. */
  fill?: boolean;
}

/** The desk's inks as they are now. Greys that stay apart for every eye beside the leaf (17 or more in OKLab). */
function inks(el: HTMLElement) {
  const css = getComputedStyle(el);
  const v = (name: string) => css.getPropertyValue(name).trim();
  const part = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const mid = (a: string, b: string) => `rgb(${[0, 1, 2].map((i) => Math.round((part(a, i) + part(b, i)) / 2)).join(' ')})`.replace(/ /g, ',');
  const pale = mid(v('--ink-4'), v('--rule'));
  return { leaf: v('--leaf'), ink: v('--ink'), ink2: v('--ink-2'), ink3: v('--ink-3'), grey: v('--ink-4'), pale, rule: v('--rule-2'), sheet: v('--sheet'), fact: v('--fact'), steps: [v('--leaf'), v('--ink-4'), v('--ink'), pale, v('--ink-3'), v('--rule-2')] };
}
/** The same steps for a legend, in CSS. */
const STEPS = ['var(--leaf)', 'var(--ink-4)', 'var(--ink)', 'color-mix(in srgb, var(--ink-4), var(--rule))', 'var(--ink-3)', 'var(--rule-2)'];
/** A ring's parts take the greys in turn; the one that matters takes the leaf. */
const stepOf = (parts: { i: number }[], i: number, at: number): number => (parts[i].i === at ? 0 : 1 + parts.slice(0, i).filter((p) => p.i !== at).length);

/** Past the last ink the rest are one: no colour is made up for a sixth. */
function folded<S extends { name: string; values: number[] }>(series: S[]): { name: string; values: number[] }[] {
  if (series.length <= 5) return series;
  const rest = series.slice(4);
  return [...series.slice(0, 4), { name: plural(rest.length, 'other'), values: rest[0].values.map((_, i) => rest.reduce((n, s) => n + (s.values[i] ?? 0), 0)) }];
}

/** The chart in this box as a picture, drawn as wide as it will stand on paper. */
export function pictureOf(el: HTMLElement, width: number): string {
  const c = echarts.getInstanceByDom(el)!;
  const animation = { duration: 0 };
  c.resize({ width, animation });
  const picture = c.getDataURL({ pixelRatio: 3 });
  c.resize({ width: 'auto', animation });
  return picture;
}

export function Plot({ type, cats, series: given, targets, time, at, fmt, name, onPick, fill }: PlotProps) {
  const host = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);
  const [look, setLook] = useState(0);
  const [here, setHere] = useState(0);
  const series = useMemo(() => folded(given), [given]);
  const flat = (type === 'bar' || type === 'stacked') && !time;
  const ring = type === 'donut';
  const runs = type === 'line' || type === 'area';
  // A ring says a few parts of one whole; past six the small ones are one part.
  const parts = useMemo(() => {
    const all = cats.map((label, i) => ({ label, value: Math.max(0, given[0]?.values[i] ?? 0), i }));
    if (!ring || all.length <= 6) return all;
    const by = all.toSorted((a, b) => b.value - a.value);
    const rest = by.slice(5);
    return [...by.slice(0, 5), { label: plural(rest.length, 'other'), value: rest.reduce((n, p) => n + p.value, 0), i: -1 }];
  }, [ring, cats, given]);
  const pick = useRef(onPick);
  pick.current = onPick;

  useEffect(() => {
    void document.fonts.ready.then(() => setLook((n) => n + 1));
    return onWorn(() => setLook((n) => n + 1));
  }, []);

  useEffect(() => {
    const el = host.current!;
    const c = (chart.current ??= echarts.init(el, null, { renderer: 'canvas' }));
    const ink = inks(el);
    const text = { fontFamily: ink.fact, fontSize: 12.5, color: ink.ink2 };
    // Bars have their words in a column of their own, as wide as the longest and started where the title starts.
    const pen = document.createElement('canvas').getContext('2d')!;
    pen.font = `12.5px ${ink.fact}`;
    const words = Math.ceil(Math.min(230, el.clientWidth * 0.38, Math.max(...cats.map((c) => pen.measureText(c).width)) + 2));
    const tipOf = (i: number): HTMLElement => {
      const box = document.createElement('div');
      const line = (value: string, words: string) => {
        const p = document.createElement('p');
        const b = document.createElement('b');
        b.textContent = value;
        p.append(b, ` ${words}`);
        box.append(p);
      };
      if (ring) line(fmt(parts[i].value), parts[i].label);
      else {
        if (series.length > 1) {
          const h = document.createElement('p');
          h.textContent = cats[i];
          box.append(h);
        }
        for (const s of series) (series.length === 1 || s.values[i]) && line(fmt(s.values[i] ?? 0), series.length > 1 ? s.name : cats[i]);
        if (targets?.[i] !== undefined) line(fmt(targets[i]!), 'was the target');
      }
      return box;
    };
    const tooltip = { trigger: ring ? 'item' : 'axis', confine: true, className: 'rc-tip', backgroundColor: ink.ink, borderWidth: 0, padding: [7, 12, 8], shadowBlur: 0, extraCssText: 'box-shadow:none;border-radius:var(--r)', textStyle: { ...text, color: ink.sheet }, axisPointer: { type: runs ? 'line' : 'none', lineStyle: { color: ink.grey, width: 1, type: 'solid' } }, formatter: (p: { dataIndex: number } | { dataIndex: number }[]) => tipOf((Array.isArray(p) ? p[0] : p).dataIndex) };
    // A line's last figure stands over its end, half of it past there.
    const past = runs ? Math.max(6, ...series.map((s) => Math.ceil(pen.measureText(fmt(s.values.at(-1) ?? 0)).width / 2) + 4)) : 6;
    // Its days are named evenly, back from the last one.
    const widest = Math.max(...cats.map((w) => pen.measureText(w).width));
    const named = (i: number) => (cats.length - 1 - i) % Math.max(1, Math.ceil((widest * 1.5 + 12) / Math.max(1, (c.getWidth() - past - 44) / Math.max(1, cats.length - 1)))) === 0;
    const catAxis = { type: 'category', data: cats, inverse: flat, axisTick: { show: false }, axisLine: { show: !flat, lineStyle: { color: ink.grey } }, axisLabel: { ...text, interval: flat ? 0 : runs ? named : 'auto', hideOverlap: !flat, margin: flat ? words + 14 : 10, ...(flat ? { width: words, align: 'left', overflow: 'break', lineHeight: 16 } : runs ? { showMaxLabel: true, alignMinLabel: 'left', alignMaxLabel: 'right' } : {}) }, boundaryGap: !runs };
    // A bar or a filled area is measured from nothing. A line far from it is drawn from near its lowest, so it shows its moves.
    const all = series.flatMap((s) => s.values.filter((v): v is number => typeof v === 'number'));
    const near = type === 'line' && Math.min(...all) > Math.max(...all) * 0.5;
    const valAxis = { type: 'value', show: !flat, scale: near, axisLine: { show: false }, axisTick: { show: false }, splitNumber: 3, splitLine: { show: !flat, lineStyle: { color: ink.rule, width: 1 } }, axisLabel: { ...text, color: ink.ink3, formatter: fmt } };
    const top = Math.max(0, ...cats.map((_, i) => Math.max(targets?.[i] ?? 0, series.reduce((n, s) => n + (s.values[i] ?? 0), 0)))) || 1;
    // A bar's figure stands after it, in a margin of its own.
    const tip = type === 'stacked' ? 0 : Math.ceil(pen.measureText(fmt(top)).width) + 8;
    const high = given[0]?.values.indexOf(Math.max(...(given[0]?.values ?? [0])));
    const option = ring
      ? { series: [{ type: 'pie', radius: ['66%', '96%'], startAngle: 90, label: { show: false }, labelLine: { show: false }, emphasis: { scale: false, itemStyle: { opacity: 0.8 } }, itemStyle: { borderColor: ink.sheet, borderWidth: 2 }, data: parts.map((p, i) => ({ value: p.value, name: p.label, itemStyle: { color: ink.steps[stepOf(parts, i, at)] } })) }] }
      : {
          grid: { left: flat ? words + 14 : 0, right: flat ? tip + 2 : past, top: flat ? 2 : 24, bottom: 2, containLabel: !flat },
          xAxis: flat ? { ...valAxis, max: top } : catAxis,
          yAxis: flat ? catAxis : valAxis,
          series: [
            ...series.map((s, si) => {
              const own = type === 'stacked' ? ink.steps[si] : ink.grey;
              const end = { show: true, position: flat ? 'right' : 'top', distance: 7, ...text, color: ink.ink, formatter: (p: { dataIndex: number; value: number }) => (type === 'stacked' ? '' : flat || p.dataIndex === cats.length - 1 || p.dataIndex === high ? fmt(p.value) : '') };
              if (runs)
                return { name: s.name, type: 'line', data: s.values, symbol: 'circle', symbolSize: (_: number, p: { dataIndex: number }) => (p.dataIndex === at ? 9 : cats.length > 16 ? 0 : 5), lineStyle: { width: 2, color: ink.ink2, cap: 'round', join: 'round' }, itemStyle: { color: (p: { dataIndex: number }) => (p.dataIndex === at ? ink.leaf : ink.ink2), borderColor: ink.sheet, borderWidth: 1.5 }, label: end, emphasis: { scale: 1.5 }, ...(type === 'area' ? { areaStyle: { color: ink.ink2, opacity: 0.09 } } : {}) };
              return {
                name: s.name,
                type: 'bar',
                stack: type === 'stacked' ? 'all' : undefined,
                barMaxWidth: flat ? 17 : 24,
                barCategoryGap: flat ? '38%' : '32%',
                data: s.values.map((value, i) => ({ value, itemStyle: { color: type !== 'stacked' && i === at ? ink.leaf : own } })),
                itemStyle: { borderRadius: type === 'stacked' ? 0 : flat ? [0, 2, 2, 0] : [2, 2, 0, 0], ...(type === 'stacked' ? { borderColor: ink.sheet, borderWidth: 1 } : {}) },
                label: end,
                emphasis: { itemStyle: { opacity: 0.8 } },
              };
            }),
            ...(targets ? [{ type: 'scatter', silent: true, z: 5, symbol: 'rect', symbolSize: flat ? [2, 25] : [32, 2], itemStyle: { color: ink.ink }, data: targets.map((t, i) => (t === undefined ? null : flat ? [t, i] : [i, t])).filter(Boolean) }] : []),
          ],
        };
    c.setOption({ animation: !matchMedia('(prefers-reduced-motion: reduce)').matches, animationDuration: 340, animationDurationUpdate: 340, textStyle: text, tooltip, ...option }, true);
    const watch = new ResizeObserver(() => c.resize());
    watch.observe(el);
    // The whole band of a bar can be pressed, not only its ink.
    const zr = c.getZr();
    const press = (e: { offsetX: number; offsetY: number }) => {
      const spot = [e.offsetX, e.offsetY];
      if (!pick.current || ring || !c.containPixel('grid', spot)) return;
      const [x, y] = c.convertFromPixel('grid', spot);
      const i = flat ? y : x;
      if (i < 0 || i >= cats.length) return;
      let left = flat ? x : y;
      const si = series.findIndex((s) => (left -= s.values[i] ?? 0) <= 0);
      pick.current(i, Math.max(0, type === 'stacked' ? si : 0));
    };
    zr.on('click', press);
    const slice = (p: { dataIndex?: number }) => ring && p.dataIndex !== undefined && parts[p.dataIndex].i >= 0 && pick.current?.(parts[p.dataIndex].i, 0);
    c.on('click', slice as never);
    return () => {
      watch.disconnect();
      zr.off('click', press);
      c.off('click');
    };
  }, [type, cats, series, given, targets, time, at, fmt, look, flat, ring, runs, parts]);
  useEffect(() => () => void (chart.current?.dispose(), (chart.current = null)), []);

  const show = (i: number) => {
    setHere(Math.max(0, i));
    if (i < 0) chart.current?.dispatchAction({ type: 'hideTip' });
    else chart.current?.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: i });
  };
  const walk = (e: KeyboardEvent<HTMLElement>) => {
    const by = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    const all = [...e.currentTarget.querySelectorAll('button')];
    const next = all[all.indexOf(e.target as HTMLButtonElement) + by];
    if (!by || !next) return;
    e.preventDefault();
    next.focus();
  };
  const shares = ring ? sharePercents(parts.map((p) => p.value)) : [];
  return (
    <div className="rc-plot" role="group" aria-label={name} data-type={type} data-fill={fill || undefined} onKeyDown={walk}>
      {type === 'stacked' && series.length > 1 && <p className="rc-legend">{series.map((s, i) => <span key={s.name}><i style={{ background: STEPS[i] }} />{s.name}</span>)}</p>}
      <div ref={host} className="rc-plot-ink" aria-hidden="true" data-can={!!onPick || undefined} style={ring || fill && !flat ? undefined : { height: flat ? cats.length * 33 + 6 : 260 }} />
      {ring ? (
        <div className="rc-shares">
          {parts.map((p, i) => (
            <button key={p.label} type="button" disabled={!onPick || p.i < 0} onFocus={() => show(i)} onBlur={() => show(-1)} onClick={() => onPick?.(p.i, 0)}>
              <i style={{ background: STEPS[stepOf(parts, i, at)] }} />
              <span>{p.label}</span>
              <b>{fmt(p.value)}</b>
              <small>{shares[i]}%</small>
            </button>
          ))}
        </div>
      ) : (
        <div className="d-vh">
          {cats.map((c, i) => (
            <button key={i} type="button" tabIndex={i === here ? 0 : -1} onFocus={() => show(i)} onBlur={() => show(-1)} onClick={() => onPick?.(i, 0)}>
              {c}: {series.map((s) => `${series.length > 1 ? `${s.name} ` : ''}${fmt(s.values[i] ?? 0)}`).join(', ')}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
