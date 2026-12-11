// Apache ECharts widget renderer supporting bar (auto-horizontal for labels > 14 chars),
// line, area, donut and stacked bar charts. Reads live palette tokens (light and dark),
// honours prefers-reduced-motion, puts figures on bars, keeps drill-down buttons for screen
// readers only, and notes excluded undated items on time-series charts.

import { useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts/core';
import { BarChart, LineChart, PieChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { formatFigure, type DashChartResult, type DashDrillItem } from '../../../../shared/dash-query';
import type { DashChartType } from '../../../../shared/dash-widgets';

echarts.use([BarChart, LineChart, PieChart, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer]);

interface PaletteSnapshot {
  text: string;
  muted: string;
  border: string;
  surface: string;
  accent: string;
  series: string[];
  font: string;
}

function readPalette(): PaletteSnapshot {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  const accent = v('--accent', '#357553');
  const series = [
    accent,
    v('--tone-meet', v('--doc', '#4f6d8f')),
    v('--tone-due', v('--canvas-3', '#c9a227')),
    v('--tone-ok', v('--canvas-4', '#4b8a55')),
    v('--tone-risk', v('--canvas-2', '#d07a2c')),
    v('--tone-wait', v('--canvas-5', '#3b8a99')),
    v('--tone-late', v('--canvas-1', '#c4473a')),
    v('--text-muted', '#565e70'),
  ];
  return {
    text: v('--text-strong', '#141a2e'),
    muted: v('--text-muted', '#565e70'),
    border: v('--border', '#e2e7ee'),
    surface: v('--bg-raised', '#ffffff'),
    accent,
    series,
    font: v('--font-ui', 'system-ui, sans-serif'),
  };
}

export function shouldUseHorizontalBar(chartType: DashChartType, categories: readonly string[]): boolean {
  if (chartType !== 'bar' && chartType !== 'stacked') return false;
  return categories.some((label) => label.length > 14);
}

export interface DashChartProps {
  chartType: DashChartType;
  result: DashChartResult;
  title: string;
  prefix?: string;
  unit?: string;
  onDrill(label: string, items: DashDrillItem[], totalText: string): void;
}

export function DashChart({ chartType, result, title, prefix, unit, onDrill }: DashChartProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const [themeTick, setThemeTick] = useState(0);

  // Re-read colours when light/dark theme or palette attribute changes.
  useEffect(() => {
    const observer = new MutationObserver(() => setThemeTick((n) => n + 1));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-palette', 'style'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const el = hostRef.current;
    if (!el || !result.points.length) {
      if (chartRef.current) {
        try {
          chartRef.current.dispose();
        } catch {}
        chartRef.current = null;
      }
      return;
    }
    let chart = chartRef.current;
    if (chart && chart.getDom() !== el) {
      try {
        chart.dispose();
      } catch {}
      chart = null;
      chartRef.current = null;
    }
    if (!chart) {
      chart = echarts.init(el, null, { renderer: 'canvas' });
      chartRef.current = chart;
    }

    const theme = readPalette();
    const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fmt = (n: number) => formatFigure(n, { prefix, unit });

    let option: Record<string, unknown>;
    if (chartType === 'donut') {
      const valueByName = new Map(result.points.map((p) => [p.label, p.value]));
      option = {
        animation: !reduced,
        aria: { enabled: true },
        textStyle: { fontFamily: theme.font, color: theme.text },
        tooltip: {
          trigger: 'item',
          confine: true,
          backgroundColor: theme.surface,
          borderColor: theme.border,
          textStyle: { color: theme.text, fontFamily: theme.font },
          formatter: (p: { name: string; value: number; percent: number }) => `${p.name}: ${fmt(Number(p.value))} (${p.percent}%)`,
        },
        legend: {
          bottom: 0,
          type: 'scroll',
          textStyle: { color: theme.muted, fontFamily: theme.font, fontSize: 12 },
          formatter: (name: string) => {
            const val = valueByName.get(name);
            return val !== undefined ? `${name} (${fmt(val)})` : name;
          },
        },
        series: [
          {
            name: result.measureLabel,
            type: 'pie',
            radius: ['46%', '72%'],
            center: ['50%', '43%'],
            avoidLabelOverlap: true,
            itemStyle: { borderColor: theme.surface, borderWidth: 2, borderRadius: 4 },
            label: { show: false },
            emphasis: { label: { show: true, fontWeight: 600, color: theme.text } },
            data: result.points.map((p, i) => ({
              name: p.label,
              value: p.value,
              itemStyle: { color: theme.series[i % theme.series.length] },
            })),
          },
        ],
      };
    } else {
      const isArea = chartType === 'area';
      const isLine = chartType === 'line' || isArea;
      const isStacked = chartType === 'stacked' && result.stacked;
      const horizontal = shouldUseHorizontalBar(chartType, result.categories);
      const biggest = Math.max(1, ...result.categories.map((_, i) => result.series.reduce((sum, x) => sum + (Number(x.values[i]) || 0), 0)));

      const categoryAxis = horizontal
        ? {
            type: 'category',
            data: result.categories,
            inverse: true,
            axisTick: { show: false },
            axisLine: { lineStyle: { color: theme.border } },
            axisLabel: {
              color: theme.muted,
              fontFamily: theme.font,
              fontSize: 11,
              width: 190,
              overflow: 'break',
              interval: 0,
            },
          }
        : {
            type: 'category',
            data: result.categories,
            axisTick: { show: false },
            axisLine: { lineStyle: { color: theme.border } },
            axisLabel: {
              color: theme.muted,
              fontFamily: theme.font,
              fontSize: 11,
              width: 88,
              overflow: 'break',
              hideOverlap: false,
              interval: result.categories.length > 12 ? 'auto' : 0,
            },
          };

      const valueAxis = {
        type: 'value',
        splitLine: { lineStyle: { color: theme.border } },
        axisLabel: {
          color: theme.muted,
          fontFamily: theme.font,
          fontSize: 11,
          formatter: (v: number) => formatFigure(v, { prefix }),
        },
      };

      option = {
        animation: !reduced,
        aria: { enabled: true },
        textStyle: { fontFamily: theme.font, color: theme.text },
        tooltip: {
          trigger: isStacked ? 'axis' : 'item',
          confine: true,
          backgroundColor: theme.surface,
          borderColor: theme.border,
          textStyle: { color: theme.text, fontFamily: theme.font },
          valueFormatter: (v: unknown) => fmt(Number(v ?? 0)),
        },
        legend: isStacked
          ? { bottom: 0, type: 'scroll', textStyle: { color: theme.muted, fontFamily: theme.font, fontSize: 12 } }
          : undefined,
        grid: {
          left: 8,
          right: horizontal ? 42 : 16,
          top: 22,
          bottom: isStacked ? 36 : 16,
          containLabel: true,
        },
        xAxis: horizontal ? valueAxis : categoryAxis,
        yAxis: horizontal ? categoryAxis : valueAxis,
        series: isStacked
          ? result.series.map((s, si) => ({
              name: s.name,
              type: 'bar',
              stack: 'total',
              barMaxWidth: horizontal ? 26 : 42,
              data: s.values,
              emphasis: { focus: 'series' },
              itemStyle: { color: theme.series[si % theme.series.length] },
              label: {
                show: true,
                position: 'inside',
                color: theme.surface,
                fontFamily: theme.font,
                fontSize: 10,
                // A slice too thin for its own figure leaves it to the tooltip.
                formatter: (p: { value: number }) => (Number(p.value) > biggest * 0.08 ? fmt(Number(p.value)) : ''),
              },
            }))
          : [
              {
                name: result.measureLabel,
                type: isLine ? 'line' : 'bar',
                data: result.points.map((p) => p.value),
                smooth: isArea ? 0.25 : false,
                ...(isLine
                  ? {
                      showSymbol: true,
                      symbolSize: 7,
                      lineStyle: { width: 2.5, color: theme.accent },
                      itemStyle: { color: theme.accent, borderColor: theme.surface, borderWidth: 2 },
                      label: {
                        show: result.points.length <= 10,
                        position: 'top',
                        color: theme.muted,
                        fontFamily: theme.font,
                        fontSize: 11,
                        formatter: (p: { value: number }) => fmt(Number(p.value)),
                      },
                      ...(isArea ? { areaStyle: { color: theme.accent, opacity: 0.18 } } : {}),
                    }
                  : {
                      barMaxWidth: horizontal ? 26 : 42,
                      itemStyle: {
                        color: theme.accent,
                        borderRadius: horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0],
                      },
                      label: {
                        show: true,
                        position: horizontal ? 'right' : 'top',
                        color: theme.muted,
                        fontFamily: theme.font,
                        fontSize: 11,
                        formatter: (p: { value: number }) => fmt(Number(p.value)),
                      },
                    }),
              },
            ],
      };
    }

    chart.setOption(option, true);
    chart.off('click');
    chart.on('click', (params: { dataIndex?: number; seriesIndex?: number; seriesName?: string; name?: string }) => {
      const idx = params.dataIndex ?? -1;
      if (idx < 0 || idx >= result.points.length) return;
      if (chartType === 'stacked' && result.stacked && typeof params.seriesIndex === 'number') {
        const s = result.series[params.seriesIndex];
        if (!s) return;
        const items = s.itemsByPoint[idx] ?? [];
        const val = s.values[idx] ?? 0;
        onDrill(`${result.points[idx].label} — ${s.name}`, items, fmt(val));
        return;
      }
      const pt = result.points[idx];
      onDrill(pt.label, pt.items, fmt(pt.value));
    });

    const ro = new ResizeObserver(() => {
      try {
        chart?.resize();
      } catch {}
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, [chartType, result, prefix, unit, themeTick, onDrill]);

  useEffect(() => {
    return () => {
      try {
        chartRef.current?.dispose();
      } catch {}
      chartRef.current = null;
    };
  }, []);

  const fmt = (n: number) => formatFigure(n, { prefix, unit });
  const undatedText =
    result.undatedCount === 1
      ? '1 has no date'
      : result.undatedCount > 1
        ? `${result.undatedCount} have no date`
        : '';

  if (!result.points.length) {
    return (
      <div className="biz-dash-empty">
        <p>{undatedText ? 'No dated items to plot yet.' : 'Nothing to chart yet for these filters.'}</p>
        {undatedText && (
          <button
            type="button"
            className="text-button biz-dash-undated-note"
            onClick={() => onDrill(`${title}: No date`, result.undatedItems, undatedText)}
          >
            {undatedText}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="biz-dash-chart-wrap">
      <div
        className="biz-dash-chart-canvas"
        ref={hostRef}
        role="img"
        aria-label={`${title}: ${result.measureLabel} by ${result.groupLabel}, total ${fmt(result.total)}${undatedText ? `. ${undatedText}` : ''}`}
      />
      {undatedText && (
        <button
          type="button"
          className="text-button biz-dash-undated-note"
          onClick={() => onDrill(`${title}: No date`, result.undatedItems, undatedText)}
        >
          {undatedText}
        </button>
      )}
      {/* Screen-reader and keyboard-only drill-down controls; visual values sit directly on the chart. */}
      <div className="biz-dash-sr-only" role="group" aria-label={`Inspect ${title} segments`}>
        {result.points.slice(0, 12).map((pt) => (
          <button
            key={pt.key}
            type="button"
            onClick={() => onDrill(pt.label, pt.items, fmt(pt.value))}
          >
            {pt.label}: {fmt(pt.value)}
          </button>
        ))}
      </div>
    </div>
  );
}
