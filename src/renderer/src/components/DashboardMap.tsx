import { useEffect, useRef, useState } from 'react';
import type { CanvasBoard } from '../../../shared/project-canvas';

export function DashboardMap({ board, active, onSelect }: { board: CanvasBoard; active?: string; onSelect?: (id: string) => void }) {
  const map = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!map.current) return;
    const observer = new ResizeObserver(([entry]) => {
      setViewport({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(map.current);
    return () => observer.disconnect();
  }, []);
  if (!board.nodes.length) return <div className="dash-map" ref={map}>Select a source to preview the canvas.</div>;
  const bounds = board.nodes.reduce(
    (r, n) => ({ left: Math.min(r.left, n.x), top: Math.min(r.top, n.y), right: Math.max(r.right, n.x + n.width), bottom: Math.max(r.bottom, n.y + n.height) }),
    { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity },
  );
  const width = bounds.right - bounds.left + 40;
  const height = bounds.bottom - bounds.top + 40;
  const scale = Math.min(viewport.width * 0.95 / width, viewport.height * 0.9 / height);
  const textSize = 12;
  const byId = new Map(board.nodes.map((n) => [n.id, n]));
  return (
    <div className="dash-map" ref={map}>
      <svg
        viewBox={`${bounds.left - 20} ${bounds.top - 20} ${width} ${height}`}
        aria-label="Card positions and connections"
        role={onSelect ? 'group' : 'img'}
      >
        {board.edges.map((edge) => {
          const from = byId.get(edge.fromNode),
            to = byId.get(edge.toNode);
          return from && to && <line key={edge.id} x1={from.x + from.width / 2} y1={from.y + from.height / 2} x2={to.x + to.width / 2} y2={to.y + to.height / 2} />;
        })}
        {board.nodes.map((n) => {
          const name = String(n.dashboardTitle || n.label || n.file?.split('/').pop() || n.text?.split('\n')[0] || 'Card');
          const labelWidth = n.width * scale - 12;
          const labelHeight = n.height * scale - 8;
          const rows = Math.floor(labelHeight / (textSize * 1.2));
          const showLabel = labelWidth >= 32 && rows > 0 && name.length * textSize * 0.7 <= labelWidth * rows;
          return (
            <g
              key={n.id}
              role={onSelect ? 'button' : undefined}
              tabIndex={onSelect ? 0 : undefined}
              aria-label={onSelect ? name : undefined}
              onClick={onSelect ? () => onSelect(n.id) : undefined}
              onKeyDown={
                onSelect
                  ? (event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        onSelect(n.id);
                      }
                    }
                  : undefined
              }
              className={active === n.id ? 'is-current' : undefined}
            >
              <title>{name}</title>
              <rect x={n.x} y={n.y} width={n.width} height={n.height} rx="12" />
              {showLabel && (
                <foreignObject aria-hidden="true" pointerEvents="none" x={n.x + 6 / scale} y={n.y + 4 / scale} width={labelWidth / scale} height={labelHeight / scale}>
                  <div className="dash-map-label" style={{ fontSize: textSize / scale }}>{name}</div>
                </foreignObject>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
