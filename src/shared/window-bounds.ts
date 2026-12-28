// The window inside a screen's work area (3.1.1, 10 Dec 2026): a Tidy dialog had its buttons under the
// Windows taskbar. Every dialog fits the window, but the window itself ran past the screen's usable area: the size
// kept from a bigger monitor (or the 1400x900 first size on a 768-high laptop) came back whole, and only the top-left
// corner was checked. Windows lets a window be taller than the work area, so its foot sat under the taskbar.
// Pure: the main side hands in the work areas (screen.getAllDisplays()) and applies what comes back.

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** How much of two rectangles overlaps, in square pixels. */
const overlap = (a: Rect, b: Rect): number => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

/** The work area a window belongs to: the one it overlaps most, else the one nearest its centre, else the first. */
export function areaFor(b: Partial<Rect> & { width: number; height: number }, areas: readonly Rect[]): Rect | null {
  if (!areas.length) return null;
  if (typeof b.x !== 'number' || typeof b.y !== 'number') return areas[0];
  const r = { x: b.x, y: b.y, width: b.width, height: b.height };
  let best = areas[0];
  let most = -1;
  for (const a of areas) {
    const o = overlap(r, a);
    if (o > most) [best, most] = [a, o];
  }
  if (most > 0) return best;
  const cx = r.x + r.width / 2;
  const cy = r.y + r.height / 2;
  const dist = (a: Rect) => Math.hypot(Math.max(a.x - cx, 0, cx - (a.x + a.width)), Math.max(a.y - cy, 0, cy - (a.y + a.height)));
  return [...areas].sort((p, q) => dist(p) - dist(q))[0];
}

/** A window's bounds fitted inside its work area: never wider or taller than the area, moved (not shrunk) back in when
 *  it hangs off an edge, and centred there when it has no place of its own yet. With no screens known, unchanged. */
export function fitToWorkArea(b: Partial<Rect> & { width: number; height: number }, areas: readonly Rect[]): Rect & { placed: boolean } {
  const area = areaFor(b, areas);
  const placed = typeof b.x === 'number' && typeof b.y === 'number';
  if (!area) return { x: b.x ?? 0, y: b.y ?? 0, width: Math.round(b.width), height: Math.round(b.height), placed };
  const width = Math.round(Math.max(1, Math.min(b.width, area.width)));
  const height = Math.round(Math.max(1, Math.min(b.height, area.height)));
  const clamp = (v: number, lo: number, hi: number) => Math.round(Math.min(Math.max(v, lo), hi));
  const x = placed ? clamp(b.x!, area.x, area.x + area.width - width) : Math.round(area.x + (area.width - width) / 2);
  const y = placed ? clamp(b.y!, area.y, area.y + area.height - height) : Math.round(area.y + (area.height - height) / 2);
  return { x, y, width, height, placed };
}

/** Whether two rectangles differ (a move or resize is worth making). */
export const sameRect = (a: Rect, b: Rect): boolean => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
