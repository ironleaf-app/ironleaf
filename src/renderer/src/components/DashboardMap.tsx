import type { CanvasBoard } from '../../../shared/project-canvas';

export function DashboardMap({ board, active, onSelect }: { board: CanvasBoard; active?: string; onSelect?: (id: string) => void }) {
  if (!board.nodes.length) return <div className="dash-map">Select a source to preview the canvas.</div>;
  const bounds = board.nodes.reduce(
    (r, n) => ({ left: Math.min(r.left, n.x), top: Math.min(r.top, n.y), right: Math.max(r.right, n.x + n.width), bottom: Math.max(r.bottom, n.y + n.height) }),
    { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity },
  );
  const byId = new Map(board.nodes.map((n) => [n.id, n]));
  return (
    <div className="dash-map">
      <svg
        viewBox={`${bounds.left - 20} ${bounds.top - 20} ${bounds.right - bounds.left + 40} ${bounds.bottom - bounds.top + 40}`}
        aria-label="Card positions and connections"
        role={onSelect ? 'group' : 'img'}
      >
        {board.edges.map((edge) => {
          const from = byId.get(edge.fromNode),
            to = byId.get(edge.toNode);
          return from && to && <line key={edge.id} x1={from.x + from.width / 2} y1={from.y + from.height / 2} x2={to.x + to.width / 2} y2={to.y + to.height / 2} />;
        })}
        {board.nodes.map((n) => (
          <g
            key={n.id}
            role={onSelect ? 'button' : undefined}
            tabIndex={onSelect ? 0 : undefined}
            aria-label={onSelect ? String(n.dashboardTitle || n.label || n.file || n.text || 'Card') : undefined}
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
            <title>{String(n.dashboardTitle || n.label || n.file || n.text || 'Card')}</title>
            <rect x={n.x} y={n.y} width={n.width} height={n.height} rx="12" />
            {n.width > 200 && n.height > 80 && (
              <text x={n.x + n.width / 2} y={n.y + n.height / 2} textAnchor="middle" dominantBaseline="middle" fontSize={Math.min(n.width / 10, n.height / 3)}>
                {String(n.dashboardTitle || n.label || n.file?.split('/').pop() || n.text || '').slice(0, 22)}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}
