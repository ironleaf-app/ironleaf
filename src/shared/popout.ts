// Pop-out windows, the shared part (3.1 wave C, 9 Dec 2026; src/main/popout.ts opens them, src/renderer/src/lib/
// popout.ts draws one): what a pop-out shows (a page's kind and path, as a tab has them), where it sits on screen,
// and the list kept between runs, read back with anything odd dropped.

import { isPrivatePath } from './private';

export interface PopoutPlace {
  /** The page's kind, as a tab has it ("note", "today", "people"…). */
  type: string;
  /** Its path, for pages that have one. */
  path?: string;
}

export interface PopoutBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PopoutSaved {
  place: PopoutPlace;
  bounds?: PopoutBounds;
}

/** The pages that can't stand alone in a window (they belong to the main window's own flow). */
const NOT_ALONE = new Set(['empty', 'settings', 'import', 'locked', 'secrets', 'private']);

/** At most this many come back after a restart. */
export const MAX_POPOUTS = 12;

const cleanPlace = (v: unknown): PopoutPlace | null => {
  if (!v || typeof v !== 'object') return null;
  const o = v as { type?: unknown; path?: unknown };
  if (typeof o.type !== 'string' || !/^[a-z][a-z-]{1,30}$/.test(o.type) || NOT_ALONE.has(o.type)) return null;
  if (o.path !== undefined && (typeof o.path !== 'string' || o.path.length > 2000 || o.path.includes('\0'))) return null;
  // Private notes stay in the main window, where they were unlocked.
  if (typeof o.path === 'string' && isPrivatePath(o.path)) return null;
  return { type: o.type, ...(typeof o.path === 'string' && o.path ? { path: o.path } : {}) };
};

const cleanBounds = (v: unknown): PopoutBounds | undefined => {
  if (!v || typeof v !== 'object') return undefined;
  const o = v as Record<string, unknown>;
  const n = (k: string) => (typeof o[k] === 'number' && Number.isFinite(o[k]) ? Math.round(o[k] as number) : null);
  const [x, y, width, height] = [n('x'), n('y'), n('width'), n('height')];
  if (x === null || y === null || width === null || height === null || width < 200 || height < 200 || width > 20000 || height > 20000) return undefined;
  return { x, y, width, height };
};

/** Whether a window's top-left corner area sits on one of the screens there now (their work areas): a pop-out kept on a
 *  screen since unplugged opens where it can be reached (3.1 review, 9 Dec 2026; the main window's own rule). */
export function onSomeScreen(b: { x: number; y: number }, screens: readonly { x: number; y: number; width: number; height: number }[]): boolean {
  return screens.some((d) => b.x + 100 > d.x && b.x < d.x + d.width - 100 && b.y >= d.y - 8 && b.y < d.y + d.height - 60);
}

/** The kept list, cleaned: unknown kinds, private pages and broken places dropped, one window per page. */
export function cleanPopouts(raw: unknown): PopoutSaved[] {
  const list = raw && typeof raw === 'object' ? (raw as { windows?: unknown }).windows : undefined;
  if (!Array.isArray(list)) return [];
  const out: PopoutSaved[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    const place = cleanPlace((item as { place?: unknown })?.place);
    if (!place) continue;
    const key = `${place.type}\n${place.path ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const bounds = cleanBounds((item as { bounds?: unknown }).bounds);
    out.push({ place, ...(bounds ? { bounds } : {}) });
    if (out.length >= MAX_POPOUTS) break;
  }
  return out;
}

/** A place as the window's address carries it. */
export const popoutQuery = (place: PopoutPlace): string => JSON.stringify({ type: place.type, ...(place.path ? { path: place.path } : {}) });

/** The place a window's address asks for, or null (the main window). */
export function readPopoutQuery(search: string): PopoutPlace | null {
  try {
    const raw = new URLSearchParams(search).get('popout');
    return raw ? cleanPlace(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}
