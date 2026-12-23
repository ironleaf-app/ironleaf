// SPDX-License-Identifier: AGPL-3.0-or-later
// Interactive offline coordinate map view (100% offline, zero external tile requests) with a seamless
// toggle to the grouped Places list. Notes with explicit lat/lng, coordinate strings, or known city names
// plot on an equirectangular SVG canvas with zoom, drag-pan, clustering, hover preview, and Near here (km) filtering.

import { useMemo, useRef, useState } from 'react';
import {
  OFFLINE_LAND_POLYGONS,
  clusterProjectedPoints,
  filterNearPoint,
  fitGeoBounds,
  formatCoordTick,
  geoGraticule,
  haversineKm,
  parseCoords,
  projectEquirectangular,
  type GeoBounds,
  type GeoPoint,
} from '../../../../shared/geo';
import { groupByPlace, type KnownProp, type ViewDef, type ViewRow } from '../../../../shared/views';
import { EmptyState } from '../../components/EmptyState';
import { Icon } from '../../components/Icon';
import { hoverProps } from '../../components/LinkParts';
import { openMenu } from '../../components/Menu';
import { whereOf } from '../../lib/openRules';
import { openEntity } from '../../state/entityNav';
import { fileMenu } from '../../state/menus';
import { FIRST } from './common';
import { ListLine } from './List';

interface Props {
  def: ViewDef;
  rows: ViewRow[];
  known: Map<string, KnownProp>;
  canEdit: boolean;
  label(key: string): string;
}

interface PlottedNote {
  row: ViewRow;
  coords: GeoPoint;
  placeLabel: string;
}

const VIEW_W = 860;
const VIEW_H = 440;
const RADIUS_OPTIONS = [10, 25, 50, 100, 250, 500, 1000] as const;

function applyZoomPan(base: GeoBounds, zoom: number, panLat: number, panLng: number): GeoBounds {
  const z = Math.max(0.5, Math.min(24, zoom));
  const halfLat = ((base.maxLat - base.minLat) / 2) / z;
  const halfLng = ((base.maxLng - base.minLng) / 2) / z;
  const centerLat = Math.max(-84, Math.min(84, (base.minLat + base.maxLat) / 2 + panLat));
  const centerLng = Math.max(-179, Math.min(179, (base.minLng + base.maxLng) / 2 + panLng));
  return {
    minLat: Math.max(-85, centerLat - halfLat),
    maxLat: Math.min(85, centerLat + halfLat),
    minLng: Math.max(-180, centerLng - halfLng),
    maxLng: Math.min(180, centerLng + halfLng),
  };
}

export function MapLayout({ def, rows, known, canEdit, label }: Props) {
  const [limit, setLimit] = useState(FIRST.table);
  const [userMode, setUserMode] = useState<'map' | 'list' | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ lat: number; lng: number }>({ lat: 0, lng: 0 });
  const [dragging, setDragging] = useState(false);
  const [nearAnchorPath, setNearAnchorPath] = useState<string>('');
  const [nearRadiusKm, setNearRadiusKm] = useState<number>(50);
  const [openClusterId, setOpenClusterId] = useState<string | null>(null);
  const dragRef = useRef<{ x: number; y: number; lat: number; lng: number; moved: boolean } | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);

  // Resolve coordinates for every row (explicit lat/lng, coords string, or built-in offline city lookup).
  const { plotted, unmapped } = useMemo(() => {
    const withCoords: PlottedNote[] = [];
    const withoutCoords: ViewRow[] = [];
    for (const row of rows) {
      const coords = parseCoords(row.props, def.placeProp);
      if (coords) {
        const rawPlace = def.placeProp && typeof row.props[def.placeProp] === 'string' ? String(row.props[def.placeProp]).trim() : '';
        withCoords.push({
          row,
          coords,
          placeLabel: rawPlace || coords.label || `${coords.lat.toFixed(2)}, ${coords.lng.toFixed(2)}`,
        });
      } else {
        withoutCoords.push(row);
      }
    }
    return { plotted: withCoords, unmapped: withoutCoords };
  }, [rows, def.placeProp]);

  const hasCoords = plotted.length > 0;
  const mode: 'map' | 'list' = userMode ?? (hasCoords ? 'map' : 'list');

  // Near-here anchor & filtered subset
  const nearAnchor = useMemo(
    () => (nearAnchorPath ? plotted.find((p) => p.row.path === nearAnchorPath) ?? null : null),
    [nearAnchorPath, plotted],
  );

  const visiblePlotted = useMemo(() => {
    if (!nearAnchor) return plotted.map((p) => ({ ...p, distanceKm: undefined as number | undefined }));
    return filterNearPoint(plotted, nearAnchor.coords, nearRadiusKm, (item) => item.coords);
  }, [plotted, nearAnchor, nearRadiusKm]);

  const distanceByPath = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of visiblePlotted) {
      if (typeof item.distanceKm === 'number') map.set(item.row.path, item.distanceKm);
    }
    return map;
  }, [visiblePlotted]);

  const filteredListRows = useMemo(() => {
    if (!nearAnchor) return rows;
    return visiblePlotted.map((p) => p.row);
  }, [nearAnchor, rows, visiblePlotted]);

  const baseBounds = useMemo(
    () => fitGeoBounds(visiblePlotted.map((p) => p.coords)),
    [visiblePlotted],
  );
  const bounds = useMemo(() => applyZoomPan(baseBounds, zoom, pan.lat, pan.lng), [baseBounds, zoom, pan]);
  const graticule = useMemo(() => geoGraticule(bounds), [bounds]);

  const projectedPins = useMemo(
    () =>
      visiblePlotted.map((item) => {
        const pt = projectEquirectangular(item.coords.lat, item.coords.lng, bounds, VIEW_W, VIEW_H);
        return { ...item, lat: item.coords.lat, lng: item.coords.lng, x: pt.x, y: pt.y };
      }),
    [visiblePlotted, bounds],
  );

  const clusters = useMemo(() => clusterProjectedPoints(projectedPins, 30), [projectedPins]);
  const activeCluster = useMemo(
    () => (openClusterId ? clusters.find((c) => c.id === openClusterId) ?? null : null),
    [clusters, openClusterId],
  );

  // Landmass polygons projected into SVG viewBox coordinates
  const landPaths = useMemo(
    () =>
      OFFLINE_LAND_POLYGONS.map((poly) =>
        poly
          .map(([lat, lng], idx) => {
            const pt = projectEquirectangular(lat, lng, bounds, VIEW_W, VIEW_H);
            return `${idx === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
          })
          .join(' ') + ' Z',
      ),
    [bounds],
  );

  // Radius circle projection around the Near here anchor (approximated along cardinal bearings)
  const radiusRing = useMemo(() => {
    if (!nearAnchor) return null;
    const center = projectEquirectangular(nearAnchor.coords.lat, nearAnchor.coords.lng, bounds, VIEW_W, VIEW_H);
    const degLat = nearRadiusKm / 111.32;
    const north = projectEquirectangular(
      Math.min(85, nearAnchor.coords.lat + degLat),
      nearAnchor.coords.lng,
      bounds,
      VIEW_W,
      VIEW_H,
    );
    const r = Math.max(8, Math.abs(center.y - north.y));
    return { cx: center.x, cy: center.y, r };
  }, [nearAnchor, nearRadiusKm, bounds]);

  if (!def.placeProp && !hasCoords) {
    return (
      <div className="sv-list-wrap">
        <EmptyState icon="pin" title="No place to map by yet" line="Choose which property holds the place, under Display, or add lat and lng coordinates to your notes." />
      </div>
    );
  }

  const { groups, unplaced } = groupByPlace(filteredListRows, def.placeProp);
  const shown = groups.slice(0, limit);

  const resetView = () => {
    setZoom(1);
    setPan({ lat: 0, lng: 0 });
    setOpenClusterId(null);
  };

  const openNoteEntity = (row: ViewRow, e: React.MouseEvent) => {
    e.stopPropagation();
    openEntity({ kind: 'note', path: row.path, title: row.title }, { where: whereOf(e), event: e });
  };

  const onCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, select, input, .nv-map-popover')) return;
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragRef.current = { x: e.clientX, y: e.clientY, lat: pan.lat, lng: pan.lng, moved: false };
  };

  const onCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    const box = canvasRef.current;
    if (!d || !box) return;
    const rect = box.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) d.moved = true;
    const lngPerPx = (bounds.maxLng - bounds.minLng) / rect.width;
    const latPerPx = (bounds.maxLat - bounds.minLat) / rect.height;
    setPan({
      lat: Math.max(-80, Math.min(80, d.lat + dy * latPerPx)),
      lng: Math.max(-175, Math.min(175, d.lng - dx * lngPerPx)),
    });
  };

  const onCanvasPointerUp = () => {
    dragRef.current = null;
    setDragging(false);
  };

  const zoomAtClientPoint = (factor: number, clientX: number, clientY: number) => {
    const box = canvasRef.current;
    const nextZoom = Math.max(0.5, Math.min(24, Number((zoom * factor).toFixed(3))));
    if (nextZoom === zoom || !box) {
      setZoom(nextZoom);
      return;
    }
    const rect = box.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      setZoom(nextZoom);
      return;
    }
    // Keep the geographic point under the cursor anchored smoothly as zoom changes.
    const rx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) - 0.5;
    const ry = 0.5 - Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    const scaleDelta = 1 / zoom - 1 / nextZoom;
    const baseSpanLat = baseBounds.maxLat - baseBounds.minLat;
    const baseSpanLng = baseBounds.maxLng - baseBounds.minLng;
    setZoom(nextZoom);
    setPan((prev) => ({
      lat: Math.max(-80, Math.min(80, prev.lat + ry * baseSpanLat * scaleDelta)),
      lng: Math.max(-175, Math.min(175, prev.lng + rx * baseSpanLng * scaleDelta)),
    }));
  };

  return (
    <div className="sv-list-wrap nv-map-view">
      <div className="nv-map-bar" role="toolbar" aria-label="Map controls">
        <div className="nv-map-seg" role="group" aria-label="Map view mode">
          <button
            type="button"
            className={`nv-map-seg-btn${mode === 'map' ? ' is-active' : ''}`}
            aria-pressed={mode === 'map'}
            disabled={!hasCoords}
            onClick={() => setUserMode('map')}
          >
            <Icon name="globe" size={14} />
            <span>Map canvas</span>
            <span className="nv-map-badge">{visiblePlotted.length}</span>
          </button>
          <button
            type="button"
            className={`nv-map-seg-btn${mode === 'list' ? ' is-active' : ''}`}
            aria-pressed={mode === 'list'}
            onClick={() => setUserMode('list')}
          >
            <Icon name="list" size={14} />
            <span>Places list</span>
            <span className="nv-map-badge">{groups.length}</span>
          </button>
        </div>

        {hasCoords && (
          <div className="nv-map-near">
            <label className="nv-map-near-label" htmlFor="nv-map-anchor-select">
              <Icon name="target" size={13} />
              <span>Near here</span>
            </label>
            <select
              id="nv-map-anchor-select"
              className="nv-map-select"
              aria-label="Center place for near here filter"
              value={nearAnchorPath}
              onChange={(e) => {
                setNearAnchorPath(e.target.value);
                setOpenClusterId(null);
              }}
            >
              <option value="">All locations</option>
              {plotted.map((p) => (
                <option key={p.row.path} value={p.row.path}>
                  {p.row.title} ({p.placeLabel})
                </option>
              ))}
            </select>
            {nearAnchor && (
              <>
                <select
                  className="nv-map-select nv-map-radius"
                  aria-label="Radius in kilometres"
                  value={nearRadiusKm}
                  onChange={(e) => setNearRadiusKm(Number(e.target.value))}
                >
                  {RADIUS_OPTIONS.map((km) => (
                    <option key={km} value={km}>
                      Within {km} km
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="nv-map-tool-btn"
                  title="Clear near here filter"
                  aria-label="Clear near here filter"
                  onClick={() => setNearAnchorPath('')}
                >
                  <Icon name="close" size={13} />
                </button>
              </>
            )}
          </div>
        )}

        {mode === 'map' && hasCoords && (
          <div className="nv-map-zoom" role="group" aria-label="Zoom and fit">
            <button
              type="button"
              className="nv-map-tool-btn"
              title="Zoom in"
              aria-label="Zoom in"
              onClick={() => setZoom((z) => Math.min(24, Number((z * 1.45).toFixed(2))))}
            >
              <Icon name="zoomIn" size={14} />
            </button>
            <button
              type="button"
              className="nv-map-tool-btn"
              title="Zoom out"
              aria-label="Zoom out"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z / 1.45).toFixed(2))))}
            >
              <Icon name="zoomOut" size={14} />
            </button>
            <button
              type="button"
              className="nv-map-tool-btn"
              title="Fit all pins"
              aria-label="Fit all pins"
              onClick={resetView}
            >
              <Icon name="fit" size={14} />
            </button>
          </div>
        )}
      </div>

      {mode === 'map' && hasCoords && (
        <div
          ref={canvasRef}
          className={`nv-map-stage${dragging ? ' is-dragging' : ''}`}
          style={{ cursor: dragging ? 'grabbing' : 'grab' }}
          onPointerDown={onCanvasPointerDown}
          onPointerMove={onCanvasPointerMove}
          onPointerUp={onCanvasPointerUp}
          onPointerCancel={onCanvasPointerUp}
          onDoubleClick={(e) => {
            if ((e.target as HTMLElement).closest('button, select, input, .nv-map-popover')) return;
            zoomAtClientPoint(1.6, e.clientX, e.clientY);
          }}
          onWheel={(e) => {
            e.preventDefault();
            const step = Math.exp(-Math.max(-180, Math.min(180, e.deltaY)) * 0.0022);
            zoomAtClientPoint(step, e.clientX, e.clientY);
          }}
        >
          <svg
            className="nv-map-svg"
            viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
            preserveAspectRatio="xMidYMid meet"
            role="img"
            aria-label={`Offline coordinate map showing ${visiblePlotted.length} ${visiblePlotted.length === 1 ? 'location' : 'locations'}`}
          >
            <g className="nv-map-land">
              {landPaths.map((d, i) => (
                <path key={i} d={d} />
              ))}
            </g>

            <g className="nv-map-graticule">
              {graticule.lats.map((lat) => {
                const pt = projectEquirectangular(lat, bounds.minLng, bounds, VIEW_W, VIEW_H);
                if (pt.y < 10 || pt.y > VIEW_H - 10) return null;
                return (
                  <g key={`lat-${lat}`}>
                    <line x1={0} y1={pt.y} x2={VIEW_W} y2={pt.y} />
                    <text x={8} y={pt.y - 4}>{formatCoordTick(lat, 'lat')}</text>
                  </g>
                );
              })}
              {graticule.lngs.map((lng) => {
                const pt = projectEquirectangular(bounds.maxLat, lng, bounds, VIEW_W, VIEW_H);
                if (pt.x < 16 || pt.x > VIEW_W - 16) return null;
                return (
                  <g key={`lng-${lng}`}>
                    <line x1={pt.x} y1={0} x2={pt.x} y2={VIEW_H} />
                    <text x={pt.x + 4} y={VIEW_H - 8}>{formatCoordTick(lng, 'lng')}</text>
                  </g>
                );
              })}
            </g>

            {radiusRing && (
              <circle
                className="nv-map-radius-ring"
                cx={radiusRing.cx}
                cy={radiusRing.cy}
                r={radiusRing.r}
              />
            )}
          </svg>

          <div className="nv-map-pins">
            {clusters.map((cluster) => {
              const leftPct = (cluster.x / VIEW_W) * 100;
              const topPct = (cluster.y / VIEW_H) * 100;
              if (leftPct < -4 || leftPct > 104 || topPct < -4 || topPct > 104) return null;

              if (cluster.items.length === 1) {
                const item = cluster.items[0];
                const isAnchor = nearAnchor?.row.path === item.row.path;
                const dist = item.distanceKm;
                const distLabel = typeof dist === 'number' && !isAnchor ? ` · ${Math.round(dist)} km` : '';
                return (
                  <button
                    key={item.row.path}
                    type="button"
                    className={`nv-map-pin${isAnchor ? ' is-anchor' : ''}`}
                    style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                    {...hoverProps(item.row.path)}
                    title={`${item.row.title} (${item.placeLabel}${distLabel})`}
                    onClick={(e) => openNoteEntity(item.row, e)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      openMenu({ clientX: e.clientX, clientY: e.clientY }, fileMenu(item.row.path));
                    }}
                  >
                    <span className="nv-map-pin-dot" aria-hidden="true" />
                    <span className="nv-map-pin-label">{item.row.title}</span>
                  </button>
                );
              }

              const isOpen = openClusterId === cluster.id;
              const samplePlace = cluster.items[0].placeLabel;
              return (
                <button
                  key={cluster.id}
                  type="button"
                  className={`nv-map-cluster${isOpen ? ' is-open' : ''}`}
                  style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                  aria-expanded={isOpen}
                  title={`${cluster.items.length === 1 ? '1 note' : `${cluster.items.length} notes`} near ${samplePlace}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpenClusterId((prev) => (prev === cluster.id ? null : cluster.id));
                  }}
                >
                  <span className="nv-map-cluster-count">{cluster.items.length}</span>
                  <span className="nv-map-pin-label">{samplePlace}</span>
                </button>
              );
            })}
          </div>

          {activeCluster && (
            <aside className="nv-map-popover" aria-label="Notes at this location">
              <header className="nv-map-popover-head">
                <strong>{activeCluster.items[0].placeLabel}</strong>
                <span className="nv-map-badge">{activeCluster.items.length}</span>
                <button
                  type="button"
                  className="nv-map-tool-btn"
                  title="Zoom in on this cluster"
                  aria-label="Zoom in on this cluster"
                  onClick={() => {
                    setPan({
                      lat: activeCluster.lat - (baseBounds.minLat + baseBounds.maxLat) / 2,
                      lng: activeCluster.lng - (baseBounds.minLng + baseBounds.maxLng) / 2,
                    });
                    setZoom((z) => Math.min(24, Number((z * 2.2).toFixed(2))));
                    setOpenClusterId(null);
                  }}
                >
                  <Icon name="zoomIn" size={13} />
                </button>
                <button
                  type="button"
                  className="nv-map-tool-btn"
                  title="Close cluster list"
                  aria-label="Close cluster list"
                  onClick={() => setOpenClusterId(null)}
                >
                  <Icon name="close" size={13} />
                </button>
              </header>
              <ul className="nv-map-popover-list" role="list">
                {activeCluster.items.map((item) => (
                  <li key={item.row.path} className="nv-map-popover-row">
                    <button
                      type="button"
                      className="nv-map-popover-open"
                      {...hoverProps(item.row.path)}
                      onClick={(e) => openNoteEntity(item.row, e)}
                    >
                      <Icon name="notes" size={13} />
                      <span className="nv-map-popover-title">{item.row.title}</span>
                    </button>
                    <button
                      type="button"
                      className="nv-map-popover-near"
                      title={`Filter notes near ${item.row.title}`}
                      onClick={() => {
                        setNearAnchorPath(item.row.path);
                        setOpenClusterId(null);
                      }}
                    >
                      Near here
                    </button>
                  </li>
                ))}
              </ul>
            </aside>
          )}

          <div className="nv-map-caption">
            <span>
              Offline map · {visiblePlotted.length} plotted{unmapped.length > 0 ? ` · ${unmapped.length} without coordinates` : ''}
            </span>
            {nearAnchor && (
              <span>
                Within {nearRadiusKm} km of {nearAnchor.row.title}
              </span>
            )}
          </div>
        </div>
      )}

      {mode === 'map' && !hasCoords && (
        <EmptyState
          icon="pin"
          title="No coordinates to plot yet"
          line="Add lat and lng coordinates or a known city name to view notes on the map, or switch to Places list."
        />
      )}

      {mode === 'list' && (
        <>
          {groups.length === 0 && unplaced.length === 0 && (
            <EmptyState
              icon="pin"
              title={nearAnchor ? 'No notes within this radius' : 'Nothing to map'}
              line={nearAnchor ? `Try widening the distance from ${nearAnchor.row.title}.` : 'No note here names a place yet.'}
            />
          )}

          {shown.map((g) => (
            <section key={g.place.toLowerCase()} className="sv-section-group" aria-label={`${g.place}, ${g.rows.length} ${g.rows.length === 1 ? 'note' : 'notes'}`}>
              <h2 className="sv-section-head">
                <span>{g.place}</span>
                <span className="sv-count">{g.rows.length}</span>
              </h2>
              <ul className="sv-list" role="list">
                {g.rows.map((r) => {
                  const km = distanceByPath.get(r.path);
                  const kmNote = nearAnchor && km !== undefined && r.path !== nearAnchor.row.path
                    ? `${km < 1 ? '<1' : Math.round(km)} km`
                    : nearAnchor && r.path !== nearAnchor.row.path
                      ? (() => {
                          const pt = parseCoords(r.props, def.placeProp);
                          return pt ? `${Math.round(haversineKm(nearAnchor.coords, pt))} km` : null;
                        })()
                      : null;
                  return (
                    <li key={r.path} className="nv-map-list-item">
                      <ListLine def={def} row={r} known={known} canEdit={canEdit} label={label} />
                      {kmNote && <span className="nv-map-dist-pill">{kmNote}</span>}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {groups.length > limit && (
            <button type="button" className="sv-more sv-more-wide" onClick={() => setLimit((n) => n + FIRST.table)}>
              Show {Math.min(FIRST.table, groups.length - limit)} more places
            </button>
          )}
          {unplaced.length > 0 && (
            <section className="sv-section-group" aria-label={`No place named, ${unplaced.length} ${unplaced.length === 1 ? 'note' : 'notes'}`}>
              <h2 className="sv-section-head">
                <span>No place named</span>
                <span className="sv-count">{unplaced.length}</span>
              </h2>
              <ul className="sv-list" role="list">
                {unplaced.map((r) => (
                  <li key={r.path}>
                    <ListLine def={def} row={r} known={known} canEdit={canEdit} label={label} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
