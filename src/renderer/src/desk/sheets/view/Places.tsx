// Notes on a map drawn on this PC (shared/geo.ts, nothing is fetched), beside the same notes listed under each place.
// A place is found from lat and lng, coordinates written as words, or a town the app knows.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { clusterProjectedPoints, filterNearPoint, fitGeoBounds, formatCoordTick, geoGraticule, OFFLINE_LAND_POLYGONS, parseCoords, projectEquirectangular, type GeoBounds, type GeoPoint } from '../../../../../shared/geo';
import { groupByPlace, type ViewRow } from '../../../../../shared/views';
import { hoverProps } from '../../../components/LinkParts';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { None, Pick, Tool } from '../../kit/parts';
import type { Book } from './book';
import { List } from './Lines';

const W = 900;
const H = 560;
const RADII = [10, 25, 50, 100, 250, 500, 1000];
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
interface Look {
  zoom: number;
  lat: number;
  lng: number;
}
const WHOLE: Look = { zoom: 1, lat: 0, lng: 0 };

function closer({ minLat, maxLat, minLng, maxLng }: GeoBounds, { zoom, lat, lng }: Look): GeoBounds {
  const [tall, wide] = [(maxLat - minLat) / 2 / zoom, (maxLng - minLng) / 2 / zoom];
  const [y, x] = [clamp((minLat + maxLat) / 2 + lat, -84, 84), clamp((minLng + maxLng) / 2 + lng, -179, 179)];
  return { minLat: Math.max(-85, y - tall), maxLat: Math.min(85, y + tall), minLng: Math.max(-180, x - wide), maxLng: Math.min(180, x + wide) };
}

export function Places({ book, rows, place, cols }: { book: Book<ViewRow>; rows: ViewRow[]; place?: string; cols: string[] }) {
  const [look, setLook] = useState(WHOLE);
  const [near, setNear] = useState<{ path: string; km: number } | null>(null);
  const map = useRef<HTMLDivElement>(null);
  const plotted = useMemo(() => rows.flatMap((row) => (point => point ? [{ row, point, path: row.path }] : [])(parseCoords(row.props, place))), [rows, place]);
  const centre = near && plotted.find((p) => p.path === near.path);
  const shown = useMemo<{ row: ViewRow; point: GeoPoint; km?: number }[]>(() => (centre ? filterNearPoint(plotted, centre.point, near!.km).map((p) => ({ ...p, km: p.distanceKm })) : plotted), [plotted, centre, near]);
  const whole = useMemo(() => fitGeoBounds(shown.map((p) => p.point)), [shown]);
  const bounds = useMemo(() => closer(whole, look), [whole, look]);
  const on = (lat: number, lng: number) => projectEquirectangular(lat, lng, bounds, W, H);
  const land = useMemo(() => OFFLINE_LAND_POLYGONS.map((poly) => `${poly.map(([lat, lng], i) => ((p) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)(projectEquirectangular(lat, lng, bounds, W, H))).join(' ')} Z`), [bounds]);
  const pins = useMemo(() => clusterProjectedPoints(shown.map((p) => ({ ...p, lat: p.point.lat, lng: p.point.lng, ...projectEquirectangular(p.point.lat, p.point.lng, bounds, W, H) })), 30), [shown, bounds]);
  const lines = useMemo(() => geoGraticule(bounds), [bounds]);

  /** Closer or further, with the place under the pointer kept where it is. */
  const zoom = (by: number, at = { x: 0, y: 0 }) => setLook((l) => {
    const next = clamp(l.zoom * by, 0.5, 24);
    const moved = 1 / l.zoom - 1 / next;
    return { zoom: next, lat: clamp(l.lat + at.y * (whole.maxLat - whole.minLat) * moved, -80, 80), lng: clamp(l.lng + at.x * (whole.maxLng - whole.minLng) * moved, -175, 175) };
  });
  const shift = (x: number, y: number) => setLook((l) => ({ ...l, lat: clamp(l.lat + y * (bounds.maxLat - bounds.minLat), -80, 80), lng: clamp(l.lng + x * (bounds.maxLng - bounds.minLng), -175, 175) }));
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  useEffect(() => {
    const el = map.current;
    if (!el) return;
    // A pinch, or the wheel with Ctrl: the wheel alone goes on down the page.
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const box = el.getBoundingClientRect();
      zoomRef.current(Math.exp(-clamp(e.deltaY, -180, 180) * 0.0022), { x: (e.clientX - box.left) / box.width - 0.5, y: 0.5 - (e.clientY - box.top) / box.height });
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [!!plotted.length]);
  const drag = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button || (e.target as HTMLElement).closest('button')) return;
    const el = e.currentTarget;
    const from = { x: e.clientX, y: e.clientY, look };
    el.setPointerCapture(e.pointerId);
    const move = (ev: globalThis.PointerEvent) => setLook({ ...look, lat: clamp(from.look.lat + ((ev.clientY - from.y) / el.clientHeight) * (bounds.maxLat - bounds.minLat), -80, 80), lng: clamp(from.look.lng - ((ev.clientX - from.x) / el.clientWidth) * (bounds.maxLng - bounds.minLng), -175, 175) });
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', () => el.removeEventListener('pointermove', move), { once: true });
  };
  const keys = (e: KeyboardEvent) => {
    const go: Record<string, () => void> = { '+': () => zoom(1.45), '=': () => zoom(1.45), '-': () => zoom(1 / 1.45), 0: () => setLook(WHOLE), ArrowLeft: () => shift(-0.15, 0), ArrowRight: () => shift(0.15, 0), ArrowUp: () => shift(0, 0.15), ArrowDown: () => shift(0, -0.15) };
    if (!go[e.key]) return;
    e.preventDefault();
    go[e.key]();
  };

  const { groups, unplaced } = useMemo(() => groupByPlace(shown === plotted && !centre ? rows : shown.map((p) => p.row), place), [rows, shown, plotted, centre, place]);
  const far = new Map(shown.map((p) => [p.row.path, p.km]));
  const nearItems = (row: ViewRow): MenuItem[] => [{ label: 'Only those near here', icon: 'pin', run: () => (setNear({ path: row.path, km: near?.km ?? 50 }), setLook(WHOLE)) }, { separator: true }, ...book.menu(row)];
  if (!plotted.length && !groups.length) return <None title="Nothing here says where it is yet">Give a note a place, such as a town or its lat and lng, and it stands on the map. Which property holds it is under Place above.</None>;

  return (
    <div className="rc-places" data-map={!!plotted.length || undefined}>
      {plotted.length > 0 && (
        <figure>
          <div ref={map} className="rc-map" role="application" aria-label={`A map of ${shown.length === 1 ? 'one place' : `${shown.length} places`}. Arrows move it, plus and minus zoom.`} tabIndex={0} onKeyDown={keys} onPointerDown={drag} onDoubleClick={() => zoom(1.6)}>
            <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
              {land.map((d, i) => <path key={i} className="rc-land" d={d} />)}
              {lines.lats.map((v) => ((y) => <g key={`a${v}`}><line x1="0" x2={W} y1={y} y2={y} /><text x="8" y={y - 5}>{formatCoordTick(v, 'lat')}</text></g>)(on(v, bounds.minLng).y))}
              {lines.lngs.map((v) => ((x) => <g key={`o${v}`}><line x1={x} x2={x} y1="0" y2={H} /><text x={x + 5} y={H - 9}>{formatCoordTick(v, 'lng')}</text></g>)(on(bounds.maxLat, v).x))}
              {centre && ((c) => <circle cx={c.x} cy={c.y} r={Math.abs(c.y - on(Math.min(85, centre.point.lat + near!.km / 111.32), centre.point.lng).y)} />)(on(centre.point.lat, centre.point.lng))}
            </svg>
            {pins.map((c) => c.x > 0 && c.x < W && c.y > 0 && c.y < H && (
              <button
                key={c.items[0].row.path}
                type="button"
                className="rc-pin"
                data-here={c.items.some((p) => p.row.path === near?.path) || undefined}
                data-left={c.x > W * 0.72 || undefined}
                style={{ left: `${(c.x / W) * 100}%`, top: `${(c.y / H) * 100}%` }}
                {...(c.items.length === 1 ? hoverProps(c.items[0].row.path) : {})}
                onKeyDown={(e) => e.stopPropagation()}
                onClick={(e) => (c.items.length === 1 ? book.open(c.items[0].row, e) : openMenu(e.currentTarget, c.items.map((p) => ({ label: book.name(p.row), run: () => book.open(p.row) }))))}
                onContextMenu={(e) => (e.preventDefault(), openMenu(e, nearItems(c.items[0].row)))}
              >
                {c.items.length > 1 && <b>{c.items.length}</b>}
                <span>{c.items.length > 1 ? (groupByPlace(c.items.map((p) => p.row), place).groups[0]?.place ?? c.items[0].point.label ?? `${c.items.length} here`) : book.name(c.items[0].row)}</span>
              </button>
            ))}
          </div>
          <figcaption className="d-bar">
            {centre ? <Pick name="How far around" menu={() => [...RADII.map((km) => ({ label: `Within ${km} km`, checked: near!.km === km, run: () => setNear({ ...near!, km }) })), { separator: true as const }, { label: 'Everywhere', run: () => setNear(null) }]}>{`Within ${near!.km} km of ${centre.row.title}`}</Pick> : <span className="d-count">{plotted.length} on the map{plotted.length < rows.length && `, ${rows.length - plotted.length} with no place it knows`}</span>}
            <span className="d-gap" />
            <Tool icon="zoomOut" name="Further away" onClick={() => zoom(1 / 1.45)} />
            <Tool icon="zoomIn" name="Closer" onClick={() => zoom(1.45)} />
            <Tool icon="fit" name="All of them" onClick={() => setLook(WHOLE)} />
          </figcaption>
        </figure>
      )}
      <List
        book={{ ...book, menu: (r) => (far.has(r.path) ? nearItems(r) : book.menu(r)) }}
        groups={[...groups.map((g) => ({ key: g.place, label: g.place, rows: g.rows })), ...(unplaced.length ? [{ key: '', label: 'No place named', rows: unplaced }] : [])].map((g) => ({ ...g, fold: () => {} }))}
        cols={cols.filter((c) => c !== place).slice(0, 2)}
        extra={(r) => (far.get(r.path) ? `${Math.max(1, Math.round(far.get(r.path)!))} km` : undefined)}
      />
    </div>
  );
}
