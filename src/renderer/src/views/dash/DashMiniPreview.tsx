// Live miniature preview of a 12-column widget dashboard drawn from the person's own vault data.
// Uses a natural two-band layout (intrinsic-height headline band + proportional main band) so
// numbers and titles are never sliced in half. Widgets needing setup show a quiet example graphic
// instead of repeating "Choose data".

import { useMemo } from 'react';
import {
  computeChartWidget,
  computeCountdownWidget,
  computeNumberWidget,
  computeProgressWidget,
  computeWorkloadWidget,
  type DashQueryCache,
  type DashSnapshot,
} from '../../../../shared/dash-query';
import { EMPTY_DASH_FILTERS, WIDGET_KIND_INFO, type DashboardV2, type DashboardWidget } from '../../../../shared/dash-widgets';

function MiniDonutSvg({ values, muted = false }: { values: number[]; muted?: boolean }) {
  const total = Math.max(1, values.reduce((s, v) => s + v, 0));
  const r = 13;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <svg viewBox="0 0 36 36" className={`biz-dash-mini-svg${muted ? ' is-example' : ''}`} aria-hidden="true">
      <circle cx="18" cy="18" r={r} fill="none" stroke="var(--bg-hover)" strokeWidth="5" />
      {values.slice(0, 4).map((v, i) => {
        const seg = (v / total) * c;
        const dash = `${Math.max(1.5, seg - 1.5)} ${c}`;
        const dashOffset = -offset;
        offset += seg;
        return (
          <circle
            key={i}
            cx="18"
            cy="18"
            r={r}
            fill="none"
            stroke="var(--accent)"
            strokeOpacity={muted ? 0.32 - i * 0.05 : 1 - i * 0.22}
            strokeWidth="5"
            strokeDasharray={dash}
            strokeDashoffset={dashOffset}
            transform="rotate(-90 18 18)"
          />
        );
      })}
    </svg>
  );
}

function MiniAreaSvg({ values, muted = false }: { values: number[]; muted?: boolean }) {
  const pts = values.length >= 2 ? values : [24, 48, 36, 62, 54, 78];
  const peak = Math.max(1, ...pts);
  const step = 100 / Math.max(1, pts.length - 1);
  const coords = pts.map((v, i) => `${(i * step).toFixed(1)},${(32 - (v / peak) * 26).toFixed(1)}`);
  const linePath = `M ${coords.join(' L ')}`;
  const areaPath = `${linePath} L 100,34 L 0,34 Z`;
  return (
    <svg viewBox="0 0 100 36" preserveAspectRatio="none" className={`biz-dash-mini-area${muted ? ' is-example' : ''}`} aria-hidden="true">
      <path d={areaPath} fill="var(--accent)" fillOpacity={muted ? 0.1 : 0.16} />
      <path d={linePath} fill="none" stroke="var(--accent)" strokeOpacity={muted ? 0.4 : 0.9} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function MiniProgressRing({ percent, muted = false }: { percent: number; muted?: boolean }) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const r = 11;
  const c = 2 * Math.PI * r;
  const filled = (clamped / 100) * c;
  return (
    <span className="biz-dash-mini-ring-wrap">
      <svg viewBox="0 0 28 28" className="biz-dash-mini-ring" aria-hidden="true">
        <circle cx="14" cy="14" r={r} fill="none" stroke="var(--bg-hover)" strokeWidth="3.2" />
        <circle
          cx="14"
          cy="14"
          r={r}
          fill="none"
          stroke="var(--accent)"
          strokeOpacity={muted ? 0.4 : 1}
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeDasharray={`${filled} ${c}`}
          transform="rotate(-90 14 14)"
        />
      </svg>
      <strong className={`biz-dash-mini-val${muted ? ' is-example' : ''}`}>{clamped}%</strong>
    </span>
  );
}

function MiniTileContent({
  widget,
  v2,
  snapshot,
  cache,
  isHeadline,
}: {
  widget: DashboardWidget;
  v2: DashboardV2;
  snapshot?: DashSnapshot;
  cache?: DashQueryCache;
  isHeadline: boolean;
}) {
  const filters = v2.filters ?? EMPTY_DASH_FILTERS;

  // Example visuals when a template widget needs a folder or property not yet in the vault.
  if (widget.needsSetup) {
    if (widget.kind === 'number' || widget.kind === 'goal') {
      const sample = /average/i.test(widget.title)
        ? '$2.4k'
        : widget.prefix === '$' || /value|amount|total|budget|spend|income/i.test(widget.title)
          ? '$48k'
          : '12';
      return (
        <>
          <span className="biz-dash-mini-title">{widget.title}</span>
          <strong className="biz-dash-mini-val is-example">{sample}</strong>
        </>
      );
    }
    if (widget.kind === 'chart') {
      return (
        <>
          <span className="biz-dash-mini-title">{widget.title}</span>
          {widget.chartType === 'donut' ? (
            <MiniDonutSvg values={[42, 28, 18, 12]} muted />
          ) : widget.chartType === 'line' || widget.chartType === 'area' ? (
            <MiniAreaSvg values={[28, 42, 36, 58, 52, 74]} muted />
          ) : (
            <span className="biz-dash-mini-bars">
              {[42, 76, 58, 34].map((h, i) => (
                <span key={i} className="biz-dash-mini-bar is-empty" style={{ blockSize: `${h}%` }} />
              ))}
            </span>
          )}
        </>
      );
    }
    if (widget.kind === 'board') {
      return (
        <>
          <span className="biz-dash-mini-title">{widget.title}</span>
          <span className="biz-dash-mini-cols">
            <span className="biz-dash-mini-col-b" />
            <span className="biz-dash-mini-col-b" />
            <span className="biz-dash-mini-col-b" />
          </span>
        </>
      );
    }
    return (
      <>
        <span className="biz-dash-mini-title">{widget.title}</span>
        <span className="biz-dash-mini-lines">
          <span className="biz-dash-mini-line is-w1" />
          <span className="biz-dash-mini-line is-w2" />
        </span>
      </>
    );
  }

  if (widget.kind === 'countdown' && snapshot) {
    const cd = computeCountdownWidget(widget, snapshot);
    return (
      <>
        <span className="biz-dash-mini-title">{widget.title}</span>
        <strong className="biz-dash-mini-val">{cd.headline}</strong>
      </>
    );
  }

  if (!snapshot || !cache || !WIDGET_KIND_INFO[widget.kind]?.dataBacked) {
    return (
      <>
        <span className="biz-dash-mini-title">{widget.title}</span>
        {widget.kind === 'buttons' && (
          <span className="biz-dash-mini-pills">
            {(widget.buttons ?? []).slice(0, 2).map((b, i) => (
              <span key={b.id} className={`biz-dash-mini-pill${i === 0 ? ' is-pri' : ''}`} />
            ))}
          </span>
        )}
        {widget.kind === 'capture' && <span className="biz-dash-mini-input" />}
        {widget.kind !== 'buttons' && widget.kind !== 'capture' && widget.kind !== 'divider' && (
          <span className="biz-dash-mini-lines">
            <span className="biz-dash-mini-line is-w1" />
          </span>
        )}
      </>
    );
  }

  const ds = cache.dataset(widget, snapshot, filters);

  if (widget.kind === 'number' || widget.kind === 'goal') {
    const res = computeNumberWidget(widget, ds, snapshot, filters);
    return (
      <>
        <span className="biz-dash-mini-title">{widget.title}</span>
        <strong className={`biz-dash-mini-val${res.lowerIsBetter && res.value > 0 ? ' is-late' : ''}`}>
          {res.formatted}
        </strong>
      </>
    );
  }

  if (widget.kind === 'chart') {
    const res = computeChartWidget(widget, ds, snapshot);
    const pts = res.points.slice(0, 5);
    const peak = Math.max(1, ...pts.map((p) => p.value));
    if (widget.chartType === 'donut') {
      return (
        <>
          <span className="biz-dash-mini-title">{widget.title}</span>
          <MiniDonutSvg values={pts.length ? pts.map((p) => p.value) : [50, 30, 20]} muted={!pts.length} />
        </>
      );
    }
    if (widget.chartType === 'line' || widget.chartType === 'area') {
      return (
        <>
          <span className="biz-dash-mini-title">{widget.title}</span>
          <MiniAreaSvg values={pts.map((p) => p.value)} muted={pts.length < 2} />
        </>
      );
    }
    return (
      <>
        <span className="biz-dash-mini-title">{widget.title}</span>
        <span className="biz-dash-mini-bars">
          {pts.length > 0
            ? pts.map((p) => (
                <span
                  key={p.key}
                  className="biz-dash-mini-bar"
                  style={{ blockSize: `${Math.max(18, Math.round((p.value / peak) * 100))}%` }}
                />
              ))
            : [35, 62, 48, 28].map((h, i) => (
                <span key={i} className="biz-dash-mini-bar is-empty" style={{ blockSize: `${h}%` }} />
              ))}
        </span>
      </>
    );
  }

  if (widget.kind === 'workload') {
    const wl = computeWorkloadWidget(ds, snapshot);
    const top = wl.people.slice(0, 3);
    const peak = Math.max(1, ...top.map((p) => p.total));
    return (
      <>
        <span className="biz-dash-mini-title">{widget.title}</span>
        <span className="biz-dash-mini-lines">
          {top.length > 0
            ? top.map((p) => (
                <span key={p.name} className="biz-dash-mini-track">
                  <span className="biz-dash-mini-fill" style={{ inlineSize: `${Math.max(14, Math.round((p.total / peak) * 100))}%` }} />
                </span>
              ))
            : [65, 42].map((w, i) => (
                <span key={i} className="biz-dash-mini-track">
                  <span className="biz-dash-mini-fill is-empty" style={{ inlineSize: `${w}%` }} />
                </span>
              ))}
        </span>
      </>
    );
  }

  if (widget.kind === 'progress') {
    const prog = computeProgressWidget(widget, ds);
    if (isHeadline || widget.progressStyle === 'rings') {
      return (
        <>
          <span className="biz-dash-mini-title">{widget.title}</span>
          <MiniProgressRing percent={prog.overall.percent} muted={!prog.overall.total} />
        </>
      );
    }
    const rows = prog.groups.length ? prog.groups.slice(0, 3) : [prog.overall];
    return (
      <>
        <span className="biz-dash-mini-title">{widget.title}</span>
        <span className="biz-dash-mini-lines">
          {rows.map((r) => (
            <span key={r.key} className="biz-dash-mini-track">
              <span className="biz-dash-mini-fill" style={{ inlineSize: `${Math.max(8, r.percent)}%` }} />
            </span>
          ))}
        </span>
      </>
    );
  }

  const count = ds.rows.length;
  const sampleTitles = ds.items
    .slice(0, 3)
    .map((it) => it.title)
    .filter(Boolean);
  return (
    <>
      <span className="biz-dash-mini-head">
        <span className="biz-dash-mini-title">{widget.title}</span>
        {count > 0 && <span className="biz-dash-mini-count">{count}</span>}
      </span>
      {sampleTitles.length > 0 ? (
        <span className="biz-dash-mini-items">
          {sampleTitles.map((t, i) => (
            <span key={i} className="biz-dash-mini-item">
              <span className="biz-dash-mini-dot" />
              <span className="biz-dash-mini-item-text">{t}</span>
            </span>
          ))}
        </span>
      ) : (
        <span className="biz-dash-mini-lines">
          <span className="biz-dash-mini-line is-w1" />
          <span className="biz-dash-mini-line is-w2" />
        </span>
      )}
    </>
  );
}

export function DashMiniPreview({
  v2,
  snapshot,
  cache,
}: {
  v2: DashboardV2;
  snapshot?: DashSnapshot;
  cache?: DashQueryCache;
}) {
  const { topRow, bodyWidgets } = useMemo(() => {
    const usable = v2.widgets.filter((w) => w.kind !== 'divider' && w.kind !== 'heading');
    if (!usable.length) return { topRow: [] as DashboardWidget[], bodyWidgets: [] as DashboardWidget[] };
    const minY = Math.min(...usable.map((w) => w.y));
    const top = usable.filter((w) => w.y === minY && w.h <= 2).sort((a, b) => a.x - b.x);
    const rest = usable
      .filter((w) => !top.includes(w))
      .sort((a, b) => a.y - b.y || a.x - b.x)
      .slice(0, 4);
    return { topRow: top, bodyWidgets: rest };
  }, [v2.widgets]);

  if (!v2.widgets.length) {
    return <div className="biz-dash-mini-empty">Empty dashboard</div>;
  }

  return (
    <div className="biz-dash-mini-stack" aria-hidden="true">
      {topRow.length > 0 && (
        <div className="biz-dash-mini-band is-top">
          {topRow.map((w) => (
            <div
              key={w.id}
              className={`biz-dash-mini-tile kind-${w.kind}${w.needsSetup ? ' is-setup' : ''}`}
              style={{ gridColumn: `${w.x + 1} / span ${w.w}` }}
            >
              <MiniTileContent widget={w} v2={v2} snapshot={snapshot} cache={cache} isHeadline />
            </div>
          ))}
        </div>
      )}
      {bodyWidgets.length > 0 && (
        <div className="biz-dash-mini-band is-body">
          {bodyWidgets.slice(0, 2).map((w) => (
            <div
              key={w.id}
              className={`biz-dash-mini-tile kind-${w.kind}${w.needsSetup ? ' is-setup' : ''}`}
              style={{ gridColumn: `${w.x + 1} / span ${w.w}` }}
            >
              <MiniTileContent widget={w} v2={v2} snapshot={snapshot} cache={cache} isHeadline={false} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
