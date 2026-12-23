// Pop-out windows, the shared part (3.1 wave C, 9 Dec 2026; src/main/popout.ts opens them, src/renderer/src/lib/
// popout.ts draws one): what a pop-out shows (a page's kind and path, as a tab has them, or a floating desktop
// sticky note window), where it sits on screen, and the list kept between runs, read back with anything odd dropped.

import { isPrivatePath } from './private';

export const STICKY_POPOUT_DEFAULT_WIDTH = 320;
export const STICKY_POPOUT_DEFAULT_HEIGHT = 360;
export const STICKY_POPOUT_MIN_WIDTH = 240;
export const STICKY_POPOUT_MIN_HEIGHT = 220;

const STICKY_COLORS = new Set(['amber', 'leaf', 'blue', 'rose', 'slate']);

export interface PagePopoutPlace {
  /** The page's kind, as a tab has it ("note", "today", "people"…). */
  type: string;
  /** Its path, for pages that have one. */
  path?: string;
}

export interface StickyPopoutPlace {
  /** Floating always-on-top desktop sticky note window. */
  kind: 'sticky';
  /** Sticky slug/identifier (safe filename stem, no traversal). */
  id: string;
  /** Optional sticky colour tint ('amber' | 'leaf' | 'blue' | 'rose' | 'slate'). */
  color?: string;
  /** Whether the floating sticky window stays always on top (defaults to true). */
  alwaysOnTop?: boolean;
  /** Optional compatibility fields (unused on sticky places). */
  type?: 'sticky';
  path?: string;
}

export type PopoutPlace = PagePopoutPlace | StickyPopoutPlace;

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

/** True when a pop-out place describes a floating desktop sticky note window. */
export function isStickyPopout(place: PopoutPlace | null | undefined): place is StickyPopoutPlace {
  return !!place && 'kind' in place && place.kind === 'sticky';
}

/** Validates and normalizes a sticky pop-out identifier (slug or `Inbox/Stickies/<slug>.md`), rejecting traversal. */
export function cleanStickyId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let s = raw.replace(/\\/g, '/').trim();
  if (!s || s.length > 200 || s.includes('\0')) return null;
  if (s.startsWith('/') || /^[a-z]:/i.test(s) || isPrivatePath(s)) return null;
  if (s.split('/').some((seg) => !seg || seg === '.' || seg === '..')) return null;
  const stickyPrefix = /^inbox\/stickies\/([^/]+?)(?:\.md)?$/i.exec(s);
  if (stickyPrefix) s = stickyPrefix[1]!;
  else if (s.includes('/')) return null;
  else s = s.replace(/\.md$/i, '');
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(s)) return null;
  return s;
}

/** Vault-relative Markdown path (`Inbox/Stickies/<id>.md`) for a sticky pop-out id or place. */
export function stickyPopoutPath(idOrPlace: string | StickyPopoutPlace): string {
  const raw = typeof idOrPlace === 'string' ? idOrPlace : idOrPlace.id;
  const clean = cleanStickyId(raw) ?? 'sticky';
  return `Inbox/Stickies/${clean}.md`;
}

/** Stable deduplication key for a pop-out window place. */
export function popoutKey(place: PopoutPlace): string {
  if (isStickyPopout(place)) return `sticky\n${place.id.toLowerCase()}`;
  return `${place.type}\n${place.path ?? ''}`;
}

/** Clamps a floating sticky window's bounds to safe desktop dimensions (min 240×220, default 320×360). */
export function clampStickyBounds(bounds?: Partial<PopoutBounds>): PopoutBounds {
  const finite = (n: unknown, fallback: number) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : fallback);
  const width = Math.max(STICKY_POPOUT_MIN_WIDTH, Math.min(1600, finite(bounds?.width, STICKY_POPOUT_DEFAULT_WIDTH)));
  const height = Math.max(STICKY_POPOUT_MIN_HEIGHT, Math.min(1600, finite(bounds?.height, STICKY_POPOUT_DEFAULT_HEIGHT)));
  const x = finite(bounds?.x, 0);
  const y = finite(bounds?.y, 0);
  return { x, y, width, height };
}

const cleanPlace = (v: unknown): PopoutPlace | null => {
  if (!v || typeof v !== 'object') return null;
  const o = v as { kind?: unknown; id?: unknown; color?: unknown; alwaysOnTop?: unknown; type?: unknown; path?: unknown };
  if (o.kind === 'sticky') {
    const id = cleanStickyId(o.id ?? o.path);
    if (!id) return null;
    const color = typeof o.color === 'string' && STICKY_COLORS.has(o.color.trim().toLowerCase()) ? o.color.trim().toLowerCase() : undefined;
    const alwaysOnTop = typeof o.alwaysOnTop === 'boolean' ? o.alwaysOnTop : true;
    return { kind: 'sticky', id, ...(color ? { color } : {}), alwaysOnTop };
  }
  if (typeof o.type !== 'string' || !/^[a-z][a-z-]{1,30}$/.test(o.type) || NOT_ALONE.has(o.type)) return null;
  if (o.path !== undefined && (typeof o.path !== 'string' || o.path.length > 2000 || o.path.includes('\0'))) return null;
  // Private notes stay in the main window, where they were unlocked.
  if (typeof o.path === 'string' && isPrivatePath(o.path)) return null;
  return { type: o.type, ...(typeof o.path === 'string' && o.path ? { path: o.path } : {}) };
};

const cleanBounds = (v: unknown, sticky = false): PopoutBounds | undefined => {
  if (!v || typeof v !== 'object') return undefined;
  const o = v as Record<string, unknown>;
  const n = (k: string) => (typeof o[k] === 'number' && Number.isFinite(o[k]) ? Math.round(o[k] as number) : null);
  const [x, y, width, height] = [n('x'), n('y'), n('width'), n('height')];
  if (x === null || y === null || width === null || height === null || width > 20000 || height > 20000) return undefined;
  if (sticky) {
    if (width < 120 || height < 120) return undefined;
    return {
      x,
      y,
      width: Math.max(STICKY_POPOUT_MIN_WIDTH, width),
      height: Math.max(STICKY_POPOUT_MIN_HEIGHT, height),
    };
  }
  if (width < 200 || height < 200) return undefined;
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
    const key = popoutKey(place);
    if (seen.has(key)) continue;
    seen.add(key);
    const bounds = cleanBounds((item as { bounds?: unknown }).bounds, isStickyPopout(place));
    out.push({ place, ...(bounds ? { bounds } : {}) });
    if (out.length >= MAX_POPOUTS) break;
  }
  return out;
}

/** A place as the window's address carries it. Sticky windows use compact `sticky:<id>` encoding. */
export function popoutQuery(place: PopoutPlace): string {
  if (isStickyPopout(place)) {
    const id = cleanStickyId(place.id) ?? 'sticky';
    const parts = [`sticky:${id}`];
    if (place.color && STICKY_COLORS.has(place.color.toLowerCase())) parts.push(`color=${place.color.toLowerCase()}`);
    if (place.alwaysOnTop === false) parts.push('top=0');
    return parts.join(';');
  }
  return JSON.stringify({ type: place.type, ...(place.path ? { path: place.path } : {}) });
}

/** Parses either a `?popout=...` query string or a raw popout token (`sticky:<id>` or JSON) into a clean `PopoutPlace`. */
export function parsePopout(rawOrSearch: string): PopoutPlace | null {
  try {
    const input = String(rawOrSearch ?? '').trim();
    if (!input) return null;
    const raw = input.startsWith('?') || input.startsWith('popout=') ? new URLSearchParams(input).get('popout') : input;
    if (!raw) return null;
    if (raw.startsWith('sticky:')) {
      const segments = raw.slice('sticky:'.length).split(';');
      const id = segments[0]?.trim() ?? '';
      let color: string | undefined;
      let alwaysOnTop = true;
      for (const seg of segments.slice(1)) {
        const [k, v] = seg.split('=');
        if (k === 'color' && v) color = v.trim().toLowerCase();
        else if (k === 'top' && v !== undefined) alwaysOnTop = v !== '0' && v !== 'false';
      }
      return cleanPlace({ kind: 'sticky', id, ...(color ? { color } : {}), alwaysOnTop });
    }
    return cleanPlace(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** The place a window's address asks for, or null (the main window). */
export function readPopoutQuery(search: string): PopoutPlace | null {
  try {
    const raw = new URLSearchParams(search).get('popout');
    return raw ? parsePopout(raw) : null;
  } catch {
    return null;
  }
}
